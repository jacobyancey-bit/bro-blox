#!/usr/bin/env python3
"""
plant.py - the shared supply hub, the supplier supply lines, the workers and the failed/fixed queues.

    python scripts/plant.py hub                       rebuild assets/plant/supply_hub.json (raw, stock, supplied, products)
    python scripts/plant.py workers [--run]           check demand vs the hub, ingest failures, write work orders;
                                                      --run rebuilds the FIXED queue, reruns the line and reconciles
    python scripts/plant.py queue                     show the failed and fixed queues
    python scripts/plant.py queue fixed <id ...> --where <factory/standard file> --note "<what changed>"
    python scripts/plant.py queue drop <id> --note "<why>"
    python scripts/plant.py sectors                   industrial / commercial / residential lines and their status
    python scripts/plant.py takeoff <house_id>        bill of materials for a house from its wall products
    python scripts/plant.py onboard <sector.line>|--all   wire a legacy line into the plant: manifest entries + a factory
                                                      that owns exactly its asset ids (X2); builders keep their files
    python scripts/plant.py run [--all] [--vision]    THE long unattended run: every factory's products (changed /
                                                      unverified only; --all = force everything), vehicle line,
                                                      workers -> queues; writes .work/plant/runs/<utc>.json
    python scripts/plant.py report                    summary of the last long run (check back later)
    python scripts/plant.py store [<store_id>]        retail supplier: every shelf need and how it is filled
                                                      (hub SKU / factory product / retail factory / legacy line)

One storage facility for the whole plant (W1): suppliers deliver catalog SKUs made from public trade standards,
factories deliver finished products, every sector's factories draw from the same hub. Workers (W2) compare what every
vehicle, house and bill of materials needs against the hub and queue the work. Failures go to the FAILED queue; an
agent fixes the cause in the factory (golden rule G1) and moves the item to the FIXED queue; the next build run
rebuilds the fixed queue - a pass leaves the queue, a failure returns with attempts + 1 (Q1-Q4).
"""
from __future__ import annotations

import argparse
import fnmatch
import json
import re
import time
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
sys.path.insert(0, str(ROOT / "scripts"))
import standards  # noqa: E402
import factory  # noqa: E402
import retail_catalog  # noqa: E402

PLANT = ROOT / "assets/plant"
HUB = PLANT / "supply_hub.json"
QUEUES = PLANT / "queues.json"
SUPPLIERS = PLANT / "suppliers.json"
SECTORS = PLANT / "sectors.json"
ORDERS = ROOT / ".work/plant/work_orders.json"
MANIFEST = ROOT / "assets/catalog_manifest_phase12.json"
FINDINGS = ROOT / ".work/findings.json"
HOUSE_DIR = ROOT / "assets/houses"
STORE_DIR = PLANT / "stores"
FIX_ROOTS = ("blender/scripts/", "scripts/", "assets/standards/", "assets/test_line/", "assets/factory/",
             "assets/plant/", "assets/vehicles/", "assets/houses/")        # where a golden-rule fix may live (P2)
BUILD_RANK = ["chassis", "engine", "transmission", "exhaust", "ev_powertrain", "fuel_system", "connector", "wall_framing"]


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def load(p: Path, default=None):
    return json.loads(p.read_text(encoding="utf-8")) if p.is_file() else default


def save(p: Path, data) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


# --------------------------------------------------------------------------- supplier supply lines
def _sup_raw():
    return [{"sku": f"RAW-{k}", "category": "materials", "name": f"raw material {k}", "spec": v}
            for k, v in standards.stock()["materials"].items() if not k.startswith("_")]


def _sup_steel():
    st, out = standards.stock(), []
    for k in st["tubes"]:
        if not k.startswith("_"):
            spec = standards.tube(k) if "od_in" in st["tubes"][k] else st["tubes"][k]     # round vs rectangular tube
            out.append({"sku": f"STL-TUBE-{k}", "category": "tubes", "name": k, "spec": spec})
    for k, v in st["bars"].items():
        if not k.startswith("_"):
            out.append({"sku": f"STL-BAR-{k}", "category": "bars", "name": k, "spec": v})
    for k in st.get("channels", {}):
        if not k.startswith("_"):
            out.append({"sku": f"STL-CH-{k}", "category": "channels", "name": k, "spec": standards.channel(k)})
    for g, t in st["sheet_gauges_in"].items():
        if not g.startswith("_"):
            out.append({"sku": f"STL-SHT-{g}GA", "category": "sheet_gauges", "name": f"{g} ga steel sheet", "spec": {"thickness_in": t}})
    return out


def _sup_lumber():
    c, out = standards.commodity(), []
    lum = c["lumber"]
    for sp, sv in lum["species"].items():
        framing = "framing" in sv["use"]
        for nom, (t, w) in lum["sizes"].items():
            if framing == nom.startswith("1x"):
                continue                                   # framing species: 2x/4x/6x; appearance species: 1x boards
            for ln in lum["lengths_ft"]:
                out.append({"sku": f"LUM-{sp}-{nom}-{ln}FT", "category": "lumber", "name": f"{sp} {nom} x {ln} ft",
                            "spec": {"t_in": t, "w_in": w, "length_ft": ln, "density_lb_ft3": sv["density_lb_ft3"]}})
            if framing and nom in ("2x4", "2x6"):
                for pc in lum["precut_studs_in"]:
                    out.append({"sku": f"LUM-{sp}-{nom}-PC{pc}", "category": "lumber", "name": f"{sp} {nom} precut stud {pc} in",
                                "spec": {"t_in": t, "w_in": w, "length_ft": pc / 12, "density_lb_ft3": sv["density_lb_ft3"]}})
    for k, v in c["sheet_goods"].items():
        out.append({"sku": f"SHT-{k}", "category": "sheet_goods", "name": k.replace("_", " "), "spec": v})
    return out


def _sup_fasteners():
    f = standards.commodity()["fasteners"]
    return [{"sku": f"FST-{kind.upper()[:-1]}-{k}", "category": kind, "name": k, "spec": v}
            for kind in ("nails", "screws", "bolts") for k, v in f[kind].items()]


