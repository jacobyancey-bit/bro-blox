"""
Hearth & Beam - TOWN SYSTEMS (municipal depth on top of scripts/town_layout.py).

Every system reads layoutSpec only and adds geometry + checks to the same model:
  egress    exits per building (IBC occupancy, exits by load, egress width), 5-6 ft accessible walkways to the public sidewalk,
            muster zones with capacity
  fire      20 ft fire lanes, 150 ft coverage of every wall, dead ends, access drive widths, red curbs, blocked-lane audit
  ada       curb ramps + detectable warnings at every crosswalk end, accessible / van stalls with aisles on the shortest route
  traffic   lane-use arrows in every pocket, signal hardware (mast arms, countdown heads, push buttons, controller cabinets)
  mobility  12 ft greenway + spines, mid-block crossings with refuge islands + RRFB, bike racks at civic / commercial doors
  service   16-20 ft rear alleys, screened dumpster pads, loading bays, delivery loops
  utilities gas main + shutoffs, telecom handholes + pedestals, meter banks, backflow preventers, curb inlets, bus boarding pads
  furniture bollards (fixed / removable), benches, trash + recycling, fountains, kiosks, EV stalls, light cones, CBUs
  zoning    setback envelopes, lot coverage, parking counts per parcel
  routes    Fire / EMS loop, trash pickup, delivery alley loop, bus loop, routed on the street + paved-site graph
"""
from __future__ import annotations

import heapq
import math
from collections import defaultdict

from town_layout import R, grow, poly_overlap, pt_rect_dist, rect_overlap, rect_poly

PAVED = {"service_drive", "alley", "parking", "paved", "loading", "garage"}
EDGE_N = {"south": (0, -1), "north": (0, 1), "west": (-1, 0), "east": (1, 0)}


def seg_rect(p, q, w):
    """Axis-aligned rect of a walkway segment p->q of width w."""
    x0, x1 = sorted((p[0], q[0]))
    y0, y1 = sorted((p[1], q[1]))
    h = w / 2
    if abs(p[0] - q[0]) < 1e-6:
        return (x0 - h, y0, w, y1 - y0)
    return (x0, y0 - h, x1 - x0, w)


def touch(a, b, tol=1.0):
    return rect_overlap(grow(a, tol), b, eps=0)


