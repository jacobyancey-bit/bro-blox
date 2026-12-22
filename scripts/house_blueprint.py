"""Master blueprint sheet set for a house, built from the same house model the game builds from.

    python scripts/house_blueprint.py [house_id ...]     (default: every house in assets/houses that loads)

Writes .work/demo/publish/house_<id>.json (+ the sheet viewer house.html) and a local inline copy
.work/demo/house_<id>.html.  Every number on a sheet is read from blender/scripts/_shared/house.py, so the
blueprint and the built house can't disagree.  Sheets: G cover/notes/standard heights, A site / floor plans /
interior elevations / schedules, I furniture plans, E electrical (devices, circuits, home runs, panel schedule),
P plumbing (supply, DWV, gas, fixture + riser schedule), M mechanical (registers, returns, duct runs).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "blender" / "scripts" / "_shared"))
import house as H  # noqa: E402

OUT = ROOT / ".work" / "demo"
PUB = OUT / "publish"
SIDES = ("front", "back", "left", "right")
R = lambda v, n=3: round(float(v), n)  # noqa: E731

# Standard mounting heights shown on G-002. Each row: what, height, the rule it comes from.
HEIGHTS = [
    ("Receptacle, general (centre)", 16, "NEC 210.52 spacing; trade standard 12-18 in AFF, plant uses 16 in"),
    ("Receptacle, countertop", 42, "NEC 210.52(C): within 20 in above counter; 36 in counter + 6 in splash zone"),
    ("Receptacle, vanity", 42, "NEC 210.52(D): within 36 in of basin, above vanity top"),
    ("Receptacle, garage", 48, "above the workbench and car-door swing; GFCI per NEC 210.8(A)(2)"),
    ("Switch (centre)", 48, "ADA 308 reach range 15-48 in; trade standard 48 in AFF"),
    ("Thermostat", 54, "mep_standards thermostat_aff_in; out of drafts and sun"),
    ("Smoke / CO alarm", "ceiling", "NFPA 72: ceiling, 4 in min from wall; IRC R314/R315"),
    ("Doorbell / keypad", 48, "ADA 308 reach range"),
    ("Kitchen counter top", 36, "NKBA: 36 in work surface"),
    ("Bar / island seating top", 42, "NKBA seating: 42 in bar, 36 in counter, 30 in table"),
    ("Upper cabinet bottom", 54, "NKBA: 15-18 in above a 36 in counter"),
    ("Range hood bottom", 66, "manufacturer / IRC M1503: 24-30 in above the cooktop"),
    ("Bath vanity top", 34, "NKBA bath: 32-43 in; plant uses 34 in comfort height"),
    ("Mirror bottom", 40, "ADA 603.3: 40 in max above floor over a lavatory"),
    ("Towel bar", 48, "NKBA bath reach 15-48 in"),
    ("Toilet paper holder (centre)", 26, "ADA 604.7: 15-48 in AFF, 7-9 in in front of the bowl"),
    ("Shower valve", 48, "trade standard 38-48 in"),
    ("Shower head", 80, "trade standard 72-80 in"),
    ("Tub spout", 24, "4 in above the 20 in tub rim"),
    ("Hose bibb", 18, "starter_home systems.plumbing.hose_bibbs"),
    ("Window sill, egress room", "<=44", "IRC R310.2.2: sill max 44 in AFF"),
    ("Door head / window head", 80, "6-8 door code (6 ft 8 in); window heads aligned to door heads"),
    ("Handrail top", "34-38", "IRC R311.7.8.1: 34-38 in above the tread nosing"),
    ("Guard top", 36, "IRC R312.1.2: 36 in min"),
]


def _rect_side_pt(h, rid, side, a):
    x0, y0, x1, y1 = h.rect(rid)
    return {"front": (x0 + a, y0), "back": (x0 + a, y1), "left": (x0, y0 + a), "right": (x1, y0 + a)}[side]


def _wall_of(h, rid, x, y):
    cx0, cy0, cx1, cy1 = h.clear(rid)
    d = {"front": abs(y - cy0), "back": abs(cy1 - y), "left": abs(x - cx0), "right": abs(cx1 - x)}
    s = min(d, key=d.get)
    return s if d[s] < 1.6 else None


def _u(h, rid, side, x, y):
    """Distance along a wall from its left end, as seen standing in the room facing that wall."""
    cx0, cy0, cx1, cy1 = h.clear(rid)
    return {"front": cx1 - x, "back": x - cx0, "left": y - cy0, "right": cy1 - y}[side]


def _short(t):
    return t.replace("door_", "").replace("window_", "").replace("_", " ")


def build(hid: str) -> dict:
    h = H.load(hid)
    d = h.d
    rooms, walls, opens = [], [], []
    for rid, r in h.rooms.items():
        x0, y0, x1, y1 = h.rect(rid)
        cx0, cy0, cx1, cy1 = h.clear(rid)
        lv = r["level"]
        rooms.append({"id": rid, "name": r["name"], "level": lv, "rect": [R(x0), R(y0), R(x1), R(y1)],
                      "clear": [R(cx0), R(cy0), R(cx1), R(cy1)], "w_ft": R(cx1 - cx0, 2), "d_ft": R(cy1 - cy0, 2),
                      "area_sf": R((cx1 - cx0) * (cy1 - cy0), 1), "ceiling_in": R(h.ceiling_in(lv), 1),
                      "finish": h.finish(rid), "open_to": r.get("open_to")})
    for w in h.walls():
        walls.append({"level": w["level"], "axis": w["axis"], "at": R(w["at"]), "from": R(w["from"]), "to": R(w["to"]),
                      "room": w["room"], "side": w["side"], "ext": w["exterior"], "t_in": h.wall_t_in(w["room"], w["side"]),
                      "kind": w["wall"], "ht_in": w["ht_in"], "fire": w["garage_separation"]})
    dn = wn = 0
    for o in d["openings"]:
        a, b, sill, head = h.opening_span(o)
        p0, p1 = _rect_side_pt(h, o["room"], o["side"], a), _rect_side_pt(h, o["room"], o["side"], b)
        kind = "door" if o["type"].startswith("door") else "cased" if o["type"] == "cased_opening" else "window"
        if kind == "door":
            dn += 1
        elif kind == "window":
            wn += 1
        w_in, h_in = (o["width_ft"] * 12, 80.0) if kind == "cased" else H.size_code(o["size"])
        opens.append({"id": o["id"], "tag": (f"D{dn:02d}" if kind == "door" else f"W{wn:02d}" if kind == "window" else ""),
                      "kind": kind, "type": o["type"], "label": _short(o["type"]), "size": o.get("size"), "room": o["room"],
                      "level": h.rooms[o["room"]]["level"], "side": o["side"], "p0": [R(p0[0]), R(p0[1])], "p1": [R(p1[0]), R(p1[1])],
                      "w_in": R(w_in, 1), "h_in": R(h_in, 1), "sill_in": R(sill, 1), "head_in": R(head, 1),
                      "swing": o.get("swing"), "hinge": o.get("hinge"), "into": o.get("into"),
                      "egress": h._egress_ok(o) if kind == "window" else None})
    pl = h.placements()
    furn = [{"k": p["k"], "product": p["product"], "room": p["room"], "level": p["level"], "rect": [R(v) for v in p["rect"]],
             "rot": p["rot"], "w_in": p["w_in"], "d_in": p["d_in"], "h_in": p["h_in"], "z_in": p["z_in"], "layer": p["layer"],
             "wall": p.get("wall")} for p in pl if p["layer"] != "group" and p["w_in"]]
    kit = h.kitchen()
    elec, plumb, gas, hvac = h.electrical(), h.plumbing(), h.gas(), h.hvac()
    lvl_of = {r["id"]: r["level"] for r in rooms}
    # ---------- interior elevations: every wall of every room, with what is on it
    elevs = []
    for r in rooms:
        rid, lv = r["id"], r["level"]
        for s in SIDES:
            if s in h.open_sides(rid):
                continue
            L = h.side_len(rid, s)
            if L < 2.5:
                continue
            items = []
            for o in h.openings_in(rid, s):
                a, b, sill, head = h.opening_span(o)
                pa, pb = _rect_side_pt(h, o["room"], o["side"], a), _rect_side_pt(h, o["room"], o["side"], b)
                ua, ub = sorted((_u(h, rid, s, *pa), _u(h, rid, s, *pb)))
                tag = next((x["tag"] for x in opens if x["id"] == o["id"]), "")
                items.append({"t": "opening", "kind": "door" if o["type"].startswith("door") or o["type"] == "cased_opening" else "window",
                              "label": f"{tag} {_short(o['type'])}".strip(), "u0": R(max(0, ua), 2), "u1": R(min(L, ub), 2),
                              "z0": R(sill, 1), "z1": R(head, 1)})
            for dv in elec["devices"]:
                if dv["room"] != rid or dv["kind"] not in ("receptacle", "switch"):
                    continue
                side = dv.get("wall") or _wall_of(h, rid, dv["x"], dv["y"])
                if side != s:
                    continue
                items.append({"t": dv["kind"], "label": ("GFCI" if "gfci" in dv.get("protect", "") or "gfci" in dv["product"] else
                              dv.get("sw_type", "").replace("_", "-") if dv["kind"] == "switch" else ""),
                              "u": R(_u(h, rid, s, dv["x"], dv["y"]), 2), "z": dv["z_in"], "circuit": dv.get("circuit"), "id": dv["id"]})
            for p in pl:
                if p["room"] != rid or p["layer"] in ("group", "floor_cover") or not p["w_in"] or p.get("wall") != s:
                    continue
                x0, y0, x1, y1 = p["rect"]
                ua, ub = sorted((_u(h, rid, s, x0, y0), _u(h, rid, s, x1, y1)))
                items.append({"t": "item", "label": p["k"].replace("_", " "), "product": p["product"], "u0": R(max(0, ua), 2),
                              "u1": R(min(L, ub), 2), "z0": R(p["z_in"], 1), "z1": R(p["z_in"] + p["h_in"], 1)})
            if rid == kit["room"]:
                drawn = {i.get("product") for i in items}
                for c in kit["pieces"]:
                    if c.get("wall") != s or c.get("product") in drawn:
                        continue
                    cx, cy = c["center"]
                    uc = _u(h, rid, s, cx, cy)
                    up = c["kind"] in ("upper", "upper_corner", "hood", "micro_hood")
                    z0, z1 = ((54, 54 + 30) if up else (0, 36) if c["kind"] not in ("fridge", "tall", "pantry") else (0, 84))
                    if c["kind"] in ("range_hood", "hood"):
                        z0, z1 = 66, 72
                    if "z_in" in c:                       # uppers carry their own height
                        z0, z1 = c["z_in"], c["z_in"] + c["h_in"]
                    items.append({"t": "cab", "label": c["kind"].replace("_", " "), "product": c.get("product"),
                                  "u0": R(uc - c["w_in"] / 24, 2), "u1": R(uc + c["w_in"] / 24, 2), "z0": z0, "z1": z1})
            if not items:
                continue
            elevs.append({"room": rid, "level": lv, "side": s, "len_ft": R(L, 2), "ceiling_in": R(h.ceiling_in(lv), 1), "items": items})
    # ---------- plumbing routing: fixture -> chase -> stack / manifold, drawn orthogonal, like a schematic plan
    sx, sy = d["systems"]["plumbing"]["stack_x_y"]
    mech = next((r for r in rooms if r["id"] == d["systems"]["plumbing"]["water_main_room"]), None)
    heater = next((p for p in pl if p["room"] == (mech or {}).get("id") and "water_heater" in p["product"]), None)
    manifold = next((p for p in pl if "manifold" in p["product"]), heater)
    se = d["systems"]["plumbing"]["sewer_exit"]
    fx, fy, fx1, fy1 = h.footprint()
    sewer = [se["x"], fy if se["side"] == "front" else fy1]
    fixtures = [{"id": f["id"], "kind": f["kind"], "room": f["room"], "level": f["level"], "x": R(f["x"]), "y": R(f["y"]),
                 "temps": f.get("temps", []), "drains": f.get("drains", True)} for f in plumb["fixtures"]]
    furnace = next((p for p in pl if "furnace" in p["product"]), None)
    for a in gas["appliances"]:      # which level each gas appliance sits on, for the plan sheets
        m = next((p for p in pl if p["k"] == a["id"] or a["id"] in p["product"]), None)
        a["level"] = m["level"] if m else "B"
    data = {
        "id": hid, "title": d.get("name") or hid.replace("_", " ").title(), "doc": d.get("_doc", ""),
        "lot_ft": d["lot_ft"], "origin_ft": d["house_origin_on_lot_ft"], "footprint_ft": d["footprint_ft"],
        "footprint": [R(v) for v in h.footprint()], "style": d["style"], "house_wide": d["house_wide"],
        "levels": [{"id": k, "name": v["name"], "ceiling_in": R(h.ceiling_in(k), 1), "floor_z_in": R(h.floor_z_in(k), 1),
                    "frame_in": R(h.frame_ht_in(k), 1) if k != "B" else v.get("wall_ht_in")} for k, v in h.levels.items()],
        "rooms": rooms, "walls": walls, "openings": opens, "stairs": h.stairs(), "furniture": furn,
        "kitchen": {"room": kit["room"], "island": [R(v) for v in kit["island"]] if kit.get("island") else None,
                    "triangle": kit["triangle"], "pieces": kit["pieces"]},
        "electrical": {"panel": elec["panel"], "service": d["systems"]["electrical"]["service"], "meter": d["systems"]["electrical"].get("meter"),
                       "devices": [{k: v for k, v in dv.items() if k in ("id", "kind", "room", "level", "x", "y", "z_in", "product", "circuit",
                                    "controls", "sw_type", "protect", "wall", "leg")} for dv in elec["devices"]],
                       "circuits": elec["circuits"], "hardware": elec["hardware"]},
        "plumbing": {"fixtures": fixtures, "supply": plumb["supply"], "drains": plumb["drains"], "dfu_total": plumb["dfu_total"],
                     "stack_in": plumb["stack_in"], "building_drain_in": plumb["building_drain_in"], "stack": [sx, sy],
                     "manifold": [R(manifold["x"]), R(manifold["y"])] if manifold else [sx, sy], "sewer": sewer,
                     "hose_bibbs": plumb["hose_bibbs"], "heater": d["systems"]["plumbing"]["water_heater"],
                     "distribution": d["systems"]["plumbing"]["distribution"], "hardware": plumb["hardware"]},
        "gas": {"meter": gas["meter"], "total_btu": gas["total_btu"], "main_in": gas["main_in"], "longest_ft": gas["longest_ft"],
                "appliances": gas["appliances"]},
        "hvac": {"tons": hvac["tons"], "cfm": hvac["cfm_total"], "heat_load_btu": hvac["heat_load_btu"], "registers": hvac["registers"],
                 "returns": hvac["returns"], "thermostat": hvac["thermostat"], "furnace": [R(furnace["x"]), R(furnace["y"])] if furnace else [sx, sy]},
        "yard": d.get("yard", {}).get("items", []), "elevations": elevs, "heights": _heights(h, elec, hvac, pl),
        "issues": [list(i) for i in h.issues()],
        "garage_fit": _garage_fits(h),
    }
    for f in data["furniture"]:
        f["level"] = lvl_of.get(f["room"], f["level"])
    return data


def _mode(vals):
    vals = [v for v in vals if v is not None]
    return max(set(vals), key=vals.count) if vals else None


def _heights(h, elec, hvac, pl) -> list:
    """HEIGHTS rows + what this house actually builds, so a rule and the model can't drift apart unseen."""
    dv = elec["devices"]
    kit = h.kitchen()["room"]
    rec = [x for x in dv if x["kind"] == "receptacle"]
    pz = lambda k: _mode([p["z_in"] for p in pl if k in p["k"]])  # noqa: E731
    ptop = lambda k: _mode([p["z_in"] + p["h_in"] for p in pl if k in p["k"]])  # noqa: E731
    got = {
        "Receptacle, general (centre)": _mode([x["z_in"] for x in rec if x["z_in"] < 30 and x["room"] != kit]),
        "Receptacle, countertop": _mode([x["z_in"] for x in rec if x["room"] == kit and x["z_in"] > 36]),
        "Receptacle, vanity": _mode([x["z_in"] for x in rec if "bath" in x["room"] and x["z_in"] > 30]),
        "Receptacle, garage": _mode([x["z_in"] for x in rec if "garage" in x["room"]]),
        "Switch (centre)": _mode([x["z_in"] for x in dv if x["kind"] == "switch"]),
        "Thermostat": hvac["thermostat"]["aff_in"],
        "Bath vanity top": ptop("vanity"), "Mirror bottom": pz("mirror"), "Towel bar": pz("towel_bar"),
        "Toilet paper holder (centre)": pz("tp_holder"), "Range hood bottom": pz("hood"),
        "Upper cabinet bottom": _mode([c["z_in"] for c in h.kitchen()["pieces"] if c["kind"] == "upper"]),
    }
    out = []
    for what, std, rule in HEIGHTS:
        g = got.get(what)
        ok = None if g is None or not isinstance(std, (int, float)) else abs(g - std) <= 2
        out.append([what, std, rule, g, ok])
    return out


