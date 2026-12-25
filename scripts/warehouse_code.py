"""WAREHOUSE rules + stock slotting (every number from assets/standards/warehouse_standards.json; game mirror:
src/engine/warehouse.ts, same names). Forklift reach / aisle widths come from dock_standards.json.

  storage_class(dims_in, lb)            first slotting class that fits (bin, shelf, pallet, long, floor, yard)
  estimate_lb(aid, dims_in)             bbox volume x the family's effective density (until a product sheet gives weight)
  unit_load(dims_in, lb, cls)           how many units make one stock unit (a bin, a shelf, a pallet) and its weight
  check_rack_level(beam, loads, load_h_in, level_top_in, top_level)  beam pair capacity, lift-off, sprinkler clearance
  check_aisle(forklift, aisle_in, top_beam_in)   right-angle stacking aisle + operating clearance, lift height
  slot_catalog(products) -> {locations, summary, issues}   the plant's reference warehouse: every built product gets a
                                                          location (rack R-B-L-P, shelving S-U-SH, cantilever C, floor F,
                                                          yard Y) that obeys every rule above

  python scripts/warehouse_code.py --selftest
  python scripts/warehouse_code.py --stock      write assets/plant/warehouse_stock.json from the catalog manifest
"""
from __future__ import annotations

import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
W = json.load(open(ROOT / "assets/standards/warehouse_standards.json", encoding="utf-8"))
DK = json.load(open(ROOT / "assets/standards/dock_standards.json", encoding="utf-8"))
CL, RACK, SH, SL = W["clearance"], W["rack"], W["shelving"], W["slotting"]
PALLET = W["pallet"]


def storage_class(dims_in: list[float], lb: float) -> str:
    d = sorted(dims_in, reverse=True)
    for c in SL["classes"]:
        m = sorted(c["max_in"], reverse=True)
        if all(a <= b for a, b in zip(d, m)) and lb <= c["max_lb"]:
            return c["id"]
    return "oversize"


TR = json.load(open(ROOT / "assets/standards/transport_standards.json", encoding="utf-8"))
KNOWN_LB = {**{k: v["weight_lb"] for k, v in DK["forklifts"].items()}, **{k: v["tare_lb"] for k, v in TR["vehicles"].items()}}


def estimate_lb(aid: str, dims_in: list[float]) -> float:
    if aid in KNOWN_LB:                                              # the standard's own weight wins over any estimate
        return float(KNOWN_LB[aid])
    dens = SL["density_lb_ft3"]
    key = next((p for p in sorted(dens, key=len, reverse=True) if p != "default" and aid.startswith(p)), "default")
    vol_ft3 = dims_in[0] * dims_in[1] * dims_in[2] / 1728
    return max(0.05, round(vol_ft3 * dens[key] * 0.35, 2))           # bbox is mostly air: 35% fill