def _sup_plumbing():
    p, out = standards.commodity()["pipe"], []
    for kind, sizes in p.items():
        if kind.startswith("_") or kind == "fittings":
            continue
        for nom, od in sizes.items():
            out.append({"sku": f"PIP-{kind}-{nom}", "category": "pipe", "name": f"{kind} {nom} in", "spec": {"od_in": od}})
            for fit in p["fittings"]:
                out.append({"sku": f"FIT-{kind}-{nom}-{fit}", "category": "fittings", "name": f"{kind} {nom} in {fit}", "spec": {"od_in": od}})
    return out


def _sup_electrical():
    e, out = standards.commodity()["electrical"], []
    out += [{"sku": f"ELE-BOX-{k}", "category": "boxes", "name": k, "spec": {"size_in": v}} for k, v in e["boxes"].items()]
    out += [{"sku": f"ELE-DEV-{k}", "category": "devices", "name": k, "spec": {}} for k in e["devices"]]
    out += [{"sku": f"ELE-PLT-{k}", "category": "plates", "name": k, "spec": {"size_in": v}} for k, v in e["plates_in"].items()]
    out += [{"sku": f"ELE-CBL-{k}", "category": "cable", "name": k, "spec": {}} for k in e["cable"]]
    return out


def _sup_auto():
    i, out = standards.vehicle()["interfaces"], []
    for key, cat, pre in (("battery_groups_mm", "batteries", "AUT-BAT"), ("sealed_beam_headlamps_in", "sealed_beams", "AUT-LAMP"),
                          ("hitch_balls_in", "hitch_balls", "AUT-BALL")):
        vals = i.get(key, {})
        items = vals.items() if isinstance(vals, dict) else [(str(v), v) for v in vals]
        out += [{"sku": f"{pre}-{str(k).replace(' ', '_').replace('/', '-')}", "category": cat, "name": f"{cat} {k}", "spec": v}
                for k, v in items if not str(k).startswith("_")]
    out += [{"sku": f"AUT-TIRE-{c}", "category": "tires", "name": f"tyre {c}", "spec": standards.tire(c)}
            for c in i.get("tire_size_codes", {}).get("examples", [])]
    return out


def stores() -> list[dict]:
    return [load(p) for p in sorted(STORE_DIR.glob("*.json"))]


def store_needs(st: dict) -> list[dict]:
    """Every shelf need of a retail store (RT1), tagged with how it is filled."""
    out, retail = [], retail_catalog.skus()
    for dept, d in st["departments"].items():
        out += [{"dept": dept, "via": "hub", "id": pat} for pat in d.get("hub", [])]
        out += [{"dept": dept, "via": "product", "id": aid, "product": aid} for aid in d.get("products", [])]
        for t in d.get("retail_types", []):
            out += [{"dept": dept, "via": "retail", "id": r["sku"], "product": r["product"], "factory": r["factory"]}
                    for r in retail if r["type"] == t]
        out += [{"dept": dept, "via": "line", "id": ln} for ln in d.get("lines", [])]
    return out


def _sup_store(sid: str):
    """A retail store is a supplier too: every SKU it stocks is hub supply for other builds once its product is ready."""
    st = load(STORE_DIR / f"{sid}.json")
    want = {n["id"] for n in store_needs(st) if n["via"] == "retail"}
    return [{"sku": r["sku"], "kind": "retail", "category": r["type"], "department": r["department"], "name": r["name"],
             "make": r["make"], "model": r["model"], "tier": r["tier"], "product": r["product"], "factory": r["factory"],
             "spec": r["spec"]} for r in retail_catalog.skus() if r["sku"] in want]


SUPPLIER_GENERATORS = {"raw_materials": _sup_raw, "steel_service_center": _sup_steel, "lumber_yard": _sup_lumber,
                       "fastener_distributor": _sup_fasteners, "plumbing_supply": _sup_plumbing,
                       "electrical_supply": _sup_electrical, "auto_parts_distributor": _sup_auto}


# --------------------------------------------------------------------------- the supply hub
def product_status(aid: str, entry: dict) -> dict:
    built = ROOT / "assets/built" / aid
    rep = load(built / "qa_report.json", {}) or {}
    glb = ROOT / entry.get("output_glb", f"public/models/phase12_vehicles/{aid}.glb")
    sheet = load(built / f"{aid}.product.json")
    reason = entry.get("last_qa_reason")
    if reason not in (None, "approved"):          # the last build attempt did not pass (promoted GLB may be older)
        status = "failed"
    elif entry.get("status") == "needs_review":  # QA approved but the topology/material gate rejected it (verts, mats)
        status, reason = "failed", f"topology gate ({(entry.get('last_stats') or {}).get('vertices')} verts)"
    elif rep.get("approved") and glb.is_file():
        status = "ready"
    elif glb.is_file():
        status = "unverified"
    else:
        status = "unbuilt"
    return {"status": status, "qa_reason": reason, "glb": str(glb.relative_to(ROOT)).replace("\\", "/"),
            "built_utc": rep.get("timestamp_utc"), "mass_lb": (sheet or {}).get("mass_lb"), "bom": (sheet or {}).get("bom", [])}


def demand() -> dict:
    """Who needs what: assemblies (vehicles), houses, and product bills of materials."""
    need: dict[str, set] = {}
    for p in sorted((ROOT / "assets/assembly").glob("*.json")):
        spec = load(p)
        for s in spec.get("steps", []):
            need.setdefault(s["part"], set()).add(f"vehicle:{spec['name']}")
        need.setdefault(spec["root"], set()).add(f"vehicle:{spec['name']}")
    for p in sorted(HOUSE_DIR.glob("*.json")):
        h = load(p)
        for w in h.get("walls", []):
            need.setdefault(w["product"], set()).add(f"house:{h['id']}")
    for st in stores():                                   # retail supplier planograms (RT1)
        for n in store_needs(st):
            if n.get("product"):
                need.setdefault(n["product"], set()).add(f"store:{st['id']}")
    return need


