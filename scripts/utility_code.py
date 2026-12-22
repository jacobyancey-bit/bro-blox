"""UTILITY CODE audit (rule set from assets/standards/utility_standards.json, every value sourced there).

The utility crew installs poles, transformers, service drops, URD cable, water/sewer/gas mains and structures; each
install is checked here before it counts as done. Pure Python (the game mirror is src/engine/utilityCode.ts).

  ampacity(size, metal, temp_c=75)                 NEC 310.16 column, capped at the 75 C terminal rating, 240.4(D)
  vdrop_pct(size, metal, amps, one_way_ft, volts)  NEC 210.19 note: 2 K I L / cmil
  min_conductor(amps, one_way_ft, volts, metal)    smallest size meeting ampacity AND voltage drop
  check_install(item) -> [issues]                  one install record (see KINDS)
  audit(items) -> {"issues": [...], "ok": bool}    every install + cross checks (water/sewer separation)

  python scripts/utility_code.py --selftest
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
U = json.load(open(ROOT / "assets/standards/utility_standards.json", encoding="utf-8"))
C, LIM = U["conductors"], U["limits"]
SIZES = C["sizes"]
KINDS = ("branch", "feeder", "service_drop", "primary_span", "urd", "transformer", "water_main", "sewer_main",
         "gas_main", "gas_service", "pole")


def ampacity(size: str, metal: str, temp_c: int = 75) -> int:
    col = {60: 0, 75: 1, 90: 2}[temp_c]
    row = C["ampacity"][metal].get(size)
    if row is None:
        raise KeyError(f"no {metal} ampacity for {size}")
    amp = min(row[col], row[{60: 0, 75: 1, 90: 1}[C["terminal_temp_c"]]])      # terminations rated 75 C
    cap = C["small_conductor_max_ocpd"].get(metal, {}).get(size)
    return min(amp, cap) if cap else amp


STD_OCPD = [15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 110, 125, 150, 175, 200, 225, 250, 300, 350, 400,
            450, 500, 600, 700, 800]                                   # NEC 240.6(A)


def next_standard_ocpd(amp: int, size: str, metal: str) -> int:
    """Largest breaker allowed on a conductor: NEC 240.4(B) next standard size up (<= 800 A), except the 240.4(D)
    small conductors, which stay at their own limit."""
    if size in C["small_conductor_max_ocpd"].get(metal, {}):
        return amp
    return next((o for o in STD_OCPD if o >= amp), amp) if amp <= 800 else amp


def vdrop_pct(size: str, metal: str, amps: float, one_way_ft: float, volts: float, phases: int = 1) -> float:
    k = C["k_vd"][metal]
    mult = 2.0 if phases == 1 else math.sqrt(3)
    return 100.0 * mult * k * amps * one_way_ft / C["cmil"][size] / volts


def min_conductor(amps: float, one_way_ft: float, volts: float, metal: str = "cu", vd_pct: float | None = None,
                  phases: int = 1) -> str | None:
    vd_pct = LIM["vd_branch_pct"] if vd_pct is None else vd_pct
    for s in SIZES:
        if s not in C["ampacity"][metal]:
            continue
        if ampacity(s, metal) >= amps and vdrop_pct(s, metal, amps, one_way_ft, volts, phases) <= vd_pct:
            return s
    return None


def _cover(item, key):
    need = LIM["cover_in"][key]
    got = item.get("cover_in")
    return [] if got is not None and got >= need else [f"{item['id']}: cover {got} in < {need} in ({key})"]


def check_install(it: dict) -> list[str]:
    k, iid, out = it["kind"], it["id"], []
    if k in ("branch", "feeder", "urd"):
        metal = C["types"][it["type"]]["metal"] if it.get("type") in C["types"] else it.get("metal", "cu")
        amp = ampacity(it["size"], metal, C["types"].get(it.get("type"), {}).get("temp_c", 75))
        if it["load_a"] > amp:
            out.append(f"{iid}: {it['size']} {metal} carries {amp} A < load {it['load_a']} A (NEC 310.16)")
        if it.get("ocpd_a") and it["ocpd_a"] > amp and it["ocpd_a"] > next_standard_ocpd(amp, it["size"], metal):
            out.append(f"{iid}: breaker {it['ocpd_a']} A > conductor {amp} A (NEC 240.4)")
        vd = vdrop_pct(it["size"], metal, it["load_a"], it["length_ft"], it.get("volts", 240), it.get("phases", 1))
        lim = LIM["vd_branch_pct"]
        if vd > lim:
            out.append(f"{iid}: voltage drop {vd:.1f}% > {lim}% - use {min_conductor(it['load_a'], it['length_ft'], it.get('volts', 240), metal) or 'parallel sets'}")
        if k == "urd":
            out += _cover(it, "urd_primary" if it.get("volts", 240) > 600 else "urd_secondary")
    elif k == "service_drop":
        need = LIM["service_drop_clear_ft"][it["over"]]
        if it["low_point_ft"] < need:
            out.append(f"{iid}: service drop {it['low_point_ft']} ft over {it['over']} < {need} ft (NEC 230.24)")
    elif k == "primary_span":
        need = LIM["primary_clear_ft"][it["over"]]
        if it["low_point_ft"] < need:
            out.append(f"{iid}: primary {it['low_point_ft']} ft over {it['over']} < {need} ft (NESC 232)")
    elif k == "transformer":
        x = U["transformers"].get(it["product"]) or {"kva": it["kva"]}
        demand = it.get("demand_kva") or it.get("homes", 0) * U["home_demand_kva"][it.get("home_type", "typical")] * it.get("diversity", 0.6)
        pct = 100.0 * demand / x["kva"]
        if pct > LIM["transformer_load_pct_max"]:
            out.append(f"{iid}: transformer {x['kva']} kVA loaded {pct:.0f}% > {LIM['transformer_load_pct_max']}% - next size up")
    elif k == "pole":
        p = U["poles"][it["product"]]
        need = p["length_ft"] * LIM["pole_setting_depth"]["fraction"] + LIM["pole_setting_depth"]["plus_ft"]
        if it["setting_depth_ft"] < need:
            out.append(f"{iid}: pole set {it['setting_depth_ft']} ft < {need:.1f} ft (10% + 2 ft)")
    elif k == "water_main":
        out += _cover(it, "water_main")
    elif k == "gas_main":
        out += _cover(it, "gas_main")
    elif k == "gas_service":
        out += _cover(it, "gas_service_street" if it.get("in_street") else "gas_service_private")
    elif k == "sewer_main":
        s = LIM["sewer"]
        if it["nominal_in"] < s["min_main_in"]:
            out.append(f"{iid}: sewer main {it['nominal_in']} in < {s['min_main_in']} in")
        need = s["min_slope_pct"].get(str(it["nominal_in"]), 0.2)
        if it["slope_pct"] < need:
            out.append(f"{iid}: sewer slope {it['slope_pct']}% < {need}% for {it['nominal_in']} in")
        if it.get("manhole_spacing_ft", 0) > s["max_manhole_spacing_ft"]:
            out.append(f"{iid}: manholes {it['manhole_spacing_ft']} ft apart > {s['max_manhole_spacing_ft']} ft")
        out += _cover(it, "sewer_min")
    if it.get("color") and it.get("system") and it["color"] != it["system"]:
        out.append(f"{iid}: marked {it['color']} but carries {it['system']} (APWA colour code)")
    return out


def _sep(w, s):
    dx = math.dist(w["xy_ft"], s["xy_ft"])
    dz_in = (w["invert_ft"] - s["crown_ft"]) * 12 if "invert_ft" in w and "crown_ft" in s else None
    S = LIM["water_sewer_sep"]
    if dx >= S["horizontal_ft"]:
        return []
    if dz_in is not None and dz_in >= S["vertical_in"]:
        return []
    return [f"{w['id']}/{s['id']}: water main {dx:.1f} ft from sewer (needs {S['horizontal_ft']} ft, or water {S['vertical_in']} in above)"]


def audit(items: list[dict]) -> dict:
    issues = [m for it in items for m in check_install(it)]
    water = [i for i in items if i["kind"] == "water_main" and "xy_ft" in i]
    sewer = [i for i in items if i["kind"] == "sewer_main" and "xy_ft" in i]
    for w in water:
        for s in sewer:
            issues += _sep(w, s)
    return {"issues": issues, "ok": not issues}


def selftest() -> int:
    assert ampacity("12", "cu") == 20 and ampacity("4/0", "al") == 180 and ampacity("14", "cu", 90) == 15
    assert abs(vdrop_pct("12", "cu", 16, 50, 120) - 2.63) < 0.02
    assert min_conductor(16, 50, 120) == "12" and min_conductor(16, 100, 120) == "8"
    good = [{"id": "drop1", "kind": "service_drop", "over": "residential_driveway", "low_point_ft": 12.5},
            {"id": "x1", "kind": "transformer", "product": "util_xfmr_pole_25kva", "homes": 5},
            {"id": "p1", "kind": "pole", "product": "util_pole_wood_40_c4", "setting_depth_ft": 6.0},
            {"id": "w1", "kind": "water_main", "cover_in": 54, "xy_ft": [0, 0], "system": "water", "color": "water"},
            {"id": "s1", "kind": "sewer_main", "nominal_in": 8, "slope_pct": 0.5, "manhole_spacing_ft": 350, "cover_in": 96, "xy_ft": [12, 0]},
            {"id": "f1", "kind": "feeder", "type": "SER", "size": "4/0", "load_a": 150, "ocpd_a": 175, "length_ft": 60, "volts": 240}]
    assert audit(good)["ok"], audit(good)
    bad = [{"id": "drop2", "kind": "service_drop", "over": "street_truck", "low_point_ft": 15},
           {"id": "x2", "kind": "transformer", "product": "util_xfmr_pole_25kva", "homes": 9, "home_type": "all_electric"},
           {"id": "w2", "kind": "water_main", "cover_in": 30, "xy_ft": [0, 0], "invert_ft": -4, "system": "water", "color": "sewer"},
           {"id": "s2", "kind": "sewer_main", "nominal_in": 8, "slope_pct": 0.2, "cover_in": 96, "xy_ft": [5, 0], "crown_ft": -3.5},
           {"id": "b1", "kind": "branch", "type": "THHN", "size": "14", "load_a": 16, "ocpd_a": 20, "length_ft": 40, "volts": 120}]
    r = audit(bad)
    want = ["drop2", "x2", "w2: cover", "marked sewer", "s2: sewer slope", "w2/s2", "b1: 14 cu carries", "b1: breaker"]
    for w in want:
        assert any(w in m for m in r["issues"]), (w, r["issues"])
    print(f"utility_code selftest OK ({len(r['issues'])} issues caught on the bad site)")
    return 0


if __name__ == "__main__":
    sys.exit(selftest() if "--selftest" in sys.argv else 0)