def unit_load(dims_in: list[float], lb: float, cls: str) -> dict:
    """Units per stock unit + its weight and height (bin / shelf / pallet); one unit for long / floor / yard."""
    l, w, h = sorted(dims_in, reverse=True)
    if cls == "bin":
        b = next(v for v in W["bins"].values() if l <= v["l_in"] and w <= v["w_in"] and h <= v["h_in"]) if any(
            l <= v["l_in"] and w <= v["w_in"] and h <= v["h_in"] for v in W["bins"].values()) else W["bins"]["wh_bin_large"]
        n = max(1, min(int(b["lb"] // max(lb, 0.01)), int(b["l_in"] // l) * int(b["w_in"] // w) * int(b["h_in"] // h)))
        return {"units": n, "lb": round(n * lb, 1), "h_in": b["h_in"], "holder": [k for k, v in W["bins"].items() if v is b][0]}
    if cls == "shelf":
        n = max(1, min(int(SH["shelf_lb"] // 4 // max(lb, 0.01)), 1 + int((SH["w_in"] / 4) // l)))
        return {"units": n, "lb": round(n * lb, 1), "h_in": h, "holder": SH["id"]}
    if cls == "pallet":
        per_layer = max(1, int(PALLET["l_in"] // l) * int(PALLET["w_in"] // w))
        layers = max(1, int(60 // h))
        n = max(1, min(per_layer * layers, int((PALLET["racked_lb"] - PALLET["tare_lb"]) // max(lb, 0.01))))
        used = math.ceil(n / per_layer)                              # layers actually stacked
        return {"units": n, "lb": round(n * lb + PALLET["tare_lb"], 1), "h_in": round(used * h + PALLET["h_in"], 1), "holder": PALLET["id"]}
    return {"units": 1, "lb": lb, "h_in": h, "holder": None}


def check_rack_level(beam: str | None, loads_lb: list[float], load_h_in: float, gap_in: float, top_level: bool = False,
                     level_beam_in: float = 0) -> list[str]:
    """gap_in = clear height from this beam's top (or the floor: beam None) to the next beam's underside."""
    issues = []
    if beam and sum(loads_lb) > RACK["beams"][beam]["pair_lb"] + 0.5:
        b = RACK["beams"][beam]
        issues.append(f"beam pair {beam} in: {sum(loads_lb):,.0f} lb > {b['pair_lb']:,} lb plaque rating")
    if any(x > PALLET["racked_lb"] + 0.5 for x in loads_lb):
        issues.append(f"pallet over its {PALLET['racked_lb']:,} lb racked rating")
    need = load_h_in + CL["lift_off_in"]
    if need > gap_in + 1e-6:
        issues.append(f"load {load_h_in:.0f} in + {CL['lift_off_in']} in lift-off > {gap_in:.0f} in clear opening")
    if top_level:
        lim = W["building"]["clear_height_in"] - W["building"]["deflector_below_roof_in"] - CL["sprinkler_in"][W["building"]["sprinkler"]]
        if level_beam_in + load_h_in > lim + 1e-6:
            issues.append(f"top load at {level_beam_in + load_h_in:.0f} in breaks the {CL['sprinkler_in'][W['building']['sprinkler']]} in "
                          f"sprinkler clearance (limit {lim} in, NFPA 13)")
    return issues


def check_aisle(forklift: str, aisle_in: float, top_beam_in: float) -> list[str]:
    f, issues = DK["forklifts"][forklift], []
    need = f["ra_aisle_in"] + CL["aisle_operating_in"]
    if aisle_in < need:
        issues.append(f"aisle {aisle_in} in < {need} in for {forklift} (right-angle stack + {CL['aisle_operating_in']} in)")
    if top_beam_in > f["lift_in"]:
        issues.append(f"top beam {top_beam_in} in is above {forklift}'s {f['lift_in']} in lift")
    return issues


def level_tops(upright_h: float) -> list[float]:
    """Beam heights for a bay: first beam then every level_pitch while a pallet still fits under the sprinkler limit."""
    lim = W["building"]["clear_height_in"] - W["building"]["deflector_below_roof_in"] - CL["sprinkler_in"][W["building"]["sprinkler"]]
    out, z = [0.0], RACK["first_beam_in"]
    while z <= upright_h and z + 30 <= lim:
        out.append(z)
        z += RACK["level_pitch_in"]
    return out


def slot_catalog(products: list[dict], forklift: str = "forklift_reach_4500", beam: str = "96", upright_h: float = 240) -> dict:
    """products: [{asset_id, dims_in (bbox), lb?}]. Returns every product's location + per-class counts + rule issues."""
    tops = level_tops(upright_h)
    levels = len(tops)
    issues = check_aisle(forklift, DK["forklifts"][forklift]["ra_aisle_in"] + CL["aisle_operating_in"], tops[-1])
    locs, counts = {}, {}
    rack_slots = []                                                  # (row, bay, level, pos) in pick order: low levels first
    shelf_n = cant_n = floor_n = yard_n = 0
    heavy = sorted(products, key=lambda p: -(p.get("lb") or 0))
    bay_load: dict[tuple, list] = {}
    site = [re.compile(m) for m in SL.get("site_not_stocked", {}).get("match", [])]
    for p in heavy:
        if any(r.match(p["asset_id"]) for r in site):
            counts["site"] = counts.get("site", 0) + 1
            locs[p["asset_id"]] = {"loc": "SITE", "class": "site", "units": 1, "lb": None, "h_in": None, "holder": None, "unit_lb": None}
            continue
        lb = p.get("lb") or estimate_lb(p["asset_id"], p["dims_in"])
        cls = storage_class(p["dims_in"], lb)
        counts[cls] = counts.get(cls, 0) + 1
        ul = unit_load(p["dims_in"], lb, cls)
        if cls == "pallet":
            placed = False
            n = 0
            while not placed:
                row, rem = divmod(n, 40 * levels * 2)
                bay, rem = divmod(rem, levels * 2)
                lev, pos = divmod(rem, 2)
                if ul["lb"] >= SL["heavy_low_lb"] and lev > 1:       # heavy loads stay on the floor or first beam
                    n += 1
                    continue
                key = (row, bay, lev)
                cur = bay_load.setdefault(key, [])
                gap = (tops[lev + 1] - tops[lev] - RACK["beams"][beam]["face_in"]) if lev + 1 < levels else (
                    W["building"]["clear_height_in"] - tops[lev])
                errs = check_rack_level(beam if lev else None, cur + [ul["lb"]], ul["h_in"], gap, lev == levels - 1, tops[lev])
                if len(cur) < 2 and not errs and (row, bay, lev, pos) not in rack_slots:
                    cur.append(ul["lb"])
                    rack_slots.append((row, bay, lev, pos))
                    locs[p["asset_id"]] = {"loc": f"R{row + 1:02d}-B{bay + 1:02d}-L{lev + 1}-P{pos + 1}", "class": cls, **ul, "unit_lb": lb}
                    placed = True
                n += 1
                if n > 200000:
                    issues.append(f"{p['asset_id']}: no rack position fits")
                    break
        elif cls in ("bin", "shelf"):
            unit, sh = divmod(shelf_n, SH["shelves"])
            shelf_n += 1
            locs[p["asset_id"]] = {"loc": f"S{unit // 20 + 1:02d}-U{unit % 20 + 1:02d}-SH{sh + 1}", "class": cls, **ul, "unit_lb": lb}
        elif cls == "long":
            cant_n += 1
            locs[p["asset_id"]] = {"loc": f"C{(cant_n - 1) // 8 + 1:02d}-A{(cant_n - 1) % 8 + 1}", "class": cls, **ul, "unit_lb": lb}
        elif cls == "floor":
            floor_n += 1
            locs[p["asset_id"]] = {"loc": f"F{floor_n:03d}", "class": cls, **ul, "unit_lb": lb}
        elif cls in ("yard", "hangar"):
            yard_n += 1
            locs[p["asset_id"]] = {"loc": f"{'Y' if cls == 'yard' else 'H'}{yard_n:03d}", "class": cls, **ul, "unit_lb": lb}
        else:
            issues.append(f"{p['asset_id']}: {p['dims_in']} in / {lb} lb fits no storage class")
    rows = 1 + max((r for r, *_ in rack_slots), default=0)
    return {"locations": locs, "summary": {"by_class": counts, "rack_rows": rows, "levels": levels, "beam_in": beam,
                                           "shelving_units": math.ceil(shelf_n / SH["shelves"]), "forklift": forklift},
            "issues": issues}


def catalog_products() -> list[dict]:
    man = json.load(open(ROOT / "assets/catalog_manifest_phase12.json", encoding="utf-8"))["assets"]
    out = []
    for a in man:
        bb = (a.get("last_stats") or {}).get("bbox_xyz")
        if a.get("status") == "verified" and bb:
            out.append({"asset_id": a["asset_id"], "dims_in": [round(v * 12, 2) for v in bb]})
    return out


def selftest() -> int:
    fail = []

    def eq(a, b, what):
        if a != b:
            fail.append(f"{what}: {a!r} != {b!r}")

    eq(storage_class([6, 4, 2], 1), "bin", "phone-sized item")
    eq(storage_class([30, 20, 12], 40), "shelf", "case")
    eq(storage_class([48, 40, 50], 1500), "pallet", "pallet load")
    eq(storage_class([120, 6, 6], 200), "long", "pipe / lumber")
    eq(storage_class([400, 102, 140], 30000), "yard", "truck")
    eq(check_rack_level("96", [2000, 2000], 50, 56), [], "two pallets under 4,800 lb")
    if not check_rack_level("96", [2600, 2600], 50, 56):
        fail.append("5,200 lb on a 4,800 lb beam pair not caught")
    if not check_rack_level("96", [1000], 52, 56):
        fail.append("no lift-off clearance not caught")
    lim = W["building"]["clear_height_in"] - W["building"]["deflector_below_roof_in"] - CL["sprinkler_in"]["standard"]
    if not check_rack_level("96", [1000], 60, 200, True, lim - 40):
        fail.append("sprinkler clearance not caught")
    if not check_aisle("forklift_lpg_5000", 120, 150):
        fail.append("LPG truck in a 10 ft aisle not caught")
    eq(check_aisle("forklift_reach_4500", 120, 234), [], "reach truck in a 10 ft aisle")
    ul = unit_load([10, 8, 6], 3, "pallet")
    if ul["lb"] > PALLET["racked_lb"]:
        fail.append(f"unit load over the pallet rating: {ul}")
    demo = [{"asset_id": f"x{i}", "dims_in": [40, 30, 30], "lb": 1800 if i % 3 else 2400} for i in range(30)] + \
           [{"asset_id": "truck", "dims_in": [400, 102, 140], "lb": 30000}, {"asset_id": "nut", "dims_in": [1, 1, 1], "lb": 0.1}]
    r = slot_catalog(demo)
    if r["issues"] or len(r["locations"]) != len(demo):
        fail.append(f"demo slotting: {r['issues']} {len(r['locations'])}")
    for aid, l in r["locations"].items():
        if l["class"] == "pallet" and l["lb"] >= SL["heavy_low_lb"] and int(l["loc"].split("-L")[1][0]) > 2:
            fail.append(f"{aid}: heavy load above level 2 ({l['loc']})")
    eq(r["locations"]["truck"]["loc"][0], "Y", "truck goes to the yard")
    print("warehouse code selftest:", "OK" if not fail else "FAIL")
    for f in fail:
        print("  -", f)
    return 1 if fail else 0


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        sys.exit(selftest())
    if "--stock" in sys.argv:
        r = slot_catalog(catalog_products())
        out = ROOT / "assets/plant/warehouse_stock.json"
        out.write_text(json.dumps({"_doc": "Generated by scripts/warehouse_code.py --stock: every verified product's stock location "
                                           "in the reference warehouse (rules: warehouse_standards.json).", **r}, indent=1) + "\n",
                       encoding="utf-8", newline="\n")
        print(json.dumps(r["summary"]), "issues:", len(r["issues"]))
        sys.exit(1 if r["issues"] else 0)
    print(__doc__)