def _common(a: str, b: str) -> str:
    """Shared id prefix, cut back to the last '_' (factory family prefix)."""
    i = 0
    while i < min(len(a), len(b)) and a[i] == b[i]:
        i += 1
    return a[:i][: a[:i].rfind("_") + 1]


def build_hub() -> dict:
    sup = load(SUPPLIERS)
    items: dict[str, dict] = {}
    for sid, sv in sup["suppliers"].items():
        gen = (lambda sid=sid: _sup_store(sid)) if sv.get("kind") == "retail_store" else SUPPLIER_GENERATORS[sid]
        for it in gen():
            items[it["sku"]] = {"kind": "supplied", "source": sid, **{k: v for k, v in it.items() if k != "sku"}}
    reg = load(factory.REGISTRY, {"factories": {}})
    need = demand()
    for e in load(MANIFEST)["assets"]:
        aid = e["asset_id"]
        items[aid] = {"kind": "product", "source": factory.factory_of(aid, reg), **product_status(aid, e)}
    for aid, who in need.items():
        if aid not in items:
            items[aid] = {"kind": "product", "source": factory.factory_of(aid, reg), "status": "missing"}
        items[aid]["consumers"] = sorted(who)
    retail_prefix: dict[str, str] = {}
    for it in items.values():                       # retail families without a factory yet: one prefix per factory
        if it["kind"] == "retail":
            p = retail_prefix.get(it["factory"])
            retail_prefix[it["factory"]] = it["product"] if p is None else _common(p, it["product"])
    for it in items.values():
        if it["kind"] == "retail":
            prod = items.get(it["product"], {})
            it["status"] = prod.get("status", "missing")
            if prod.get("source") == "unassigned":
                prod["planned_factory"] = it["factory"]
                prod["planned_prefix"] = retail_prefix[it["factory"]]
    for st in stores():
        for n in store_needs(st):
            if n["via"] == "hub":
                for k, it in items.items():
                    if it["kind"] == "supplied" and fnmatch.fnmatchcase(k, n["id"]):
                        it.setdefault("consumers", [])
                        if f"store:{st['id']}" not in it["consumers"]:
                            it["consumers"].append(f"store:{st['id']}")
    for aid, it in list(items.items()):
        for line in it.get("bom", []) or []:
            if line["sku"] in items:
                items[line["sku"]].setdefault("consumers", [])
                if aid not in items[line["sku"]]["consumers"]:
                    items[line["sku"]]["consumers"].append(aid)
    summary: dict[str, dict] = {}
    for it in items.values():
        s = summary.setdefault(it["kind"], {})
        key = it.get("status", it.get("category", "item"))
        s[key] = s.get(key, 0) + 1
    hub = {"_doc": "Generated by `python scripts/plant.py hub` - the plant's single storage facility. Do not hand-edit: "
                   "suppliers (assets/plant/suppliers.json) and factories fill it; workers read it.",
           "generated_utc": now(), "summary": summary, "items": dict(sorted(items.items()))}
    save(HUB, hub)
    return hub


def cmd_hub(_a) -> int:
    hub = build_hub()
    print(f"supply hub -> {HUB.relative_to(ROOT)}  ({len(hub['items'])} items)")
    for kind, s in hub["summary"].items():
        print(f"  {kind:9s} " + ", ".join(f"{k} {v}" for k, v in sorted(s.items())))
    return 0


# --------------------------------------------------------------------------- queues
def queues() -> dict:
    return load(QUEUES) or {"_doc": "Durable plant queues (Q1-Q4). failed: auto-filled by `plant.py workers`. fixed: an agent "
                                    "fixed the cause in a factory/standard and moved it here (`plant.py queue fixed`). The next "
                                    "`plant.py workers --run` rebuilds fixed items: pass -> history, fail -> failed (attempts + 1).",
                            "failed": {}, "fixed": {}, "history": []}


def _hist(q, aid, event, **kw):
    q["history"].append({"id": aid, "event": event, "utc": now(), **kw})
    q["history"] = q["history"][-300:]


def failures(hub: dict) -> dict[str, dict]:
    out = {}
    for aid, it in hub["items"].items():
        if it["kind"] == "product" and it.get("status") == "failed":
            out[aid] = {"source": "build", "detail": f"QA {it.get('qa_reason')}", "factory": it["source"]}
    for f in (load(FINDINGS, {}) or {}).get("findings", []):
        if f["severity"] == "fail" and f["audit"] != "geometry":     # geometry fails already arrive via the build status
            out.setdefault(f["asset"], {"source": f["audit"], "detail": f"{f['rule']}: {f['detail'][:160]}", "factory": f["factory"]})
    return out


def ingest(q: dict, hub: dict) -> list[str]:
    added = []
    for aid, info in failures(hub).items():
        if aid in q["fixed"]:
            continue
        cur = q["failed"].get(aid)
        if cur is None:
            q["failed"][aid] = {**info, "first_seen_utc": now(), "last_seen_utc": now(), "attempts": 0}
            added.append(aid)
            _hist(q, aid, "failed", detail=info["detail"])
        else:
            cur.update(info, last_seen_utc=now())
    return added


def reconcile(q: dict, hub: dict) -> tuple[list[str], list[str]]:
    """After a build/line run: fixed items that no longer fail leave the queue; failures go back to failed."""
    fails = failures(hub)
    passed, back = [], []
    for aid, it in list(q["fixed"].items()):
        rebuilt = (hub["items"].get(aid, {}).get("built_utc") or "") > it["fixed_utc"] or it.get("rebuilt")
        if not rebuilt:
            continue
        del q["fixed"][aid]
        if aid in fails:
            q["failed"][aid] = {**fails[aid], "first_seen_utc": it.get("first_seen_utc", now()), "last_seen_utc": now(),
                                "attempts": it.get("attempts", 0) + 1, "last_fix": {k: it[k] for k in ("where", "note")}}
            back.append(aid)
            _hist(q, aid, "fix_failed", attempts=it.get("attempts", 0) + 1, detail=fails[aid]["detail"])
        else:
            passed.append(aid)
            _hist(q, aid, "passed", where=it["where"], note=it["note"], attempts=it.get("attempts", 0) + 1)
    return passed, back


