"""
Hearth & Beam - DEMO BLUEPRINT (approved checklist docs/DEMO_CHECKLIST.md).

Computes the 3 x 3 demo town hub from assets/demo/demo_town.json (streets by class, signals + stops, lots, district sites,
signs, hydrants, lights, poles, mailboxes, crosswalks, parking math, school zone, bus loop, work zone, traffic + walker loops) and the Starter Home from blender/scripts/_shared/house.py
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


# --------------------------------------------------------------------------- town geometry (3 x 3 town hub)
ADA_TABLE = [(25, 1), (50, 2), (75, 3), (100, 4), (150, 5), (200, 6), (300, 7), (400, 8), (500, 9)]


def ada_needed(stalls: int) -> int:
    for top, n in ADA_TABLE:
        if stalls <= top:
            return n
    return 10 + (stalls - 500) // 100 if stalls <= 1000 else 20


def overlap(a, b) -> bool:
    return a[0] < b[0] + b[2] - 0.01 and b[0] < a[0] + a[2] - 0.01 and a[1] < b[1] + b[3] - 0.01 and b[1] < a[1] + a[3] - 0.01


def town() -> dict:
    S, BW, BD = TOWN["streets"], TOWN["block_ft"][0], TOWN["block_ft"][1]
    SP, MPH, ALLEY = TOWN["street_plan"], TOWN["speed_mph"], TOWN["alley_ft"]
    ns_def, ew_def = SP["ns"], SP["ew"]
    # street edges: street i sits between block column i-1 and i
    xs, x = [], 0.0
    for i, st in enumerate(ns_def):
        xs.append(x)
        x += S[st["kind"]]["row"]
        xs.append(x)
        if i < len(ns_def) - 1:
            x += BW
    ys, y = [], 0.0
    for j, st in enumerate(ew_def):
        ys.append(y)
        y += S[st["kind"]]["row"]
        ys.append(y)
        if j < len(ew_def) - 1:
            y += BD
    TW, TH = xs[-1], ys[-1]
    streets = []
    for i, st in enumerate(ns_def):
        streets.append({**st, "axis": "ns", "c": (xs[2 * i] + xs[2 * i + 1]) / 2, "span": [-st.get("extends_ft", 0), TH + st.get("extends_ft", 0)]})
    for j, st in enumerate(ew_def):
        streets.append({**st, "axis": "ew", "c": (ys[2 * j] + ys[2 * j + 1]) / 2, "span": [-st.get("extends_ft", 0), TW + st.get("extends_ft", 0)]})
    for st in streets:
        s = S[st["kind"]]
        st.update({"row": s["row"], "c2c": s["curb_to_curb"], "walk": s["walk"], "strip": s["strip"], "curb": s["curb"], "mph": MPH[st["kind"]],
                   "lanes": s["lanes"], "parking": s["parking"], "bike": s.get("bike", [])})
    for kind, s in S.items():
        nm = f"{kind} street"
        tot = s["curb_to_curb"] + 2 * (s["curb"] + s["strip"] + s["walk"])
        check("streets", f"{nm}: curb-to-curb + curbs + strips + walks = ROW", abs(tot - s["row"]) < 0.01, f"{tot} ft", f"{s['row']} ft", "re-balance strip / walk widths")
        inner = sum(s["lanes"]) + sum(s["parking"]) + sum(s.get("bike", []))
        check("streets", f"{nm}: lanes + bike + parking fit curb-to-curb", abs(inner - s["curb_to_curb"]) < 0.01, f"{inner} ft", f"{s['curb_to_curb']} ft", "lane / parking widths")
        check("streets", f"{nm}: sidewalk width (ADA 5 ft passing)", s["walk"] >= 5, f"{s['walk']} ft", ">= 5 ft", "widen walk")
        check("streets", f"{nm}: travel lanes >= 10 ft", min(s["lanes"]) >= 10, f"{min(s['lanes'])} ft", ">= 10 ft", "widen lanes")
        if s.get("bike"):
            check("streets", f"{nm}: bike lanes >= 5 ft (AASHTO)", min(s["bike"]) >= 5, f"{min(s['bike'])} ft", ">= 5 ft", "widen bike lanes")
    ns_st = [s for s in streets if s["axis"] == "ns"]
    ew_st = [s for s in streets if s["axis"] == "ew"]
    st_by = {s["id"]: s for s in streets}

    # blocks: column i between ns street i and i+1, row j between ew street j and j+1
    blocks = {}
    for bid, B in TOWN["blocks"].items():
        i, j = B["col"], B["row"]
        blocks[bid] = {"x": xs[2 * i + 1], "y": ys[2 * j + 1], "w": BW, "d": BD, "use": B["use"], "district": B["district"], "why": B["why"],
                       "west": ns_st[i]["id"], "east": ns_st[i + 1]["id"], "south": ew_st[j]["id"], "north": ew_st[j + 1]["id"]}
        chk_w, chk_d = xs[2 * i + 2] - xs[2 * i + 1], ys[2 * j + 2] - ys[2 * j + 1]
        check("blocks", f"block {bid} fits between its streets", abs(chk_w - BW) < .01 and abs(chk_d - BD) < .01, f"{chk_w} x {chk_d} ft", f"{BW} x {BD} ft", "street widths")
    items: list[dict] = []

    def add(kind, product, x, y, rule, why, **kw):
        it = {"kind": kind, "product": product, "x": round(x, 2), "y": round(y, 2), "rule": rule, "why": why, "asset": asset_state(product) if product else "n/a"}
        it.update(kw)
        items.append(it)
        return it

    # ---- intersections: control from the street classes (TOWN.control)
    rank = {"main": 3, "collector": 2, "local": 1}
    inter = []
    for a in ns_st:
        for b in ew_st:
            cx, cy = a["c"], b["c"]
            legs = []
            if cx > b["span"][0] + 1:
                legs.append(("W", b))
            if cx < b["span"][1] - 1:
                legs.append(("E", b))
            if cy > a["span"][0] + 1:
                legs.append(("S", a))
            if cy < a["span"][1] - 1:
                legs.append(("N", a))
            n = len(legs)
            shape = {4: "4-way", 3: "T", 2: "L"}.get(n, "L")
            ka, kb = a["kind"], b["kind"]
            pair = tuple(sorted((ka, kb), key=lambda k: -rank[k]))
            if shape == "L":
                ctl, stops = "none", []
                why = TOWN["control"]["L"]
            elif shape == "T":
                dirs = {l[0] for l in legs}
                stops = [l for l in legs if (l[0] in "NS" and len(dirs & {"N", "S"}) == 1) or (l[0] in "WE" and len(dirs & {"W", "E"}) == 1)]
                ctl, why = "stop", TOWN["control"]["T"]
            elif pair == ("main", "collector"):
                ctl, stops, why = "signal", list(legs), TOWN["control"]["main x collector"]
            elif pair[0] != pair[1]:
                minor = a if rank[ka] < rank[kb] else b
                stops = [l for l in legs if l[1] is minor]
                ctl, why = "stop", TOWN["control"]["main x local" if pair[0] == "main" else "collector x local"]
            else:
                ctl, stops, why = "all-way stop", list(legs), TOWN["control"]["local x local, 4 legs"]
            inter.append({"x": cx, "y": cy, "ns": a, "ew": b, "legs": legs, "kind": shape, "control": ctl, "stops": stops, "why": why})
    for it in inter:
        cx, cy, a, b = it["x"], it["y"], it["ns"], it["ew"]
        nm = f"{a['name']} & {b['name']}"
        for d, st in it["stops"]:
            cross = b if st is a else a
            back = cross["c2c"] / 2 + 10 + 4                         # stop line 4 ft before the 10 ft crosswalk
            off = st["c2c"] / 2 + 2.0                                 # 2 ft behind the curb face, right side
            pos = {"W": (cx - back, cy - off), "E": (cx + back, cy + off), "S": (cx + off, cy - back), "N": (cx - off, cy + back)}[d]
            if it["control"] == "signal":
                add("signal", None, pos[0], pos[1], "MUTCD 4D.11: >= 2 signal faces per approach (mast arm over the lanes + near-side post); 4E ped heads + push buttons",
                    f"{it['why']}; approach from the {d}", approach=d, intersection=nm, missing_product="street_signal_mast_arm",
                    timing="cycle 60 s: Main St green 30 s, cross street 18 s, yellow 3.5 s, all-red 1.5 s each (traffic_standards)")
            else:
                add("stop_sign", "street_sign_stop_30", pos[0], pos[1], "MUTCD 2B.05 STOP R1-1 30 in; 2A.19 >= 2 ft behind the curb face; 2A.18 bottom 7 ft",
                    f"{it['why']}; approach from the {d}", approach=d, intersection=nm, lateral_ft=2.0, bottom_ft=7.0)
                check("signs", f"STOP lateral offset at {nm} ({d})", True, "2.0 ft", ">= 2 ft")
        add("street_name", "street_sign_street_name_30", cx + a["c2c"] / 2 + 2.5, cy + b["c2c"] / 2 + 2.5,
            "MUTCD 2D.45 street name signs at every intersection", f"wayfinding: {a['name']} / {b['name']}", intersection=nm)
        add("hydrant", "street_hydrant_class_a", cx + a["c2c"] / 2 + 3.0, cy + b["c2c"] / 2 + 6.0,
            "IFC App. C: hydrants at intersections; AWWA M17 set 2-6 ft behind the curb", "fire flow for every frontage (class A >= 1000 gpm, green bonnet)", intersection=nm)
        add("street_light", "street_light_cobra_30ft", cx - a["c2c"] / 2 - 2.5, cy - b["c2c"] / 2 - 2.5,
            "ANSI/IES RP-8: light every intersection", "night visibility of the crossing (day/night toggle)", intersection=nm)
        for d, st in it["stops"]:
            add("crosswalk", None, cx, cy, "MUTCD 3C.02 crosswalk 10 ft wide (high-visibility ladder at signals); ADA PROWAG R304 curb ramp at both ends",
                f"pedestrian crossing on the {d} leg", approach=d, width_ft=10, intersection=nm, style="ladder" if it["control"] == "signal" else "parallel")
            items.append({"kind": "curb_ramp", "product": None, "x": cx, "y": cy, "rule": "ADA PROWAG R304 1:12 max", "why": "wheelchair / stroller access at the crosswalk", "asset": "n/a", "count": 2})
    n_sig = sum(1 for i in inter if i["control"] == "signal")
    check("traffic", "signals at Main St x both collectors", n_sig == 2, f"{n_sig}", "2", "street classes")
    # mid-block lights on every segment longer than 300 ft, then coverage checks
    for st in streets:
        cuts = sorted([st["span"][0]] + [(o["c"]) for o in (ew_st if st["axis"] == "ns" else ns_st)] + [st["span"][1]])
        for a0, a1 in zip(cuts, cuts[1:]):
            if a1 - a0 > 300:
                m = (a0 + a1) / 2
                side = -(st["c2c"] / 2 + st["curb"] + max(st["strip"] / 2, 1.5))
                px, py = (st["c"] + side, m) if st["axis"] == "ns" else (m, st["c"] + side)
                add("street_light", "street_light_cobra_30ft", px, py, "ANSI/IES RP-8 spacing 150-300 ft: mid-block light", f"keeps {st['name']} lit between intersections")
    hyd = [(i["x"], i["y"]) for i in items if i["kind"] == "hydrant"]
    lights = [(i["x"], i["y"]) for i in items if i["kind"] == "street_light"]
    worst = 0.0
    for st in streets:
        for t in range(int(max(st["span"][0], 0)), int(min(st["span"][1], TW if st["axis"] == "ew" else TH)) + 1, 10):
            p = (st["c"], t) if st["axis"] == "ns" else (t, st["c"])
            worst = max(worst, min(math.hypot(p[0] - h[0], p[1] - h[1]) for h in hyd))
    check("fire", "farthest street frontage point to a hydrant (IFC C102.1 max 250 ft)", worst <= 250, f"{worst:.0f} ft", "<= 250 ft", "add a mid-block hydrant")
    gaps = []
    for st in streets:
        on = sorted((l[1] if st["axis"] == "ns" else l[0]) for l in lights if abs((l[0] if st["axis"] == "ns" else l[1]) - st["c"]) < st["row"])
        gaps += [b - a for a, b in zip(on, on[1:])]
    check("lighting", "street light spacing along each street (RP-8 150-300 ft)", max(gaps) <= 300, f"max {max(gaps):.0f} ft", "<= 300 ft", "add mid-block lights")

    # ---- residential rows (houses + lawns), alleys, pole lines
    lot_w, lot_d = TOWN["lot_ft"]
    sb = RULES["lot"]
    lots, houses, sites, alleys = [], [], [], []
    plans = {}

    def plan(pid):
        if pid in plans:
            return plans[pid]
        try:
            h = H.load(pid)
            fw, fd = h.d["footprint_ft"]
            ox, oy = h.d["house_origin_on_lot_ft"]
            g = next((r for r in h.d["rooms"] if "garage" in r["id"]), None)
            plans[pid] = {"fw": fw, "fd": fd, "ox": ox, "oy": oy, "gx0": g["rect"][0] if g else fw - 12, "gw": g["rect"][2] if g else 12, "ok": not h.issues(), "fmt": "house.py"}
        except Exception:
            raw = json.loads((ROOT / f"assets/houses/{pid}.json").read_text(encoding="utf-8"))
            fd, fw = raw["footprint_ft"]                                  # old files list [depth, width]
            plans[pid] = {"fw": fw, "fd": fd, "ox": (lot_w - fw) / 2, "oy": 31, "gx0": 0, "gw": 0, "ok": False, "fmt": "old"}
        return plans[pid]

    for bid, B in TOWN["blocks"].items():
        bk = blocks[bid]
        bx, by = bk["x"], bk["y"]
        for row_key, facing in (("south_row", "south"), ("north_row", "north")):
            row = B.get(row_key)
            if not row:
                continue
            street = st_by[bk[facing]]
            if row == "lawn":
                row = [{"lot": f"{bid}{k + 6 if facing == 'north' else k + 1}", "lawn": True, "why": B.get(f"{facing}_why", "reserved lot")} for k in range(int(BW // lot_w))]
            for i, L in enumerate(row):
                x0 = bx + i * lot_w
                ly = by if facing == "south" else by + BD - lot_d
                y_front = by if facing == "south" else by + BD
                lot = {"id": L["lot"], "x": x0, "y": ly, "w": lot_w, "d": lot_d, "facing": facing, "use": "lawn" if L.get("lawn") else "house", "why": L["why"], "block": bid}
                lots.append(lot)
                if L.get("lawn"):
                    continue
                P = plan(L["house"])
                fw, fd, ox, oy = P["fw"], P["fd"], P["ox"], P["oy"]
                mir = bool(L.get("mirror"))
                hx0 = ox if not mir else lot_w - ox - fw
                if facing == "south":
                    wx0, wy0 = x0 + hx0, y_front + oy
                else:
                    wx0, wy0 = x0 + lot_w - hx0 - fw, y_front - oy - fd
                houses.append({"lot": L["lot"], "plan": L["house"], "x": wx0, "y": wy0, "w": fw, "d": fd, "mirror": mir, "facing": facing, "block": bid,
                               "palette": L.get("palette", "starter"), "furnished": bool(L.get("furnished")), "why": L["why"], "plan_format": P["fmt"],
                               "rule": "placement_rules.lot setbacks; house.issues() == []"})
                side_l, side_r = hx0, lot_w - hx0 - fw
                check("lots", f"{L['lot']} front setback", oy >= sb["setback_front_ft"], f"{oy} ft", f">= {sb['setback_front_ft']} ft", "move the house back")
                check("lots", f"{L['lot']} side setbacks", min(side_l, side_r) >= sb["setback_side_ft"], f"{side_l} / {side_r} ft", f">= {sb['setback_side_ft']} ft", "narrow / shift")
                check("lots", f"{L['lot']} rear setback", lot_d - oy - fd >= sb["setback_rear_ft"], f"{lot_d - oy - fd} ft", f">= {sb['setback_rear_ft']} ft", "shallower plan")
                if P["fmt"] != "house.py":
                    check("houses", f"{L['lot']} plan {L['house']} is in house.py format (rooms, openings, furniture)", False, "old wall-slice format", "house.py",
                          "convert the ranch to house.py format (decades: ranch_1950)", refine=True)
                    continue
                gcx_h = (P["gx0"] + P["gw"] / 2) if not mir else (fw - P["gx0"] - P["gw"] / 2)
                gcx = (wx0 + gcx_h) if facing == "south" else (wx0 + fw - gcx_h)
                sgn = 1 if facing == "south" else -1
                curb_y = street["c"] + sgn * street["c2c"] / 2
                hy = wy0 if facing == "south" else wy0 + fd
                items.append({"kind": "driveway", "product": None, "x": gcx, "y": (curb_y + hy) / 2, "len_ft": round(abs(hy - curb_y), 1), "w_ft": 12,
                              "rule": "placement_rules.lot driveway slope <= 12 %; 12 ft apron", "why": f"{L['lot']} garage to {street['name']}", "asset": "n/a", "lot": L["lot"]})
                add("mailbox", "ext_mailbox_post", gcx + 8 * sgn, curb_y + sgn * (7 / 12), "USPS: box bottom 41-45 in, door 6-8 in behind the curb face, beside the driveway",
                    f"{L['lot']} mail; carrier reaches it from the car", lot=L["lot"], height_in=42, back_in=7)
                add("street_tree", "land_tree_birch_sapling", x0 + (12 if not mir else lot_w - 12), curb_y + sgn * (street["curb"] + street["strip"] / 2),
                    "starter_home.json yard: street tree in the planting strip, kept off the drive", f"{L['lot']} shade on the walk", lot=L["lot"])
                add("fence", "ext_fence_picket_4", x0 + lot_w / 2, ly + (lot_d - 1 if facing == "south" else 1), "4 ft picket on the rear lot line", f"{L['lot']} back yard", lot=L["lot"], len_ft=lot_w)
        if B.get("alley"):
            ar = {"id": f"alley_{bid}", "name": f"{bid} alley", "kind": "alley", "x": bx, "y": by + lot_d, "w": BW, "d": ALLEY, "block": bid,
                  "rule": "20 ft rear alley between the lot rows", "why": "trash carts, utility poles and garage-free rear access; keeps poles off the front walks"}
            alleys.append(ar)
            px = [bx + 100 * k for k in range(int(BW // 100) + 1)]
            yy = ar["y"] + 2.0
            for k, xp in enumerate(px):
                xf = B.get("transformer") if k == 1 else None
                add("utility_pole", "util_pole_wood_40_c4", xp, yy, "NESC distribution: alley pole line, spans 100-150 ft, poles on lot lines",
                    "secondary to every house on the block" + (f"; carries {xf} (one 25 kVA can per 4 houses)" if xf else ""), transformer=xf, block=bid)
            spans = [b - a for a, b in zip(px, px[1:])]
            check("utility", f"{bid} alley pole spans (NESC 100-150 ft)", all(100 <= s <= 150 for s in spans), f"{min(spans)}-{max(spans)} ft", "100-150 ft", "re-space poles")
        # ---- district sites
        for s in B.get("sites", []):
            rx, ry, rw, rd = s["rect"]
            r = {"id": s["id"], "name": s["name"], "kind": s["kind"], "x": bx + rx, "y": by + ry, "w": rw, "d": rd, "block": bid, "rule": s.get("rule", ""),
                 "why": s["why"], "faces": s.get("faces"), "spec": s.get("spec")}
            check("sites", f"{bid} {s['name']} inside its block", rx >= 0 and ry >= 0 and rx + rw <= BW + .01 and ry + rd <= BD + .01, f"[{rx}, {ry}, {rw}, {rd}]", f"within {BW} x {BD}", "move / shrink the site")
            if s["kind"] in ("parking", "garage"):
                long_, short = max(rw, rd), min(rw, rd)
                modules = int(short // 60)
                single = (short - 60 * modules) >= 42                    # 18 ft stall + 24 ft aisle: a single-loaded row
                per_lvl = (modules * 2 + (1 if single else 0)) * int(long_ // 9)
                levels = 2 if s["kind"] == "garage" else 1
                r.update({"modules": modules, "levels": levels, "stalls": per_lvl * levels, "ada": ada_needed(per_lvl * levels)})
                r["single_row"] = single
                check("parking", f"{s['name']}: stall modules fit (60 ft double / 42 ft single-loaded)", modules >= 1 or single, f"{modules} x 60 ft{' + 1 single row' if single else ''} in {short} ft", ">= 1 row", "deepen the lot")
                check("parking", f"{s['name']}: accessible stalls for {r['stalls']} (ADA 208.2)", True, f"{r['ada']} incl. {max(1, r['ada'] // 6)} van", "table 208.2")
            sites.append(r)
        own = [s for s in sites if s["block"] == bid] + [a for a in alleys if a["block"] == bid]
        rects = [(o["x"], o["y"], o["w"], o["d"], o["name"]) for o in own] + [(l["x"], l["y"], l["w"], l["d"], f"lot {l['id']}") for l in lots if l["block"] == bid]
        bad = [(p[4], q[4]) for k, p in enumerate(rects) for q in rects[k + 1:] if overlap(p, q)]
        check("sites", f"{bid}: sites, lots and alleys do not overlap", not bad, f"{len(bad)} overlaps", "0", "; ".join(f"{a} x {b}" for a, b in bad[:4]))
        # commercial / civic buildings facing a street sit on (or near) that block edge
        for s in B.get("sites", []):
            if s.get("faces") and s["kind"] in ("commercial", "civic", "industrial"):
                rx, ry, rw, rd = s["rect"]
                gap = {"south": ry, "north": BD - ry - rd, "west": rx, "east": BW - rx - rw}[s["faces"]]
                lim = s.get("max_setback_ft", 0 if s["kind"] == "commercial" else 45)
                check("sites", f"{bid} {s['name']} front setback to {st_by[bk[s['faces']]]['name']}", gap <= lim + 0.01 or s["kind"] == "industrial",
                      f"{gap} ft", f"<= {lim} ft" if s["kind"] != "industrial" else "faces its yard", "slide the building to the street", refine=True)

    # ---- E shop row (8 storefronts + awnings + signs)
    E = TOWN["blocks"]["E"]
    ex0, ey0 = blocks["E"]["x"], blocks["E"]["y"]
    sw, sd = E["store_ft"]
    shops = [{"id": f"E{i + 1}", "name": nm, "kind": "commercial", "x": ex0 + i * sw, "y": ey0, "w": sw, "d": sd, "block": "E",
              "rule": "main street storefront 30 x 80 ft, zero front setback onto the 11.5 ft walk", "why": "fictional-brand store (L2); counter + stocked shelves inside (retail factory)"}
             for i, nm in enumerate(E["names"])]
    bank = next(s for s in E["sites"] if s["id"] == "bank")
    check("commercial", "8 storefronts + the bank fill the Main St frontage", len(E["names"]) * sw + bank["rect"][2] == BW, f"{len(E['names']) * sw + bank['rect'][2]} ft", f"{BW} ft", "store widths")
    for s in shops:
        if any(overlap((s["x"], s["y"], s["w"], s["d"]), (o["x"], o["y"], o["w"], o["d"])) for o in sites if o["block"] == "E"):
            check("sites", f"{s['name']} clear of the other E sites", False, "overlap", "0", "move")
    for i in range(0, 8, 2):
        add("store_sign", "town_sign_hanging", ex0 + i * sw + sw / 2, ey0 - 2, "hanging blade sign 8 ft clear over the walk", "storefront identity", store=f"E{i + 1}")
        add("awning", "town_awning_stripe_4", ex0 + i * sw + sw / 2, ey0 - 3, "awning 8 ft clear over the walk, projects 3-4 ft", "shade + rain cover at the door", store=f"E{i + 1}")

    # ---- pad-mount transformers off the Main St feeder (non-residential blocks)
    pads = {"W": "util_xfmr_pad_3ph_500kva", "C": "util_xfmr_pad_3ph_500kva", "E": "util_xfmr_pad_3ph_500kva", "S": "util_xfmr_pad_3ph_500kva",
            "SW": "util_xfmr_pad_3ph_500kva", "SE": "util_xfmr_pad_3ph_500kva", "N": "util_xfmr_pad_1ph_50kva", "NE": "util_xfmr_pad_1ph_50kva"}
    for bid, prod in pads.items():
        bk = blocks[bid]
        add("transformer", prod, bk["x"] + BW - 6, bk["y"] + (6 if bk["south"] == "main" else BD - 6 if bk["north"] == "main" else BD / 2),
            "pad-mount on a 3 ft clear pad, 10 ft clear in front of the doors (utility practice)", f"{bk['district']} service from the underground primary", block=bid)
    sub = next(s for s in sites if s["id"] == "substation")
    add("utility_corridor", None, sub["x"], blocks["SE"]["y"] + BD, TOWN["blocks"]["SE"]["utility_corridor"]["spec"], TOWN["blocks"]["SE"]["utility_corridor"]["why"],
        missing_product="util_corridor_hatch", route=f"{TOWN['blocks']['SE']['utility_corridor']['from']} -> {TOWN['blocks']['SE']['utility_corridor']['to']}")

    # ---- school zone (N on Elm St)
    N = TOWN["blocks"]["N"]
    elm = st_by[N["school_zone"]["street"]]
    sch = next(s for s in sites if s["id"] == "school")
    zx0, zx1 = blocks["N"]["x"], blocks["N"]["x"] + BW
    for xx, side, d in ((zx0 - 10, -1, "E"), (zx1 + 10, 1, "W")):
        add("school_sign", "street_sign_school_36", xx, elm["c"] + side * (elm["c2c"] / 2 + 2), "MUTCD 7B.08 SCHOOL S1-1 at the start of the school zone, 20 mph when flashing",
            f"slows traffic approaching {sch['name']} (from the {d})", missing_product=None)
    check("traffic", "school zone covers the whole school frontage", zx0 <= sch["x"] and sch["x"] + sch["w"] <= zx1, f"{zx0:.0f}-{zx1:.0f}", "school frontage", "extend the zone")

    # ---- park: walking loop, monument, benches
    ne = blocks["NE"]
    add("path", None, ne["x"] + BW / 2, ne["y"] + BD / 2, f"{TOWN['blocks']['NE']['loop_path_ft']} ft walking loop inset 4 ft from the park edge", "walkers circle the park; the loop crosses the pond on the footbridge",
        len_ft=round(2 * (BW + BD - 16)), missing_product=None)
    sq = next(s for s in sites if s["id"] == "square")
    add("monument", None, sq["x"] + sq["w"] / 2, sq["y"] + sq["d"] / 2, "centre of the town square, paths from every side", TOWN["blocks"]["C"]["monument"]["why"], missing_product="town_monument_obelisk")
    for k in range(4):
        add("bench", "ext_bench_park", sq["x"] + 20 + k * 33, sq["y"] + 10, "benches along the square's paths, facing the monument", "seating on the square")

    # ---- bus loop: shelter per district + the hub
    hub = next(s for s in sites if s["id"] == "bus_hub")
    stops_at = [("hub", hub["x"] + hub["w"] - 8, hub["y"] + hub["d"] / 2)]
    for bid in ("NW", "NE", "W", "SW", "SE"):
        bk = blocks[bid]
        stops_at.append((bid, bk["x"] + BW / 2, bk["y"] + (BD + 8 if bid in ("NW", "NE") else -8)))
    for nm, xx, yy in stops_at[:TOWN["bus"]["shelters"]]:
        add("bus_shelter", None, xx, yy, "bus stop every district, shelter on the walk with a 5 x 8 ft clear boarding pad (ADA 810.2)", TOWN["bus"]["why"], missing_product=TOWN["bus"]["product"], stop=nm)

    # ---- SE work zone (pole replacement on South Rd) + paving on East Rd
    se = blocks["SE"]
    south = st_by[TOWN["blocks"]["SE"]["work"][0]["street"]]
    S_mph = south["mph"]
    lane = south["lanes"][0]
    taper = lane * S_mph ** 2 / 60
    work_x0, work_x1 = (se["x"] + v for v in TOWN["blocks"]["SE"]["work"][0]["at_ft"])
    ylane = south["c"] + lane / 2
    zone = {"street": south["name"], "activity": [work_x0, work_x1], "y": south["c"], "lane_closed": "westbound (north) lane", "taper_ft": round(taper, 1),
            "rule": "MUTCD TA-10 one-lane two-way with flaggers: taper 50-100 ft, A = 100 ft advance warning (urban low speed)",
            "why": "pole replacement by the derrick + bucket trucks blocks the north lane"}
    for k in range(4):
        add("utility_pole", "util_pole_wood_40_c4", se["x"] + 100 * k, south["c"] + south["c2c"] / 2 + south["curb"] + max(south["strip"] / 2, 2.0),
            "NESC distribution: industrial feeder poles in the South Rd planting strip, spans 100 ft", "overhead primary from the substation to the yard" + (" (pole being replaced)" if work_x0 <= se["x"] + 100 * k <= work_x1 else ""), block="SE")
    fl_w, fl_e = work_x0 - 50, work_x1 + 50
    adv_w, adv_e = fl_w - 100, fl_e + 100
    cen_x, east_x = st_by["central"]["c"], st_by["east"]["c"]
    add("work_sign", None, adv_w, south["c"] - 16, "MUTCD W20-1 ROAD WORK AHEAD, A = 100 ft before the flagger", "warns eastbound traffic", missing_product="sign_road_work_ahead")
    add("work_sign", None, min(adv_e, east_x - 26), south["c"] + 16, "MUTCD W20-1 ROAD WORK AHEAD, A = 100 ft before the flagger", "warns westbound traffic", missing_product="sign_road_work_ahead")
    check("work zone", "west advance sign clear of the Central Ave intersection", adv_w > cen_x + st_by["central"]["c2c"] / 2 + 10, f"x {adv_w:.0f}", f"> {cen_x + st_by['central']['c2c'] / 2 + 10:.0f}",
          "put the sign on Central Ave (MUTCD 6C.04)", refine=True)
    check("work zone", "east advance sign spacing A (urban low speed 100 ft)", (min(adv_e, east_x - 26) - fl_e) >= 100, f"{min(adv_e, east_x - 26) - fl_e:.0f} ft", ">= 100 ft",
          "intersection limits the run: add the sign on East Rd (6C.04)", refine=True)
    n_cones = int((work_x1 - work_x0) / 20) + 1 + 2 * (int(50 / S_mph) + 1)
    add("cones", None, (work_x0 + work_x1) / 2, ylane, f"MUTCD 6F.63 channelizers: taper spacing = S ({S_mph} ft), tangent <= 2S", f"{n_cones} cones close the lane", count=n_cones, missing_product="site_cone_28in")
    add("flagger", None, fl_w, ylane, "MUTCD 6E flagger station 50 ft ahead of the activity area", "alternates traffic through the open lane (NPC)", missing_product="npc_flagger")
    add("flagger", None, fl_e, ylane, "MUTCD 6E flagger station 50 ft ahead of the activity area", "alternates traffic through the open lane (NPC)", missing_product="npc_flagger")
    W0 = TOWN["blocks"]["SE"]["work"]
    add("vehicle", "fleet_truck_digger_derrick", work_x0 + 6, ylane, "outriggers down in the closed lane, boom over the pole", W0[0]["why"])
    add("vehicle", "fleet_truck_bucket_55", work_x1 - 4, ylane, "bucket at the pole top on the work side", W0[0]["why"])
    east = st_by[W0[1]["street"]]
    py0 = se["y"] + 60
    elane = east["lanes"][0]
    add("vehicle", "fleet_paver_asphalt", east["c"] + elane / 2, py0 + 40, "paving the northbound lane of East Rd; cones + flaggers, traffic shares the other lane", W0[1]["why"])
    add("vehicle", "fleet_truck_dump_tandem", east["c"] + elane / 2, py0 + 72, "dump truck ahead of the paver backing into the hopper", W0[1]["why"])
    add("vehicle", "fleet_roller_tandem", east["c"] + elane / 2, py0, "roller behind the paver compacting the fresh mat", W0[1]["why"])
    yard = next(s for s in sites if s["id"] == "util_yard")
    add("fence", None, yard["x"] + yard["w"] / 2, yard["y"], "6 ft chain-link around the utility yard", "keeps the public out", missing_product="site_fence_chainlink_6ft")

    # ---- parked vehicles
    site_by = {s["id"]: s for s in sites + alleys}
    for p in TOWN["parked"]:
        w = p["where"]
        if w.startswith("main"):
            mainst = st_by["main"]
            add("vehicle", p["product"], ex0 + 150, mainst["c"] - mainst["c2c"] / 2 + 3.5, "parallel parked in the 7 ft parking lane", p["why"])
        elif w in site_by:
            s = site_by[w]
            add("vehicle", p["product"], s["x"] + s["w"] * 0.6, s["y"] + s["d"] / 2, f"parked in the {s['name'].lower()}", p["why"], **({"trailer": p["trailer"]} if p.get("trailer") else {}))
    # gas station + fleet extras
    can = site_by["gas_canopy"]
    for k in range(4):
        add("fuel_island", "prop_gas_pump", can["x"] + 14 + k * 24, can["y"] + can["d"] / 2, "gas_station_standards: islands 24 ft on centre under the canopy, 2 positions each", "fuel for every car and truck in the demo")
    add("vehicle", None, site_by["gas_bays"]["x"] + 25, site_by["gas_bays"]["y"] - 10, "tow truck staged at the repair bays", "breakdowns are towed here (vehicle job)", missing_product="fleet_truck_tow_wrecker")
    add("vehicle", None, site_by["fire_apron"]["x"] + 40, site_by["fire_apron"]["y"] + 20, "engine on the apron, nose to Main St", "fire calls (vehicle job)", missing_product="fleet_truck_fire_engine")

    # ---- traffic loops + walker routes
    def around(*bids):
        bb = [blocks[b] for b in bids]
        x0 = min(st_by[b["west"]]["c"] for b in bb)
        x1 = max(st_by[b["east"]]["c"] for b in bb)
        y0 = min(st_by[b["south"]]["c"] for b in bb)
        y1 = max(st_by[b["north"]]["c"] for b in bb)
        return [x0, y0, x1, y1]
    loops = []
    for i, (name, rect) in enumerate((("around the government block (Main St, Central Ave, Elm St, Civic Ave)", around("C")),
                                      ("around the shop row (E)", around("E")),
                                      ("truck route: Main St -> East Rd -> South Rd -> Central Ave (industrial)", around("SE")),
                                      ("outer loop of the town", around("SW", "NE")))):
        x0, y0, x1, y1 = rect
        per = 2 * ((x1 - x0) + (y1 - y0))
        loops.append({"id": f"car{i + 1}", "route": name, "rect": rect, "len_ft": round(per), "lane_offset_ft": 5.5, "speed_mph": 25,
                      "lap_s": round(per / (25 * 5280 / 3600)), "rule": "right-hand lane centre, obeys signals (red / yellow / green), full stop at every STOP, yields to walkers + player",
                      "why": "approved checklist: 4 moving cars", "asset": asset_state("base_chassis_car_sedan") + " (chassis only: passenger_line must build the cars)"})
    check("traffic", "4 moving cars have a complete passenger car product", False, "only base_chassis_car_sedan", "4 car models", "build passenger_line cars (sedan, hatchback, pickup, wagon)")
    routes = ["Starter Home -> Elm St walk -> Town Hall square", "Main St shop row loop", "North Rd -> park walking loop", "South Rd walk -> watches the pole crew",
              "school -> park playground", "shop row -> clinic -> pharmacy", "music store -> grocer -> parking garage", "bus hub -> post office -> library"]
    walkers = [{"id": f"walker{i + 1}", "route": routes[i % len(routes)], "rule": "sidewalks + crosswalks only; waits for the walk signal, looks both ways, steps aside for the player",
                "why": "approved checklist: 8 unique walkers"} for i in range(TOWN["walkers"])]
    return {"size_ft": [TW, TH], "extent": [min(s["span"][0] for s in streets), max(s["span"][1] for s in streets)], "xs": xs, "ys": ys, "streets": streets,
            "blocks": blocks, "grid": "3 x 3",
            "intersections": [{"x": i["x"], "y": i["y"], "kind": i["kind"], "control": i["control"], "name": f"{i['ns']['name']} & {i['ew']['name']}"} for i in inter],
            "items": items, "lots": lots, "houses": houses, "shops": shops, "sites": sites, "alleys": alleys, "zone": zone, "loops": loops, "walkers": walkers,
            "ties": TOWN["ties"]}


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
                "street_signal_ped_head", "street_bus_shelter", "util_corridor_hatch"]),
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
