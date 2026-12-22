"""
Hearth & Beam - DEMO BLUEPRINT (approved checklist docs/DEMO_CHECKLIST.md).

Computes the 3 x 3 demo town hub from assets/demo/demo_town.json -> layoutSpec through scripts/town_layout.py (roads, turn pockets,
parcels, lots, sites, verges, sight triangles, utilities, validation) and the Starter Home from blender/scripts/_shared/house.py
(rooms, real sizes, every furniture / fixture / trim placement). Every placed thing carries a RULE and a WHY; every
number that a rule limits is checked, and the checklist says PASS / FAIL / REFINE with where to fix it. Each product
is looked up in the catalog and in the depth audit (D1-D5) so missing or failing assets show up here too.

    python scripts/demo_blueprint.py            # writes .work/demo/blueprint.json + .work/demo/blueprint.html
    python scripts/demo_blueprint.py --check    # exit 1 when any FAIL (REFINE does not fail)
"""

from __future__ import annotations

import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
import house as H  # noqa: E402

TOWN = json.loads((ROOT / "assets/demo/demo_town.json").read_text(encoding="utf-8"))
REASONS = json.loads((ROOT / "assets/demo/placement_reasons.json").read_text(encoding="utf-8"))
RULES = json.loads((ROOT / "assets/standards/placement_rules.json").read_text(encoding="utf-8"))
MANIFEST = {a["asset_id"]: a for a in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
try:
    DEPTH = json.loads((ROOT / ".work/depth/summary.json").read_text(encoding="utf-8"))["items"]
except Exception:
    DEPTH = {}
OUT = ROOT / ".work/demo"

CHECKS: list[dict] = []


def check(area: str, what: str, ok, measured, limit, fix: str = "", refine: bool = False) -> bool:
    st = "PASS" if ok else ("REFINE" if refine else "FAIL")
    CHECKS.append({"area": area, "what": what, "status": st, "measured": measured, "limit": limit, "fix": "" if ok else fix})
    return ok


def asset_state(pid: str | None) -> str:
    """built + depth result of one product: pass / fail D# / not carded / missing."""
    if not pid:
        return "n/a"
    if pid not in MANIFEST:
        return "missing"
    d = DEPTH.get(pid)
    if not d:
        return "built, no depth card"
    return "D1-D5 pass" if d["passed"] else f"fails {d.get('gate') or 'depth'}"


# --------------------------------------------------------------------------- town geometry (scripts/town_layout.py engine)
sys.path.insert(0, str(ROOT / "scripts"))
import town_layout  # noqa: E402

_PLANS: dict = {}


def plan_loader(pid: str, lot_w: float) -> dict:
    """Footprint + garage of a house plan for lot placement (house.py plans; old wall-slice plans centred)."""
    if pid in _PLANS:
        return _PLANS[pid]
    try:
        h = H.load(pid)
        fw, fd = h.d["footprint_ft"]
        ox, oy = h.d["house_origin_on_lot_ft"]
        g = next((r for r in h.d["rooms"] if "garage" in r["id"]), None)
        _PLANS[pid] = {"fw": fw, "fd": fd, "ox": ox, "oy": oy, "gx0": g["rect"][0] if g else fw - 12, "gw": g["rect"][2] if g else 12, "fmt": "house.py"}
    except Exception:
        raw = json.loads((ROOT / f"assets/houses/{pid}.json").read_text(encoding="utf-8"))
        fd, fw = raw["footprint_ft"]
        _PLANS[pid] = {"fw": fw, "fd": fd, "ox": (lot_w - fw) / 2, "oy": 31, "gx0": fw / 2 - 6, "gw": 12, "fmt": "old"}
    return _PLANS[pid]


def town() -> dict:
    return town_layout.build(TOWN, plan=plan_loader, asset_state=asset_state, check=check)


# --------------------------------------------------------------------------- the Starter Home inside
def base_kind(k: str) -> str:
    k = re.sub(r"^(curtains|rods|shelving)_.*$", r"\1", k)
    k = re.sub(r"_(\d+|l|r|a|b|back|front|left|right)$", "", k)
    return k


def home() -> dict:
    h = H.load("starter_home")
    iss = h.issues()
    check("house", "Starter Home house.issues() (building code, ERA, uniformity, stairs, kitchen, overlaps)", not iss, f"{len(iss)} issues", "0", "; ".join(str(x) for x in iss[:5]))
    rooms = []
    for r in h.d["rooms"]:
        x, y, w, d = r["rect"]
        area = w * d
        hab = not re.search(r"bath|powder|passage|linen|closet|clo|hall|storage|mech|utility|laundry|garage|entry|foyer|stair|pantry|wic|mud", r["id"] + r["name"].lower())
        lv = r["level"]
        ceil = h.ceiling_in(lv) if hasattr(h, "ceiling_in") else 96
        rooms.append({"id": r["id"], "name": r["name"], "level": lv, "rect": [x, y, w, d], "area": round(area, 1), "habitable": hab, "ceiling_in": ceil, "finish": r.get("finish")})
        if hab:
            check("rooms", f"{r['name']} ({lv}) area (IRC R304.1 >= 70 sq ft)", area >= 70, f"{area:.0f} sq ft", ">= 70 sq ft", "enlarge the room")
            check("rooms", f"{r['name']} ({lv}) least dimension (IRC R304.2 >= 7 ft)", min(w, d) >= 7, f"{min(w, d):.1f} ft", ">= 7 ft", "widen")
        check("rooms", f"{r['name']} ({lv}) ceiling (IRC R305.1 >= 7 ft)", ceil >= 84, f"{ceil:.0f} in", ">= 84 in", "raise the ceiling", refine=not hab)
    placements = []
    missing_reason = set()
    for p in h.placements():
        bk = base_kind(p["k"])
        why = REASONS.get(bk) or REASONS.get(p["k"])
        if not why:
            missing_reason.add(bk)
        how = []
        for key in ("wall", "front_of", "beside", "on", "at", "gap_in", "dist_in"):
            if p.get(key) not in (None, ""):
                how.append(f"{key} {p[key]}")
        placements.append({"k": p["k"], "kind": bk, "product": p["product"], "room": p["room"], "level": p["level"], "x": p["x"], "y": p["y"], "rot": p["rot"],
                           "w_in": round(p["w_in"], 1), "d_in": round(p["d_in"], 1), "h_in": round(p["h_in"], 1), "z_in": p.get("z_in", 0), "layer": p.get("layer"),
                           "rect": [round(v, 3) for v in p["rect"]], "anchor": ", ".join(how), "issues": p.get("issues", []),
                           "why": (why or {}).get("why", ""), "rule": (why or {}).get("rule", ""), "asset": asset_state(p["product"])})
    check("furniture", "every furniture / fixture placement has a rule + reason", not missing_reason, f"{len(missing_reason)} kinds without a reason", "0",
          "add to assets/demo/placement_reasons.json: " + ", ".join(sorted(missing_reason)))
    bad = [p for p in placements if p["issues"]]
    check("furniture", "placements with clearance / overlap issues", not bad, f"{len(bad)}", "0", "; ".join(f"{p['k']} in {p['room']}: {p['issues'][0]}" for p in bad[:4]))
    # asset status of every product used inside
    used = sorted({p["product"] for p in placements if p["product"] and p.get("layer") != "group"})   # a group (kitchen run) is made of real cabinet products
    st = {u: asset_state(u) for u in used}
    n_ok = sum(1 for v in st.values() if v == "D1-D5 pass")
    n_missing = [u for u, v in st.items() if v == "missing"]
    n_fail = [u for u, v in st.items() if v.startswith("fails")]
    n_nocard = [u for u, v in st.items() if v == "built, no depth card"]
    check("assets", "house products built in the catalog", not n_missing, f"{len(n_missing)} missing of {len(used)}", "0", ", ".join(n_missing[:12]))
    check("assets", "house products pass depth D1-D5", not n_fail, f"{len(n_fail)} failing", "0", ", ".join(n_fail[:12]), refine=True)
    check("assets", "house products have a depth card", not n_nocard, f"{len(n_nocard)} without a card", "0", ", ".join(n_nocard[:12]), refine=True)
    # trim per room from its finish set (U1 / U2)
    trims = []
    fam = h.d["house_wide"]["trim_family"]
    for r in rooms:
        f = h.finish(r["id"])
        x, y, w, d = r["rect"]
        per = 2 * (w + d)
        doors = sum(H.size_code(o["size"])[0] / 12 for o in h.d["openings"] if o["room"] == r["id"] and "door" in o["type"] and o.get("size"))
        parts = []
        if f.get("base"):
            parts.append(("baseboard", round(per - doors, 1), f"{fam} base along every wall less door openings", "U2 one trim family house-wide; U1 one profile per room"))
        if f.get("casing"):
            n_open = sum(1 for o in h.d["openings"] if o["room"] == r["id"])
            parts.append(("casing", n_open, f"{fam} casing at {n_open} openings", "U2 house-wide casing; U4 heads on the 80 in datum"))
        if f.get("crown"):
            parts.append(("crown", round(per, 1), f"{fam} crown at the ceiling line", "U2; public rooms get crown (finish set)"))
        if f.get("wainscot"):
            parts.append(("wainscot", round(per - doors, 1), f"{f['wainscot']} at 36 in", "dining finish set: raised-panel wainscot protects walls from chair backs"))
        for name, qty, why, rule in parts:
            trims.append({"room": r["id"], "room_name": r["name"], "level": r["level"], "piece": name, "qty": qty, "unit": "ft" if name != "casing" else "openings", "why": why, "rule": rule,
                          "floor": f.get("floor"), "walls": f.get("walls"), "paint": f.get("paint")})
    st_solved = h.stairs()
    for s in st_solved:
        rr, tt = s.get("riser_in"), s.get("tread_in")
        if rr:
            check("stairs", f"{s['id']} riser (IRC R311.7.5.1 <= 7.75 in)", rr <= 7.75, f"{rr:.2f} in", "<= 7.75 in", "add a riser")
        if rr and tt:
            check("stairs", f"{s['id']} comfort 2R + T (24-25.5 in)", 24 <= 2 * rr + tt <= 25.5, f"{2 * rr + tt:.2f} in", "24-25.5 in", "adjust tread", refine=True)
    return {"rooms": rooms, "placements": placements, "trims": trims, "levels": h.d["levels"], "footprint": h.d["footprint_ft"], "lot": h.d["lot_ft"],
            "origin": h.d["house_origin_on_lot_ft"], "openings": h.d["openings"], "stairs": [{k: v for k, v in s.items() if isinstance(v, (int, float, str, list))} for s in st_solved],
            "assets": {"used": len(used), "pass": n_ok, "fail": n_fail, "missing": n_missing, "nocard": n_nocard}}


# --------------------------------------------------------------------------- demo-only products the checklist needs
NEEDED = [
    ("security", ["sec_lockset_entry_knob", "sec_lockset_lever_passage", "sec_deadbolt_single", "sec_deadbolt_double", "sec_strike_plate", "sec_key_cut", "sec_key_ring",
                  "sec_smart_lock_keypad", "sec_lockbox_key", "sec_spare_key_rock", "sec_lock_privacy_emergency_key", "sec_patio_bar", "sec_window_sash_lock", "sec_storm_door_latch",
                  "sec_alarm_panel", "sec_alarm_keypad", "sec_contact_door", "sec_contact_window", "sec_motion_pir", "sec_siren_indoor", "sec_smoke_co_combo"]),
    ("garage", ["garage_opener_rail_motor", "garage_opener_remote", "garage_keypad_exterior"]),
    ("tools / pockets", ["tool_shovel_round_point", "tool_gloves_work", "tool_tape_measure_25", "tool_multitool", "tech_phone_smart"]),
    ("work site", ["site_cone_28in", "site_barricade_type3", "site_trench_plate", "site_fence_chainlink_6ft", "sign_road_work_ahead", "npc_flagger"]),
    ("street", ["street_curb_gutter", "street_sidewalk_5ft", "street_crosswalk_ladder", "street_curb_ramp", "street_light_cobra_30ft", "street_signal_mast_arm",
                "street_signal_ped_head", "street_bus_shelter", "util_corridor_hatch", "street_rrfb_beacon",
                "street_catch_basin_curb", "town_monument_gateway"]),
    ("town hub", ["town_monument_obelisk", "park_playground_set", "park_pavilion_24x16", "park_footbridge", "park_ballfield_backstop", "fleet_truck_fire_engine",
                  "fleet_truck_tow_wrecker", "fleet_truck_police_cruiser", "fleet_bus_transit_35", "fleet_bus_school"]),
    ("cars", ["car_sedan_4door", "car_hatchback_5door", "car_pickup_crewcab", "car_wagon"]),
]


def needed() -> list[dict]:
    rows = []
    for grp, ids in NEEDED:
        for i in ids:
            s = asset_state(i)
            rows.append({"group": grp, "product": i, "state": s})
        miss = [i for i in ids if asset_state(i) == "missing"]
        check("assets", f"demo {grp} products built", not miss, f"{len(miss)} of {len(ids)} missing", "0", ", ".join(miss), refine=False)
    return rows


def main() -> int:
    T = town()
    Hm = home()
    nd = needed()
    for it in T["items"]:
        if it.get("product") and it["asset"] in ("missing",):
            pass
    town_used = sorted({i["product"] for i in T["items"] if i.get("product")})
    tm = [u for u in town_used if asset_state(u) == "missing"]
    check("assets", "town products built", not tm, f"{len(tm)} missing", "0", ", ".join(tm))
    tf = [u for u in town_used if asset_state(u).startswith("fails")]
    check("assets", "town products pass depth D1-D5", not tf, f"{len(tf)} failing", "0", ", ".join(tf), refine=True)
    summ = {s: sum(1 for c in CHECKS if c["status"] == s) for s in ("PASS", "FAIL", "REFINE")}
    data = {"town": T, "home": Hm, "needed": nd, "checks": CHECKS, "summary": summ}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "blueprint.json").write_text(json.dumps(data, indent=1), encoding="utf-8")
    tpl = (ROOT / "scripts/demo_blueprint.html").read_text(encoding="utf-8")
    blob = json.dumps(data, separators=(",", ":")).replace("</", "<\\/")
    (OUT / "blueprint.html").write_text(tpl.replace("/*DATA*/null", blob), encoding="utf-8")      # local view, data inline
    pub = OUT / "publish"
    pub.mkdir(exist_ok=True)
    (pub / "index.html").write_text(tpl, encoding="utf-8")                                         # published page fetches its data
    (pub / "blueprint.json").write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    print(f"demo blueprint: {summ['PASS']} pass, {summ['FAIL']} fail, {summ['REFINE']} refine; {len(T['items'])} town items, {len(Hm['placements'])} house placements -> {OUT / 'blueprint.html'}")
    for c in CHECKS:
        if c["status"] != "PASS":
            print(f"  [{c['status']}] {c['area']}: {c['what']} ({c['measured']} vs {c['limit']}) -> {c['fix']}")
    return 1 if ("--check" in sys.argv and summ["FAIL"]) else 0


if __name__ == "__main__":
    raise SystemExit(main())