def cmd_queue(a) -> int:
    q = queues()
    if a.action in (None, "show"):
        print(f"FAILED ({len(q['failed'])})  - fix the cause in its factory, then: plant.py queue fixed <id> --where <file> --note ...")
        for aid, it in sorted(q["failed"].items(), key=lambda kv: (-kv[1]["attempts"], kv[0])):
            print(f"  {aid:34s} {it['factory']:13s} {it['source']:10s} x{it['attempts']}  {it['detail'][:90]}")
        print(f"FIXED ({len(q['fixed'])})  - rebuilt by the next `plant.py workers --run`")
        for aid, it in sorted(q["fixed"].items()):
            print(f"  {aid:34s} {it['where'][:44]:44s} {it['note'][:60]}")
        return 0
    if a.action == "fixed":
        if not a.where or not a.note:
            print("queue fixed needs --where <file you changed> and --note"); return 1
        where = a.where.replace("\\", "/")
        p = ROOT / where
        if not p.is_file() or not where.startswith(FIX_ROOTS) or where.startswith("public/") or where.startswith("assets/built/"):
            print(f"--where {where}: must be an existing factory/standard/spec file under {', '.join(FIX_ROOTS)} (G1/P2: "
                  f"fix the factory, never the product)"); return 1
        rc = 0
        for aid in a.ids:
            it = q["failed"].pop(aid, None)
            if it is None:
                print(f"{aid} is not in the failed queue"); rc = 1; continue
            ent = next((e for e in load(MANIFEST)["assets"] if e["asset_id"] == aid), {})
            built = ent.get("last_checked_utc") if ent.get("status") != "verified" else None   # a passing rebuild proves the fix
            seen = datetime.fromisoformat(built or it["last_seen_utc"]).timestamp()   # when the failing BUILD ran
            if built and p.stat().st_mtime < seen - 5:
                print(f"warning: {where} was not modified after {aid} last failed - is this the real fix?")
            q["fixed"][aid] = {**it, "where": where, "note": a.note, "fixed_utc": now()}
            _hist(q, aid, "fixed", where=where, note=a.note)
            print(f"{aid}: failed -> fixed ({where})")
        save(QUEUES, q)
        return rc
    if a.action == "drop":
        for aid in a.ids:
            it = q["failed"].pop(aid, None) or q["fixed"].pop(aid, None)
            if it:
                _hist(q, aid, "dropped", note=a.note or "")
                print(f"{aid}: dropped ({a.note})")
        save(QUEUES, q)
        return 0
    return 1


# --------------------------------------------------------------------------- workers
def work_orders(hub: dict, q: dict) -> list[dict]:
    orders = []
    rank = lambda fac: BUILD_RANK.index(fac) if fac in BUILD_RANK else len(BUILD_RANK)  # noqa: E731  (P4)
    for aid, it in sorted(q["fixed"].items(), key=lambda kv: rank(kv[1]["factory"])):
        orders.append({"type": "rebuild_fixed", "id": aid, "factory": it["factory"], "do": f"p12 build {aid}"})
    for aid, it in q["failed"].items():
        orders.append({"type": "fix", "id": aid, "factory": it["factory"], "attempts": it["attempts"],
                       "do": f"fix in factory {it['factory']} -> plant.py queue fixed {aid} --where <file> --note ..."})
    for aid, it in hub["items"].items():
        if it["kind"] != "product":
            continue
        if it.get("status") in ("unbuilt", "missing", "unverified") and it.get("consumers") and aid not in q["failed"]:
            if it["source"] == "unassigned" and it.get("planned_factory"):
                fac = it["planned_factory"]
                if not any(o["type"] == "new_factory" and o["id"] == fac for o in orders):
                    orders.append({"type": "new_factory", "id": fac, "products": [], "do":
                                   f"p12 factory new {fac} --prefix {it['planned_prefix']} (retail family, RT4)"})
                next(o for o in orders if o["type"] == "new_factory" and o["id"] == fac)["products"].append(aid)
            elif it["source"] == "unassigned":
                orders.append({"type": "new_factory", "id": aid, "do": f"p12 factory new <id> --prefix {aid.rsplit('_', 1)[0]}_"})
            elif it.get("status") == "missing":
                orders.append({"type": "add_product", "id": aid, "factory": it["source"], "do": "add manifest + TS entry, then p12 build"})
            else:
                orders.append({"type": "build", "id": aid, "factory": it["source"], "do": f"p12 build {aid}"})
        for line in it.get("bom", []) or []:
            if line["sku"] not in hub["items"]:
                orders.append({"type": "add_sku", "id": line["sku"], "for": aid, "do": "add the size to a commodity standard (supplier catalog)"})
    sec = load(SECTORS)
    for sname, s in sec["sectors"].items():
        for lname, ln in s["lines"].items():
            if not ln.get("plant_wired"):
                n = sum(len(list((ROOT / x).glob("*.py"))) if (ROOT / x).is_dir() else 1 for x in ln.get("legacy", []))
                orders.append({"type": "onboard", "id": f"{sname}.{lname}", "legacy_scripts": n,
                               "factories": ln.get("planned_factories", []),
                               "do": "standards -> factory (p12 factory new) -> manifest -> build -> check (FACTORY_RULES.md section 5)"})
    order_rank = {"rebuild_fixed": 0, "fix": 1, "build": 2, "add_product": 3, "add_sku": 4, "new_factory": 5, "onboard": 6}
    orders.sort(key=lambda o: (order_rank[o["type"]], -o.get("legacy_scripts", 0), rank(o.get("factory", ""))))
    return orders