def _garage_fits(h) -> list[dict]:
    out = []
    if not any(o["type"] == "door_overhead" for o in h.openings):
        return out
    plats = H._j("assets/standards/vehicle_standards.json")["platforms"]
    for p in plats:
        try:
            r = h.garage_fit(p)
        except Exception as e:  # noqa: BLE001
            r = {"platform": p, "error": str(e)}
        out.append(r)
    return out


def main(argv: list[str]) -> int:
    ids = argv or [p.stem for p in sorted((ROOT / "assets" / "houses").glob("*.json"))]
    tpl = (ROOT / "scripts" / "house_blueprint.html").read_text(encoding="utf-8")
    PUB.mkdir(parents=True, exist_ok=True)
    done = []
    for hid in ids:
        try:
            data = build(hid)
        except Exception as e:  # noqa: BLE001  (old-format plans are listed, not drawn)
            print(f"skip {hid}: {type(e).__name__}: {e}")
            continue
        blob = json.dumps(data, separators=(",", ":"))
        (PUB / f"house_{hid}.json").write_text(blob, encoding="utf-8")
        (OUT / f"house_{hid}.html").write_text(tpl.replace("/*DATA*/null", blob.replace("</", "<\\/")), encoding="utf-8")
        done.append(hid)
        print(f"{hid}: {len(data['rooms'])} rooms, {len(data['openings'])} openings, {len(data['elevations'])} wall elevations, "
              f"{len(data['electrical']['devices'])} devices / {len(data['electrical']['circuits'])} circuits, "
              f"{len(data['plumbing']['fixtures'])} fixtures, {len(data['hvac']['registers'])} registers")
    (PUB / "house.html").write_text(tpl, encoding="utf-8")
    (PUB / "houses.json").write_text(json.dumps(done), encoding="utf-8")
    return 0 if done else 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
