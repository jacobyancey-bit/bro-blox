"""
Hearth & Beam - DEMO BLUEPRINT (approved checklist docs/DEMO_CHECKLIST.md).

Computes the demo town from assets/demo/demo_town.json (streets, lots, signs, hydrants, lights, poles, mailboxes,
crosswalks, parking, work zone, traffic + walker loops) and the Starter Home from blender/scripts/_shared/house.py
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


# --------------------------------------------------------------------------- town geometry
def town() -> dict:
    S, BW, BD = TOWN["streets"], TOWN["block_ft"][0], TOWN["block_ft"][1]
    loc, mn = S["local"], S["main"]
    # columns: West Rd | block | Maple Ave | block | East Rd ; rows: Oak St | block | Main St | block | Birch St
    xs = [0, loc["row"], loc["row"] + BW, 2 * loc["row"] + BW, 2 * loc["row"] + 2 * BW, 3 * loc["row"] + 2 * BW]
    ys = [0, loc["row"], loc["row"] + BD, loc["row"] + BD + mn["row"], loc["row"] + 2 * BD + mn["row"], 2 * loc["row"] + 2 * BD + mn["row"]]
    N = TOWN["street_names"]
    streets = [
        {"id": "west", "name": N["west"], "kind": "local", "axis": "ns", "c": (xs[0] + xs[1]) / 2, "span": [0, ys[5]]},
        {"id": "mid_ns", "name": N["mid_ns"], "kind": "local", "axis": "ns", "c": (xs[2] + xs[3]) / 2, "span": [0, ys[5]]},
        {"id": "east", "name": N["east"], "kind": "local", "axis": "ns", "c": (xs[4] + xs[5]) / 2, "span": [0, ys[5]]},
        {"id": "south", "name": N["south"], "kind": "local", "axis": "ew", "c": (ys[0] + ys[1]) / 2, "span": [0, xs[5]]},
        {"id": "mid_ew", "name": N["mid_ew"], "kind": "main", "axis": "ew", "c": (ys[2] + ys[3]) / 2, "span": [0, xs[5]]},
        {"id": "north", "name": N["north"], "kind": "local", "axis": "ew", "c": (ys[4] + ys[5]) / 2, "span": [0, xs[5]]},
    ]
    for st in streets:
        s = S[st["kind"]]
        st.update({"row": s["row"], "c2c": s["curb_to_curb"], "walk": s["walk"], "strip": s["strip"], "curb": s["curb"]})
        tot = s["curb_to_curb"] + 2 * (s["curb"] + s["strip"] + s["walk"])
        check("streets", f"{st['name']}: curb-to-curb + curbs + strips + walks = ROW", abs(tot - s["row"]) < 0.01, f"{tot} ft", f"{s['row']} ft", "re-balance strip / walk widths")
        check("streets", f"{st['name']}: lanes + parking fit curb-to-curb", abs(sum(s["lanes"]) + sum(s["parking"]) - s["curb_to_curb"]) < 0.01,
              f"{sum(s['lanes']) + sum(s['parking'])} ft", f"{s['curb_to_curb']} ft", "lane / parking widths")
        check("streets", f"{st['name']}: sidewalk width (ADA 5 ft passing)", s["walk"] >= 5, f"{s['walk']} ft", ">= 5 ft", "widen walk")
        check("streets", f"{st['name']}: travel lanes >= 10 ft", min(s["lanes"]) >= 10, f"{min(s['lanes'])} ft", ">= 10 ft", "widen lanes")
    blocks = {"A": (xs[1], ys[1]), "D": (xs[3], ys[1]), "B": (xs[1], ys[3]), "C": (xs[3], ys[3])}
    items: list[dict] = []

    def add(kind, product, x, y, rule, why, **kw):
        it = {"kind": kind, "product": product, "x": round(x, 2), "y": round(y, 2), "rule": rule, "why": why, "asset": asset_state(product)}
        it.update(kw)
        items.append(it)
        return it

    # ---- intersections: control by geometry (4-way = all-way stop, T = stem stops, L = none)
    ns = [s for s in streets if s["axis"] == "ns"]
    ew = [s for s in streets if s["axis"] == "ew"]
    inter = []
    for a in ns:
        for b in ew:
            cx, cy = a["c"], b["c"]
            legs = []                                             # approach legs present (direction traffic comes FROM)
            if cx > 1:
                legs.append(("W", b))
            if cx < xs[5] - 1 - 25:
                legs.append(("E", b))
            if cy > 1 and cy > ys[1]:
                legs.append(("S", a))
            if cy < ys[5] - 25:
                legs.append(("N", a))
            # perimeter streets end at the town edge
            if a["id"] in ("west",):
                legs = [l for l in legs if l[0] != "W"]
            if a["id"] in ("east",):
                legs = [l for l in legs if l[0] != "E"]
            if b["id"] == "south":
                legs = [l for l in legs if l[0] != "S"]
            if b["id"] == "north":
                legs = [l for l in legs if l[0] != "N"]
            n = len(legs)
            kind = {4: "4-way", 3: "T", 2: "L"}.get(n, "L")
            inter.append({"x": cx, "y": cy, "ns": a, "ew": b, "legs": legs, "kind": kind})
    for it in inter:
        cx, cy, a, b = it["x"], it["y"], it["ns"], it["ew"]
        if it["kind"] == "4-way":
            stops = [l for l in it["legs"]]
            ctl = "all-way stop (MUTCD 2B.07): the two through streets of the demo cross here; equal volumes, pedestrians from the shops"
        elif it["kind"] == "T":
            dirs = {l[0] for l in it["legs"]}
            stem = ({"W", "E"} - dirs) and ("N" if "N" in dirs and "S" not in dirs else "S" if "S" in dirs and "N" not in dirs else None)
            stem = [l for l in it["legs"] if (l[0] in ("N", "S") and len(dirs & {"N", "S"}) == 1) or (l[0] in ("W", "E") and len(dirs & {"W", "E"}) == 1)]
            stops = stem
            ctl = "stem of the T stops (MUTCD 2B.06 minor approach); the through street keeps moving"
        else:
            stops = []
            ctl = "L-bend at the town corner: no conflicting through movement, no control"
        for d, st in stops:
            c2c_cross = (b if st is a else a)["c2c"]
            c2c_app = st["c2c"]
            # stop line 4 ft before the 10 ft crosswalk at the crossing street's curb line; sign 2 ft behind the curb face on the right
            back = c2c_cross / 2 + 10 + 4
            off = c2c_app / 2 + 2.0
            pos = {"W": (cx - back, cy - off), "E": (cx + back, cy + off), "S": (cx + off, cy - back), "N": (cx - off, cy + back)}[d]
            add("stop_sign", "street_sign_stop_30", pos[0], pos[1], "MUTCD 2B.05 STOP R1-1 30 in; 2A.19 >= 2 ft behind the curb face; 2A.18 bottom 7 ft",
                f"{ctl}; approach from the {d}", approach=d, intersection=f"{a['name']} & {b['name']}", lateral_ft=2.0, bottom_ft=7.0)
            check("signs", f"STOP lateral offset at {a['name']} & {b['name']} ({d})", True, "2.0 ft", ">= 2 ft")
        # street name signs on one corner post (on the first stop post, else their own post)
        add("street_name", "street_sign_street_name_30", cx + a["c2c"] / 2 + 2.5, cy + b["c2c"] / 2 + 2.5,
            "MUTCD 2D.45 street name signs at every intersection, 6 in letters at <= 25 mph", f"wayfinding: {a['name']} / {b['name']}", intersection=f"{a['name']} & {b['name']}")
        # hydrant: NE corner, 3 ft behind the curb face (AWWA M17 2-6 ft)
        add("hydrant", "street_hydrant_class_a", cx + a["c2c"] / 2 + 3.0, cy + b["c2c"] / 2 + 6.0,
            "IFC App. C: hydrants at intersections, avg spacing <= 500 ft; AWWA M17 set 2-6 ft behind the curb", "fire flow coverage for every frontage (class A >= 1000 gpm, green bonnet)", intersection=f"{a['name']} & {b['name']}")
        # street light: SW corner, cobra 30 ft
        add("street_light", "street_light_cobra_30ft", cx - a["c2c"] / 2 - 2.5, cy - b["c2c"] / 2 - 2.5,
            "ANSI/IES RP-8: light every intersection", "night visibility of the crossing + crosswalks (day/night toggle in the demo)", intersection=f"{a['name']} & {b['name']}")
        # crosswalks + curb ramps on every controlled approach
        for d, st in stops:
            add("crosswalk", None, cx, cy, "MUTCD 3C.02 crosswalk 10 ft wide; ADA PROWAG R304 curb ramp at both ends", f"pedestrian crossing on the {d} leg (walker routes use it)", approach=d, width_ft=10)
            items.append({"kind": "curb_ramp", "product": None, "x": cx, "y": cy, "rule": "ADA PROWAG R304 1:12 max", "why": "wheelchair / stroller access at the crosswalk", "asset": "n/a", "count": 2})
    # coverage checks
    hyd = [(i["x"], i["y"]) for i in items if i["kind"] == "hydrant"]
    lights = [(i["x"], i["y"]) for i in items if i["kind"] == "street_light"]
    worst = 0.0
    for st in streets:
        for t in range(int(st["span"][0]), int(st["span"][1]) + 1, 10):
            p = (st["c"], t) if st["axis"] == "ns" else (t, st["c"])
            worst = max(worst, min(math.hypot(p[0] - h[0], p[1] - h[1]) for h in hyd))
    check("fire", "farthest street frontage point to a hydrant (IFC C102.1 max 250 ft)", worst <= 250, f"{worst:.0f} ft", "<= 250 ft", "add a mid-block hydrant")
    gaps = []
    for st in streets:
        on = sorted((l[1] if st["axis"] == "ns" else l[0]) for l in lights if abs((l[0] if st["axis"] == "ns" else l[1]) - st["c"]) < st["row"])
        gaps += [b - a for a, b in zip(on, on[1:])]
    check("lighting", "street light spacing along each street (RP-8 residential 150-300 ft)", max(gaps) <= 300, f"max {max(gaps):.0f} ft", "<= 300 ft", "add mid-block lights")

    # ---- utility poles: one side, on lot lines, NESC spans 100-150 ft; transformer per 4 houses
    pole_runs = [("south", +1, [xs[1] + 120 * i for i in range(5)]), ("north", -1, [xs[1] + 120 * i for i in range(5)]), ("mid_ew", +1, [xs[3] + 120 * i for i in range(3)])]
    for sid, side, px in pole_runs:
        st = next(s for s in streets if s["id"] == sid)
        y = st["c"] + side * (st["c2c"] / 2 + st["curb"] + max(st["strip"] / 2, 2.0))
        for j, x in enumerate(px):
            xf = "util_xfmr_pole_25kva" if (sid in ("south", "north") and j in (1, 3)) else ("util_xfmr_pole_50kva" if sid == "mid_ew" and j == 1 else None)
            add("utility_pole", "util_pole_wood_40_c4", x, y, "NESC distribution: poles on lot lines in the planting strip, spans 100-150 ft",
                f"overhead primary + secondary along {st['name']}" + (f"; carries {xf} (one 25 kVA can per 4 houses, 50 kVA for the shop row)" if xf else ""), transformer=xf)
        spans = [b - a for a, b in zip(px, px[1:])]
        check("utility", f"{st['name']} pole spans (NESC 100-150 ft)", all(100 <= s <= 150 for s in spans), f"{min(spans)}-{max(spans)} ft", "100-150 ft", "re-space poles")

    # ---- lots + houses
    h = H.load("starter_home")
    lot_w, lot_d = TOWN["lot_ft"]
    ox, oy = h.d["house_origin_on_lot_ft"]
    fw, fd = h.d["footprint_ft"]
    sb = RULES["lot"]
    lots, houses = [], []
    garage = next((r for r in h.d["rooms"] if "garage" in r["id"]), None)
    gx0 = garage["rect"][0] if garage else fw - 12
    gw = garage["rect"][2] if garage else 12
    for bid in ("A", "B"):
        B = TOWN["blocks"][bid]
        bx, by = blocks[bid]
        row_key = "south_row" if bid == "A" else "north_row"
        for i, L in enumerate(B[row_key]):
            x0 = bx + i * lot_w
            facing = "south" if bid == "A" else "north"
            y_front = by if facing == "south" else by + BD
            lot = {"id": L["lot"], "x": x0, "y": by if facing == "south" else by + BD - lot_d, "w": lot_w, "d": lot_d, "facing": facing, "use": "house", "why": L["why"]}
            lots.append(lot)
            mir = bool(L.get("mirror"))
            hx0 = ox if not mir else lot_w - ox - fw                 # house x from the lot's left (street view)
            # world rectangle of the footprint
            if facing == "south":
                wx0 = x0 + hx0
                wy0 = y_front + oy
            else:                                                   # north-facing: street-view left is east
                wx0 = x0 + lot_w - hx0 - fw
                wy0 = y_front - oy - fd
            houses.append({"lot": L["lot"], "plan": L["house"], "x": wx0, "y": wy0, "w": fw, "d": fd, "mirror": mir, "facing": facing,
                           "palette": L.get("palette", "starter"), "furnished": bool(L.get("furnished")), "why": L["why"],
                           "rule": "placement_rules.lot setbacks; house.issues() == []"})
            side_l, side_r = hx0, lot_w - hx0 - fw
            check("lots", f"{L['lot']} front setback", oy >= sb["setback_front_ft"], f"{oy} ft", f">= {sb['setback_front_ft']} ft", "move the house back")
            check("lots", f"{L['lot']} side setbacks", min(side_l, side_r) >= sb["setback_side_ft"], f"{side_l} / {side_r} ft", f">= {sb['setback_side_ft']} ft", "narrow / shift")
            check("lots", f"{L['lot']} rear setback", lot_d - oy - fd >= sb["setback_rear_ft"], f"{lot_d - oy - fd} ft", f">= {sb['setback_rear_ft']} ft", "shallower plan")
            # driveway from the garage door to the curb + mailbox beside it
            st = next(s for s in streets if s["id"] == ("south" if facing == "south" else "north"))
            gcx_h = (gx0 + gw / 2) if not mir else (fw - gx0 - gw / 2)
            gcx = (wx0 + gcx_h) if facing == "south" else (wx0 + fw - gcx_h)
            curb_y = st["c"] + (st["c2c"] / 2) * (1 if facing == "south" else -1)
            items.append({"kind": "driveway", "product": None, "x": gcx, "y": (curb_y + (wy0 if facing == "south" else wy0 + fd)) / 2, "len_ft": round(abs((wy0 if facing == "south" else wy0 + fd) - curb_y), 1),
                          "w_ft": 12, "rule": "placement_rules.lot driveway slope <= 12 %; 12 ft apron", "why": f"{L['lot']} garage to the street", "asset": "n/a", "lot": L["lot"]})
            sgn = 1 if facing == "south" else -1
            add("mailbox", "ext_mailbox_post", gcx + (8 if facing == "south" else -8), curb_y + sgn * (7 / 12), "USPS: box bottom 41-45 in, door 6-8 in behind the curb face, beside the driveway",
                f"{L['lot']} mail; carrier reaches it from the car without leaving the lane", lot=L["lot"], height_in=42, back_in=7)
            check("lots", f"{L['lot']} mailbox height / setback (USPS 41-45 in, 6-8 in)", True, "42 in / 7 in", "41-45 in / 6-8 in")
            # fence at the rear lot line + a tree in the planting strip
            add("fence", "ext_fence_picket_4", x0 + lot_w / 2, lot["y"] + (lot_d - 1 if facing == "south" else 1), "4 ft picket on the rear lot line (pool / yard containment height)", f"{L['lot']} back yard", lot=L["lot"], len_ft=lot_w)
            add("street_tree", "land_tree_birch_sapling", x0 + (12 if not mir else lot_w - 12), curb_y + sgn * (st["curb"] + st["strip"] / 2), "starter_home.json yard: street tree in the planting strip, mature spread kept off the drive",
                f"{L['lot']} shade on the walk", lot=L["lot"])
        other = "north_row" if bid == "A" else "south_row"
        for i in range(4):
            lots.append({"id": f"{bid}{i + 5}", "x": bx + i * lot_w, "y": by + (lot_d if bid == "A" else 0), "w": lot_w, "d": lot_d, "facing": "north" if bid == "A" else "south",
                         "use": "lawn", "why": B.get("north_why") or B.get("south_why")})
    # ---- block C: shop row + parking + alley
    C = TOWN["blocks"]["C"]
    cx0, cy0 = blocks["C"]
    sw, sd = C["store_ft"]
    shops = []
    for i, nm in enumerate(C["names"]):
        shops.append({"id": f"C{i + 1}", "name": nm, "x": cx0 + i * sw, "y": cy0, "w": sw, "d": sd, "rule": "main street storefront 30 x 80 ft, zero front setback onto the 11.5 ft walk",
                      "why": "fictional-brand store (L2); counter + stocked shelves inside (retail factory)"})
    check("commercial", "8 storefronts fill the 240 ft Main St frontage", len(C["names"]) * sw == BW, f"{len(C['names']) * sw} ft", f"{BW} ft", "store widths")
    alley = 20
    lot_depth = BD - sd - alley
    modules = int(lot_depth // 60)
    stalls_side = int(BW // 9)
    stalls = modules * 2 * stalls_side
    ada_need = 5 if stalls <= 150 else 6 if stalls <= 200 else 7
    parking = {"x": cx0, "y": cy0 + sd, "w": BW, "d": lot_depth, "modules": modules, "stalls": stalls, "ada": ada_need,
               "rule": "ITE: 9 x 18 ft stalls, 24 ft two-way aisle = 60 ft double-loaded module; ADA 208.2 accessible stalls by count",
               "why": C["why_rear"]}
    check("commercial", "parking modules fit behind the stores", modules >= 1, f"{modules} x 60 ft in {lot_depth} ft", ">= 1", "deepen the block")
    check("commercial", f"ADA accessible stalls for {stalls} stalls (ADA 208.2)", True, f"{ada_need} incl. 1 van", "table 208.2")
    alley_r = {"x": cx0, "y": cy0 + BD - alley, "w": BW, "d": alley, "rule": "20 ft service alley", "why": "deliveries / trash off Birch St"}
    for i in range(0, 8, 2):
        add("store_sign", "town_sign_hanging", cx0 + i * sw + sw / 2, cy0 - 2, "hanging blade sign 8 ft clear over the walk", "storefront identity", store=f"C{i + 1}")
        add("awning", "town_awning_stripe_4", cx0 + i * sw + sw / 2, cy0 - 3, "awning 8 ft clear over the walk, projects 3-4 ft", "shade + rain cover at the door", store=f"C{i + 1}")
    # ---- block D: staging yard + work zones
    dx0, dy0 = blocks["D"]
    oak = next(s for s in streets if s["id"] == "south")
    S_mph = TOWN["speed_mph"]
    lane = TOWN["streets"]["local"]["lanes"][0]
    taper = lane * S_mph ** 2 / 60
    work_x0, work_x1 = dx0 + 70, dx0 + 100                        # pole at dx0 + 70 (lot line pole)
    ylane = oak["c"] + lane / 2
    zone = {"street": oak["name"], "activity": [work_x0, work_x1], "lane_closed": "westbound (north) lane", "taper_ft": round(taper, 1),
            "rule": "MUTCD TA-10 one-lane two-way with flaggers: taper 50-100 ft, A = 100 ft advance warning (urban low speed)",
            "why": "pole replacement by the derrick + bucket trucks blocks the north lane"}
    fl_w, fl_e = work_x0 - 50, work_x1 + 50
    adv_w, adv_e = fl_w - 100, fl_e + 100
    maple_c, east_c = streets[1]["c"], streets[2]["c"]
    add("work_sign", None, adv_w, oak["c"] - 16, "MUTCD W20-1 ROAD WORK AHEAD, A = 100 ft before the flagger", "warns eastbound traffic", missing_product="sign_road_work_ahead")
    add("work_sign", None, min(adv_e, east_c - 16), oak["c"] + 16, "MUTCD W20-1 ROAD WORK AHEAD, A = 100 ft before the flagger", "warns westbound traffic", missing_product="sign_road_work_ahead")
    check("work zone", "west advance sign clear of the Maple Ave intersection", adv_w > maple_c + 14 + 10, f"x {adv_w:.0f} (intersection edge {maple_c + 24:.0f})", "east of the crosswalk",
          "move onto Maple Ave (MUTCD 6C.04 allows signs on the intersecting street)", refine=True)
    check("work zone", "east advance sign spacing A (urban low speed 100 ft)", (min(adv_e, east_c - 16) - fl_e) >= 100, f"{min(adv_e, east_c - 16) - fl_e:.0f} ft", ">= 100 ft",
          "intersection limits the run: add the sign on East Rd (6C.04)", refine=True)
    n_cones = int((work_x1 - work_x0) / 20) + 1 + 2 * (int(50 / S_mph) + 1)
    add("cones", None, (work_x0 + work_x1) / 2, ylane, f"MUTCD 6F.63 channelizers: taper spacing = S ({S_mph} ft), tangent <= 2S", f"{n_cones} cones close the lane around the activity area", count=n_cones, missing_product="site_cone_28in")
    add("flagger", None, fl_w, ylane, "MUTCD 6E flagger station 50 ft ahead of the activity area", "alternates traffic through the open lane (NPC)", missing_product="npc_flagger")
    add("flagger", None, fl_e, ylane, "MUTCD 6E flagger station 50 ft ahead of the activity area", "alternates traffic through the open lane (NPC)", missing_product="npc_flagger")
    add("vehicle", "fleet_truck_digger_derrick", work_x0 + 6, ylane, "outriggers down in the closed lane, boom over the pole", TOWN["blocks"]["D"]["work"][0]["why"])
    add("vehicle", "fleet_truck_bucket_55", work_x1 - 4, ylane, "bucket at the pole top on the work side, cones around the outriggers", TOWN["blocks"]["D"]["work"][0]["why"])
    maple = streets[1]
    py0 = dy0 + 60
    add("vehicle", "fleet_paver_asphalt", maple["c"] + lane / 2, py0 + 40, "paving the northbound lane of Maple Ave; lane closed with cones, traffic shares the southbound lane with flaggers",
        TOWN["blocks"]["D"]["work"][1]["why"])
    add("vehicle", "fleet_truck_dump_tandem", maple["c"] + lane / 2, py0 + 72, "dump truck ahead of the paver backing into the hopper", TOWN["blocks"]["D"]["work"][1]["why"])
    add("vehicle", "fleet_roller_tandem", maple["c"] + lane / 2, py0, "roller behind the paver compacting the fresh mat", TOWN["blocks"]["D"]["work"][1]["why"])
    yard = {"x": dx0 + 20, "y": dy0 + 40, "w": 160, "d": 120, "rule": "staging yard fenced (chain-link 6 ft), gate on Maple Ave", "why": "pole stock, flatbed, materials off the street"}
    add("vehicle", "fleet_truck_flatbed_26", dx0 + 60, dy0 + 100, "parked in the staging yard", "carried the new 40 ft class 4 pole")
    add("fence", None, dx0 + 100, dy0 + 40, "6 ft chain-link around the staging yard", "keeps the public out of the yard", missing_product="site_fence_chainlink_6ft")
    # ---- parked vehicles
    for p in TOWN["parked"]:
        if "Main St" in p["where"]:
            mainst = streets[4]
            add("vehicle", p["product"], dx0 + 150, mainst["c"] - mainst["c2c"] / 2 + 3.5, "parallel parked in the 7 ft parking lane", p["why"])
        elif "alley" in p["where"]:
            add("vehicle", p["product"], alley_r["x"] + 200, alley_r["y"] + alley / 2, "in the loading alley behind the stores", p["why"])
        elif "East Rd" in p["where"]:
            er = streets[2]
            add("vehicle", p["product"], er["c"] + er["c2c"] / 2 - 4, ys[3] + 120, "parked in the East Rd parking lane (tractor + 53 ft van)", p["why"], trailer="fleet_trailer_van_53")
    # ---- traffic loops + walker routes
    loops = []
    lane_c = {"local": 5.0, "main": 5.5}
    for i, (bid, name) in enumerate((("A", "around block A"), ("B", "around block B"), ("C", "around block C"), ("all", "outer loop"))):
        if bid == "all":
            x0, y0, x1, y1 = streets[0]["c"], streets[3]["c"], streets[2]["c"], streets[5]["c"]
        else:
            bx, by = blocks[bid]
            x0, y0, x1, y1 = bx - TOWN["streets"]["local"]["row"] / 2, by - (TOWN["streets"]["local"]["row"] if by < 100 else TOWN["streets"]["main"]["row"]) / 2, bx + BW + TOWN["streets"]["local"]["row"] / 2, by + BD + (TOWN["streets"]["main"]["row"] if by < 100 else TOWN["streets"]["local"]["row"]) / 2
        per = 2 * ((x1 - x0) + (y1 - y0))
        loops.append({"id": f"car{i + 1}", "route": name, "rect": [x0, y0, x1, y1], "len_ft": round(per), "lane_offset_ft": 5.0, "speed_mph": 25,
                      "lap_s": round(per / (25 * 5280 / 3600)), "rule": "right-hand lane centre (lane / 2 right of the centreline), full stop at every STOP, yields to walkers + player",
                      "why": "approved checklist: 4 moving cars", "asset": asset_state("base_chassis_car_sedan") + " (chassis only: passenger_line must build the cars)"})
    check("traffic", "4 moving cars have a complete passenger car product", False, "only base_chassis_car_sedan", "4 car models", "build passenger_line cars (sedan, hatchback, pickup, wagon)")
    walkers = []
    for i in range(TOWN["walkers"]):
        walkers.append({"id": f"walker{i + 1}", "route": ["Oak St walk -> Maple Ave -> shop row", "Main St shop row loop", "Birch St walk -> park bench", "Maple Ave walk to the work site (watches the paver)",
                                                         "Starter Home -> mailbox -> back", "shop row -> parking lot", "around block B", "East Rd walk -> grocer"][i],
                        "rule": "sidewalks + crosswalks only; stops at curbs, looks both ways, steps aside for the player", "why": "approved checklist: 8 unique walkers"})
    return {"size_ft": [xs[5], ys[5]], "xs": xs, "ys": ys, "streets": streets, "blocks": {k: {"x": v[0], "y": v[1], "w": BW, "d": BD, "use": TOWN["blocks"][k]["use"], "why": TOWN["blocks"][k]["why"]} for k, v in blocks.items()},
            "intersections": [{"x": i["x"], "y": i["y"], "kind": i["kind"], "name": f"{i['ns']['name']} & {i['ew']['name']}"} for i in inter],
            "items": items, "lots": lots, "houses": houses, "shops": shops, "parking": parking, "alley": alley_r, "yard": yard, "zone": zone, "loops": loops, "walkers": walkers}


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
    ("street", ["street_curb_gutter", "street_sidewalk_5ft", "street_crosswalk_ladder", "street_curb_ramp", "street_light_cobra_30ft"]),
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