def run_fixed(q: dict) -> int:
    ids = [aid for aid in q["fixed"] if any(e["asset_id"] == aid for e in load(MANIFEST)["assets"])]
    rc = 0
    if ids:
        print(f"workers: rebuilding {len(ids)} fixed item(s): {' '.join(ids)}")
        rc |= subprocess.run([sys.executable, "scripts/p12.py", "build", *ids], cwd=ROOT).returncode
    for aid in q["fixed"]:
        q["fixed"][aid]["rebuilt"] = True
    print("workers: rerunning the plant line to refresh assembly / test-line findings")
    subprocess.run([sys.executable, "scripts/p12.py", "line"], cwd=ROOT, stdout=subprocess.DEVNULL)
    return rc


def cmd_workers(a) -> int:
    q = queues()
    if a.run and q["fixed"]:
        run_fixed(q)
        hub = build_hub()
        passed, back = reconcile(q, hub)
        print(f"workers: {len(passed)} passed {passed}, {len(back)} back to failed {back}")
    hub = build_hub()
    added = ingest(q, hub)
    save(QUEUES, q)
    orders = work_orders(hub, q)
    save(ORDERS, {"generated_utc": now(), "orders": orders})
    by: dict[str, int] = {}
    for o in orders:
        by[o["type"]] = by.get(o["type"], 0) + 1
    print(f"workers: hub {len(hub['items'])} items; queues failed {len(q['failed'])} (new {len(added)}), fixed {len(q['fixed'])}")
    print("work orders: " + (", ".join(f"{k} {v}" for k, v in by.items()) or "none") + f"  -> {ORDERS.relative_to(ROOT)}")
    for o in orders[: a.limit]:
        print(f"  [{o['type']:13s}] {o['id']:36s} {o['do'][:90]}")
    return 0


# --------------------------------------------------------------------------- sectors + house takeoff
def cmd_sectors(_a) -> int:
    hub = load(HUB) or build_hub()
    reg = load(factory.REGISTRY, {"factories": {}})
    sec = load(SECTORS)
    for sname, s in sec["sectors"].items():
        print(f"== {sname}")
        for lname, ln in s["lines"].items():
            if ln.get("plant_wired"):
                facs = ln["factories"]
                prods = [k for k, v in hub["items"].items() if v["kind"] == "product" and v["source"] in facs]
                ready = sum(1 for k in prods if hub["items"][k].get("status") == "ready")
                missing = [f for f in facs if f not in reg["factories"]]
                print(f"   {lname:28s} PLANT   {len(facs):2d} factories, products {ready}/{len(prods)} ready"
                      + (f", factories to create: {missing}" if missing else ""))
            else:
                print(f"   {lname:28s} legacy  -> onboard: {', '.join(ln.get('planned_factories', []))}")
    return 0


def takeoff(house_id: str) -> dict:
    h = load(HOUSE_DIR / f"{house_id}.json")
    hub = load(HUB) or build_hub()
    total: dict[str, float] = {}
    missing = []
    for w in h["walls"]:
        it = hub["items"].get(w["product"], {})
        if not it.get("bom"):
            missing.append(w["product"])
        for line in it.get("bom", []) or []:
            total[line["sku"]] = total.get(line["sku"], 0) + line["qty"] * w.get("count", 1)
    return {"house": house_id, "bom": dict(sorted(total.items())), "products_without_bom": sorted(set(missing))}


def cmd_takeoff(a) -> int:
    t = takeoff(a.house)
    print(f"takeoff {a.house}: {len(t['bom'])} SKUs")
    for sku, qty in t["bom"].items():
        print(f"  {qty:8.1f}  {sku}")
    if t["products_without_bom"]:
        print(f"  (no product sheet yet: {', '.join(t['products_without_bom'])} - build them first)")
    return 0


# --------------------------------------------------------------------------- retail supplier (store)
FILL = {"ready": "stocked", "failed": "failed", "unbuilt": "pending", "unverified": "pending", "missing": "unfilled"}


def store_report(sid: str) -> dict:
    """Resolve every shelf need: hub SKU (stocked/unfilled), factory product status, retail factory status, legacy line."""
    st = load(STORE_DIR / f"{sid}.json")
    hub = build_hub()
    reg = load(factory.REGISTRY, {"factories": {}})
    sec = load(SECTORS)
    depts: dict[str, dict] = {}
    for n in store_needs(st):
        d = depts.setdefault(n["dept"], {"needs": 0, "stocked": 0, "pending": 0, "failed": 0, "unfilled": 0, "onboard": 0,
                                         "from_hub": 0, "from_factories": {}, "open": set()})
        if n["via"] == "hub":
            hits = [k for k, it in hub["items"].items() if it["kind"] == "supplied" and fnmatch.fnmatchcase(k, n["id"])]
            d["needs"] += max(len(hits), 1)
            if hits:
                d["stocked"] += len(hits)
                d["from_hub"] += len(hits)
            else:
                d["unfilled"] += 1
                d["open"].add(f"add_sku {n['id']}")
            continue
        if n["via"] == "line":
            s_, l_ = n["id"].split(".")
            wired = sec["sectors"][s_]["lines"][l_].get("plant_wired")
            d["needs"] += 1
            d["stocked" if wired else "onboard"] += 1
            if not wired:
                d["open"].add(f"onboard {n['id']}")
            continue
        it = hub["items"].get(n["product"], {"status": "missing", "source": "unassigned"})
        fill = FILL.get(it.get("status"), "pending")
        if it.get("source") == "unassigned":
            fac = n.get("factory", "?")
            fill = "unfilled"
            d["open"].add(f"new_factory {fac}" if fac not in reg["factories"] else f"add_product {n['product']}")
        elif fill in ("pending", "failed", "unfilled"):
            d["open"].add(f"{'fix' if fill == 'failed' else 'build'} {n['product']}")
        d["needs"] += 1
        d[fill] += 1
        if fill == "stocked":
            src = it.get("source", "?")
            d["from_factories"][src] = d["from_factories"].get(src, 0) + 1
    for d in depts.values():
        d["open"] = sorted(d["open"])
    tot = {k: sum(d[k] for d in depts.values()) for k in ("needs", "stocked", "pending", "failed", "unfilled", "onboard")}
    rep = {"store": sid, "name": st["name"], "generated_utc": now(), "totals": tot, "departments": depts}
    save(ROOT / f".work/plant/store_{sid}.json", rep)
    return rep


