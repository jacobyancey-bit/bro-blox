#!/usr/bin/env python3
"""
vehicles.py — compose vehicles from shared part families and enforce the reuse rules.

    python scripts/vehicles.py check            rules R1-R5 for every assets/vehicles/*.json + family integrity
    python scripts/vehicles.py compose [id ...] write assets/assembly/<id>.json from the vehicle files
    python scripts/vehicles.py new <id> --from <existing_id>   start a new vehicle by reusing another's parts

A vehicle file only NAMES family members (assets/standards/part_families.json) and top hats; the composer turns it
into assembly steps using the chassis socket set, so a new vehicle on an existing platform needs no new mount data.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FAMILIES = ROOT / "assets/standards/part_families.json"
VEHICLE_DIR = ROOT / "assets/vehicles"
ASSEMBLY_DIR = ROOT / "assets/assembly"
MANIFEST = ROOT / "assets/catalog_manifest_phase12.json"
SYSTEMS = ["engine", "transmission", "ignition_system", "fuel_system", "exhaust_system", "wheel", "electrical"]
EV_SYSTEMS = ["ev_battery", "ev_drive_unit", "ev_charge_port", "wheel", "electrical"]
ICE_ONLY = ["engine", "transmission", "ignition_system", "fuel_system", "exhaust_system"]
FAMILY_PREFIXES = {  # parts with these prefixes must belong to a family (R1/R3) unless they are top hats/accessories
    "engine": ["mod_engine_inline", "mod_engine_ev", "mod_engine_v"],
    "transmission": ["mod_trans_"],
    "fuel_system": ["mod_fuel_tank_"],
    "wheel": ["mod_wheel_classic", "mod_wheel_mud", "mod_wheel_sport", "mod_wheel_steelie"],
    "chassis_platform": ["base_chassis_"],
    "ev_powertrain": ["mod_ev_"],
}


def load(p: Path) -> dict:
    return json.loads(p.read_text(encoding="utf-8"))


def fam() -> dict:
    return load(FAMILIES)


def member(f: dict, family: str, mid: str | None) -> dict | None:
    return f["families"].get(family, {}).get("members", {}).get(mid) if mid else None


def vehicle_files(ids=None) -> list[Path]:
    files = sorted(VEHICLE_DIR.glob("*.json"))
    return [p for p in files if not ids or p.stem in ids]


# --------------------------------------------------------------------------- compose
def compose(v: dict, f: dict) -> dict:
    plat = member(f, "chassis_platform", v["platform"])
    chassis = plat["assets"][0]
    socks = f["socket_sets"][plat["socket_set"]]
    pick = lambda fam_name: member(f, fam_name, v.get(fam_name))  # noqa: E731
    engine, trans, fuel, exhaust, wheel = (pick(k) for k in ("engine", "transmission", "fuel_system", "exhaust_system", "wheel"))
    hats = v.get("top_hats", {})
    if v.get("powertrain") == "ev":   # EV1: same chassis + top hats, EV powertrain on the platform's EV sockets
        pack, du = pick("ev_battery")["assets"][0], pick("ev_drive_unit")["assets"][0]
        steps = [{"part": pack, "attach_to": f"{chassis}.{socks['battery']}"}]
        for s_ in socks["drive_units"]:
            steps.append({"part": du, "as": "drive_unit_" + s_.split("_")[-1], "attach_to": f"{chassis}.{s_}", "touches": [chassis, pack]})
    else:
        eng_id = engine["assets"][0]
        steps = [
            {"part": eng_id, "attach_to": f"{chassis}.{socks['engine']}"},
            {"part": trans["assets"][0], "attach_to": f"{chassis}.{socks['transmission']}", "touches": [chassis, eng_id]},
        ]
    for s in socks["wheels"]:
        steps.append({"part": wheel["assets"][0], "as": "wheel_" + s.split("_")[-1], "attach_to": f"{chassis}.{s}"})
    if exhaust:
        ex_id = exhaust["assets"][0]
        steps.append({"part": ex_id, "attach_to": f"{chassis}.{socks['exhaust']}"})
        connector = exhaust.get("connector_by_chassis", {}).get(chassis)
        if connector:
            steps.append({"part": connector, "attach_to": f"{chassis}.{socks['exhaust']}", "touches": [eng_id, ex_id],
                          "_doc": "generated port-to-port: engine Socket_ExhaustOutlet -> exhaust Socket_ExhaustInlet"})
    if fuel:
        steps.append({"part": fuel["assets"][0], "attach_to": f"{chassis}.{socks['fuel_system']}"})
    if "cab" in hats:
        steps.append({"part": hats["cab"], "attach_to": f"{chassis}.{socks['cab']}"})
        if "interior" in hats:
            steps.append({"part": hats["interior"], "attach_to": f"{hats['cab']}.Socket_Interior"})
    if "front_body" in hats:
        steps.append({"part": hats["front_body"], "attach_to": f"{chassis}.{socks['front_body']}"})
        if "grille" in hats:
            steps.append({"part": hats["grille"], "attach_to": f"{hats['front_body']}.Socket_Grille"})
        if v.get("powertrain") == "ev":
            steps.append({"part": pick("ev_charge_port")["assets"][0], "attach_to": f"{hats['front_body']}.{socks['charge_port']}"})
    if "headlights" in hats:
        steps.append({"part": hats["headlights"], "attach_to": f"{chassis}.{socks['headlights']}",
                      "touches": [hats["front_body"]] if "front_body" in hats else [chassis]})
    if "rear_body" in hats:
        steps.append({"part": hats["rear_body"], "attach_to": f"{chassis}.{socks['rear_body']}"})
        if "taillights" in hats:
            steps.append({"part": hats["taillights"], "attach_to": f"{hats['rear_body']}.Socket_Taillights"})
    return {"name": v["id"], "root": chassis, "complete": bool(v.get("complete")),
            "_generated_by": f"scripts/vehicles.py compose from assets/vehicles/{v['id']}.json - edit that file, not this one",
            "steps": steps}


# --------------------------------------------------------------------------- rules
def check_vehicle(v: dict, f: dict) -> list[str]:
    errs: list[str] = []
    exc = v.get("exceptions", {})
    plat = member(f, "chassis_platform", v.get("platform"))
    if not plat:
        return [f"{v['id']}: R1 platform {v.get('platform')!r} is not a chassis_platform member"]
    picks = {}
    ev = v.get("powertrain") == "ev"
    if ev:   # EV2 + EV5: EV powertrain only, interfaces must match, members must fit this platform
        for k in ICE_ONLY:
            if v.get(k):
                errs.append(f"{v['id']}: EV2 an EV has no {k} (drop it)")
        evp = {k: member(f, k, v.get(k)) for k in ("ev_battery", "ev_drive_unit", "ev_charge_port")}
        for k, m in evp.items():
            if m is None:
                errs.append(f"{v['id']}: EV2 needs {k} from part_families ({v.get(k)!r} is not a member)")
        b, d, c = evp["ev_battery"], evp["ev_drive_unit"], evp["ev_charge_port"]
        if b and b["platform"] != v.get("platform"):
            errs.append(f"{v['id']}: EV3 battery {v['ev_battery']} is sized for {b['platform']}, not {v.get('platform')}")
        if d and v.get("platform") not in d.get("platforms", []):
            errs.append(f"{v['id']}: EV4 drive unit {v['ev_drive_unit']} does not fit {v.get('platform')}")
        if b and d and b["hv"] != d["hv"]:
            errs.append(f"{v['id']}: EV5 battery {b['hv']} != drive unit {d['hv']}")
        if c:
            sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
            import standards  # noqa: E402
            if c["charge"] not in standards.ev()["charge_ports"]:
                errs.append(f"{v['id']}: EV5 charge port {c['charge']} is not a listed standard")
    elif not v.get("engine"):
        errs.append(f"{v['id']}: no engine; set powertrain: ev for an electric vehicle")
    for sysname in SYSTEMS:
        mid = v.get(sysname)
        if mid is None:
            continue
        m = member(f, sysname, mid)
        if m is None and sysname not in exc:
            errs.append(f"{v['id']}: R1 {sysname}={mid!r} is not a {sysname} family member (reuse one, or add an exception with a reason)")
        picks[sysname] = m
    eng = picks.get("engine")
    if eng:
        if eng["engine_mount_pattern"] != plat["engine_mount_pattern"]:
            errs.append(f"{v['id']}: R2 engine mounts {eng['engine_mount_pattern']} != platform {plat['engine_mount_pattern']}")
        tr = picks.get("transmission")
        if tr and tr["bellhousing_pattern"] != eng["bellhousing_pattern"]:
            errs.append(f"{v['id']}: R2 transmission bellhousing {tr['bellhousing_pattern']} != engine {eng['bellhousing_pattern']}")
        for sysname, key in (("fuel_system", "fuel_feed"), ("ignition_system", "ignition")):
            m = picks.get(sysname)
            if eng.get(key) is None and m:
                errs.append(f"{v['id']}: R2 engine has no {key}; drop {sysname}")
            elif eng.get(key) and m and m.get(key) != eng[key]:
                errs.append(f"{v['id']}: R2 {sysname} {m.get(key)} != engine {key} {eng[key]}")
            elif eng.get(key) and not m:
                errs.append(f"{v['id']}: R2 engine needs a {sysname} ({eng[key]})")
        if eng.get("exhaust_outlet") and not picks.get("exhaust_system"):
            errs.append(f"{v['id']}: R2 engine has an exhaust outlet but no exhaust_system")
    w = picks.get("wheel")
    if w and w["bolt_pattern"] != plat["bolt_pattern"]:
        errs.append(f"{v['id']}: R2 wheel bolt pattern {w['bolt_pattern']} != hubs {plat['bolt_pattern']}")
    for slot, asset in v.get("top_hats", {}).items():
        if asset not in f["top_hats"].get(slot, []):
            errs.append(f"{v['id']}: top hat {slot}={asset!r} not listed in part_families.top_hats.{slot}")
    return errs


def check_families(f: dict) -> tuple[list[str], list[str]]:
    """Family integrity (errors) + unowned / duplicate parts (warnings, R1/R3)."""
    errs, warns = [], []
    ids = {a["asset_id"] for a in load(MANIFEST)["assets"]}
    owned = set()
    for fname, fd in f["families"].items():
        for mid, m in fd["members"].items():
            for a in m.get("assets", []):
                owned.add(a)
                if a not in ids:
                    errs.append(f"family {fname}.{mid}: asset {a} not in the manifest")
            for k in fd["interface"]:
                if k not in m:
                    errs.append(f"family {fname}.{mid}: missing interface key {k}")
        sig = {}
        for mid, m in fd["members"].items():  # R3: identical interface values inside a family = duplicate
            key = tuple(json.dumps(m.get(k)) for k in fd["interface"])
            if m.get("variant_of"):          # R5: declared parameter variant of another member's factory
                continue
            if key in sig:
                warns.append(f"R3 duplicate_part: {fname}.{mid} has the same interface as {fname}.{sig[key]} - make it a parameter (R5) or reuse")
            sig[key] = mid
    for slot, hats in f["top_hats"].items():
        if slot.startswith("_"):
            continue
        owned.update(hats)
        for h in hats:
            if h not in ids:
                errs.append(f"top hat {h} not in the manifest")
    for fname, prefixes in FAMILY_PREFIXES.items():
        for a in sorted(ids):
            if any(a.startswith(p) for p in prefixes) and a not in owned:
                warns.append(f"R1 unowned_part: {a} looks like a {fname} part but belongs to no family member")
    return errs, warns


# --------------------------------------------------------------------------- cli
def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("check")
    c = sub.add_parser("compose"); c.add_argument("ids", nargs="*"); c.add_argument("--check", action="store_true", help="fail if a composed file is out of date")
    n = sub.add_parser("new"); n.add_argument("id"); n.add_argument("--from", dest="src", required=True)
    a = ap.parse_args()
    f = fam()
    if a.cmd == "check":
        errs, warns = check_families(f)
        for p in vehicle_files():
            errs += check_vehicle(load(p), f)
        for w in warns:
            print("WARN ", w)
        for e in errs:
            print("ERROR", e)
        print(f"{len(vehicle_files())} vehicle(s), {len(errs)} error(s), {len(warns)} warning(s)")
        return 1 if errs else 0
    if a.cmd == "compose":
        rc = 0
        for p in vehicle_files(a.ids):
            v = load(p)
            errs = check_vehicle(v, f)
            if errs:
                print("\n".join("ERROR " + e for e in errs))
                rc = 1
                continue
            out = ASSEMBLY_DIR / f"{v['id']}.json"
            text = json.dumps(compose(v, f), indent=2) + "\n"
            if a.check:
                same = out.is_file() and out.read_text(encoding="utf-8") == text
                print(f"{'ok   ' if same else 'STALE'} {out.relative_to(ROOT)}")
                rc |= 0 if same else 1
            else:
                out.write_text(text, encoding="utf-8")
                print(f"composed {out.relative_to(ROOT)} ({len(json.loads(text)['steps'])} steps)")
        return rc
    if a.cmd == "new":
        src = load(VEHICLE_DIR / f"{a.src}.json")
        src.update(id=a.id, complete=False)
        dest = VEHICLE_DIR / f"{a.id}.json"
        if dest.exists():
            print(f"{dest} exists")
            return 1
        dest.write_text(json.dumps(src, indent=2) + "\n", encoding="utf-8")
        print(f"created {dest.relative_to(ROOT)} reusing every part of {a.src}; change top hats/members, then: p12 vehicle {a.id}")
        return 0
    return 2


if __name__ == "__main__":
    sys.exit(main())