class Systems:
    def __init__(self, t):
        self.t = t
        self.L = t.L
        self.out = {}

    # ------------------------------------------------------------------ shared
    def buildings(self):
        t, L = self.t, self.L
        tall = set(L["tall_site_kinds"])
        bl = []
        for s in t.sites:
            if s["kind"] in tall and s["kind"] != "canopy":
                bl.append({**s, "occ_key": s["id"] if s["id"] in L["occupancy"] else ("utility" if s["kind"] == "utility" else s["id"])})
        for s in t.shops:
            bl.append({**s, "faces": "south", "occ_key": "shop"})
        for h in t.houses:
            bl.append({"id": h["lot"], "name": f"house on {h['lot']}", "kind": "house", "x": h["x"], "y": h["y"], "w": h["w"], "d": h["d"], "parcel": h["parcel"],
                       "faces": h["facing"], "occ_key": "house"})
        self.B = bl
        return bl

    def clear_spot(self, cands, tall=True):
        """First candidate point clear of drives, crosswalks / ramps and (for tall items) sight triangles."""
        t = self.t
        for x, y in cands:
            box = [(x - 1, y - 1), (x + 1, y - 1), (x + 1, y + 1), (x - 1, y + 1)]
            if any(pt_rect_dist((x, y), tuple(d["rect"])) < 1 for d in t.drives):
                continue
            if any(pt_rect_dist((x, y), tuple(c["rect"])) < 1 for I in t.I for c in I["crosswalks"] + I["ramps"]):
                continue
            if tall and t.in_triangles(box):
                continue
            return x, y
        return cands[0]

    def parcel_rect(self, pid):
        p = self.t.parc[pid]
        return (p["x"], p["y"], p["w"], p["d"])

    def world(self, pid, r):
        p = self.t.parc[pid]
        return (p["x"] + r[0], p["y"] + r[1], r[2], r[3])

    def blockers(self, exclude=None):
        """Things a walkway may not cross: buildings (all), canopies are fine, water."""
        out = [(b["x"], b["y"], b["w"], b["d"]) for b in self.B if b["id"] != exclude]
        out += [(s["x"], s["y"], s["w"], s["d"]) for s in self.t.sites if s["kind"] == "water"]
        return out

    # ------------------------------------------------------------------ egress
    def egress(self):
        t, L = self.t, self.L
        E = L["egress"]
        occ = L["occupancy"]
        walks, exits, ratings = [], [], {}
        for b in self.B:
            o = occ.get(b["occ_key"]) or occ.get("utility")
            area = b["w"] * b["d"]
            load = int(area / o["olf"]) if o["olf"] else 0
            req = next(n for top, n in E["exits_by_load"] if load <= top)
            faces = b.get("faces") or self._nearest_edge(b)
            opp = {"south": "north", "north": "south", "west": "east", "east": "west"}[faces]
            want = [faces] if b["kind"] in ("utility",) else [faces, opp]
            if req >= 3 or area >= 8000:
                sides = ("west", "east") if faces in ("south", "north") else ("south", "north")
                want.append(min(sides, key=lambda e: self._edge_gap(b, e)))
            made = []
            for k, e in enumerate(want):
                p0 = self._wall_mid(b, e)
                route = self._house_route(b, e, p0) if b["kind"] == "house" else self._route(b, e, p0)
                ex = {"building": b["id"], "edge": e, "role": "front" if k == 0 else ("rear" if e == opp else "side"), "x": R(p0[0]), "y": R(p0[1]), "ok": bool(route)}
                if route:
                    w = E["res_walk_w"] if b["kind"] == "house" else E["walk_w"]
                    walks.append({"building": b["id"], "exit": ex["role"], "pts": [[R(p[0]), R(p[1])] for p in route["pts"]], "w": w, "len_ft": R(route["len"]),
                                  "crossings": route["cross"]})
                    ex["walk_ft"] = R(route["len"])
                made.append(ex)
                exits.append(ex)
                t.check("egress", f"{b['name']}: {ex['role']} exit has an accessible walk to the public sidewalk", ex["ok"], f"{ex.get('walk_ft', '-')} ft" if ex["ok"] else "no clear route",
                        "connected", "open a walk around the obstruction")
            provided = sum(1 for x in made if x["ok"])
            need_w = load * E["width_in_per_occ"]
            have_w = provided * (E["pair_clear_in"] if load > E["pair_door_load"] else E["door_clear_in"])
            r = {"group": o["group"], "olf": o["olf"], "area_sf": round(area), "occupant_load": load, "exits_required": req if load else 1, "exits_provided": provided,
                 "egress_width_req_in": R(need_w), "egress_width_in": have_w}
            if len(made) >= 2 and made[0]["ok"] and made[1]["ok"]:
                sep = math.hypot(made[0]["x"] - made[1]["x"], made[0]["y"] - made[1]["y"])
                r["exit_separation_ft"] = R(sep)
                t.check("egress", f"{b['name']}: exit separation >= 1/3 diagonal (IBC 1007.1.1, sprinklered)", sep >= math.hypot(b["w"], b["d"]) / 3, f"{sep:.0f} ft",
                        f">= {math.hypot(b['w'], b['d']) / 3:.0f} ft", "move an exit")
            if load:
                t.check("egress", f"{b['name']}: exits for {load} occupants ({o['group']}, IBC 1006.3.3)", provided >= r["exits_required"], f"{provided}", f">= {r['exits_required']}", "add an exit")
                t.check("egress", f"{b['name']}: egress width (0.2 in / occupant)", have_w >= need_w, f"{have_w} in", f">= {need_w:.0f} in", "wider / more doors")
            ratings[b["id"]] = r
        # muster zones: nearest with capacity
        zones = []
        for z in L["muster_zones"]:
            r_ = self.world(z["parcel"], z["rect"])
            zones.append({**z, "rect": [R(v) for v in r_], "capacity": int(r_[2] * r_[3] / E["muster_sf_per_person"]), "assigned": 0, "buildings": []})
        for b in sorted([b for b in self.B if b["kind"] != "house" and ratings[b["id"]]["occupant_load"]], key=lambda b: -ratings[b["id"]]["occupant_load"]):
            c = (b["x"] + b["w"] / 2, b["y"] + b["d"] / 2)
            n = ratings[b["id"]]["occupant_load"]
            for z in sorted(zones, key=lambda z: math.hypot(c[0] - (z["rect"][0] + z["rect"][2] / 2), c[1] - (z["rect"][1] + z["rect"][3] / 2))):
                if z["assigned"] + n <= z["capacity"]:
                    z["assigned"] += n
                    z["buildings"].append(b["id"])
                    ratings[b["id"]]["muster"] = z["name"]
                    break
            t.check("egress", f"{b['name']}: assigned to a muster zone with room", "muster" in ratings[b["id"]], ratings[b["id"]].get("muster", "none"), "assigned", "add muster area")
        for z in zones:
            t.dim("egress", z["name"], f"{z['assigned']} of {z['capacity']} people", f"{L['egress']['muster_sf_per_person']} sq ft per person; serves {len(z['buildings'])} buildings")
        t.dim("egress", "exits + accessible walks", f"{len(exits)} exits, {len(walks)} walks", f"walks {E['walk_w']} ft (houses {E['res_walk_w']} ft)")
        self.out.update({"exits": exits, "walkways": walks, "occupancy": ratings, "muster_zones": zones})

    def _nearest_edge(self, b):
        return min(EDGE_N, key=lambda e: self._edge_gap(b, e))

    def _edge_gap(self, b, e):
        p = self.t.parc[b["parcel"]]
        return {"south": b["y"] - p["y"], "north": p["y"] + p["d"] - b["y"] - b["d"], "west": b["x"] - p["x"], "east": p["x"] + p["w"] - b["x"] - b["w"]}[e]

    @staticmethod
    def _wall_mid(b, e):
        return {"south": (b["x"] + b["w"] / 2, b["y"]), "north": (b["x"] + b["w"] / 2, b["y"] + b["d"]),
                "west": (b["x"], b["y"] + b["d"] / 2), "east": (b["x"] + b["w"], b["y"] + b["d"] / 2)}[e]

    def _route(self, b, e, p0):
        """Shortest 1- or 2-segment orthogonal walk from an exit to any parcel frontage that crosses no building."""
        w = self.L["egress"]["walk_w"]
        n = EDGE_N[e]
        st = self.L["egress"]["step_out"]
        p1 = (p0[0] + n[0] * st, p0[1] + n[1] * st)
        P = self.t.parc[b["parcel"]]
        block = self.blockers(exclude=None)
        own = (b["x"], b["y"], b["w"], b["d"])
        best = None
        cands = []
        for edge in EDGE_N:
            cands += [[p0, self._proj(p0, edge, P)], [p0, p1, self._proj(p1, edge, P)]]
        # around an obstruction: step out, run along the wall line to a gap beside a building, then out to the frontage
        vert = e in ("south", "north")
        for bb in block:
            for c in ((bb[0] - w / 2 - 0.5, bb[0] + bb[2] + w / 2 + 0.5) if vert else (bb[1] - w / 2 - 0.5, bb[1] + bb[3] + w / 2 + 0.5)):
                if vert and P["x"] + w / 2 <= c <= P["x"] + P["w"] - w / 2:
                    q = (c, p1[1])
                    cands += [[p0, p1, q, self._proj(q, ed, P)] for ed in ("south", "north")]
                if not vert and P["y"] + w / 2 <= c <= P["y"] + P["d"] - w / 2:
                    q = (p1[0], c)
                    cands += [[p0, p1, q, self._proj(q, ed, P)] for ed in ("west", "east")]
        for path in cands:
            if True:
                path = [q for k, q in enumerate(path) if k == 0 or math.hypot(q[0] - path[k - 1][0], q[1] - path[k - 1][1]) > 0.01]
                ln = sum(math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]) for k in range(len(path) - 1))
                bad = False
                for k in range(len(path) - 1):
                    r = seg_rect(path[k], path[k + 1], w)
                    for bb in block:
                        if bb == own:
                            # leaving the own wall is fine; running back through the building is not
                            inner = grow(bb, -0.6)
                            if inner[2] > 0 and inner[3] > 0 and rect_overlap(seg_rect(path[k], path[k + 1], 0.2), inner):
                                bad = True
                        elif rect_overlap(r, bb):
                            bad = True
                if not bad and (best is None or ln < best["len"]):
                    best = {"pts": path, "len": ln}
        if best:
            cross = []
            for k in range(len(best["pts"]) - 1):
                r = seg_rect(best["pts"][k], best["pts"][k + 1], w)
                cross += [s["name"] for s in self.t.sites if s["kind"] in PAVED and s["parcel"] == b["parcel"] and rect_overlap(r, (s["x"], s["y"], s["w"], s["d"]))]
            best["cross"] = sorted(set(cross))
        return best

    @staticmethod
    def _proj(p, edge, P):
        x0, y0, x1, y1 = P["x"], P["y"], P["x"] + P["w"], P["y"] + P["d"]
        return {"south": (p[0], y0), "north": (p[0], y1), "west": (x0, p[1]), "east": (x1, p[1])}[edge]

    def _house_route(self, b, e, p0):
        """Front door: straight walk to the front lot line; rear door: out 5 ft, along the wider side yard, to the front walk."""
        lot = next(l for l in self.t.lots if l["id"] == b["id"])
        front_y = lot["y"] if b["faces"] == "south" else lot["y"] + lot["d"]
        if e == b["faces"]:
            pts = [p0, (p0[0], front_y)]
            return {"pts": pts, "len": abs(front_y - p0[1]), "cross": []}
        n = EDGE_N[e]
        p1 = (p0[0], p0[1] + n[1] * 5)
        gl, gr = b["x"] - lot["x"], lot["x"] + lot["w"] - b["x"] - b["w"]
        sx = (lot["x"] + gl / 2) if gl >= gr else (b["x"] + b["w"] + gr / 2)
        if max(gl, gr) < 3:
            return None
        pts = [p0, p1, (sx, p1[1]), (sx, front_y)]
        ln = sum(math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]) for k in range(3))
        return {"pts": pts, "len": ln, "cross": []}

    # ------------------------------------------------------------------ fire
    def fire(self):
        t, L = self.t, self.L
        F = L["fire"]
        lanes = []
        comps = self.components()
        for ln in F["lanes"]:
            r = self.world(ln["parcel"], ln["rect"])
            w = min(r[2], r[3])
            lenf = max(r[2], r[3])
            drives = [d for d in t.drives if touch(tuple(d["rect"]), r, 12)]
            comp = next((c for c in comps if any(rect_overlap(grow(r, 0.5), x, eps=0) for x in c["rects"])), None)
            cdr = comp["drives"] if comp else []
            n_access = len({d["owner"] + d["street"] for d in drives} | {d["owner"] + d["street"] for d in cdr})
            lanes.append({"name": ln["name"], "parcel": ln["parcel"], "rect": [R(v) for v in r], "w": w, "len_ft": lenf, "access_drives": n_access})
            t.check("fire", f"{ln['name']}: clear width >= {F['lane_w']} ft (IFC 503.2.1)", w >= F["lane_w"] - 0.01, f"{w} ft", f">= {F['lane_w']} ft", "widen the lane")
            t.check("fire", f"{ln['name']}: connects to a street", n_access >= 1, f"{n_access} access drives", ">= 1", "add an access drive")
            t.check("fire", f"{ln['name']}: dead end <= {F['dead_end_max_ft']} ft or two accesses (IFC D103.4)", n_access >= 2 or lenf <= F["dead_end_max_ft"],
                    f"{lenf:.0f} ft, {n_access} access", "through or turnaround", "add a second access or a hammerhead")
            for d in drives + cdr:
                t.check("fire", f"{ln['name']}: access drive {d['owner']} on {d['street_name']} >= {F['lane_w']} ft wide", d["w"] >= F["lane_w"], f"{d['w']} ft", f">= {F['lane_w']} ft", "widen the apron")
        # 150 ft coverage of every exterior wall
        curbs = [t.Rr(st, st["span"][0], st["span"][1], -st["c2c"] / 2, st["c2c"] / 2) for st in t.S]
        targets = [tuple(l["rect"]) for l in lanes] + curbs
        for b in self.B:
            if b["kind"] == "house":
                continue
            worst = 0.0
            per = []
            for k in range(0, int(b["w"]) + 1, 10):
                per += [(b["x"] + k, b["y"]), (b["x"] + k, b["y"] + b["d"])]
            for k in range(0, int(b["d"]) + 1, 10):
                per += [(b["x"], b["y"] + k), (b["x"] + b["w"], b["y"] + k)]
            for p in per:
                worst = max(worst, min(pt_rect_dist(p, r) for r in targets))
            t.check("fire", f"{b['name']}: every wall within {F['coverage_ft']} ft of a fire lane or street (IFC 503.1.1)", worst <= F["coverage_ft"], f"{worst:.0f} ft", f"<= {F['coverage_ft']} ft", "add a fire lane")
        # red curbs: fire-lane edges, hydrants, crosswalk daylighting
        red = []
        for l in lanes:
            x, y, w, d = l["rect"]
            if w >= d:
                red += [[[x, y], [x + w, y]], [[x, y + d], [x + w, y + d]]]
            else:
                red += [[[x, y], [x, y + d]], [[x + w, y], [x + w, y + d]]]
        for it in t.items:
            if it["kind"] == "hydrant":
                I = next((I for I in t.I if I["name"] == it.get("intersection")), None)
                if I:
                    st = I["ew"]
                    sgn = 1 if it["y"] > st["c"] else -1
                    yc = st["c"] + sgn * st["c2c"] / 2
                    red.append([[R(it["x"] - F["hydrant_red_curb_ft"]), R(yc)], [R(it["x"] + F["hydrant_red_curb_ft"]), R(yc)]])
        for I in t.I:
            for c in I["crosswalks"]:
                st = I["legs"][c["leg"]]
                park_sides = [-1 if b["o0"] < 0 else 1 for b in st["bands"] if b["kind"].startswith("parking")]
                r = c["rect"]
                for s in park_sides:
                    o = s * st["c2c"] / 2
                    if st["axis"] == "ew":
                        a = r[0] + r[2] if c["leg"] == "E" else r[0]
                        b_ = a + (F["crosswalk_red_curb_ft"] if c["leg"] == "E" else -F["crosswalk_red_curb_ft"])
                        red.append([[R(a), R(st["c"] + o)], [R(b_), R(st["c"] + o)]])
                    else:
                        a = r[1] + r[3] if c["leg"] == "N" else r[1]
                        b_ = a + (F["crosswalk_red_curb_ft"] if c["leg"] == "N" else -F["crosswalk_red_curb_ft"])
                        red.append([[R(st["c"] + o), R(a)], [R(st["c"] + o), R(b_)]])
        t.dim("fire", "fire lanes", f"{len(lanes)} lanes, {sum(l['len_ft'] for l in lanes):.0f} ft", f"{F['lane_w']} ft clear, red curbs + FIRE LANE stencils, access radius {F['access_radius_ft']} ft")
        self.out.update({"fire_lanes": lanes, "red_curbs": red})

    def blocked_lanes(self):
        t = self.t
        stop = {"vehicle", "dumpster", "transformer", "cbu", "bench", "trash_bin", "kiosk", "fountain", "bollard", "ev_charger", "bike_rack", "backflow", "pedestal", "meter_bank"}
        for l in self.out["fire_lanes"]:
            r = tuple(l["rect"])
            hits = [f"{it['kind']} {it.get('product') or it.get('missing_product') or ''}".strip() for it in t.items if it["kind"] in stop and pt_rect_dist((it["x"], it["y"]), r) < 0.01]
            hits += [d["name"] for d in self.out.get("dumpsters", []) if rect_overlap(tuple(d["rect"]), r)]
            hits += [s["name"] for s in t.sites if s["kind"] == "loading" and rect_overlap((s["x"], s["y"], s["w"], s["d"]), r)]
            t.check("fire", f"{l['name']} not blocked (vehicles, dumpsters, loading, furniture)", not hits, ", ".join(hits) or "clear", "clear", "move it out of the lane")

    # ------------------------------------------------------------------ ada
    def ada(self):
        t, L = self.t, self.L
        A = L["ada"]
        tactile, missing = [], []
        for I in t.I:
            for c in I["crosswalks"]:
                rs = [r for r in I["ramps"] if r["leg"] == c["leg"]]
                st = I["legs"][c["leg"]]
                for r in rs:
                    x, y, w, d = r["rect"]
                    # detectable warning: the 2 ft of the ramp at the curb (street side)
                    if st["axis"] == "ew":
                        yy = y if abs(y - (st["c"] - st["c2c"] / 2 - st["curb"])) > abs(y + d - (st["c"] - st["c2c"] / 2 - st["curb"])) else y
                        tp = (x, y, w, A["tactile_d"]) if y > st["c"] else (x, y + d - A["tactile_d"], w, A["tactile_d"])
                    else:
                        tp = (x, y, A["tactile_d"], d) if x > st["c"] else (x + w - A["tactile_d"], y, A["tactile_d"], d)
                    tactile.append({"rect": [R(v) for v in tp], "intersection": I["name"], "leg": c["leg"]})
                if len(rs) < 2:
                    missing.append(f"{I['name']} {c['leg']}")
        for cr in self.out.get("crossings", []):
            pass
        n_cw = sum(len(I["crosswalks"]) for I in t.I)
        t.check("ada", "every crosswalk corner has a curb ramp with a detectable warning pad (ADA 705)", not missing and len(tactile) == 2 * n_cw, f"{len(tactile)} pads / {2 * n_cw} ends",
                "all", "add ramps: " + ", ".join(missing[:4]))
        stalls = []
        bybid = {b["id"]: b for b in self.B}
        ex_by = defaultdict(list)
        for e in self.out["exits"]:
            ex_by[e["building"]].append(e)
        for lot_id, bid in A["serves"].items():
            s = next((x for x in t.sites if x["id"] == lot_id), None)
            if not s or "ada" not in s:
                continue
            b = bybid.get(bid)
            ent = ex_by[bid][0] if ex_by.get(bid) else {"x": b["x"] + b["w"] / 2, "y": b["y"]}
            van = max(1, math.ceil(s["ada"] / 6))
            car = s["ada"] - van
            seq = []
            for k in range(van):
                seq += [("van", A["stall_w"]), ("van aisle", A["van_aisle"])]
            for k in range(car):
                seq.append(("accessible", A["stall_w"]))
                if k % 2 == 0:
                    seq.append(("aisle", A["car_aisle"]))
            run = sum(w for _, w in seq)
            lot = (s["x"], s["y"], s["w"], s["d"])
            # the lot edge nearest the entrance
            px = min(max(ent["x"], lot[0]), lot[0] + lot[2])
            py = min(max(ent["y"], lot[1]), lot[1] + lot[3])
            dists = {"south": abs(py - lot[1]), "north": abs(lot[1] + lot[3] - py), "west": abs(px - lot[0]), "east": abs(lot[0] + lot[2] - px)}
            edge = min(dists, key=dists.get)
            horiz = edge in ("south", "north")
            span = lot[2] if horiz else lot[3]
            start = (px - lot[0]) if horiz else (py - lot[1])
            start = min(max(start - run / 2, 0), max(span - run, 0))
            pos = start
            for kind, w in seq:
                if horiz:
                    r = (lot[0] + pos, lot[1] if edge == "south" else lot[1] + lot[3] - A["stall_d"], w, A["stall_d"])
                else:
                    r = (lot[0] if edge == "west" else lot[0] + lot[2] - A["stall_d"], lot[1] + pos, A["stall_d"], w)
                stalls.append({"lot": lot_id, "kind": kind, "rect": [R(v) for v in r]})
                pos += w
            dist = math.hypot((lot[0] + (start + run / 2 if horiz else 0)) - ent["x"], (lot[1] + (0 if horiz else start + run / 2)) - ent["y"])
            t.check("ada", f"{s['name']}: {s['ada']} accessible stalls ({van} van, 8 ft aisle) fit on the edge nearest {b['name'] if b else bid}", run <= span + 0.01,
                    f"{run} ft of {span} ft", "fits", "split the group")
            t.dim("ada", f"{s['name']} accessible stalls", f"{s['ada']} ({van} van)", f"on the {edge} edge, about {dist:.0f} ft from the {b['name'] if b else bid} entrance")
        self.out.update({"tactile": tactile, "ada_stalls": stalls})

    # ------------------------------------------------------------------ traffic control
    def traffic(self):
        t = self.t
        arrows = []
        for p in t.pk:
            st = t.by[p["street"]]
            mid = (p["from"] + p["store_end"]) / 2
            o = (p["o0"] + p["o1"]) / 2
            x, y = t.P(st, mid, o)
            arrows.append({"x": R(x), "y": R(y), "turn": "left" if p["kind"].startswith("left") else "right", "approach": p["approach"], "street": p["street_name"]})
        for I in t.I:
            if I["control"] != "signal":
                continue
            for r in I["ramps"]:
                x, y, w, d = r["rect"]
                t.add("ped_signal", None, x + w / 2, y + d / 2, "MUTCD 4E: pedestrian countdown head + accessible push button (4E.08-4E.13) at each ramp", "walkers cross on the WALK phase",
                      intersection=I["name"], missing_product="street_signal_ped_head")
            st = I["ew"]
            for q in sorted(I["quads"], key=lambda q: (q["sx"] > 0, q["sy"] < 0)):
                K = q["K"]
                cx, cy = K[0] + q["sx"] * (I["r"] + 22), K[1] + q["sy"] * (st["curb"] + st["verge"] / 2)
                pad = (cx - 2.5, cy - 1.5, 5, 3)
                if not [d for d in t.drives if rect_overlap(pad, tuple(d["rect"]))] and not t.in_triangles(rect_poly(pad)):
                    break
            it = t.add("signal_cabinet", None, cx, cy, "controller cabinet in the verge beyond the curb return, outside sight triangles, crosswalks, ramps and drives",
                       "runs the signal timing + pre-emption", intersection=I["name"], missing_product="street_signal_cabinet")
            pad = (cx - 2.5, cy - 1.5, 5, 3)
            bad = [d["owner"] for d in t.drives if rect_overlap(pad, tuple(d["rect"]))] + [I2["name"] for I2 in t.I for c in I2["crosswalks"] + I2["ramps"] if rect_overlap(pad, tuple(c["rect"]))]
            tri = t.in_triangles(rect_poly(pad))
            t.check("signals", f"{I['name']} controller cabinet clear of drives, crosswalks, ramps + sight triangles", not bad and not tri, ", ".join(bad + tri) or "clear", "clear", "move the cabinet")
        t.dim("markings", "lane-use arrows", f"{len(arrows)}", "one per turn pocket / decel lane (MUTCD 3B.20)")
        self.out["arrows"] = arrows

    # ------------------------------------------------------------------ mobility
    def mobility(self):
        t, L = self.t, self.L
        M = L["mobility"]
        paths = []
        tall = [(b["x"], b["y"], b["w"], b["d"], b["name"]) for b in self.B]
        for g in M["greenway"]:
            r = self.world(g["parcel"], g["rect"])
            paths.append({"name": g["name"], "parcel": g["parcel"], "rect": [R(v) for v in r], "w": min(r[2], r[3])})
            hit = [b[4] for b in tall if rect_overlap(r, b[:4])]
            t.check("mobility", f"{g['name']}: clear of buildings", not hit, ", ".join(hit) or "clear", "clear", "re-route the path")
            t.check("mobility", f"{g['name']}: 10-12 ft shared-use path (AASHTO)", 10 <= min(r[2], r[3]) <= 12, f"{min(r[2], r[3])} ft", "10-12 ft", "width")
        crossings = []
        for c in M["crossings"]:
            st = t.by[c["street"]]
            p = t.parc[c["parcel"]]
            along = (p["x"] if st["axis"] == "ew" else p["y"]) + c["at"]
            w = M["path_w"]
            rr = t.Rr(st, along - w / 2, along + w / 2, -st["row"] / 2, st["row"] / 2)
            med = next((b for b in st["bands"] if b["kind"] == "median"), None)
            ref = t.Rr(st, along - w / 2 - 4, along + w / 2 + 4, med["o0"], med["o1"]) if (med and c.get("refuge")) else None
            crossings.append({"name": c["name"], "street": st["name"], "rect": [R(v) for v in rr], "refuge": [R(v) for v in ref] if ref else None, "along": R(along)})
            if c.get("refuge"):
                t.check("mobility", f"{c['name']}: refuge island >= {M['refuge_min_ft']} ft deep in the median", bool(med) and med["o1"] - med["o0"] >= M["refuge_min_ft"],
                        f"{(med['o1'] - med['o0']) if med else 0} ft", f">= {M['refuge_min_ft']} ft", "widen the median")
                occ = [f"{pk['kind']} into {pk['intersection']}" for pk in t.pk if pk["street"] == st["id"] and pk["kind"].startswith("left")
                       and min(pk["from"], pk["to"]) < along + w / 2 + 4 and max(pk["from"], pk["to"]) > along - w / 2 - 4]
                t.check("mobility", f"{c['name']}: median free of turn pockets at the refuge", not occ, ", ".join(occ) or "clear", "clear", "shorten the pockets or move the crossing")
            bad = [d["owner"] for d in t.drives if rect_overlap(rr, tuple(d["rect"]))]
            t.check("mobility", f"{c['name']}: clear of driveways", not bad, ", ".join(bad) or "clear", "clear", "move the crossing")
            for s in (-1, 1):
                x, y = t.P(st, along, s * (st["c2c"] / 2 + 2))
                t.add("rrfb", None, x, y, "MUTCD 4L RRFB at the mid-block crossing + W11-15 signs", f"{c['name']}: walkers and bikes push to flash", missing_product="street_rrfb_beacon")
        # network continuity: greenway rects + crossings touching
        rects = [tuple(p["rect"]) for p in paths] + [tuple(c["rect"]) for c in crossings]
        n_pieces = len(rects)
        rects += [grow(tuple(c["rect"]), 16) for I in t.I for c in I["crosswalks"]]       # crosswalk + curb ramp + corner sidewalk join path ends
        adj = defaultdict(set)
        for i, a in enumerate(rects):
            for j, b in enumerate(rects):
                if i < j and touch(a, b, 1.5):
                    adj[i].add(j)
                    adj[j].add(i)
        seen, stack = set(), [0]
        while stack:
            u = stack.pop()
            if u not in seen:
                seen.add(u)
                stack += list(adj[u] - seen)
        got = len([i for i in seen if i < n_pieces])
        t.check("mobility", "greenway + spines + crossings form one continuous network (joined at street crosswalks)", got == n_pieces, f"{got} of {n_pieces} pieces", "all", "close the gap")
        dist = {t.parc[p["parcel"]]["district"] for p in paths}
        t.check("mobility", "the network reaches residential, park and commercial / mixed-use blocks", {"residential", "park"} <= dist and bool(dist & {"commercial", "mixed use"}),
                ", ".join(sorted(dist)), "residential + park + commercial", "extend the path")
        # bike racks at civic / commercial front doors
        for e in self.out["exits"]:
            b = next(x for x in self.B if x["id"] == e["building"])
            if e["role"] == "front" and b["kind"] in ("civic", "commercial") and e["ok"]:
                n = EDGE_N[e["edge"]]
                x, y = e["x"] + (8 if n[1] else 0) + n[0] * 4, e["y"] + (8 if n[0] else 0) + n[1] * 4
                t.add("bike_rack", None, x, y, "inverted-U racks 4 ft from the facade beside the entrance (APBP)", f"bikes at {b['name']}", building=b["id"], missing_product="street_bike_rack_u")
        t.dim("mobility", "shared-use path", f"{sum(max(p['rect'][2], p['rect'][3]) for p in paths):.0f} ft of {M['path_w']} ft path", f"{len(crossings)} mid-block crossings with refuge islands + RRFB")
        self.out.update({"paths": paths, "crossings": crossings})

    # ------------------------------------------------------------------ service
    def service(self):
        t, L = self.t, self.L
        SV = L["service"]
        fl = [tuple(l["rect"]) for l in self.out["fire_lanes"]]
        pads = []
        for dsp in SV["dumpsters"]:
            ft = dsp.get("ft", SV["dumpster_ft"])
            r = self.world(dsp["parcel"], (dsp["at"][0], dsp["at"][1], ft[0], ft[1]))
            pads.append({"name": dsp["name"], "parcel": dsp["parcel"], "rect": [R(v) for v in r]})
            inlane = [l for l in fl if rect_overlap(r, l)]
            t.check("service", f"{dsp['name']}: outside the fire lane", not inlane, "in lane" if inlane else "clear", "clear", "move the pad")
            paved = [s for s in t.sites if s["parcel"] == dsp["parcel"] and s["kind"] in PAVED and touch(r, (s["x"], s["y"], s["w"], s["d"]), 2)]
            t.check("service", f"{dsp['name']}: on a paved, truck-reachable area", bool(paved), ", ".join(s["name"] for s in paved[:2]) or "none", "paved", "move the pad")
            bld = [b["name"] for b in self.B if rect_overlap(r, (b["x"], b["y"], b["w"], b["d"]))]
            t.check("service", f"{dsp['name']}: clear of buildings", not bld, ", ".join(bld) or "clear", "clear", "move the pad")
        self.out["dumpsters"] = pads
        lo, hi = SV["alley_w_range"]
        comps = self.components()
        for s in t.sites + t.alleys:
            if (s["kind"] == "service_drive" and ("alley" in s["name"].lower() or "service drive" in s["name"].lower())) or s["kind"] == "alley":
                w = min(s["w"], s["d"])
                t.check("service", f"{s['name']} ({s['parcel']}): 16-20 ft wide", lo <= w <= hi, f"{w} ft", f"{lo}-{hi} ft", "width")
                if s["kind"] == "service_drive":
                    comp = next((c for c in comps if (s["x"], s["y"], s["w"], s["d"]) in c["rects"]), None)
                    n = len({d["owner"] + d["street"] for d in comp["drives"]}) if comp else 0
                    t.check("service", f"{s['name']} ({s['parcel']}): delivery trucks loop through (2+ street connections)", n >= 2, f"{n} connections", ">= 2", "add an exit drive")
        for s in t.sites:
            if s["kind"] == "loading":
                r = (s["x"], s["y"], s["w"], s["d"])
                near = [x["name"] for x in t.sites if x["parcel"] == s["parcel"] and x["kind"] in ("service_drive", "alley", "parking") and x is not s and touch(r, (x["x"], x["y"], x["w"], x["d"]), 1)]
                t.check("service", f"{s['name']}: opens onto a service drive / lot, off the fire lane", bool(near) and not any(rect_overlap(r, l) for l in fl), ", ".join(near[:2]) or "isolated", "ok", "move the bay")

    # ------------------------------------------------------------------ utilities completeness
    def utilities(self):
        t, L = self.t, self.L
        U = L["utilities"]
        O = U["offsets_ft"]
        for st in t.S:
            a0, a1 = max(st["span"][0], 0), min(st["span"][1], st["length_total"])
            t.lines.append({"net": "gas", "street": st["name"], "pts": [list(map(R, t.P(st, a0, O["gas"]))), list(map(R, t.P(st, a1, O["gas"])))]})
        t.check("utilities", "gas main >= 5 ft from the sanitary sewer", abs(O["gas"] - O["sanitary"]) >= U["min_sep_ft"]["gas-sanitary"], f"{abs(O['gas'] - O['sanitary'])} ft", ">= 5 ft", "offsets")
        for I in t.I:
            for d, st in I["legs"].items():
                sgn = 1 if d in "EN" else -1
                ac = I["x"] if st["axis"] == "ew" else I["y"]
                x, y = t.P(st, ac + sgn * 22, O["gas"])
                t.nodes.append({"net": "gas", "kind": "shutoff_valve", "x": R(x), "y": R(y), "product": None, "rule": "gas shutoff valve on every leg at intersections", "intersection": I["name"]})
            q = next((q for q in I["quads"] if q["inside"]), None)
            if q:
                st = I["ns"]
                x = q["K"][0] + q["sx"] * (st["curb"] + O["duct_bank_from_curb"])
                y = q["K"][1] + q["sy"] * (I["r"] + 12)
                t.nodes.append({"net": "telecom", "kind": "handhole", "x": R(x), "y": R(y), "product": None, "rule": "telecom handhole on the duct bank at every intersection", "intersection": I["name"]})
        # telecom pedestals at residential lot lines (front PUE) + per commercial parcel
        for l in t.lots:
            if l["use"] != "house":
                continue
            y = l["y"] + 3 if l["facing"] == "south" else l["y"] + l["d"] - 3
            t.add("pedestal", None, l["x"] + l["w"], y, "telecom / CATV pedestal on the lot line in the 10 ft front utility easement", f"service drops for {l['id']}", lot=l["id"], missing_product="util_telecom_pedestal")
        for pid, Pc in L["parcels"].items():
            tr = Pc.get("transformer")
            if isinstance(tr, dict):
                p = t.parc[pid]
                t.add("pedestal", None, p["x"] + tr["at"][0] + 7, p["y"] + tr["at"][1], "telecom pedestal beside the transformer pad (joint trench)", f"{pid} telecom + fibre", parcel=pid, missing_product="util_telecom_pedestal")
        # meter banks + backflow preventers per building
        lanes = [tuple(l["rect"]) for l in self.out.get("fire_lanes", [])]
        others = [(o["x"], o["y"], o["w"], o["d"]) for o in self.B]
        for b in self.B:
            front = b.get("faces") or "south"
            rear = {"south": "north", "north": "south", "west": "east", "east": "west"}[front]
            sides = ["west", "east"] if front in ("south", "north") else ["south", "north"]
            for wall in [rear] + sides + [front]:       # service wall: rear unless it is a fire-lane edge or a party wall
                n = EDGE_N[wall]
                x, y = self._wall_mid(b, wall)
                x += n[0] * 1 + (b["w"] / 4 if n[1] else 0)
                y += n[1] * 1 + (b["d"] / 4 if n[0] else 0)
                if not any(pt_rect_dist((x, y), r) < 0.5 for r in lanes) and not any(pt_rect_dist((x, y), r) < 0.01 for r in others):
                    break
            t.add("meter_bank", None, x, y, "exterior meter bank (electric + gas + water) on the service wall", f"{b['name']} meters", building=b["id"],
                  missing_product="util_meter_bank" if b["kind"] != "house" else "util_meter_set_residential")
            if b["kind"] in ("house", "utility"):
                continue
            fx, fy = self._wall_mid(b, front)
            nf = EDGE_N[front]
            P = t.parc[b["parcel"]]
            gap = self._edge_gap(b, front)
            bx = fx + (15 if nf[1] else 0) + nf[0] * max(gap - 5, 2)
            by = fy + (15 if nf[0] else 0) + nf[1] * max(gap - 5, 2)
            if gap < 6:                                           # build-to-line buildings: the hot box sits in the verge
                st = t.by[P[front]]
                bx, by = (bx, by + nf[1] * 9) if st["axis"] == "ew" else (bx + nf[0] * 9, by)
            ax_ = (1, 0) if nf[1] else (0, 1)
            bx, by = self.clear_spot([(bx + ax_[0] * k, by + ax_[1] * k) for k in (0, -30, 30, -45, 45, -60, 60)])
            it = t.add("backflow", None, bx, by, "RPZ backflow preventer in a heated enclosure on the fire / domestic service, 5 ft inside the frontage (or in the verge at build-to lines)",
                       f"{b['name']} water service protection", building=b["id"], missing_product="util_backflow_rpz_hotbox")
        # mid-block curb inlets (gutter spread)
        for st in t.S:
            cuts = sorted({max(st["span"][0], 0), min(st["span"][1], st["length_total"])} | {c["c"] for c in (t.ew if st["axis"] == "ns" else t.ns) if st["span"][0] - 1 <= c["c"] <= st["span"][1] + 1})
            for a0, a1 in zip(cuts, cuts[1:]):
                if a1 - a0 <= U["inlet_max_spacing_ft"]:
                    continue
                for s in (-1, 1):
                    m = (a0 + a1) / 2
                    for shift in (0, 18, -18, 36, -36):
                        x, y = t.P(st, m + shift, s * (st["c2c"] / 2 - 1.2))
                        if not any(pt_rect_dist((x, y), tuple(d["rect"])) < 3 for d in t.drives) and not any(pt_rect_dist((x, y), tuple(c["rect"])) < 2 for c in self.out.get("crossings", [])):
                            break
                    t.nodes.append({"net": "storm", "kind": "curb_inlet", "x": R(x), "y": R(y), "product": "street_catch_basin_curb", "rule": f"curb inlet mid-block (gutter spread, spacing <= {U['inlet_max_spacing_ft']} ft)"})
        # bus boarding pads (ADA 810.2.2: 8 ft deep from the curb x 5 ft min; 12 ft used with the shelter)
        pads = []
        for it in t.items:
            if it["kind"] == "bus_shelter":
                st = min(t.S, key=lambda s: abs((it["y"] if s["axis"] == "ew" else it["x"]) - s["c"]) if s["span"][0] - 5 <= (it["x"] if s["axis"] == "ew" else it["y"]) <= s["span"][1] + 5 else 1e9)
                along = it["x"] if st["axis"] == "ew" else it["y"]
                side = 1 if (it["y"] if st["axis"] == "ew" else it["x"]) > st["c"] else -1
                r = t.Rr(st, along - 6, along + 6, side * (st["c2c"] / 2 + st["curb"]), side * (st["c2c"] / 2 + st["curb"] + 8))
                pads.append({"stop": it.get("stop"), "rect": [R(v) for v in r]})
                hyd = [h for h in t.items if h["kind"] == "hydrant" and pt_rect_dist((h["x"], h["y"]), r) < 3]
                t.check("utilities", f"bus boarding pad {it.get('stop')} (8 x 12 ft, ADA 810.2.2) clear of hydrants", not hyd, "clear" if not hyd else "hydrant", "clear", "move the stop")
        t.dim("utilities", "gas, telecom, meters, backflow",
              f"{sum(1 for n in t.nodes if n['net'] == 'gas')} gas valves, {sum(1 for n in t.nodes if n['kind'] == 'handhole')} handholes, {sum(1 for i in t.items if i['kind'] == 'pedestal')} pedestals, "
              f"{sum(1 for i in t.items if i['kind'] == 'meter_bank')} meter banks, {sum(1 for i in t.items if i['kind'] == 'backflow')} backflow preventers", "")
        t.dim("utilities", "stormwater", f"{sum(1 for n in t.nodes if n['kind'] in ('catch_basin', 'curb_inlet'))} inlets, {len(t.swales)} bioswales, detention pond in NE", "")
        self.out["bus_pads"] = pads

    # ------------------------------------------------------------------ furniture
    def furniture(self):
        t, L = self.t, self.L
        FN = L["furniture"]
        for it in [i for i in t.items if i["kind"] == "bus_shelter"]:
            t.add("bench", "ext_bench_park", it["x"] + 3, it["y"], "bench in the shelter", "waiting riders")
            t.add("trash_bin", None, it["x"] - 5, it["y"], "trash + recycling pair at every stop", "litter control", missing_product="street_bin_trash_recycle")
        for I in t.I:
            if I["control"] == "signal":
                placed = 0
                for q in [q for q in I["quads"] if q["inside"]]:
                    K = q["K"]
                    x, y = K[0] + q["sx"] * (I["r"] + 30), K[1] + q["sy"] * (I["ew"]["curb"] + 6)
                    if placed == 2 or self.clear_spot([(x, y), (1e9, 1e9)], tall=False) != (x, y):
                        continue
                    placed += 1
                    t.add("trash_bin", None, x, y, "trash + recycling at signal corners (commercial core)", "litter control", missing_product="street_bin_trash_recycle")
        for pid, x, y in FN["fountains"]:
            p = t.parc[pid]
            t.add("fountain", None, p["x"] + x, p["y"] + y, "accessible hi-lo drinking fountain + bottle filler (ADA 602)", f"{pid} water stop", missing_product="street_fountain_hilo")
        for pid, x, y, what in FN["kiosks"]:
            p = t.parc[pid]
            t.add("kiosk", None, p["x"] + x, p["y"] + y, "wayfinding kiosk with the town map, outside sight triangles", f"wayfinding at the {what}", missing_product="street_kiosk_wayfinding")
        for pid, x, y in FN["benches_plaza"]:
            p = t.parc[pid]
            t.add("bench", "ext_bench_park", p["x"] + x, p["y"] + y, "plaza bench", "seating")
        # bollards: fixed around transformer pads on paved / parking, removable at path entries
        for it in [i for i in t.items if i["kind"] == "transformer" and i.get("pad")]:
            x, y, w, d = it["pad"]
            if any(s["kind"] in PAVED and rect_overlap(grow((x, y, w, d), 3), (s["x"], s["y"], s["w"], s["d"])) for s in t.sites):
                for bx, by in ((x - 2, y - 2), (x + w + 2, y - 2), (x - 2, y + d + 2), (x + w + 2, y + d + 2)):
                    t.add("bollard", "street_bollard_steel_6in_42", bx, by, "fixed steel bollards protect a pad-mount next to parking", "vehicle protection", fixed=True)
        cp = next((s for s in t.sites if s["id"] == "corner_plaza"), None)
        if cp:
            for k in range(3):
                t.add("bollard", "street_bollard_concrete_12in_36", cp["x"] + 10 + k * 15, cp["y"] + 2, "fixed bollards at the plaza edge on Main St", "keeps cars off the plaza", fixed=True)
        for g in self.out.get("paths", []):
            x, y, w, d = g["rect"]
            P = t.parc[g["parcel"]]
            ends = [(x + w / 2, y), (x + w / 2, y + d)] if d > w else [(x, y + d / 2), (x + w, y + d / 2)]
            for ex, ey in ends:
                on_edge = abs(ey - P["y"]) < 0.5 or abs(ey - P["y"] - P["d"]) < 0.5 or abs(ex - P["x"]) < 0.5 or abs(ex - P["x"] - P["w"]) < 0.5
                if on_edge:
                    t.add("bollard", "street_bollard_removable_4in_36", ex, ey, "removable emergency bollard at the path entry (fire / EMS key)", "keeps cars off the path; EMS can pull it", fixed=False)
        # EV stalls opposite the accessible group
        evs = []
        for lot_id, n in L["ev_stalls"].items():
            s = next((x for x in t.sites if x["id"] == lot_id), None)
            if not s:
                continue
            horiz = s["w"] >= s["d"]
            span = s["w"] if horiz else s["d"]

            def ev_rect(k, from_far):
                pos = (span - (k + 1) * 9) if from_far else k * 9
                return (s["x"] + pos, s["y"] + s["d"] - 18, 9, 18) if horiz else (s["x"] + s["w"] - 18, s["y"] + pos, 18, 9)
            # the end of the lot whose chargers stay out of sight triangles
            from_far = True
            for ff in (True, False):
                if not any(t.in_triangles(rect_poly(grow(ev_rect(k, ff), 1))) for k in range(n)):
                    from_far = ff
                    break
            for k in range(n):
                r = ev_rect(k, from_far)
                evs.append({"lot": lot_id, "rect": [R(v) for v in r]})
                if k % 2 == 0:
                    t.add("ev_charger", None, r[0] + r[2] / 2, r[1] + r[3] - 1 if horiz else r[1] + r[3] / 2, "Level 2 dual-port charger at the head of 2 stalls", f"{s['name']} EV charging", missing_product="ev_charger_l2_pedestal")
            t.check("furniture", f"{s['name']}: {n} EV stalls fit", n * 9 <= (s["w"] if horiz else s["d"]), f"{n * 9} ft", f"<= {s['w'] if horiz else s['d']} ft", "fewer stalls")
        # CBUs (USPS cluster boxes replace curbside boxes for new delivery)
        cbus = []
        for c in L["cbus"]:
            st = t.by[c["street"]]
            p = t.parc[c["parcel"]]
            along = p["x"] + c["at"] if st["axis"] == "ew" else p["y"] + c["at"]
            side = -1 if p["south"] != st["id"] else 1
            x, y = t.P(st, along, side * (st["row"] / 2 + 3))
            it = t.add("cbu", None, x, y, "USPS 632.6 cluster box unit on an accessible concrete pad, front of the corner lawn lot", f"mail for {', '.join(c['serves'])}", serves=c["serves"], missing_product="ext_mailbox_cbu_16")
            pad = (x - 3, y - 2, 6, 4)
            tri = t.in_triangles(rect_poly(pad))
            drv = [d["owner"] for d in t.drives if rect_overlap(pad, tuple(d["rect"]))]
            t.check("furniture", f"CBU for {c['parcel']} outside sight triangles and drives", not tri and not drv, ", ".join(tri + drv) or "clear", "clear", "move the CBU")
            cbus.append(it)
        self.out.update({"ev_stalls": evs, "light_cone_ft": FN["light_cone_ft"]})

    # ------------------------------------------------------------------ zoning
    def zoning(self):
        t, L = self.t, self.L
        Z = L["zoning"]
        env, cov = {}, {}
        for pid, p in t.parc.items():
            z = Z.get(p["district"])
            if not z:
                continue
            area = p["w"] * p["d"]
            foot = sum(b["w"] * b["d"] for b in self.B if b["parcel"] == pid and b["kind"] != "house") + \
                sum(s["w"] * s["d"] for s in t.sites if s["parcel"] == pid and s["kind"] == "canopy")
            stalls = sum(s.get("stalls", 0) for s in t.sites if s["parcel"] == pid)
            if z.get("lot"):
                cov[pid] = {"parcel_area_sf": round(area), "stalls": stalls, "district": p["district"]}
            else:
                sb = {e: z["setback"][t.by[p[e]]["kind"]] + (L["setbacks_ft"]["perimeter_buffer"] if any(self._buffer_on(p, e)) else 0) for e in EDGE_N}
                r = (p["x"] + sb["west"], p["y"] + sb["south"], p["w"] - sb["west"] - sb["east"], p["d"] - sb["south"] - sb["north"])
                env[pid] = {"rect": [R(v) for v in r], "setbacks": sb}
                c = foot / area
                cov[pid] = {"parcel_area_sf": round(area), "footprint_sf": round(foot), "coverage": round(c, 3), "max": z["max_coverage"], "stalls": stalls, "district": p["district"]}
                t.check("zoning", f"{pid} lot coverage <= {z['max_coverage']:.0%}", c <= z["max_coverage"], f"{c:.1%}", f"<= {z['max_coverage']:.0%}", "shrink buildings")
                for b in self.B:
                    if b["parcel"] == pid and b["kind"] != "house":
                        inside = r[0] - 0.01 <= b["x"] and r[1] - 0.01 <= b["y"] and b["x"] + b["w"] <= r[0] + r[2] + 0.01 and b["y"] + b["d"] <= r[1] + r[3] + 0.01
                        t.check("zoning", f"{b['name']} inside the {pid} setback envelope", inside, "inside" if inside else "crosses a setback line", "inside", "move it in")
        lots = {}
        rz = Z["residential"]
        for h in t.houses:
            lot = next(l for l in t.lots if l["id"] == h["lot"])
            front_s = lot["facing"] == "south"
            r = (lot["x"] + rz["side"], lot["y"] + (rz["front"] if front_s else rz["rear"]), lot["w"] - 2 * rz["side"], lot["d"] - rz["front"] - rz["rear"])
            c = h["w"] * h["d"] / (lot["w"] * lot["d"])
            lots[h["lot"]] = {"rect": [R(v) for v in r], "coverage": round(c, 3), "max": rz["max_coverage"], "setbacks": {"front": rz["front"], "side": rz["side"], "rear": rz["rear"]}}
            t.check("zoning", f"{h['lot']} lot coverage <= {rz['max_coverage']:.0%}", c <= rz["max_coverage"], f"{c:.1%}", f"<= {rz['max_coverage']:.0%}", "smaller house")
        for pid, c in cov.items():
            t.dim("zoning", f"{pid} ({c['district']})", (f"coverage {c['coverage']:.1%} of {c['max']:.0%}" if "coverage" in c else "per-lot zoning") + f", {c['stalls']} parking stalls",
                  f"setbacks {env[pid]['setbacks']}" if pid in env else "lots 25 / 5 / 25 ft")
        self.out.update({"envelopes": env, "coverage": cov, "lot_envelopes": lots})

    def _buffer_on(self, p, e):
        x, y, w, d = p["x"], p["y"], p["w"], p["d"]
        for b in p["buffer"]:
            yield {"west": abs(b[0] - x) < .1 and b[2] < w, "east": abs(b[0] + b[2] - x - w) < .1 and b[2] < w, "south": abs(b[1] - y) < .1 and b[3] < d,
                   "north": abs(b[1] + b[3] - y - d) < .1 and b[3] < d}[e]

    # ------------------------------------------------------------------ paved components + routing graph
    def components(self):
        t = self.t
        rects = []
        for s in t.sites + t.alleys:
            if s["kind"] in PAVED:
                rects.append(((s["x"], s["y"], s["w"], s["d"]), s["id"], s["parcel"]))
        for ln in self.L["fire"]["lanes"]:
            rects.append((self.world(ln["parcel"], ln["rect"]), "lane:" + ln["name"], ln["parcel"]))
        par = list(range(len(rects)))

        def f(i):
            while par[i] != i:
                par[i] = par[par[i]]
                i = par[i]
            return i
        for i in range(len(rects)):
            for j in range(i + 1, len(rects)):
                if rects[i][2] == rects[j][2] and touch(rects[i][0], rects[j][0], 0.6):
                    par[f(i)] = f(j)
        groups = defaultdict(list)
        for i, r in enumerate(rects):
            groups[f(i)].append(r)
        comps = []
        for g in groups.values():
            rs = [r[0] for r in g]
            ids = {r[1] for r in g}
            drives = [d for d in t.drives if d["owner"] in ids or any(touch(tuple(d["rect"]), r, 12) for r in rs)]
            comps.append({"rects": rs, "ids": ids, "drives": drives, "parcel": g[0][2]})
        return comps

    def routes(self):
        t, L = self.t, self.L
        nodes, adj = {}, defaultdict(list)

        def link(a, b, w=None):
            if w is None:
                w = math.hypot(nodes[a][0] - nodes[b][0], nodes[a][1] - nodes[b][1])
            adj[a].append((b, w))
            adj[b].append((a, w))
        for I in t.I:
            nodes[I["id"]] = (I["x"], I["y"])
        bus_nodes = {}
        for it in t.items:
            if it["kind"] == "bus_shelter":
                bus_nodes["bus:" + it["stop"].split(" ")[0]] = it
        for st in t.S:
            chain = [(I["x"] if st["axis"] == "ew" else I["y"], I["id"]) for I in t.I if st in I["legs"].values()]
            for d in t.drives:
                if d["street"] == st["id"]:
                    nid = f"drive:{d['owner']}@{st['id']}"
                    nodes[nid] = t.P(st, d["along"], 0)
                    chain.append((d["along"], nid))
            for k, it in bus_nodes.items():
                if abs((it["y"] if st["axis"] == "ew" else it["x"]) - st["c"]) < st["row"] / 2 and st["span"][0] <= (it["x"] if st["axis"] == "ew" else it["y"]) <= st["span"][1]:
                    a = it["x"] if st["axis"] == "ew" else it["y"]
                    nodes[k] = t.P(st, a, 0)
                    chain.append((a, k))
            chain.sort()
            for (a, u), (b, v) in zip(chain, chain[1:]):
                link(u, v, abs(b - a))
        # paved components: drives in one component connect through the site; site waypoints link to them
        comps = self.components()
        for c in comps:
            dn = [f"drive:{d['owner']}@{d['street']}" for d in c["drives"]]
            for i in range(len(dn)):
                for j in range(i + 1, len(dn)):
                    link(dn[i], dn[j], 1.5 * math.hypot(nodes[dn[i]][0] - nodes[dn[j]][0], nodes[dn[i]][1] - nodes[dn[j]][1]))   # trucks prefer public streets
        for s in t.sites + t.alleys:
            sid = "site:" + s["id"]
            nodes[sid] = (s["x"] + s["w"] / 2, s["y"] + s["d"] / 2)
            comp = next((c for c in comps if s["id"] in c["ids"]), None)
            ds = [d for d in t.drives if d["owner"] == s["id"]] + (comp["drives"] if comp else [])
            for d in ds:
                dn_ = f"drive:{d['owner']}@{d['street']}"
                link(sid, dn_, 1.5 * math.hypot(nodes[sid][0] - nodes[dn_][0], nodes[sid][1] - nodes[dn_][1]))
        for d in t.drives:       # alias "drive:<owner>" = its first apron; further aprons connect through the site (truck penalty)
            a_, dn_ = f"drive:{d['owner']}", f"drive:{d['owner']}@{d['street']}"
            first = a_ not in nodes
            nodes.setdefault(a_, nodes[dn_])
            link(a_, dn_, 0 if first else 1.5 * math.hypot(nodes[a_][0] - nodes[dn_][0], nodes[a_][1] - nodes[dn_][1]))

        def path(a, b):
            if a not in nodes or b not in nodes:
                return None
            dist, prev, h = {a: 0}, {}, [(0, a)]
            while h:
                dd, u = heapq.heappop(h)
                if u == b:
                    break
                if dd > dist.get(u, 1e18):
                    continue
                for v, w in adj[u]:
                    nd = dd + w
                    if nd < dist.get(v, 1e18):
                        dist[v], prev[v] = nd, u
                        heapq.heappush(h, (nd, v))
            if b not in dist:
                return None
            seq = [b]
            while seq[-1] != a:
                seq.append(prev[seq[-1]])
            return list(reversed(seq)), dist[b]
        out = {}
        for rid, r in L["routes"].items():
            seq, total, ok, visited = [], 0.0, True, []
            for a, b in zip(r["stops"], r["stops"][1:]):
                pth = path(a, b)
                t.check("routes", f"{r['name']}: {a} -> {b} reachable", bool(pth), f"{pth[1]:.0f} ft" if pth else "no path", "path", "connect the network")
                if not pth:
                    ok = False
                    continue
                visited += pth[0]
                total += pth[1]
                for n in pth[0]:
                    q = [R(nodes[n][0]), R(nodes[n][1])]
                    if seq and seq[-1] != q and abs(seq[-1][0] - q[0]) > 0.5 and abs(seq[-1][1] - q[1]) > 0.5:
                        seq.append([q[0], seq[-1][1]] if n.startswith("site:") else [seq[-1][0], q[1]])   # drawn as an L along drive aisles, not a diagonal
                    if not seq or seq[-1] != q:
                        seq.append(q)
            closed = r["stops"][0] == r["stops"][-1]
            t.check("routes", f"{r['name']}: closed loop", closed and ok, "closed" if closed else "open", "loop", "end where it starts")
            out[rid] = {"name": r["name"], "color": r["color"], "pts": seq, "len_ft": round(total), "stops": r["stops"], "visited": sorted(set(visited))}
            t.dim("routes", r["name"], f"{total:.0f} ft", f"{len(r['stops']) - 1} legs")
        # trash route serves every house drive and every dumpster's paved area
        tv = set(out["trash"]["visited"])
        houses = [f"drive:{d['owner']}@{d['street']}" for d in t.drives if d["kind"] == "residential"]
        miss = [h for h in houses if h not in tv]
        t.check("routes", "trash route passes every house (curbside carts)", not miss, f"{len(houses) - len(miss)} of {len(houses)}", "all", "extend the route")
        for dsp in self.out["dumpsters"]:
            r = tuple(dsp["rect"])
            comp = next((c for c in comps if any(touch(r, x, 2) for x in c["rects"])), None)
            hit = comp and any(f"drive:{d['owner']}@{d['street']}" in tv for d in comp["drives"])
            t.check("routes", f"trash route reaches {dsp['name']}", bool(hit), "served" if hit else "not on the route", "served", "add the alley to the route")
        self.out["routes"] = out

    # ------------------------------------------------------------------ conflicts (utilities x curb cuts / sight triangles / crosswalks)
    def conflicts(self):
        t = self.t
        above = {"pedestal", "backflow", "signal_cabinet", "kiosk", "fountain", "trash_bin", "bench", "cbu", "ev_charger", "bike_rack", "transformer", "hydrant", "street_light", "bus_shelter"}
        drives = [(d["owner"], tuple(d["rect"])) for d in t.drives]
        cws = [(I["name"], tuple(c["rect"])) for I in t.I for c in I["crosswalks"] + I["ramps"]]
        walks = [seg_rect(w["pts"][k], w["pts"][k + 1], w["w"]) for w in self.out["walkways"] for k in range(len(w["pts"]) - 1)]
        bad = []
        for it in t.items:
            if it["kind"] not in above:
                continue
            p = (it["x"], it["y"])
            box = [(p[0] - 1, p[1] - 1), (p[0] + 1, p[1] - 1), (p[0] + 1, p[1] + 1), (p[0] - 1, p[1] + 1)]
            hits = [o for o, r in drives if pt_rect_dist(p, r) < 0.5] + [o for o, r in cws if pt_rect_dist(p, r) < 0.5]
            tall = it["kind"] not in ("bench", "trash_bin", "fountain", "bike_rack", "hydrant", "street_light")   # AASHTO: narrow poles + low objects allowed in triangles
            if tall:
                hits += t.in_triangles(box)
            if hits:
                bad.append(f"{it['kind']} at ({it['x']:.0f}, {it['y']:.0f}): {', '.join(sorted(set(hits)))[:60]}")
        t.check("conflicts", "above-ground utilities + furniture clear of curb cuts, crosswalks, ramps and sight triangles", not bad, f"{len(bad)} conflicts", "0", "; ".join(bad[:4]))
        nodes_bad = [f"{n['net']} {n['kind']}" for n in t.nodes if n["kind"] in ("curb_inlet", "catch_basin") and any(pt_rect_dist((n["x"], n["y"]), r) < 1 for _, r in drives)]
        t.check("conflicts", "curb inlets / catch basins not inside curb cuts", not nodes_bad, f"{len(nodes_bad)}", "0", ", ".join(nodes_bad[:4]))

    def run_pre(self):
        self.buildings()
        self.egress()
        self.fire()
        self.ada()
        self.traffic()
        self.mobility()
        self.service()
        self.utilities()
        self.furniture()
        self.zoning()

    def run_post(self):
        self.blocked_lanes()
        self.routes()
        self.conflicts()
        return self.out