def cmd_store(a) -> int:
    ids = [a.store] if a.store else [s["id"] for s in stores()]
    for sid in ids:
        r = store_report(sid)
        t = r["totals"]
        print(f"== {r['name']} ({sid}): {t['needs']} shelf needs - stocked {t['stocked']}, pending {t['pending']}, "
              f"failed {t['failed']}, unfilled {t['unfilled']}, onboard {t['onboard']}")
        for dname, d in r["departments"].items():
            src = ", ".join([f"hub {d['from_hub']}"] * bool(d["from_hub"]) + [f"{k} {v}" for k, v in sorted(d["from_factories"].items())])
            print(f"   {dname:16s} {d['stocked']:4d}/{d['needs']:<4d} stocked" + (f"  from {src}" if src else "")
                  + (f"  | open: {'; '.join(d['open'][:4])}{' ...' if len(d['open']) > 4 else ''}" if d["open"] else ""))
        print(f"   report -> .work/plant/store_{sid}.json   (workers turn every open item into a work order)")
    return 0


# --------------------------------------------------------------------------- onboarding legacy lines (X2)
TS_DIR = ROOT / "src/data/assets"
RUNS = ROOT / ".work/plant/runs"
HOLD_LINES = {"commercial.characters": "avatar GLB carries shape keys tuned by the avatar self-check loop (avatar:snap); "
                                        "the plant audits it but a long run never rebuilds it"}


def ts_catalog() -> dict[str, str]:
    """Every game asset id -> model URL from the TS catalogs (object literals, registries, mk*('id', ...) helpers)."""
    out: dict[str, str] = {}
    for ts in sorted(TS_DIR.glob("*.ts")):
        src = ts.read_text(encoding="utf-8")
        for aid, url in re.findall(r"id:\s*['\"]([a-z0-9_]+)['\"][\s\S]{0,400}?modelUrl:\s*['\"]([^'\"]+)['\"]", src):
            out.setdefault(aid, url)
        dirs = set(re.findall(r"modelUrl:\s*`/models/([a-z0-9_]+)/\$\{id\}\.glb`", src))
        if len(dirs) == 1:
            d = dirs.pop()
            for aid in re.findall(r"\bmk\w*\(\s*'([a-z0-9_]+)'", src):
                out.setdefault(aid, f"/models/{d}/{aid}.glb")
    return out


def legacy_scripts(paths: list[str]) -> list[Path]:
    out = []
    for p in paths:
        q = ROOT / p
        out += sorted(q.glob("*.py")) if q.is_dir() else ([q] if q.is_file() else [])
    return out


def script_assets(script: Path, cat: dict[str, str]) -> dict[str, str]:
    """Asset ids a legacy builder exports -> output_glb: ids the catalogs know and the script names (quoted id or
    'id.glb'), plus literal export_glb("id.glb", "dir") calls the catalogs do not list."""
    text = script.read_text(encoding="utf-8", errors="ignore")
    found = {aid: f"public{url}" for aid, url in cat.items() if re.search(rf"[\"']{re.escape(aid)}(\.glb)?[\"']", text)}
    for aid, d in re.findall(r"export_glb\(\s*[\"']([a-z0-9_]+)\.glb[\"']\s*,\s*[\"']([a-z0-9_]+)[\"']", text):
        found.setdefault(aid, f"public/models/{d}/{aid}.glb")
    return found


def onboard_line(key: str, dry: bool = False) -> dict:
    sec = load(SECTORS)
    s_, l_ = key.split(".")
    ln = sec["sectors"][s_]["lines"][l_]
    if ln.get("plant_wired"):
        return {"line": key, "status": "already plant-wired", "assets": 0}
    man = load(MANIFEST)
    have = {a["asset_id"] for a in man["assets"]}
    cat = ts_catalog()
    reg = load(factory.REGISTRY, {"factories": {}})
    fid = ln.get("factory_id") or l_
    added, ambiguous, scripts = [], [], []
    owner: dict[str, str] = {}
    for sc in legacy_scripts(ln.get("legacy", [])):
        for aid, out in script_assets(sc, cat).items():
            if aid in have:
                continue                                   # already owned by a plant factory (or an earlier line)
            rel = str(sc.relative_to(ROOT)).replace("\\", "/")
            if aid in owner and owner[aid] != rel:
                ambiguous.append(aid)
                continue
            owner[aid] = rel
    for aid, rel in sorted(owner.items()):
        if aid in ambiguous:
            continue
        added.append(aid)
        if rel not in scripts:
            scripts.append(rel)
        man["assets"].append({"asset_id": aid, "script": rel, "output_glb": script_assets(ROOT / rel, cat)[aid],
                              "status": "pending", "material": "VehicleStandard"})
    rep_ = {"line": key, "factory": fid, "assets": len(added), "scripts": len(scripts), "ambiguous": sorted(set(ambiguous))}
    if dry or not added:
        return rep_
    save(MANIFEST, man)
    reg["factories"][fid] = {"prefixes": sorted(added), "exact": True, "builders": scripts, "products": [],
                             "consumes": {"standards": [], "stock": []}, "audits": factory.DEFAULT_AUDITS,
                             "notes": f"onboarded legacy line {key} ({now()[:10]}): hand-built geometry wired to the plant "
                                      f"(single-asset export, gates, queues); SSOT conversion is the next kaizen step"}
    if key in HOLD_LINES:
        reg["factories"][fid]["hold"] = HOLD_LINES[key]
    save(factory.REGISTRY, reg)
    ln.update({"plant_wired": True, "factories": [fid], "products_from": "assets/catalog_manifest_phase12.json",
               "onboarded": f"{now()[:10]}: {len(added)} assets from {len(scripts)} legacy scripts (ids + URLs kept)"})
    save(SECTORS, sec)
    return rep_


