#!/usr/bin/env python3
"""
factory.py — the plant model: raw material -> stock -> factories -> products -> audits -> improvements.

    python scripts/factory.py init                 (re)generate assets/factory/factories.json from the manifest
    python scripts/factory.py conform              platform conformance of each chassis build vs the SSOT
    python scripts/factory.py findings [--asset X] [--factory F]   every audit's findings in one schema
    python scripts/factory.py kaizen               turn recurring findings into factory/contract improvements
    python scripts/factory.py new <id> --prefix mod_xxx_ [--consumes-stock a,b] [--standards k1,k2]
    python scripts/factory.py rules [list|doc|propose|prove|disprove]   rulebook + 3-proof override protocol

Every audit speaks one language here (the findings bus):
    {audit, asset, factory, rule, severity, measured, limit, detail, fix}
Kaizen groups findings by (factory, rule). A rule recurring in one factory -> an improvement for that factory
(fix it once in the factory, every product inherits it). The same rule in >= 2 factories -> a CONTRACT improvement
(shared helper / standard), so a lesson learned by one audit or factory reaches all of them.
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
import standards  # noqa: E402

MANIFEST = ROOT / "assets/catalog_manifest_phase12.json"
REGISTRY = ROOT / "assets/factory/factories.json"
IMPROVEMENTS = ROOT / "assets/factory/improvements.json"
FINDINGS = ROOT / ".work/findings.json"
HISTORY = ROOT / ".work/findings_history.jsonl"
CONFORM = ROOT / ".work/conformance/report.json"

# family -> manifest prefixes (longest prefix wins). New part prefixes need a factory: `factory.py new`.
FAMILY_PREFIXES = {
    "chassis": ["base_chassis_"], "front_body": ["mod_body_front_clip_"], "rear_body": ["mod_body_rear_deck_", "mod_truck_bed_", "mod_suv_rear_canopy"],
    "cab": ["mod_truck_cab_"], "interior": ["mod_interior_"], "seat": ["mod_seat"], "engine": ["mod_engine_"], "transmission": ["mod_trans_"],
    "wheel": ["mod_wheel_steelie", "mod_wheel_classic", "mod_wheel_mud", "mod_wheel_sport"], "steering": ["mod_wheel_steer_", "mod_steer"],
    "suspension": ["mod_susp_"], "brake": ["mod_brake_"], "exhaust": ["mod_exhaust_"], "connector": ["mod_exhaust_downpipe_"],
    "fuel_system": ["mod_fuel_tank_"], "lighting": ["mod_light", "mod_taillight_"], "grille": ["mod_grille_"], "bumper": ["mod_bumper_"],
    "cockpit": ["mod_dash", "mod_gauges_", "mod_console_", "mod_pedals_", "mod_doorpanel_", "mod_shifter", "mod_hvac", "mod_radio", "mod_mirror", "mod_floormat_", "mod_overhead_", "mod_sunvisors_"],
    "accessory": ["mod_acc_", "mod_antenna_", "mod_bed_", "mod_fender_", "mod_roof", "mod_hitch", "mod_mudflap", "mod_step", "mod_winch", "mod_sidesteps_", "mod_wipers_"],
    "ev_powertrain": ["mod_ev_"], "wall_framing": ["res_wall_"],
    "consumer_lighting": ["ret_bulb_"], "batteries": ["ret_batt_"], "packaged_goods": ["ret_pkg_"], "hardware_goods": ["ret_hw_"], "tableware": ["hearth_"], "linen": ["ret_lin_"], "marine_hull": ["mar_boat_"], "outboard": ["mar_ob_"], "marine_hardware": ["mar_hw_"], "airframe": ["aero_plane_"], "aero_engine": ["aero_eng_"], "landing_gear": ["aero_gear_"], "bicycle": ["bike_"], "trailer": ["trl_"], "golf_car": ["golf_car_", "golf_battery_", "golf_wheel_"], "patterns": ["pat_"], "tires": ["tire_", "rim_", "wheel_"], "lights": ["light_"], "carry": ["carry_"], "utility": ["util_"], "transport": ["fleet_"], "dock": ["forklift_", "dock_"], "warehouse": ["wh_"], "plumbing": ["plumb_"], "electrical": ["elec_"], "furniture": ["home_sofa_", "home_sectional_", "home_armchair", "home_ottoman", "home_bench_", "home_beanbag", "home_table_", "home_desk_", "home_chair_", "home_stool_", "home_bed_", "home_nightstand", "home_dresser_", "home_chest_", "home_sideboard_", "home_media_console_", "home_bookcase_", "home_toy_chest", "home_vanity_", "home_kitchen_island_", "home_shelving_", "home_pantry_shelving"], "trees": ["land_tree_", "land_leaf_"], "shrubs": ["land_shrub_"], "woody_debris": ["land_debris_"], "rocks": ["land_rock_"], "ground_cover": ["land_ground_"], "avatar_body": ["ava_"], "sporting_goods": ["sport_"], "signage": ["street_sign_", "street_post_"], "street_furniture": ["street_hydrant_", "street_bollard_", "street_light_"], "decor": ["decor_"], "underbody": ["mod_skid", "mod_diff", "mod_driveshaft", "mod_driveline_", "mod_axle"], "prop": ["prop_"],
}
FAMILY_STANDARDS = {
    "chassis": ["platforms.*.wheelbase_in", "platforms.*.track_*", "platforms.*.frame", "interfaces.wheel_bolt_patterns"],
    "wheel": ["interfaces.tire_size_codes", "interfaces.wheel_bolt_patterns"], "connector": ["stock.tubes"],
    "exhaust": ["stock.tubes"], "fuel_system": ["stock.tubes.fuel_line_3_8in"], "lighting": ["interfaces.sealed_beam_headlamps_in"],
    "bumper": ["interfaces.hitch_receivers", "interfaces.license_plate_na_in"],
    "ev_powertrain": ["ev.pack", "ev.drive_units", "ev.charge_ports"],
    "wall_framing": ["residential.framing", "residential.rough_openings_in", "commodity.lumber", "commodity.sheet_goods"], 
    "consumer_lighting": ["retail.lighting"], "batteries": ["retail.batteries"], "packaged_goods": ["retail.containers"], "hardware_goods": ["retail.hardware"], "tableware": ["retail.tableware"], "linen": ["retail.linen"], "marine_hull": ["marine.hulls"], "outboard": ["marine.outboards"], "marine_hardware": ["marine.hardware"], "airframe": ["aero.aircraft", "aero.bands"], "aero_engine": ["aero.engines"], "landing_gear": ["aero.tires"], "bicycle": ["bicycle.bikes", "bicycle.wheels", "bicycle.bands"], "trailer": ["trailer.trailers", "trailer.balls", "trailer.receivers", "trailer.bands"], "golf_car": ["golf_car.vehicles", "golf_car.batteries", "golf_car.tires", "golf_car.bands"], "patterns": ["era.decades", "era.pattern_map"], "lights": ["light.products", "light.cells", "light.mounts", "light.rules"], "carry": ["carry.products", "carry.pockets", "carry.rules"], "warehouse": ["warehouse.rack", "warehouse.pallet", "warehouse.shelving", "warehouse.slotting"], "dock": ["dock.forklifts", "dock.dock", "dock.procedures"], "transport": ["transport.vehicles", "transport.tires", "transport.lift_gates", "transport.limits", "transport.securement"], "utility": ["utility.poles", "utility.transformers", "utility.conductors", "utility.reels", "utility.pipes", "utility.structures", "utility.limits"], "tires": ["tire.tread_classes", "tire.valves", "tire.rim_styles", "tire.fitment", "tire.tires", "tire.rims", "tire.wheels"], "plumbing": ["mep.pipe", "mep.fixture_products", "mep.fixtures_rules", "mep.plumbing"], "electrical": ["mep.devices", "mep.plugs", "mep.cords", "era.device_swaps"], "furniture": ["home.items", "home.construction", "home.materials", "home.density_lb_ft3"], "trees": ["landscape.species", "landscape.z60_rootball_in"], "shrubs": ["landscape.shrubs", "landscape.containers"], "woody_debris": ["landscape.debris"], "rocks": ["landscape.rocks", "landscape.wentworth_mm"], "ground_cover": ["landscape.ground"], "avatar_body": ["avatar.classes", "avatar.seam", "avatar.fit_cages", "avatar.bones"], "sporting_goods": ["sport.balls", "sport.hoops", "sport.goals", "sport.benches", "sport.bands"], "signage": ["street.signs", "street.posts", "street.mounting", "street.colors"], "street_furniture": ["street.hydrants", "street.hydrant_body", "street.bollards", "street.streetlights", "street.bands"], "rear_body": ["platforms.*.bed"],
}
DEFAULT_AUDITS = ["geometry", "assembly", "test_line", "conformance", "rules"]

FIX_HINTS = {  # rule prefix -> how to fix it at the FACTORY level (so every product improves)
    "geometry:zero_area_faces": "clamp bevels/insets in the factory primitive (hb_helpers bevel clamp pattern)",
    "geometry:detached_unpaired": "join pieces with connect_between / pipe_route in the factory instead of floating boxes",
    "geometry:": "tighten the factory primitive so the geometry gate passes by construction",
    "depth:D1": "build + NAME the missing real part in the factory (assets/standards/depth_cards.json lists it)",
    "depth:D2": "add the connection in the factory from the shared kits (cords/plugs/ports/valves); plugs need a verified receptacle product",
    "depth:D3": "add feet/stand/mount in the factory; rest on z=0 with the centre of mass over the footprint",
    "depth:D4": "add surface detail in the factory or a shared helper (veins, pebbles via normal map, seams, threads)",
    "depth:D5": "export an LOD1 (public/models/lod/<id>_lod1.glb) or cut triangles in the factory",
    "assembly:clip": "derive the clearance from the mating part's measured geometry or the SSOT and make it a factory constraint",
    "assembly:gap": "generate a connector between the two ports (pipe_route) or move the socket to the measured contact",
    "assembly:warn": "model the connector this joint is waiting for (typed port -> generated part)",
    "test_line:": "take the spec (mass, springs, travel, tyre) from the SSOT/stock instead of a literal in the factory",
    "conformance:": "drive this dimension from standards.platform(...) instead of a hand-typed number",
    "rules:R1": "reuse an existing family member (part_families.json) or add the part to a family",
    "rules:R3": "make it a parameter of the existing member's factory (R5)",
    "rules:no_factory": "create a factory for this part family: python scripts/factory.py new <id> --prefix <prefix>",
}


def load(p: Path, default=None):
    return json.loads(p.read_text(encoding="utf-8")) if p.is_file() else default


def save(p: Path, data) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def manifest_assets() -> list[dict]:
    return load(MANIFEST)["assets"]


# --------------------------------------------------------------------------- registry
def factory_of(asset_id: str, registry: dict | None = None) -> str:
    reg = registry or load(REGISTRY, {"factories": {}})
    best, best_len = "unassigned", 0
    for fid, f in reg["factories"].items():
        if f.get("exact"):                    # onboarded legacy line: owns exactly its listed ids, never longer ones
            if asset_id in f["prefixes"]:
                return fid
            continue
        for p in f["prefixes"]:
            if asset_id.startswith(p) and len(p) > best_len:
                best, best_len = fid, len(p)
    return best


def cmd_init(_a) -> int:
    old = load(REGISTRY, {"factories": {}})["factories"]
    reg = {"_doc": "One factory per part family: what it consumes (SSOT standards + stock), which builder runs it, which audits "
                   "it must pass. Every manifest asset belongs to exactly one factory. Regenerate: python scripts/factory.py init "
                   "(keeps hand edits to consumes/audits/notes).",
           "factories": {}}
    assets = manifest_assets()
    tmp = {"factories": {fid: {"prefixes": p} for fid, p in FAMILY_PREFIXES.items()}}
    for fid, prefixes in FAMILY_PREFIXES.items():
        prods = [a for a in assets if factory_of(a["asset_id"], tmp) == fid]
        prev = old.get(fid, {})
        reg["factories"][fid] = {
            "prefixes": prefixes,
            "builders": sorted({a["script"] for a in prods}),
            "products": sorted(a["asset_id"] for a in prods),
            "consumes": prev.get("consumes", {"standards": FAMILY_STANDARDS.get(fid, []), "stock": []}),
            "audits": prev.get("audits", DEFAULT_AUDITS),
            **({"notes": prev["notes"]} if "notes" in prev else {}),
        }
    for fid, f in old.items():   # factories created with `new` that have no prefix in FAMILY_PREFIXES
        if fid not in reg["factories"]:
            f["products"] = sorted(a["asset_id"] for a in assets if any(a["asset_id"].startswith(p) for p in f["prefixes"]))
            reg["factories"][fid] = f
    unassigned = [a["asset_id"] for a in assets if factory_of(a["asset_id"], reg) == "unassigned"]
    reg["unassigned"] = unassigned
    save(REGISTRY, reg)
    print(f"{len(reg['factories'])} factories, {sum(len(f['products']) for f in reg['factories'].values())} products, "
          f"{len(unassigned)} unassigned {unassigned[:8]}")
    return 0


def cmd_new(a) -> int:
    reg = load(REGISTRY)
    if a.id in reg["factories"]:
        print(f"factory {a.id} exists")
        return 1
    builder = ROOT / f"blender/scripts/phase12_vehicles/build_factory_{a.id}.py"
    if builder.exists():                     # register a hand-written builder; never overwrite it with the template
        print(f"keeping existing builder {builder.relative_to(ROOT)}")
    else:
        builder.write_text(TEMPLATE.format(fid=a.id, prefix=a.prefix), encoding="utf-8")
    reg["factories"][a.id] = {"prefixes": [a.prefix], "builders": [str(builder.relative_to(ROOT)).replace("\\", "/")], "products": [],
                              "consumes": {"standards": [s for s in (a.standards or "").split(",") if s],
                                           "stock": [s for s in (a.consumes_stock or "").split(",") if s]},
                              "audits": DEFAULT_AUDITS}
    save(REGISTRY, reg)
    print(f"created factory {a.id}: {builder.relative_to(ROOT)}\n"
          f"next: python scripts/wire_phase12_contracts.py   (adds the contract block)\n"
          f"      add PRODUCTS entries + manifest entries ({a.prefix}...), then python scripts/p12.py build <ids>")
    return 0


TEMPLATE = '''"""
Factory: {fid}  (scaffolded by scripts/factory.py new)

