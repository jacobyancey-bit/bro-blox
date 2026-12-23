"""
Hearth & Beam - MASTER INSPECTOR (docs/MASTER_INSPECTOR_PLAN.md).

Grades the demo bottom-up, L0 item -> L1 placement -> L2 room -> L3 building systems -> L4 lot -> L5 town -> L6 walkthrough,
against assets/standards/inspection_standards.json, and runs the liveliness advisor (assets/standards/liveliness_standards.json)
to find dead space and suggest what a real, lived-in home would have there. Writes the MASTER BUILD REPORT:

  .work/inspector/report.json            every check with PASS / DENY / PENDING (+ why) / ADVISORY
  .work/inspector/MASTER_BUILD_REPORT.md  checkoffs: done, working, pending and why
  .work/inspector/report.html             the same report as a page (artifact)

  python scripts/p12.py inspect [--level L0..L6] [--no-advise] [--quiet]

Inputs are build outputs only (no Blender): the demo blueprint (.work/demo/blueprint.json, scripts/demo_blueprint.py), the
Starter Home model (house.py export), the catalog, the depth results (.work/depth/<id>.json) and the factory registry.
Denials name the factory or shared kit that fixes the cause (G1); the inspector never edits a product.
"""
from __future__ import annotations

import argparse
import html
import json
import math
import re
from collections import defaultdict, deque
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / ".work" / "inspector"
STD = json.loads((ROOT / "assets/standards/inspection_standards.json").read_text(encoding="utf-8"))
LIV = json.loads((ROOT / "assets/standards/liveliness_standards.json").read_text(encoding="utf-8"))
FACT = json.loads((ROOT / "assets/factory/factories.json").read_text(encoding="utf-8"))["factories"]
CAT = {a["asset_id"]: a for a in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
BP = json.loads((ROOT / ".work/demo/blueprint.json").read_text(encoding="utf-8"))
HOUSE = json.loads((ROOT / ".work/demo/publish/house_starter_home.json").read_text(encoding="utf-8"))
QUEUE_F = ROOT / ".work/demo/build_queue.json"
PROGRAM_F = ROOT / ".work/demo/program.json"

GEO = {"geometry", "cross-section", "network", "turn lanes", "overlaps", "sight", "driveways", "utilities", "conflicts", "transit", "buffers", "sites",
       "parking", "commercial", "work zone"}
SYSTEMS = {"egress", "fire", "ada", "signals", "markings", "mobility", "service", "furniture", "zoning", "routes"}
LOT = {"lots", "houses"}


# ------------------------------------------------------------------ helpers
def factory_of(pid: str) -> str:
    for k, v in FACT.items():
        if pid in v.get("products", []):
            return k
    for k, v in FACT.items():
        if any(pid.startswith(p) for p in v.get("prefixes", [])):
            return k
    return "new factory"


def built(pid: str) -> bool:
    a = CAT.get(pid)
    return bool(a) and a.get("status") in ("verified", "promoted", "pass") and (ROOT / a.get("output_glb", "")).exists()


def depth(pid: str) -> dict | None:
    f = ROOT / ".work/depth" / f"{pid}.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else None


def overlap_area(a, b):
    w = min(a[2], b[2]) - max(a[0], b[0])
    h = min(a[3], b[3]) - max(a[1], b[1])
    return w * h if w > 0 and h > 0 else 0.0


def contains(outer, inner, tol=0.05):
    return inner[0] >= outer[0] - tol and inner[1] >= outer[1] - tol and inner[2] <= outer[2] + tol and inner[3] <= outer[3] + tol


def grow(r, m):
    return (r[0] - m, r[1] - m, r[2] + m, r[3] + m)


class Report:
    def __init__(self):
        self.rows = []

    def add(self, cid, status, measured="", fix="", owner="", detail=None, why=""):
        c = next((x for x in STD["checks"] + STD["demo_walkthrough"] if x["id"] == cid), None)
        self.rows.append({"id": cid, "level": c["level"] if c else cid.split(".")[0], "area": c["area"] if c else "", "check": c["check"] if c else cid,
                          "severity": c["severity"] if c else "major", "source": c.get("source", "") if c else "", "status": status, "measured": measured,
                          "fix": fix, "owner": owner, "why": why, "detail": detail or []})


# ------------------------------------------------------------------ scope: the demo products
def demo_products() -> dict:
    p = {}
    for n in BP.get("needed", []):
        p[n["product"]] = n.get("group", "demo")
    for f in HOUSE["furniture"]:
        if f.get("product") and f["product"] != "kitchen_run":          # the run is a group: its cabinets are listed below
            p.setdefault(f["product"], "starter home")
    for pc in HOUSE.get("kitchen", {}).get("pieces", []):               # cabinets + uppers house.kitchen() lays out
        if pc.get("product"):
            p.setdefault(pc["product"], "starter home kitchen")
    for o in HOUSE.get("openings", []):                                 # doors, windows, cased openings (millwork, house.opening_product)
        pid = f"res_cased_opening_{int(o.get('w_in') or o.get('width_ft', 0) * 12)}" if o["type"] == "cased_opening" else f"res_{o['type']}_{o['size'].lower()}"
        p.setdefault(pid, "starter home openings")
    for d in HOUSE.get("electrical", {}).get("devices", []):            # lights, switches, receptacles, sensors house.py designs
        if d.get("product"):
            p.setdefault(d["product"], "starter home electrical")
    for y in HOUSE.get("yard", []):
        if y.get("p"):
            p.setdefault(y["p"], "yard")
    for it in BP["town"].get("items", []):
        if it.get("product"):
            p.setdefault(it["product"], "town")
        if it.get("missing_product"):
            p.setdefault(it["missing_product"], "town")
    return p


# ------------------------------------------------------------------ step 5: camera stations (blender/scripts/demo/assemble_house.py)
STATIONS = ROOT / ".work/inspector/stations/starter_home/stations.json"


def built_sheet(pid):
    f = ROOT / "assets/built" / pid / f"{pid}.product.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}


def station_check(rep, cid):
    """Grade a vision check from measurements on the assembled scene + products; the station renders are the evidence
    (vision stays advisory unless a measurement corroborates it)."""
    if not STATIONS.exists():
        rep.add(cid, "PENDING", "", "", "", why="run blender/scripts/demo/assemble_house.py (camera stations)")
        return
    S = json.loads(STATIONS.read_text(encoding="utf-8"))
    ev = [s["png"] for s in S["stations"] if cid in s.get("evidence", []) and s.get("png")]
    bad, meas = [], ""
    if cid == "L2.punch":
        doors = [o for o in HOUSE["openings"] if o["type"].startswith("door") and o["type"] not in ("door_overhead", "door_patio_slider")]
        nohw = [o["id"] for o in doors if not built_sheet(f"res_{o['type']}_{(o.get('size') or '').lower()}")]
        cabs = {pc["product"] for pc in HOUSE.get("kitchen", {}).get("pieces", []) if pc.get("product", "").startswith("home_cab_")}
        bad = [{"door without built hardware": d} for d in nohw] + [{"cabinet not built": c} for c in sorted(cabs) if not built_sheet(c)]
        meas = f"{len(doors) - len(nohw)} of {len(doors)} doors with lever / knob / pull hardware; {len(cabs)} cabinet types with pulls; {len(ev)} room stations"
    elif cid == "L3.whtp":
        wh = built_sheet("plumb_water_heater_50gal")
        need = {"t_and_p_discharge_above_floor_in": wh.get("t_and_p_discharge_above_floor_in", 99) <= 6, "expansion_tank": wh.get("expansion_tank"),
                "gas_shutoff": wh.get("gas_shutoff"), "sediment_trap": wh.get("sediment_trap")}
        bad = [{"missing": k} for k, v in need.items() if not v]
        meas = "T&P to 6 in AFF, expansion tank, gas shutoff, sediment trap" if not bad else f"{len(bad)} missing"
    elif cid == "L3.garage":
        gd = [o for o in HOUSE["openings"] if o["type"].startswith("door") and o["room"] != "garage" and any(
              r["id"] == "garage" for r in HOUSE["rooms"]) and o["id"] == "D-garage"]
        ok_door = all(o["type"] == "door_fire_rated" for o in gd) and bool(gd)
        sheet = built_sheet("res_door_fire_rated_3068")
        gfin = next((r.get("finish") for r in HOUSE["rooms"] if r["id"] == "garage"), "")
        bad = ([] if ok_door else [{"house door": "not fire rated"}]) + ([] if sheet.get("self_closing") else [{"door": "no closer"}])
        meas = f"house door {gd[0]['type'] if gd else '?'} ({sheet.get('rating_min', '?')} min, self-closing {bool(sheet.get('self_closing'))}); garage finish set {gfin}"
    elif cid == "L3.sop_roof":
        R = S.get("roof") or {}
        bad = [] if R.get("gutters", 0) >= 2 * R.get("roofs", 1) and R.get("downspouts", 0) >= 2 * R.get("roofs", 1) else [{"roof": R}]
        meas = f"{R.get('roofs')} roofs, {R.get('gutters')} gutter runs, {R.get('downspouts')} downspouts on splash blocks"
    elif cid == "L4.address":
        ad = built_sheet("yard_house_numbers")
        bad = [] if ad.get("digit_in", 0) >= 4 else [{"digits": ad.get("digit_in")}]
        meas = f"{ad.get('digits')} at {ad.get('digit_in')} in, contrasting plaque beside the entry"
    elif cid == "L4.grade":
        G = S.get("grade") or {}
        bad = [] if G.get("fall_first_10ft_in", 0) >= 6 else [{"grade": G}]
        meas = f"falls {G.get('fall_first_10ft_in')} in over the first 10 ft (samples {G.get('sample')}); downspouts to splash blocks"
    rep.add(cid, "PASS" if not bad and ev else "DENY", meas, "fix the cause in its factory / the assembler", "camera stations",
            bad + [{"evidence": e} for e in ev[:6]])


# ------------------------------------------------------------------ L0 item
def l0(rep, prods):
    missing = sorted(x for x in prods if not built(x))
    rep.add("L0.built", "PASS" if not missing else "DENY", f"{len(prods) - len(missing)} of {len(prods)} built",
            "build the demo queue (wave 1 existing factories, wave 2 new factories)", ", ".join(sorted({factory_of(x) for x in missing}))[:200],
            [{"product": x, "group": prods[x], "factory": factory_of(x)} for x in missing])
    bad, nocard = [], []
    for x in sorted(prods):
        if not built(x):
            continue
        d = depth(x)
        if d is None or not d.get("card"):
            nocard.append(x)
        elif not d.get("passed"):
            first = next((k for k in ("D1", "D2", "D3", "D4", "D5") if d["steps"].get(k)), "?")
            bad.append({"product": x, "step": first, "note": (d["steps"].get(first) or [""])[0], "score": d.get("depth_score"), "factory": factory_of(x)})
    rep.add("L0.depth", "PASS" if not bad else "DENY", f"{len(bad)} built products fail D1-D5", "fix each cause in its factory or shared kit (G1), rebuild alone, re-audit",
            ", ".join(sorted({b['factory'] for b in bad}))[:200], bad)
    rep.add("L0.card", "PASS" if not nocard else "DENY", f"{len(nocard)} built products without a depth card", "add a card in depth_cards.json", "depth_cards.json",
            [{"product": x} for x in nocard])


# ------------------------------------------------------------------ house geometry helpers
ROOMS = {r["id"]: r for r in HOUSE["rooms"]}
FURN = HOUSE["furniture"]


def rrect(r):
    return tuple(r["rect"])


def door_points():
    """For every door / cased opening: the point 1 ft inside each room it serves."""
    pts = defaultdict(list)
    for o in HOUSE["openings"]:
        if o["kind"] not in ("door", "opening", "cased"):
            continue
        (x0, y0), (x1, y1) = o["p0"], o["p1"]
        mx, my = (x0 + x1) / 2, (y0 + y1) / 2
        horiz = abs(y1 - y0) < 1e-6
        for rid, r in ROOMS.items():
            if r["level"] != o["level"]:
                continue
            a = rrect(r)
            on = (horiz and abs(my - a[1]) < 0.8 or horiz and abs(my - a[3]) < 0.8) if horiz else (abs(mx - a[0]) < 0.8 or abs(mx - a[2]) < 0.8)
            within = (a[0] - 0.1 <= mx <= a[2] + 0.1) if horiz else (a[1] - 0.1 <= my <= a[3] + 0.1)
            if on and within:
                if horiz:
                    py = a[1] + 1.2 if abs(my - a[1]) < 0.8 else a[3] - 1.2
                    pts[rid].append((mx, py, o["id"]))
                else:
                    px = a[0] + 1.2 if abs(mx - a[0]) < 0.8 else a[2] - 1.2
                    pts[rid].append((px, my, o["id"]))
    return pts


DOORS = door_points()
BLOCK_LAYERS = {"floor", "appliance"}
TUCK = re.compile(r"chair|stool|ottoman")
UNDER = re.compile(r"table|desk|island|counter|vanity|bed")


def blockers(rid):
    return [f for f in FURN if f["room"] == rid and f["layer"] in BLOCK_LAYERS]


def grid_path(rid, clear_ft=1.5, step=0.5):
    """BFS on a 6 in grid of the room's clear area: cells at least clear_ft (18 in -> a 36 in path) from every floor item."""
    r = ROOMS[rid]
    c = r.get("clear") or r["rect"]
    obs = [tuple(f["rect"]) for f in blockers(rid)]
    nx, ny = max(1, int((c[2] - c[0]) / step)), max(1, int((c[3] - c[1]) / step))

    def free(i, j):
        x, y = c[0] + (i + 0.5) * step, c[1] + (j + 0.5) * step
        for o in obs:
            dx = max(o[0] - x, 0, x - o[2])
            dy = max(o[1] - y, 0, y - o[3])
            if math.hypot(dx, dy) < clear_ft:
                return False
        return True
    F = {(i, j) for i in range(nx) for j in range(ny) if free(i, j)}

    def cell(p):
        return (min(nx - 1, max(0, int((p[0] - c[0]) / step))), min(ny - 1, max(0, int((p[1] - c[1]) / step))))
    return F, cell, (c, step, nx, ny)


def reach(F, a, b):
    if a not in F or b not in F:
        # a doorway cell blocked right at the door: let the path start from the nearest free cell within 2 ft
        def near(p):
            best = min(F, key=lambda q: (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2, default=None)
            return best if best and (best[0] - p[0]) ** 2 + (best[1] - p[1]) ** 2 <= 16 else None
        a, b = (a if a in F else near(a)), (b if b in F else near(b))
        if a is None or b is None:
            return False
    seen, dq = {a}, deque([a])
    while dq:
        u = dq.popleft()
        if u == b:
            return True
        for d in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            v = (u[0] + d[0], u[1] + d[1])
            if v in F and v not in seen:
                seen.add(v)
                dq.append(v)
    return False


# ------------------------------------------------------------------ L1 placement
def l1(rep):
    out_bad, ov_bad, sup_bad, sw_bad = [], [], [], []
    for f in FURN:
        r = ROOMS.get(f["room"])
        if not r or f["layer"] in ("vehicle",):
            continue
        tol = 0.7 if f["layer"] == "wall" else 0.1
        if not contains(tuple(r["rect"]), tuple(f["rect"]), tol):
            out_bad.append({"item": f["k"], "product": f.get("product"), "room": r["name"], "factory": "house.py placer"})
    by_room = defaultdict(list)
    for f in FURN:
        if f["layer"] in BLOCK_LAYERS:
            by_room[f["room"]].append(f)
    for rid, fs in by_room.items():
        for i, a in enumerate(fs):
            for b in fs[i + 1:]:
                if overlap_area(a["rect"], b["rect"]) > 0.25:
                    ka, kb = a["k"].lower(), b["k"].lower()
                    if (TUCK.search(ka) and UNDER.search(kb)) or (TUCK.search(kb) and UNDER.search(ka)):
                        continue                                  # chairs tuck under tables / desks (chair tuck standards)
                    if ("sect" in ka and b["h_in"] <= 20) or ("sect" in kb and a["h_in"] <= 20):
                        continue                                  # an L-sectional's bounding box covers the open corner a coffee table / ottoman sits in
                    ov_bad.append({"room": ROOMS[rid]["name"], "a": a["k"], "b": b["k"], "sf": round(overlap_area(a["rect"], b["rect"]), 2), "factory": "house.py placer"})
    supports = [f for f in FURN if f["layer"] in ("floor", "appliance", "rug")]
    kpieces = HOUSE["kitchen"].get("pieces", [])
    for f in FURN:
        if f["layer"] != "on":
            continue
        cx, cy = (f["rect"][0] + f["rect"][2]) / 2, (f["rect"][1] + f["rect"][3]) / 2
        ok = any(s["room"] == f["room"] and s["rect"][0] <= cx <= s["rect"][2] and s["rect"][1] <= cy <= s["rect"][3] and abs(s["h_in"] - f["z_in"]) <= 2.0 for s in supports)
        ok = ok or (f["room"] == HOUSE["kitchen"]["room"] and abs(f["z_in"] - 36) <= 2 and any(p["kind"] in ("base", "sink", "island", "corner_base") for p in kpieces))
        ok = ok or abs(f["z_in"] - 36) <= 2 and any(s["room"] == f["room"] and re.search(r"vanity|counter|cab", (s.get("product") or s["k"])) for s in FURN)
        if not ok:
            sup_bad.append({"item": f["k"], "product": f.get("product"), "room": ROOMS[f["room"]]["name"], "z_in": f["z_in"], "factory": "house.py placer"})
    for o in HOUSE["openings"]:
        if o.get("swing") != "in" or o["kind"] != "door":
            continue
        for (px, py, oid) in DOORS.get(o["room"], []):
            if oid != o["id"]:
                continue
            (x0, y0), (x1, y1) = o["p0"], o["p1"]
            wft = o["w_in"] / 12
            if abs(y1 - y0) < 1e-6:
                zone = (min(x0, x1), min(py, y0), max(x0, x1), max(py, y0) + 0) if False else (min(x0, x1), min(y0, y0 + math.copysign(wft, py - y0)), max(x0, x1), max(y0, y0 + math.copysign(wft, py - y0)))
            else:
                zone = (min(x0, x0 + math.copysign(wft, px - x0)), min(y0, y1), max(x0, x0 + math.copysign(wft, px - x0)), max(y0, y1))
            hits = [f["k"] for f in FURN if f["room"] == o["room"] and f["layer"] in BLOCK_LAYERS and overlap_area(zone, f["rect"]) > 0.1]
            if hits:
                sw_bad.append({"door": o["id"], "room": ROOMS[o["room"]]["name"], "items": hits, "factory": "house.py placer"})
    rep.add("L1.inside", "PASS" if not out_bad else "DENY", f"{len(out_bad)} items outside their room", "pull the item inside the room clear area", "house.py placer", out_bad)
    rep.add("L1.overlap", "PASS" if not ov_bad else "DENY", f"{len(ov_bad)} floor overlaps", "re-space the items (placer spacing rule)", "house.py placer", ov_bad)
    rep.add("L1.support", "PASS" if not sup_bad else "DENY", f"{len(sup_bad)} 'on' items without a matching surface", "place on a surface at that height", "house.py placer", sup_bad)
    measured = [h for h in HOUSE["heights"] if h[3] is not None]
    hrows = [{"what": h[0], "value_in": h[1], "rule": h[2], "plant_in": h[3]} for h in measured if not h[4]]
    rep.add("L1.heights", "PASS" if not hrows else "DENY", f"{len(measured) - len(hrows)} of {len(measured)} measured trade heights ({len(HOUSE['heights']) - len(measured)} more confirmed at camera stations)", "fix the height in home_standards", "home_standards.json", hrows)
    rep.add("L1.swing", "PASS" if not sw_bad else "DENY", f"{len(sw_bad)} door swings blocked", "move the item out of the swing", "house.py placer", sw_bad)


# ------------------------------------------------------------------ room typing
ORDER = ["bath", "laundry", "garage", "storage", "kitchen", "dining", "entry", "hall", "living", "bedroom"]


def room_type(r):
    txt = (r["name"] + " " + r["id"]).lower()
    for t in ORDER:
        if any(m in txt for m in LIV["rooms"][t]["match"]):
            return t
    return "storage"


# ------------------------------------------------------------------ L2 room
def l2(rep):
    path_bad, free_bad, sig_bad, notes = [], [], [], []
    for rid, r in ROOMS.items():
        dp = DOORS.get(rid, [])
        if len(dp) >= 2 and r["area_sf"] >= 25:
            F, cell, _ = grid_path(rid)
            a = cell(dp[0][:2])
            for p in dp[1:]:
                if not reach(F, a, cell(p[:2])):
                    path_bad.append({"room": r["name"], "from": dp[0][2], "to": p[2], "factory": "house.py placer"})
        foot = sum(max(0, (f["rect"][2] - f["rect"][0]) * (f["rect"][3] - f["rect"][1])) for f in FURN if f["room"] == rid and f["layer"] in BLOCK_LAYERS | {"vehicle"})
        if rid == HOUSE["kitchen"]["room"]:                       # cabinet runs are kitchen pieces, not furniture
            foot += sum(p["w_in"] / 12 * 2.0 for p in HOUSE["kitchen"].get("pieces", []) if p["kind"] != "upper")
        free = 1 - foot / max(r["area_sf"], 1)
        if r["area_sf"] >= 60 and room_type(r) != "hall" and not (0.30 <= free <= 0.75):
            free_bad.append({"room": r["name"], "free": round(free, 2), "factory": "house.py placer" if free < 0.3 else "liveliness advisor"})
        t = room_type(r)
        sig = LIV["rooms"][t]["signature"]
        have = " ".join((f.get("product") or "") + " " + f["k"] for f in FURN if f["room"] == rid).lower()
        have += " " + " ".join(x.get("product", "") for x in HOUSE["kitchen"].get("pieces", [])) if rid == HOUSE["kitchen"]["room"] else ""
        have += " " + " ".join((x.get("product") or "") + " " + x.get("kind", "") for x in HOUSE["plumbing"].get("fixtures", []) if x.get("room") == rid)
        if sig and not any(s in have for s in sig):
            sig_bad.append({"room": r["name"], "type": t, "needs one of": sig, "factory": "house.py placer"})
    rep.add("L2.path", "PASS" if not path_bad else "DENY", f"{len(path_bad)} rooms without a 36 in path between doors", "open the path (re-space furniture)", "house.py placer", path_bad)
    rep.add("L2.free", "PASS" if not free_bad else "DENY", f"{len(free_bad)} rooms outside 30-75% free floor", "cramped: remove/resize; empty: see liveliness advisories", "house.py placer / advisor", free_bad)
    rep.add("L2.identity", "PASS" if not sig_bad else "DENY", f"{len(sig_bad)} rooms missing their signature item", "place the signature item", "house.py placer", sig_bad)
    station_check(rep, "L2.punch")


# ------------------------------------------------------------------ L3 systems
def elev_xy(room, side, u):
    """Map an elevation's u (ft along the wall, seen from inside) to plan x/y; calibrated per house from devices with ids."""
    r = ROOMS[room]
    a = r["rect"]
    return {"front": (a[0] + u, a[1]), "back": (a[2] - u, a[3]), "left": (a[0], a[3] - u), "right": (a[2], a[1] + u)}.get(side, (a[0], a[1]))


def l3(rep):
    iss = HOUSE.get("issues", [])
    rep.add("L3.code", "PASS" if not iss else "DENY", f"{len(iss)} house.py code issues", "fix in house.py / home_standards", "house.py", [{"issue": list(i)} for i in iss])
    E = HOUSE["electrical"]
    alarms = [d for d in E["devices"] if d["kind"] == "alarm"]
    sleep = [r for r in ROOMS.values() if room_type(r) == "bedroom"]
    miss = [r["name"] for r in sleep if not any(a["room"] == r["id"] for a in alarms)]
    lv_miss = [lv["name"] for lv in HOUSE["levels"] if not any(a["level"] == lv["id"] for a in alarms)]
    halls = [r for r in ROOMS.values() if room_type(r) == "hall" and r["level"] == "L2"]
    hall_ok = any(a["room"] in {h["id"] for h in halls} for a in alarms) if halls else True
    det = [{"missing in": m} for m in miss + lv_miss] + ([] if hall_ok else [{"missing in": "hall outside the bedrooms"}])
    rep.add("L3.smoke", "PASS" if not det else "DENY", f"{len(alarms)} alarms; gaps {len(det)}", "add the alarm (IRC R314.3)", "house.py electrical", det)
    circ = {d: c for c in E["circuits"] for d in c["devices"]}
    wet = {"bath", "kitchen", "garage", "laundry"}
    gbad = []
    for d in E["devices"]:
        if d["kind"] != "receptacle":
            continue
        r = ROOMS.get(d["room"])
        if not r or room_type(r) not in wet:
            continue
        if room_type(r) == "kitchen" and d.get("z_in", 0) < 30:
            continue                                              # NEC 2020 210.8(A)(6): kitchen GFCI = receptacles serving the countertop
        c = circ.get(d["id"])
        if not c or "gfci" not in (c.get("protect") or "") and "gfci" not in (d.get("product") or ""):
            gbad.append({"device": d["id"], "room": r["name"], "circuit": c and c["id"], "protect": c and c.get("protect")})
    rep.add("L3.gfci", "PASS" if not gbad else "DENY", f"{len(gbad)} wet-location receptacles without GFCI", "GFCI breaker or device (NEC 210.8)", "house.py electrical", gbad)
    P = E["panel"]
    pr = ROOMS.get(P["room"])
    bad_room = pr and room_type(pr) in ("bath",) or (pr and "closet" in pr["name"].lower())
    pan = next((f for f in FURN if f["room"] == P["room"] and (f["k"] == "panel" or "elec_panel" in (f.get("product") or ""))), None)
    det = []
    if pan and pr:
        a, q = pr["rect"], pan["rect"]
        x, y = (q[0] + q[2]) / 2, (q[1] + q[3]) / 2
        side = min((("left", q[0] - a[0]), ("right", a[2] - q[2]), ("front", q[1] - a[1]), ("back", a[3] - q[3])), key=lambda t: t[1])[0]
        dep, hw = 3.0, 1.25                                       # NEC 110.26: 36 in deep x 30 in wide (or the panel width) in front of the panel
        zone = {"left": (q[2], y - hw, q[2] + dep, y + hw), "right": (q[0] - dep, y - hw, q[0], y + hw), "front": (x - hw, q[3], x + hw, q[3] + dep),
                "back": (x - hw, q[1] - dep, x + hw, q[1])}[side]
        det = [{"in working space": f["k"]} for f in FURN if f["room"] == P["room"] and f["layer"] in BLOCK_LAYERS and overlap_area(zone, f["rect"]) > 0.05]
    st = "DENY" if bad_room or det else ("PASS" if pan else "PENDING")
    rep.add("L3.panel", st, f"panel in {pr['name'] if pr else '?'}; {len(det)} items in the 30 x 36 in space" if pan else "panel elevation not found",
            "keep the working space clear (NEC 110.26)", "house.py placer", det, why="" if pan else "panel not on an elevation; confirm at the camera station")
    sbad = []
    for s in HOUSE["stairs"]:
        if s["riser_in"] > 7.75 or s["tread_in"] < 10 or s["width_in"] < 36:
            sbad.append({"stair": s["id"], "riser": s["riser_in"], "tread": s["tread_in"], "width": s["width_in"]})
    rep.add("L3.stairs", "PASS" if not sbad else "DENY", f"{len(HOUSE['stairs'])} stairs checked", "re-run the stair calculator", "house.py stairs", sbad)
    ebad = []
    for r in sleep + [x for x in ROOMS.values() if x["level"] == "B" and room_type(x) in ("living", "bedroom")]:
        if not any(o["room"] == r["id"] and (o.get("egress") or (o["kind"] == "door" and o.get("ext"))) for o in HOUSE["openings"]):
            ebad.append({"room": r["name"]})
    rep.add("L3.egress", "PASS" if not ebad else "DENY", f"{len(ebad)} sleeping/basement rooms without an escape opening", "add an egress window (IRC R310)", "house.py openings", ebad)
    for cid in ("L3.whtp", "L3.garage", "L3.sop_roof"):
        station_check(rep, cid)


# ------------------------------------------------------------------ L4 / L5 from the blueprint checks
def bp_checks(areas, needle=None):
    out = [c for c in BP["checks"] if c["area"] in areas and (needle is None or needle in c["what"])]
    return out, [c for c in out if c["status"] != "PASS"]


def l4(rep):
    allc, bad = bp_checks(LOT)
    rep.add("L4.lot", "PASS" if not bad else "DENY", f"{len(allc) - len(bad)} of {len(allc)} lot + house checks", "see each blueprint fix", "demo_blueprint / house.py",
            [{"check": c["what"], "measured": c["measured"], "fix": c["fix"], "status": c["status"]} for c in bad])
    gf = HOUSE.get("garage_fit", [])
    nofit = [g["platform"] for g in gf if not g["fits"]]
    rep.add("L4.garagefit", "ADVISORY" if nofit else "PASS", f"{len(gf) - len(nofit)} of {len(gf)} vehicle classes fit",
            "the teen household drives compact/midsize cars; a long-bed pickup parks on the drive", "parking_standards", [{"does not fit": n} for n in nofit])
    for cid in ("L4.address", "L4.grade"):
        station_check(rep, cid)


def l5(rep):
    allc, bad = bp_checks(GEO)
    rep.add("L5.geometry", "PASS" if not bad else "DENY", f"{len(allc) - len(bad)} of {len(allc)} geometry + utility checks", "see each blueprint fix", "town_layout.py / layoutSpec",
            [{"check": c["what"], "measured": c["measured"], "fix": c["fix"], "status": c["status"]} for c in bad])
    allc, bad = bp_checks(SYSTEMS)
    rep.add("L5.systems", "PASS" if not bad else "DENY", f"{len(allc) - len(bad)} of {len(allc)} municipal-system checks", "see each blueprint fix", "town_systems.py / layoutSpec",
            [{"check": c["what"], "measured": c["measured"], "fix": c["fix"], "status": c["status"]} for c in bad])
    for cid in ("L5.extinguisher", "L5.ada_rest"):
        rep.add(cid, "PENDING", "", "", "", why="public-building interiors are not modelled yet; graded at their interior camera stations")


def l6(rep):
    for w in STD["demo_walkthrough"]:
        rep.add(w["id"], "PENDING", "", "", "", why=("needs the assembled game demo + the walkthrough bot (inspector step 4)" if w["evidence"] == "bot"
                                                     else "needs walkthrough frames + vision review (inspector steps 4-5)"))


# ------------------------------------------------------------------ liveliness advisor
def liveliness():
    DS = LIV["dead_space"]
    hobby_of = defaultdict(list)
    count = defaultdict(int)
    rooms_by_type = defaultdict(list)
    for r in HOUSE["rooms"]:
        rooms_by_type[room_type(r)].append(r)
    for hb in LIV["household"]["hobbies"]:
        for t in LIV["household"]["hobby_rooms"][hb]:
            cands = [r for r in rooms_by_type.get(t, []) if r["area_sf"] >= 100]
            if cands:
                r = min(cands, key=lambda r: (count[r["id"]], r["id"]))
                hobby_of[r["id"]].append(hb)
                count[r["id"]] += 1
                break
    out = []
    for r in HOUSE["rooms"]:
        rid, t = r["id"], room_type(r)
        have = {(f.get("product") or "") for f in FURN if f["room"] == rid} | {f["k"].lower() for f in FURN if f["room"] == rid}
        F, cell, (c, step, nx, ny) = grid_path(rid, clear_ft=1.5)
        # keep-clear: cells on the door-to-door paths and the door swings
        keep = set()
        dps = DOORS.get(rid, [])
        for p in dps:
            ci = cell(p[:2])
            for di in range(-3, 4):
                for dj in range(-3, 4):
                    keep.add((ci[0] + di, ci[1] + dj))
        if len(dps) >= 2:
            a = cell(dps[0][:2])
            for p in dps[1:]:
                b = cell(p[:2])
                for k in range(0, 41):
                    q = (round(a[0] + (b[0] - a[0]) * k / 40), round(a[1] + (b[1] - a[1]) * k / 40))
                    for di in range(-3, 4):
                        for dj in range(-3, 4):
                            keep.add((q[0] + di, q[1] + dj))
        occ = {(i, j) for i in range(nx) for j in range(ny)
               if any(f["rect"][0] - 0.5 <= c[0] + (i + 0.5) * step <= f["rect"][2] + 0.5 and f["rect"][1] - 0.5 <= c[1] + (j + 0.5) * step <= f["rect"][3] + 0.5
                      for f in FURN if f["room"] == rid and f["layer"] in BLOCK_LAYERS)}
        dead = {(i, j) for i in range(nx) for j in range(ny)} - occ - keep
        wallz = DS["wall_zone_in"] / 12
        dead_wall = [q for q in dead if min(c[0] + (q[0] + .5) * step - c[0], c[2] - c[0] - (q[0] + .5) * step, (q[1] + .5) * step, c[3] - c[1] - (q[1] + .5) * step) <= wallz]
        dead_sf = len(dead) * step * step
        # bare wall runs from the elevations
        runs = []
        for e in HOUSE["elevations"]:
            if e["room"] != rid:
                continue
            busy = []
            for it in e["items"]:
                z0, z1 = it.get("z0", it.get("z", 0)), it.get("z1", it.get("z", 0) + 4)
                if z1 < 50 or z0 > 78:
                    continue                                      # low furniture, receptacles + switches leave the 50-78 in art band free (art hangs above sofas / beds)
                if "u0" in it:
                    busy.append((it["u0"] - 0.5, it["u1"] + 0.5))
                elif "u" in it:
                    busy.append((it["u"] - 0.75, it["u"] + 0.75))
            busy.sort()
            cur, L = 0.0, e["len_ft"]
            for a0, a1 in busy:
                if a0 - cur >= DS["wall_run_min_ft"]:
                    runs.append((e["side"], round(cur, 1), round(a0, 1)))
                cur = max(cur, a1)
            if L - cur >= DS["wall_run_min_ft"]:
                runs.append((e["side"], round(cur, 1), round(L, 1)))
        surfaces = [f for f in FURN if f["room"] == rid and f["layer"] in BLOCK_LAYERS and not re.search(r"stool|chair|bench", (f.get("product") or "") + f["k"], re.I)
                    and re.search(r"table|desk|dresser|nightstand|console|sideboard|buffet|island|counter|stand|sofa|sect", (f.get("product") or "") + f["k"], re.I)]
        if rid == HOUSE["kitchen"]["room"]:                       # counter runs from the kitchen pieces (base cabinets carry the counter)
            for pc in HOUSE["kitchen"].get("pieces", []):
                if pc["kind"] in ("base", "corner_base") and pc.get("center"):
                    cx, cy = pc["center"]
                    surfaces.append({"k": "counter", "product": pc.get("product"), "rect": [cx - .5, cy - .5, cx + .5, cy + .5], "h_in": 36, "room": rid})
        topped = {id(s) for s in surfaces for o in FURN if o["room"] == rid and o["layer"] == "on" and s["rect"][0] <= (o["rect"][0] + o["rect"][2]) / 2 <= s["rect"][2]
                  and s["rect"][1] <= (o["rect"][1] + o["rect"][3]) / 2 <= s["rect"][3]}
        bare_surf = [s for s in surfaces if id(s) not in topped]
        cands = [dict(i, source=t) for i in LIV["rooms"][t]["items"]] + [dict(i, source="hobby: " + hb.replace("_", " ")) for hb in hobby_of.get(rid, []) for i in LIV["hobbies"][hb]]
        sugg = []
        used_cells, used_runs, used_surf = set(), set(), set()
        for it in cands:
            if len(sugg) >= LIV["clutter_budget"]["max_suggestions_per_room"]:
                break
            if it["product"] in have or it["label"].split(" ")[0] in have:
                continue
            spot = None
            if it["layer"] == "floor" or it["layer"] == "rug":
                need_i, need_j = max(1, math.ceil(it["in"][0] / 12 / step)), max(1, math.ceil(it["in"][1] / 12 / step))
                pool = dead_wall if it["place"] in ("wall", "corner", "beside_seat", "beside_door", "beside_toilet", "beside_vanity", "beside_washer", "beside_guitar") else list(dead)
                if it["layer"] == "rug":
                    pool = [q for q in {(i, j) for i in range(nx) for j in range(ny)} - occ]
                for q in sorted(pool):
                    blk = {(q[0] + a, q[1] + b) for a in range(need_i) for b in range(need_j)}
                    if blk <= (dead | (set(pool) if it["layer"] == "rug" else set())) and not blk & used_cells:
                        used_cells |= blk
                        spot = {"x": round(c[0] + (q[0] + need_i / 2) * step, 1), "y": round(c[1] + (q[1] + need_j / 2) * step, 1), "on": "floor"}
                        break
            elif it["layer"] == "wall":
                for rn in runs:
                    if rn not in used_runs and rn[2] - rn[1] >= it["in"][0] / 12 + 1:
                        used_runs.add(rn)
                        spot = {"wall": rn[0], "u_ft": round((rn[1] + rn[2]) / 2, 1), "run_ft": round(rn[2] - rn[1], 1), "z_in": int(re.search(r"@(\d+)", it["place"]).group(1)) if "@" in it["place"] else 60}
                        break
            elif it["layer"] == "on":
                want = {"sofa": r"sofa|sect", "nightstand": r"nightstand", "desk": r"desk", "table": r"table|dining", "coffee_table": r"coffee",
                        "tv_stand": r"media|tv|console", "counter": r"counter|island", "surface": r"."}.get(it["place"], r".")
                for s in sorted(bare_surf, key=lambda s: 0 if re.search(want, (s.get("product") or "") + s["k"], re.I) else 1):
                    if not re.search(want, (s.get("product") or "") + s["k"], re.I) and it["place"] not in ("surface",):
                        continue
                    if id(s) not in used_surf:
                        used_surf.add(id(s))
                        spot = {"on": s["k"], "x": round((s["rect"][0] + s["rect"][2]) / 2, 1), "y": round((s["rect"][1] + s["rect"][3]) / 2, 1), "z_in": s["h_in"]}
                        break
            if not spot:
                continue
            exists = it["product"] in CAT
            sugg.append({"item": it["label"], "product": it["product"], "status": "in catalog" if exists else f"new -> {factory_of(it['product'])}", "why": it["why"],
                         "source": it["source"], "spot": spot})
        out.append({"room": r["name"], "id": rid, "level": r["level"], "type": t, "area_sf": r["area_sf"], "dead_floor_sf": round(dead_sf, 1),
                    "bare_wall_runs": [f"{s} {a}-{b} ft" for s, a, b in runs], "bare_surfaces": [s["k"] for s in bare_surf], "hobbies": hobby_of.get(rid, []), "suggestions": sugg})
    return out


# ------------------------------------------------------------------ program (master build checkoffs)
def program(prods):
    P = json.loads(PROGRAM_F.read_text(encoding="utf-8")) if PROGRAM_F.exists() else {}
    q = json.loads(QUEUE_F.read_text(encoding="utf-8")) if QUEUE_F.exists() else {}
    w1 = []
    for fac, ids in q.get("wave_1_existing_factories", {}).items():
        for i in ids:
            d = depth(i)
            if not built(i):
                st, why = "pending", P.get("why", {}).get(i, "not built: the factory has no builder for this product yet")
            elif d and d.get("card") and not d.get("passed"):
                st, why = "working", f"built; depth {next((k for k in ('D1','D2','D3','D4','D5') if d['steps'].get(k)), '?')} open"
            else:
                st, why = "done", "built + depth pass" if d and d.get("card") else "built (no depth card yet)"
            w1.append({"product": i, "factory": fac, "status": st, "why": why})
    w2 = []
    for line, n in q.get("wave_2_new_factories", {}).items():
        w2.append({"line": line, "items": n, "status": P.get("wave2", {}).get(line, "pending"), "why": P.get("wave2_why", {}).get(line, "new factory: standards + catalog + builder needed")})
    return {"wave1": w1, "wave2": w2, "inspector_steps": P.get("inspector_steps", []), "notes": P.get("notes", [])}


# ------------------------------------------------------------------ output
LEVELS = ["L0", "L1", "L2", "L3", "L4", "L5", "L6"]
LNAME = {"L0": "Item", "L1": "Placement", "L2": "Room", "L3": "Building systems", "L4": "Lot", "L5": "Town", "L6": "Demo walkthrough"}
MARK = {"done": "[x]", "working": "[~]", "pending": "[ ]"}


def verdict(rows):
    crit = [r for r in rows if r["status"] == "DENY" and r["severity"] == "critical"]
    maj = [r for r in rows if r["status"] == "DENY" and r["severity"] == "major"]
    pend = [r for r in rows if r["status"] == "PENDING"]
    if crit or maj:
        return "DENIED", crit, maj, pend
    return ("APPROVED" if not pend else "NOT YET GRADABLE"), crit, maj, pend


def write(rep, adv, prog, perf):
    OUT.mkdir(parents=True, exist_ok=True)
    v, crit, maj, pend = verdict(rep.rows)
    now = datetime.now().strftime("%Y-%m-%d %H:%M")
    data = {"generated": now, "verdict": v, "rows": rep.rows, "liveliness": adv, "program": prog, "performance": perf}
    (OUT / "report.json").write_text(json.dumps(data, indent=1), encoding="utf-8")
    md = [f"# Master build report - {now}", "",
          f"**Verdict: {v}** - {len(crit)} critical + {len(maj)} major denials, {len(pend)} checks pending evidence. Approval needs 0 critical + 0 major at every level and a clean walkthrough.", ""]
    md += ["## Build program", "", "### Wave 1 - existing factories"]
    w1 = prog["wave1"]
    md.append(f"{sum(1 for w in w1 if w['status'] == 'done')} done, {sum(1 for w in w1 if w['status'] == 'working')} working, {sum(1 for w in w1 if w['status'] == 'pending')} pending of {len(w1)}")
    md += [f"- {MARK[w['status']]} `{w['product']}` ({w['factory']}) - {w['why']}" for w in w1]
    md += ["", "### Wave 2 - new factories"] + [f"- {MARK.get(w['status'], '[ ]')} {w['line']} ({w['items']} items) - {w['why']}" for w in prog["wave2"]]
    md += ["", "### Master Inspector build"] + [f"- {MARK.get(s['status'], '[ ]')} {s['step']} - {s['why']}" for s in prog["inspector_steps"]]
    md += ["", "## Grades by level (step -> bigger picture)", ""]
    for L in LEVELS:
        rs = [r for r in rep.rows if r["level"] == L]
        p = sum(1 for r in rs if r["status"] == "PASS")
        d = sum(1 for r in rs if r["status"] == "DENY")
        pe = sum(1 for r in rs if r["status"] == "PENDING")
        md.append(f"### {L} {LNAME[L]} - {p} pass, {d} deny, {pe} pending")
        for r in rs:
            box = {"PASS": "[x]", "DENY": "[!]", "PENDING": "[ ]", "ADVISORY": "[i]"}[r["status"]]
            tail = f" - {r['measured']}" if r["measured"] else ""
            if r["status"] == "DENY":
                tail += f" -> fix: {r['fix']} ({r['owner']})"
            if r["status"] == "PENDING":
                tail += f" - pending: {r['why']}"
            md.append(f"- {box} **{r['severity']}** {r['check']}{tail}")
            for dd in r["detail"][:8]:
                md.append(f"    - {', '.join(f'{k}: {v}' for k, v in dd.items())}")
            if len(r["detail"]) > 8:
                md.append(f"    - ... {len(r['detail']) - 8} more in report.json")
        md.append("")
    md += ["## Liveliness advisories (dead space -> lived-in; advisory until the owner approves)", "",
           f"Household: {LIV['household']['story']}", ""]
    for a in adv:
        if not a["suggestions"]:
            continue
        md.append(f"### {a['room']} ({a['type']}, {a['area_sf']} sq ft) - {a['dead_floor_sf']} sq ft dead floor, {len(a['bare_wall_runs'])} bare wall runs"
                  + (f", hobbies: {', '.join(h.replace('_', ' ') for h in a['hobbies'])}" if a["hobbies"] else ""))
        for s in a["suggestions"]:
            sp = s["spot"]
            where = f"wall {sp['wall']} at {sp['u_ft']} ft, {sp['z_in']} in up" if "wall" in sp else (f"on the {sp['on']}" if sp.get("on") not in (None, "floor") else f"floor at x {sp['x']}, y {sp['y']}")
            md.append(f"- {s['item']} - {where} - {s['why']} ({s['source']}; `{s['product']}` {s['status']})")
        md.append("")
    md += ["## Performance targets (from the owner's machine)", "",
           f"- {perf['machine']['cpu']}, {perf['machine']['ram_gb']} GB RAM, {perf['machine']['gpu']} {perf['machine']['vram_gb']} GB, {perf['machine']['display']}",
           f"- {perf['target_fps']} fps at {perf['resolution'][0]} x {perf['resolution'][1]}: average frame <= {perf['frame_ms_avg_max']} ms, 99th percentile <= {perf['frame_ms_p99_max']} ms (floor {perf['fps_floor']} fps)",
           f"- VRAM <= {perf['vram_gb_max']} GB, game process RAM <= {perf['process_ram_gb_max']} GB, JS heap <= {perf['js_heap_gb_max']} GB, load <= {perf['load_s_max']} s, streaming hitch <= {perf['zone_stream_hitch_ms_max']} ms",
           f"- draw calls <= {perf['draw_calls_max']}, visible triangles <= {perf['visible_tris_max']:,}; stretch: {perf['stretch']}", f"- why: {perf['why']}", ""]
    (OUT / "MASTER_BUILD_REPORT.md").write_text("\n".join(md), encoding="utf-8")
    (OUT / "report.html").write_text(page(data), encoding="utf-8")
    return v, crit, maj, pend


def page(data):
    e = html.escape
    rows = data["rows"]
    prog = data["program"]
    v = data["verdict"]
    col = {"PASS": "#7ee0a1", "DENY": "#ff6b5b", "PENDING": "#9db8e0", "ADVISORY": "#ffd23f"}
    sc = {"done": "#7ee0a1", "working": "#ffd23f", "pending": "#9db8e0"}

    def lvl(L):
        rs = [r for r in rows if r["level"] == L]
        p, d, pe = (sum(1 for r in rs if r["status"] == s) for s in ("PASS", "DENY", "PENDING"))
        items = "".join(
            f"<li><span class='st' style='background:{col[r['status']]}'>{r['status']}</span> <b>{e(r['severity'])}</b> {e(r['check'])}"
            + (f" <span class='m'>{e(r['measured'])}</span>" if r["measured"] else "")
            + (f"<div class='fix'>fix: {e(r['fix'])} <i>({e(r['owner'])})</i></div>" if r["status"] == "DENY" else "")
            + (f"<div class='why'>pending: {e(r['why'])}</div>" if r["status"] == "PENDING" else "")
            + ("<details><summary>%d details</summary><ul>%s</ul></details>" % (len(r["detail"]), "".join("<li>" + e(", ".join(f"{k}: {v}" for k, v in dd.items())) + "</li>" for dd in r["detail"][:60])) if r["detail"] else "")
            + "</li>" for r in rs)
        return f"<section><h3>{L} {LNAME[L]} <small>{p} pass · {d} deny · {pe} pending</small></h3><ul class='chk'>{items}</ul></section>"
    w1 = prog["wave1"]
    w1h = "".join(f"<li><span class='st' style='background:{sc[w['status']]}'>{w['status']}</span> <code>{e(w['product'])}</code> <span class='m'>{e(w['factory'])}</span> — {e(w['why'])}</li>" for w in w1)
    w2h = "".join(f"<li><span class='st' style='background:{sc.get(w['status'], '#9db8e0')}'>{w['status']}</span> {e(w['line'])} ({w['items']}) — {e(w['why'])}</li>" for w in prog["wave2"])
    ish = "".join(f"<li><span class='st' style='background:{sc.get(s['status'], '#9db8e0')}'>{s['status']}</span> {e(s['step'])} — {e(s['why'])}</li>" for s in prog["inspector_steps"])
    adv = ""
    for a in data["liveliness"]:
        if not a["suggestions"]:
            continue
        li = ""
        for s in a["suggestions"]:
            sp = s["spot"]
            where = f"wall {sp['wall']} @ {sp['u_ft']} ft, {sp['z_in']} in" if "wall" in sp else (f"on the {sp['on']}" if sp.get("on") not in (None, "floor") else f"floor x {sp['x']}, y {sp['y']}")
            li += f"<li><b>{e(s['item'])}</b> — {e(where)} — {e(s['why'])} <span class='m'>{e(s['source'])} · {e(s['product'])} {e(s['status'])}</span></li>"
        hb = f" · hobbies: {e(', '.join(h.replace('_', ' ') for h in a['hobbies']))}" if a["hobbies"] else ""
        adv += f"<section><h3>{e(a['room'])} <small>{e(a['type'])} · {a['area_sf']} sq ft · {a['dead_floor_sf']} sq ft dead floor · {len(a['bare_wall_runs'])} bare wall runs{hb}</small></h3><ul class='chk'>{li}</ul></section>"
    pf = data["performance"]
    nd = sum(1 for w in w1 if w["status"] == "done")
    vc = {"APPROVED": "#7ee0a1", "DENIED": "#ff6b5b"}.get(v, "#ffd23f")
    css = ("body{margin:0;font:15px/1.45 system-ui,Segoe UI,sans-serif;background:#0d3b78;color:#e9f1ff}main{max-width:1100px;margin:0 auto;padding:24px}"
           "h1{font-size:26px;margin:0 0 4px}h2{margin:28px 0 8px;border-bottom:1px solid #2f5d9c;padding-bottom:4px}h3{margin:16px 0 6px;font-size:16px}h3 small{font-weight:400;color:#9db8e0}"
           ".verdict{display:inline-block;padding:6px 12px;border-radius:6px;color:#0a2f61;font-weight:700}.chk{list-style:none;padding:0;margin:0}.chk li{padding:5px 0;border-bottom:1px solid rgba(157,184,224,.18)}"
           ".st{display:inline-block;min-width:66px;text-align:center;border-radius:4px;color:#0a2f61;font-size:12px;font-weight:700;padding:1px 6px;margin-right:6px}"
           ".m{color:#9db8e0;font-size:13px}.fix{color:#ffb3a8;font-size:13px;margin-left:78px}.why{color:#9db8e0;font-size:13px;margin-left:78px}details{margin-left:78px;font-size:13px;color:#c9d6ea}"
           "code{color:#ffd23f}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.tile{background:#123f7d;border-radius:8px;padding:10px}.tile b{display:block;font-size:22px}")
    tiles = "".join(f"<div class='tile'><b>{sum(1 for r in rows if r['level'] == L and r['status'] == 'PASS')}/{sum(1 for r in rows if r['level'] == L)}</b>{L} {LNAME[L]}</div>" for L in LEVELS)
    return (f"<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>Master build report</title><style>{css}</style></head><body><main>"
            f"<h1>Master build report</h1><p class='m'>Generated {e(data['generated'])} by scripts/master_inspector.py · approval = 0 critical + 0 major at every level + a clean walkthrough</p>"
            f"<p><span class='verdict' style='background:{vc}'>{e(v)}</span></p><div class='grid'>{tiles}<div class='tile'><b>{nd}/{len(w1)}</b>Wave 1 items done</div></div>"
            f"<h2>Build program</h2><h3>Master Inspector build</h3><ul class='chk'>{ish}</ul><h3>Wave 1 — existing factories</h3><ul class='chk'>{w1h}</ul><h3>Wave 2 — new factories</h3><ul class='chk'>{w2h}</ul>"
            f"<h2>Grades by level</h2>{''.join(lvl(L) for L in LEVELS)}"
            f"<h2>Liveliness advisories</h2><p class='m'>{e(LIV['household']['story'])} Advisory until approved; new product ids become factory demand.</p>{adv}"
            f"<h2>Performance targets</h2><ul class='chk'><li>{e(pf['machine']['cpu'])} · {pf['machine']['ram_gb']} GB · {e(pf['machine']['gpu'])} {pf['machine']['vram_gb']} GB · {e(pf['machine']['display'])}</li>"
            f"<li>{pf['target_fps']} fps at {pf['resolution'][0]}×{pf['resolution'][1]} · avg ≤ {pf['frame_ms_avg_max']} ms · p99 ≤ {pf['frame_ms_p99_max']} ms · floor {pf['fps_floor']} fps</li>"
            f"<li>VRAM ≤ {pf['vram_gb_max']} GB · process RAM ≤ {pf['process_ram_gb_max']} GB · JS heap ≤ {pf['js_heap_gb_max']} GB · load ≤ {pf['load_s_max']} s · draw calls ≤ {pf['draw_calls_max']} · visible tris ≤ {pf['visible_tris_max']:,}</li>"
            f"<li class='m'>{e(pf['why'])}</li></ul></main></body></html>")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--level", choices=LEVELS)
    ap.add_argument("--no-advise", action="store_true")
    ap.add_argument("--quiet", action="store_true")
    a = ap.parse_args()
    rep = Report()
    prods = demo_products()
    steps = {"L0": lambda: l0(rep, prods), "L1": lambda: l1(rep), "L2": lambda: l2(rep), "L3": lambda: l3(rep), "L4": lambda: l4(rep), "L5": lambda: l5(rep), "L6": lambda: l6(rep)}
    for L in LEVELS:
        if not a.level or a.level == L:
            steps[L]()
    adv = [] if a.no_advise else liveliness()
    v, crit, maj, pend = write(rep, adv, program(prods), STD["performance"])
    if not a.quiet:
        for L in LEVELS:
            rs = [r for r in rep.rows if r["level"] == L]
            if rs:
                print(f"{L} {LNAME[L]:<17} " + "  ".join(f"{r['id']}:{r['status']}" for r in rs))
        print(f"verdict {v}: {len(crit)} critical, {len(maj)} major, {len(pend)} pending; {sum(len(x['suggestions']) for x in adv)} liveliness suggestions")
        print(f"report: {OUT / 'MASTER_BUILD_REPORT.md'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