def cmd_onboard(a) -> int:
    sec = load(SECTORS)
    keys = [f"{s}.{l}" for s, v in sec["sectors"].items() for l, ln in v["lines"].items() if not ln.get("plant_wired")]
    if a.line:
        keys = [a.line]
    elif not a.all:
        print("unwired lines: " + ", ".join(keys) + "\n  p12 onboard <sector.line> | --all [--dry]")
        return 0
    # specific file lists before whole folders, so a line that names single scripts owns them
    keys.sort(key=lambda k: -sum(p.endswith(".py") for p in sec["sectors"][k.split(".")[0]]["lines"][k.split(".")[1]].get("legacy", [])))
    for k in keys:
        r = onboard_line(k, dry=a.dry)
        print(f"  {k:36s} {r.get('status') or ('would add' if a.dry else 'added')} {r['assets']} assets"
              + (f" from {r['scripts']} scripts -> factory {r['factory']}" if r.get("scripts") else "")
              + (f"  AMBIGUOUS {r['ambiguous']}" if r.get("ambiguous") else "")
              + ("  [HOLD: never rebuilt by `run`]" if k in HOLD_LINES else ""))
    if not a.dry:
        subprocess.run([sys.executable, "scripts/factory.py", "init"], cwd=ROOT)
    return 0