Raw material -> stock -> shape -> part. Read every dimension from the SSOT (standards.py): platforms, interfaces,
stock. Never type a measurement that a standard already defines. Each product is a parameter set (R5), not a copy.
Audits this factory must pass: see assets/factory/factories.json ("audits"); findings come back via
`python scripts/p12.py kaizen` as improvements to THIS file, so every product inherits the fix.
"""
import os
import sys

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "blender", "scripts", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to  # noqa: E402
import standards  # noqa: E402

PRODUCTS = {{
    # "{prefix}example": {{"param": "value"}},
}}


def make(aid, **params):
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    # build from stock: e.g. t = standards.tube("exhaust_2_5in_16ga"); pipe_route(..., t["radius_ft"], ...)
    # declare interfaces as Socket_* empties so assembly/conformance can measure them
    finish(root, aid)  # noqa: F821  (provided by the managed contract block)
    write_product_sheet(aid, {{"factory": "{fid}", "params": params}})  # noqa: F821


def main():
    for aid, params in PRODUCTS.items():
        make(aid, **params)


if __name__ == "__main__":
    main()
'''


# --------------------------------------------------------------------------- conformance
def measure_vehicle(report: dict) -> dict:
    st = report["stations"]
    first = next(iter(report.get("configs", {}).values()), {})
    tilt = first.get("tilt_table", {})
    dims = st["mass_cg"].get("overall_ft", {})
    return {"wheelbase_ft": tilt.get("wheelbase_ft"), "track_ft": tilt.get("track_ft"),
            "overall_length_ft": dims.get("length"), "body_width_ft": dims.get("body_width"), "height_ft": dims.get("height"),
            "tire_diameter_ft": dims.get("tire_diameter"), "tires_inside_body": dims.get("tires_inside_body")}


def cmd_conform(_a) -> int:
    out = {"generated_utc": datetime.now(timezone.utc).isoformat(), "builds": {}}
    for rep_path in sorted((ROOT / ".work/test_line").glob("*/report.json")):
        rep = load(rep_path)
        pb = standards.platform_for_build(rep["root"])
        if not pb:
            continue
        pid, build = pb
        tgt = standards.conformance_targets(pid)
        meas = measure_vehicle(rep)
        tol = tgt["tolerance_pct"]
        rows = []
        for k, want in tgt.items():
            if k == "tolerance_pct":
                continue
            got = meas.get(k)
            if got is None:
                rows.append({"metric": k, "standard": want, "measured": None, "status": "unmeasured"})
            elif isinstance(want, bool):
                rows.append({"metric": k, "standard": want, "measured": got, "status": "ok" if got == want else "deviation"})
            else:
                dev = 100 * (got - want) / want
                rows.append({"metric": k, "standard": round(want, 3), "measured": round(got, 3), "deviation_pct": round(dev, 1),
                             "status": "ok" if abs(dev) <= tol else "deviation"})
        out["builds"][rep["name"]] = {"chassis": rep["root"], "platform": pid, "enforce": build.get("enforce", False), "metrics": rows}
        bad = [r for r in rows if r["status"] != "ok"]
        print(f"== {rep['name']} ({rep['root']}) vs {pid}: {len(rows) - len(bad)}/{len(rows)} within {tol}%"
              f"{'  [ENFORCED]' if build.get('enforce') else ''}")
        for r in rows:
            mark = "ok " if r["status"] == "ok" else ("!! " if r["status"] == "deviation" else "?? ")
            extra = f"  ({r['deviation_pct']:+.1f}%)" if "deviation_pct" in r else ""
            print(f"   {mark}{r['metric']:18s} standard {r['standard']!s:>7}  measured {r['measured']!s:>7}{extra}")
    save(CONFORM, out)
    enforced_bad = any(b["enforce"] and any(r["status"] == "deviation" for r in b["metrics"]) for b in out["builds"].values())
    return 1 if enforced_bad else 0


# --------------------------------------------------------------------------- findings bus
def _f(audit, asset, rule, severity, detail, measured=None, limit=None, reg=None):
    rk = f"{audit}:{rule}"
    fix = next((h for k, h in sorted(FIX_HINTS.items(), key=lambda kv: -len(kv[0])) if rk.startswith(k)), "")
    return {"audit": audit, "asset": asset, "factory": factory_of(asset, reg), "rule": rule, "severity": severity,
            "measured": measured, "limit": limit, "detail": detail, "fix": fix}


def collect(reg: dict) -> list[dict]:
    out: list[dict] = []
    for qa in sorted((ROOT / "assets/built").glob("*/qa_report.json")):
        rep = load(qa)
        aid = rep.get("asset_id", qa.parent.name)
        for msg in rep.get("failures", []):
            rule = msg.split(":")[0].split()[0] if msg else "failure"
            out.append(_f("geometry", aid, rule, "fail", msg, reg=reg))
        for msg in rep.get("warnings", []):
            rule = msg.split(":")[0].split()[0] if msg else "warning"
            out.append(_f("geometry", aid, rule, "warn", msg, reg=reg))
        g = rep.get("geometry") or {}
        for d in g.get("detached_unpaired", []) or []:
            out.append(_f("geometry", aid, "detached_unpaired", "fail", f"floating {d.get('objects')}", d.get("gap"), 0, reg))
    for asm in sorted((ROOT / ".work/assemblies").glob("*/report.json")):
        rep = load(asm)
        for s in rep.get("steps", []):
            for j in s.get("joints", []):
                if j["status"] != "ok":
                    sev = "warn" if j["status"] == "warn" else "fail"
                    worst = (j.get("offenders") or [{}])[0]
                    out.append(_f("assembly", s["part"], j["status"], sev,
                                  f"{rep['name']}: vs {j['with']} {worst.get('a', '')}/{worst.get('b', '')}",
                                  j["penetration_ft"] if j["status"] == "clip" else j["gap_ft"], 0.03, reg))
    for tl in sorted((ROOT / ".work/test_line").glob("*/report.json")):
        rep = load(tl)
        for name, st in rep["stations"].items():
            if not st.get("ok", True):
                out.append(_f("test_line", rep["root"], name, "fail", f"{rep['name']}: {st.get('reason', '')}", reg=reg))
        for cn, c in rep.get("configs", {}).items():
            for name, st in c.items():
                if isinstance(st, dict) and name != "vehicle" and not st.get("ok", True):
                    out.append(_f("test_line", rep["root"], name, "fail", f"{rep['name']}[{cn}]: {st.get('reason', '')}", reg=reg))
        for w in rep.get("warnings", []):
            out.append(_f("test_line", rep["root"], w.split(":")[0], "warn", f"{rep['name']}: {w}", reg=reg))
    conf = load(CONFORM, {"builds": {}})
    for name, b in conf["builds"].items():
        for r in b["metrics"]:
            if r["status"] == "deviation":
                out.append(_f("conformance", b["chassis"], r["metric"], "fail" if b["enforce"] else "warn",
                              f"{name} vs {b['platform']}: {r.get('deviation_pct', '')}%", r["measured"], r["standard"], reg))
    import subprocess
    proc = subprocess.run([sys.executable, str(ROOT / "scripts/vehicles.py"), "check"], capture_output=True, text=True)
    for line in proc.stdout.splitlines():
        if line.startswith(("WARN", "ERROR")):
            body = line.split(None, 1)[1]
            rule = body.split()[0] if body.startswith("R") else "vehicle"
            asset = next((tok for tok in body.replace(":", " ").split() if tok.startswith(("mod_", "base_", "prop_"))), "vehicles")
            out.append(_f("rules", asset, rule, "fail" if line.startswith("ERROR") else "warn", body, reg=reg))
    for aid in reg.get("unassigned", []):
        out.append(_f("rules", aid, "no_factory", "warn", "no factory owns this part", reg=reg))
    # depth audit (scripts/depth_audit.py): one finding per failing D-step. Severity is "fail" once rule A2 carries the
    # depth approvals (adopted through the 3-proof protocol); until then the steps are "warn" work orders.
    a2 = (load(RULES).get("rules", {}).get("A2", {}) or {}).get("text", "")
    sev = "fail" if "depth approvals" in a2.lower() else "warn"
    for rp in sorted((ROOT / ".work/depth").glob("*.json")):
        if rp.name in ("summary.json", "vision_cache.json"):
            continue
        rep = load(rp)
        for step, miss in (rep.get("steps") or {}).items():
            if miss:
                out.append(_f("depth", rep["asset"], step, sev, f"{rep['card']}: " + "; ".join(miss)[:300],
                              rep.get("depth_score"), 100, reg))
        for adv in rep.get("advice", []):
            out.append(_f("depth", rep["asset"], "D5_vision", "info", f"advisory: {adv}"[:200], reg=reg))
    return out


def cmd_findings(a) -> int:
    reg = load(REGISTRY)
    found = collect(reg)
    save(FINDINGS, {"generated_utc": datetime.now(timezone.utc).isoformat(), "findings": found})
    HISTORY.parent.mkdir(parents=True, exist_ok=True)
    with HISTORY.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps({"t": datetime.now(timezone.utc).isoformat(),
                             "keys": sorted({f"{x['factory']}|{x['audit']}:{x['rule']}" for x in found})}) + "\n")
    shown = [x for x in found if (not a.asset or x["asset"] == a.asset) and (not a.factory or x["factory"] == a.factory)]
    by = defaultdict(int)
    for x in found:
        by[(x["audit"], x["severity"])] += 1
    print("findings by audit:", ", ".join(f"{k[0]} {k[1]} {v}" for k, v in sorted(by.items())) or "none")
    for x in shown[: a.limit]:
        print(f"[{x['severity']:4s}] {x['audit']:11s} {x['factory']:12s} {x['asset']:32s} {x['rule']:22s} {x['detail'][:90]}")
    if len(shown) > a.limit:
        print(f"... {len(shown) - a.limit} more (--limit)")
    return 0


def cmd_kaizen(_a) -> int:
    reg = load(REGISTRY)
    found = load(FINDINGS, {}).get("findings") or collect(reg)
    groups = defaultdict(list)
    for x in found:
        groups[(x["factory"], f"{x['audit']}:{x['rule']}")].append(x)
    by_rule = defaultdict(set)
    for (fac, rule), xs in groups.items():
        by_rule[rule].add(fac)
    book = load(IMPROVEMENTS, {"_doc": "Improvement backlog written by `factory.py kaizen`. Scope 'factory' = fix once in that "
                                       "factory; scope 'contract' = the same rule fires in >= 2 factories, fix the shared "
                                       "helper/standard. Status: open | done (set by hand) | resolved (no longer found).",
                               "items": {}})
    seen = set()
    for (fac, rule), xs in groups.items():
        contract = len(by_rule[rule]) >= 2
        key = f"contract|{rule}" if contract else f"{fac}|{rule}"
        seen.add(key)
        item = book["items"].get(key, {"status": "open", "first_seen_utc": datetime.now(timezone.utc).isoformat()})
        assets = sorted({x["asset"] for x in xs} | set(item.get("assets", [])) if contract else {x["asset"] for x in xs})
        item.update(scope="contract" if contract else "factory", rule=rule,
                    factories=sorted(by_rule[rule]) if contract else [fac], assets=assets[:40], occurrences=len(xs),
                    severity="fail" if any(x["severity"] == "fail" for x in xs) else "warn", fix=xs[0]["fix"],
                    example=xs[0]["detail"][:160], last_seen_utc=datetime.now(timezone.utc).isoformat())
        if item["status"] == "resolved":
            item["status"] = "open"
        book["items"][key] = item
    for key, item in book["items"].items():
        if key not in seen and item["status"] == "open":
            item["status"] = "resolved"
    save(IMPROVEMENTS, book)
    items = sorted(book["items"].items(), key=lambda kv: (kv[1]["status"] != "open", kv[1]["scope"] != "contract",
                                                         kv[1]["severity"] != "fail", -kv[1]["occurrences"]))
    print(f"{sum(1 for _, i in items if i['status'] == 'open')} open improvement(s) -> {IMPROVEMENTS.relative_to(ROOT)}")
    for key, i in items:
        if i["status"] != "open":
            continue
        where = "ALL: " + ",".join(i["factories"]) if i["scope"] == "contract" else i["factories"][0]
        print(f"[{i['severity']:4s}] {i['scope']:8s} {i['rule']:32s} x{i['occurrences']:<3d} {where[:40]:40s} -> {i['fix'][:80]}")
    return 0


# --------------------------------------------------------------------------- rulebook + override protocol (K2-K4)
RULES = ROOT / "assets/factory/rules.json"
RULES_DOC = ROOT / "docs/FACTORY_RULES.md"
DOC_BEGIN, DOC_END = "<!-- RULES:BEGIN (generated by `p12 rules doc`; edit assets/factory/rules.json via the override protocol) -->", "<!-- RULES:END -->"
WIDE_AREAS = {"P", "S", "F", "A", "E"}       # plant-wide rules: proofs must come from >= 2 factories


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _qa_approved(asset: str) -> bool:
    rep = load(ROOT / "assets/built" / asset / "qa_report.json", {})
    return bool(rep.get("approved"))


def render_rules_doc(book: dict) -> str:
    lines = []
    for area, title in book["areas"].items():
        lines.append(f"\n### {area} - {title}\n")
        for rid, r in book["rules"].items():
            if r["area"] != area:
                continue
            tag = " **[locked]**" if r.get("locked") else ""
            ver = f" (v{r['version']})" if r.get("version", 1) > 1 else ""
            lines.append(f"- **{rid}**{tag}{ver} {r['text']}  \n  _enforced by:_ `{r['enforced_by']}`")
    open_ovr = [(k, o) for k, o in book["overrides"].items() if o["status"] == "open"]
    lines.append("\n### Open override proposals\n")
    lines += [f"- **{k}** -> {o['rule']}: {len(o['proofs'])}/{book['proofs_required']} proofs, metric `{o['metric']}` "
              f"({o['better']} is better) - {o['text']}" for k, o in open_ovr] or ["- none"]
    return "\n".join(lines).strip() + "\n"


def write_rules_doc(book: dict) -> bool:
    if not RULES_DOC.exists():
        return False
    s = RULES_DOC.read_text(encoding="utf-8")
    if DOC_BEGIN not in s or DOC_END not in s:
        return False
    head, rest = s.split(DOC_BEGIN, 1)
    _, tail = rest.split(DOC_END, 1)
    new = f"{head}{DOC_BEGIN}\n{render_rules_doc(book)}{DOC_END}{tail}"
    if new != s:
        RULES_DOC.write_text(new, encoding="utf-8")
    return True


def _adopt(book: dict, oid: str) -> None:
    o = book["overrides"][oid]
    r = book["rules"][o["rule"]]
    r.setdefault("history", []).append({"version": r.get("version", 1), "text": r["text"], "replaced_utc": _now(), "by": oid})
    r["text"], r["version"] = o["text"], r.get("version", 1) + 1
    if o.get("enforced_by"):
        r["enforced_by"] = o["enforced_by"]
    o["status"], o["adopted_utc"] = "adopted", _now()
    book["version"] = book.get("version", 1) + 1


def cmd_rules(a) -> int:
    book = load(RULES)
    need = book.get("proofs_required", 3)
    act = a.action
    if act in (None, "list"):
        for rid, r in book["rules"].items():
            if a.area and r["area"] != a.area:
                continue
            print(f"{rid:4s} {'L' if r.get('locked') else ' '} v{r.get('version', 1)}  {r['text'][:110]}")
        for oid, o in book["overrides"].items():
            print(f"{oid} [{o['status']}] {o['rule']}: {len(o['proofs'])}/{need} proofs ({o['metric']}, {o['better']} better) {o['text'][:70]}")
        return 0
    if act == "doc":
        ok = write_rules_doc(book)
        print(f"{'regenerated' if ok else 'markers missing in'} {RULES_DOC.relative_to(ROOT)}")
        return 0 if ok else 1
    if act == "propose":
        r = book["rules"].get(a.rule)
        if r is None:
            print(f"unknown rule {a.rule}"); return 1
        if r.get("locked"):
            print(f"{a.rule} is locked (L5): it cannot be overridden"); return 1
        if not (a.text and a.metric and a.better in ("lower", "higher")):
            print("propose needs --text, --metric and --better lower|higher"); return 1
        # max existing id + 1, not count + 1: a partial checkout (gaps in OVR ids) must never reuse an id
        nums = [int(k[4:]) for k in book["overrides"] if k.startswith("OVR-") and k[4:].isdigit()]
        oid = f"OVR-{max(nums, default=0) + 1:03d}"
        book["overrides"][oid] = {"rule": a.rule, "text": a.text, "metric": a.metric, "better": a.better, "why": a.why or "",
                                  "enforced_by": a.enforced_by or "", "status": "open", "proofs": [], "disproofs": [],
                                  "created_utc": _now()}
        save(RULES, book); write_rules_doc(book)
        print(f"{oid} opened against {a.rule}: needs {need} independent proofs "
              f"({'>= 2 factories' if r['area'] in WIDE_AREAS else 'distinct products'})")
        return 0
    o = book["overrides"].get(a.id or "")
    if o is None:
        print(f"unknown proposal {a.id}"); return 1
    if o["status"] != "open":
        print(f"{a.id} is {o['status']}"); return 1
    rule = book["rules"][o["rule"]]
    if act == "disprove":
        o["disproofs"].append({"asset": a.asset, "note": a.note or "", "utc": _now(), "reset_proofs": len(o["proofs"])})
        o["proofs"] = []
        save(RULES, book); write_rules_doc(book)
        print(f"{a.id}: disproved on {a.asset}; proof count reset to 0 (K3)")
        return 0
    if act == "prove":
        if not a.asset or a.before is None or a.after is None:
            print("prove needs --asset, --before, --after"); return 1
        if any(p["asset"] == a.asset for p in o["proofs"]):
            print(f"{a.asset} already proved {a.id}; proofs must be distinct products"); return 1
        if not _qa_approved(a.asset):
            print(f"{a.asset}: QA report not approved (assets/built/{a.asset}/qa_report.json) - not a proof"); return 1
        better = a.after < a.before if o["better"] == "lower" else a.after > a.before
        if not better:
            print(f"{a.asset}: {o['metric']} {a.before} -> {a.after} is not better ({o['better']} wins) - record it with "
                  f"`rules disprove` if the proposed way made it worse"); return 1
        o["proofs"].append({"asset": a.asset, "factory": factory_of(a.asset), "before": a.before, "after": a.after,
                            "note": a.note or "", "utc": _now()})
        facs = {p["factory"] for p in o["proofs"]}
        wide_ok = rule["area"] not in WIDE_AREAS or len(facs) >= 2
        msg = f"{a.id}: proof {len(o['proofs'])}/{need} ({a.asset}, {o['metric']} {a.before} -> {a.after})"
        if len(o["proofs"]) >= need and wide_ok:
            _adopt(book, a.id)
            msg += f" -> ADOPTED: {o['rule']} is now v{rule['version']}"
        elif len(o["proofs"]) >= need:
            msg += " - plant-wide rule: needs a proof from a second factory"
        save(RULES, book); write_rules_doc(book)
        print(msg)
        return 0
    print(f"unknown action {act}")
    return 1


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("init")
    sub.add_parser("conform")
    f = sub.add_parser("findings"); f.add_argument("--asset"); f.add_argument("--factory"); f.add_argument("--limit", type=int, default=40)
    sub.add_parser("kaizen")
    n = sub.add_parser("new"); n.add_argument("id"); n.add_argument("--prefix", required=True)
    n.add_argument("--consumes-stock"); n.add_argument("--standards")
    r = sub.add_parser("rules", help="rulebook + override protocol: list | doc | propose | prove | disprove")
    r.add_argument("action", nargs="?", choices=["list", "doc", "propose", "prove", "disprove"])
    r.add_argument("id", nargs="?", help="proposal id (OVR-001) for prove/disprove")
    r.add_argument("--rule"); r.add_argument("--text"); r.add_argument("--metric"); r.add_argument("--better", choices=["lower", "higher"])
    r.add_argument("--why"); r.add_argument("--enforced-by"); r.add_argument("--asset"); r.add_argument("--note"); r.add_argument("--area")
    r.add_argument("--before", type=float); r.add_argument("--after", type=float)
    a = ap.parse_args()
    return {"init": cmd_init, "conform": cmd_conform, "findings": cmd_findings, "kaizen": cmd_kaizen, "new": cmd_new,
            "rules": cmd_rules}[a.cmd](a)


if __name__ == "__main__":
    sys.exit(main())