# --------------------------------------------------------------------------- the long unattended run
def cmd_run(a) -> int:
    t0 = time.time()
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    RUNS.mkdir(parents=True, exist_ok=True)
    (ROOT / "logs").mkdir(exist_ok=True)
    log = ROOT / "logs" / f"run_{stamp}.log"
    subprocess.run([sys.executable, "scripts/factory.py", "init"], cwd=ROOT, stdout=subprocess.DEVNULL)
    reg = load(factory.REGISTRY, {"factories": {}})
    held = {e["asset_id"] for e in load(MANIFEST)["assets"] if reg["factories"].get(factory.factory_of(e["asset_id"], reg), {}).get("hold")}
    ids = [e["asset_id"] for e in load(MANIFEST)["assets"] if e["asset_id"] not in held]
    cmd = [sys.executable, "-u", "scripts/run_catalog_batch.py", "--manifest", str(MANIFEST.relative_to(ROOT)),
           "--vision", "on" if a.vision else "off", "--only", *ids] + (["--force"] if a.all else [])
    if held:
        print(f"  held (own pipeline, not rebuilt): {', '.join(sorted(held))}")
    print(f"plant run {stamp}: building {'EVERY product (forced)' if a.all else 'changed / unverified products'}; log {log.relative_to(ROOT)}")
    with log.open("w", encoding="utf-8") as fh:
        proc = subprocess.Popen(cmd, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        n = 0
        for line in proc.stdout:  # type: ignore[union-attr]
            fh.write(line)
            if line.startswith(("[PASS]", "[FAIL]")):
                n += 1
                print(f"  {n:4d} {line.rstrip()[:110]}", flush=True)
        build_rc = proc.wait()
    fh_line = subprocess.run([sys.executable, "scripts/p12.py", "line"], cwd=ROOT, capture_output=True, text=True)
    q = queues()
    hub = build_hub()
    passed, back = reconcile(q, hub)       # fixed items this run rebuilt: pass -> history, fail -> failed (attempts + 1)
    added = ingest(q, hub)
    save(QUEUES, q)
    orders = work_orders(hub, q)
    save(ORDERS, {"generated_utc": now(), "orders": orders})
    reg = load(factory.REGISTRY, {"factories": {}})
    by_fac: dict[str, dict] = {}
    for e in load(MANIFEST)["assets"]:
        fid = factory.factory_of(e["asset_id"], reg)
        f = by_fac.setdefault(fid, {"products": 0, "verified": 0, "failed": [], "hold": bool(reg["factories"].get(fid, {}).get("hold"))})
        f["products"] += 1
        if e.get("status") == "verified":
            f["verified"] += 1
        else:
            f["failed"].append(e["asset_id"])
    text = log.read_text(encoding="utf-8")
    report = {"run": stamp, "forced": a.all, "vision": a.vision, "minutes": round((time.time() - t0) / 60, 1), "build_rc": build_rc,
              "promoted": text.count("\n[PASS]") + text.startswith("[PASS]"), "failed": text.count("\n[FAIL]"),
              "line_rc": fh_line.returncode, "queue_failed": len(q["failed"]), "queue_new": added,
              "fixed_passed": passed, "fixed_back": back,
              "orders": {t: sum(1 for o in orders if o["type"] == t) for t in sorted({o["type"] for o in orders})},
              "factories": dict(sorted(by_fac.items())), "log": str(log.relative_to(ROOT))}
    save(RUNS / f"{stamp}.json", report)
    save(RUNS / "latest.json", report)
    print_report(report)
    return 0


def print_report(r: dict) -> None:
    print(f"== plant run {r['run']} ({r['minutes']} min, {'forced' if r['forced'] else 'incremental'}): "
          f"built {r['promoted']} passed, {r['failed']} failed; vehicle line rc={r['line_rc']}")
    print(f"   failed queue {r['queue_failed']} (new {len(r['queue_new'])}); fixed queue: {len(r.get('fixed_passed', []))} passed, "
          f"{len(r.get('fixed_back', []))} back to failed; orders {r['orders']}")
    for fid, f in r["factories"].items():
        flag = "  (hold: own pipeline)" if f.get("hold") else "" if not f["failed"] else f"  <- {len(f['failed'])} not verified: {', '.join(f['failed'][:4])}{' ...' if len(f['failed']) > 4 else ''}"
        print(f"   {fid:24s} {f['verified']:3d}/{f['products']:<3d}{flag}")
    print(f"   next: p12 queue  -> fix causes in factories -> p12 queue fixed <id> --where <file>  -> p12 workers --run")


# --------------------------------------------------------------------------- parallel lines (W5)
LINES = PLANT / "lines.json"
LINE_ROLES = [("L0", "build"), ("L1", "build"), ("L2", "qa"), ("L3", "improve")]


def staffed_factories() -> dict[str, dict]:
    """W5: a factory whose QA is approved (every product it owns verified, nothing in the failed queue) gets 3 more
    lines. All lines run the SAME factory script, standards and gates (never a copy) and share one findings bus,
    improvements file and queue set, so a fix found by any line reaches every line on its next job."""
    reg = load(ROOT / "assets/factory/factories.json")["factories"]
    man = load(MANIFEST)["assets"]
    q = queues()
    out = {}
    for name, f in reg.items():
        mine = [a for a in man if any(a["asset_id"].startswith(p) for p in f.get("prefixes", []))]
        if not mine or f.get("hold"):                      # held factories (e.g. characters) are audited, never rebuilt by lines
            continue
        verified = [a for a in mine if a.get("status") == "verified"]
        failing = [a["asset_id"] for a in mine if a["asset_id"] in q["failed"]]
        approved = len(verified) == len(mine) and not failing
        out[name] = {"approved": approved, "products": len(mine), "verified": len(verified),
                     "pending": [a["asset_id"] for a in mine if a.get("status") != "verified"],
                     "builders": f.get("builders", []),
                     "lines": [{"id": f"{name}/{lid}", "role": role} for lid, role in (LINE_ROLES if approved else LINE_ROLES[:1])]}
    return out


def cmd_lines(a) -> int:
    fac = staffed_factories()
    save(LINES, {"_doc": "Parallel factory lines (rule W5, generated by `p12 lines`). Approved factories run 4 lines on one "
                         "factory script: L0/L1 build (pending ids split between them), L2 qa (depth + vision audits), L3 improve "
                         "(findings -> kaizen -> improvement orders). Shared state: .work/findings.json, assets/factory/"
                         "improvements.json, assets/plant/queues.json, the manifest (lock + merge save).",
                 "generated_utc": now(), "factories": fac})
    staffed = [n for n, f in fac.items() if f["approved"]]
    print(f"{len(staffed)} of {len(fac)} factories QA-approved -> 4 lines each; the rest run 1 line until approved")
    for n in sorted(fac):
        f = fac[n]
        print(f"  {n:20s} {'4 lines' if f['approved'] else '1 line '}  {f['verified']}/{f['products']} verified"
              + (f"  pending {len(f['pending'])}" if f["pending"] else ""))
    if not a.run:
        return 0
    procs = []
    (ROOT / "logs").mkdir(exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    todo = [(n, f) for n, f in fac.items() if (a.factory is None or n == a.factory)]
    for n, f in todo:                                      # build lines: split pending ids across this factory's build lines
        builds = [ln for ln in f["lines"] if ln["role"] == "build"]
        for i, ln in enumerate(builds):
            ids = f["pending"][i::len(builds)]
            if ids and len(procs) < a.max_procs:
                log = ROOT / "logs" / f"line_{ln['id'].replace('/', '_')}_{stamp}.log"
                cmd = [sys.executable, "-u", "scripts/run_catalog_batch.py", "--manifest", str(MANIFEST.relative_to(ROOT)),
                       "--force", "--vision", "off", "--only", *ids]
                procs.append((ln["id"], subprocess.Popen(cmd, cwd=ROOT, stdout=log.open("w", encoding="utf-8"), stderr=subprocess.STDOUT)))
                print(f"  started {ln['id']} (build {len(ids)}) -> {log.name}")
    for n, f in todo:                                      # qa lines: depth + advisory vision on what the factory already made
        if f["approved"] and any(ln["role"] == "qa" for ln in f["lines"]):
            log = ROOT / "logs" / f"line_{n}_L2_{stamp}.log"
            procs.append((f"{n}/L2", subprocess.Popen([sys.executable, "scripts/depth_audit.py", "--factory", n] + (["--vision"] if a.vision else []),
                                                     cwd=ROOT, stdout=log.open("w", encoding="utf-8"), stderr=subprocess.STDOUT)))
    for lid, pr in procs:
        pr.wait()
        print(f"  {lid}: rc={pr.returncode}")
    # improve lines (one shared pass, so every factory reads the same findings): findings -> kaizen -> failed queue
    subprocess.run([sys.executable, "scripts/factory.py", "findings", "--limit", "0"], cwd=ROOT)
    subprocess.run([sys.executable, "scripts/factory.py", "kaizen"], cwd=ROOT)
    q = queues()
    added = ingest(q, build_hub())
    save(QUEUES, q)
    print(f"improve lines: findings + kaizen refreshed; {len(added)} new failed-queue items")
    return 0


def cmd_report(_a) -> int:
    r = load(RUNS / "latest.json")
    if not r:
        print("no plant run yet: python scripts/p12.py run")
        return 1
    print_report(r)
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("hub")
    w = sub.add_parser("workers"); w.add_argument("--run", action="store_true"); w.add_argument("--limit", type=int, default=25)
    qu = sub.add_parser("queue"); qu.add_argument("action", nargs="?", choices=["show", "fixed", "drop"])
    qu.add_argument("ids", nargs="*"); qu.add_argument("--where"); qu.add_argument("--note")
    sub.add_parser("sectors")
    t = sub.add_parser("takeoff"); t.add_argument("house")
    so = sub.add_parser("store"); so.add_argument("store", nargs="?")
    ob = sub.add_parser("onboard"); ob.add_argument("line", nargs="?"); ob.add_argument("--all", action="store_true"); ob.add_argument("--dry", action="store_true")
    ru = sub.add_parser("run"); ru.add_argument("--all", action="store_true"); ru.add_argument("--vision", action="store_true")
    sub.add_parser("report")
    li = sub.add_parser("lines"); li.add_argument("--run", action="store_true"); li.add_argument("--factory")
    li.add_argument("--max-procs", type=int, default=4); li.add_argument("--vision", action="store_true")
    a = ap.parse_args()
    return {"hub": cmd_hub, "workers": cmd_workers, "queue": cmd_queue, "sectors": cmd_sectors, "takeoff": cmd_takeoff, "store": cmd_store,
            "onboard": cmd_onboard, "run": cmd_run, "report": cmd_report, "lines": cmd_lines}[a.cmd](a)


if __name__ == "__main__":
    sys.exit(main())
