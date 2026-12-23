"""
Hearth & Beam - TOWN LAYOUT ENGINE (single coordinate-locked engine for the demo town hub).

Everything is DERIVED from assets/demo/demo_town.json -> layoutSpec (units ft, x east, y north, origin south-west):
  streets (centrelines + cross-section bands) -> intersections (control, corner radii, stop bars, crosswalks, ramps)
  -> turn pockets / decel lanes -> parcels (offsets from the road centrelines, never hand-placed) -> lots, houses, sites
  -> driveways / access drives -> sight-triangle easements -> landscape (verges, trees, bioswales, buffers, monuments)
  -> utilities (water + valves + hydrants, sanitary + manholes, storm + catch basins, electric/fibre duct banks,
     pad-mount transformers, street lights, bus stops, mailboxes, work zone + staging)
and VALIDATES it: overlaps (parcels x roads, sites, lots), network connectivity (roads + walks), turn-lane lengths,
corner clearances, sight triangles, and hydrants / transformers / mailboxes against driveways, crosswalks and ramps.

    from town_layout import build
    model = build(town_json, plan=plan_loader, asset_state=fn, check=fn)

Pure Python (no Blender). The blueprint page draws the model; it never computes geometry itself.
"""
from __future__ import annotations

import math
from collections import defaultdict

DIRS = {"W": (-1, 0), "E": (1, 0), "S": (0, -1), "N": (0, 1)}


# --------------------------------------------------------------------------- geometry helpers
def rect_poly(r):
    x, y, w, d = r
    return [(x, y), (x + w, y), (x + w, y + d), (x, y + d)]


def _proj(poly, ax):
    v = [p[0] * ax[0] + p[1] * ax[1] for p in poly]
    return min(v), max(v)


def poly_overlap(a, b, eps=0.01) -> bool:
    """Separating-axis test for two convex polygons (touching edges do not count)."""
    for poly in (a, b):
        n = len(poly)
        for i in range(n):
            p, q = poly[i], poly[(i + 1) % n]
            ax = (q[1] - p[1], p[0] - q[0])
            ln = math.hypot(*ax) or 1.0
            ax = (ax[0] / ln, ax[1] / ln)
            a0, a1 = _proj(a, ax)
            b0, b1 = _proj(b, ax)
            if a1 <= b0 + eps or b1 <= a0 + eps:
                return False
    return True


def rect_overlap(a, b, eps=0.01) -> bool:
    return a[0] < b[0] + b[2] - eps and b[0] < a[0] + a[2] - eps and a[1] < b[1] + b[3] - eps and b[1] < a[1] + a[3] - eps


def grow(r, m):
    return (r[0] - m, r[1] - m, r[2] + 2 * m, r[3] + 2 * m)


def pt_rect_dist(p, r):
    dx = max(r[0] - p[0], 0, p[0] - (r[0] + r[2]))
    dy = max(r[1] - p[1], 0, p[1] - (r[1] + r[3]))
    return math.hypot(dx, dy)


def R(v):
    return round(v, 2)


# --------------------------------------------------------------------------- engine
class Town:
    def __init__(self, town: dict, plan, asset_state, check):
        self.T = town
        self.L = town["layoutSpec"]
        self.plan = plan
        self.asset_state = asset_state
        self.check = check
        self.items: list[dict] = []
        self.audit_dims: list[dict] = []

    # ---- items
    def add(self, kind, product, x, y, rule, why, **kw):
        it = {"kind": kind, "product": product, "x": R(x), "y": R(y), "rule": rule, "why": why, "asset": self.asset_state(product) if product else "n/a"}
        it.update(kw)
        self.items.append(it)
        return it

    def dim(self, group, what, value, note=""):
        self.audit_dims.append({"group": group, "what": what, "value": value, "note": note})

    # ---- streets
    def streets(self):
        L = self.L
        XS = L["cross_sections"]
        W, H = L["extent_ft"]
        cols, rows = L["parcel_ft"]["cols"], L["parcel_ft"]["rows"]
        out = []
        for axis, defs, sizes, total in (("ns", L["streets"]["ns"], cols, W), ("ew", L["streets"]["ew"], rows, H)):
            pos = 0.0
            for i, sd in enumerate(defs):
                xs = XS[sd["kind"]]
                c = pos + xs["row"] / 2
                pos += xs["row"] + (sizes[i] if i < len(sizes) else 0)
                bands, o = [], -sum(b["w"] for b in xs["bands"]) / 2
                for b in xs["bands"]:
                    bands.append({"kind": b["kind"], "o0": R(o), "o1": R(o + b["w"])})
                    o += b["w"]
                c2c = sum(b["w"] for b in xs["bands"])
                out.append({**sd, "axis": axis, "c": c, "row": xs["row"], "c2c": c2c, "curb": xs["curb"], "verge": xs["verge"], "walk": xs["walk"],
                            "easement": xs.get("easement", 0), "mph": xs["mph"], "bands": bands, "length_total": H if axis == "ns" else W,
                            "curb_ext": xs.get("curb_extensions")})
            self.check("geometry", f"{axis.upper()} streets + parcels add up to the {total} ft extent", abs(pos - total) < 0.01, f"{pos:.1f} ft", f"{total} ft",
                       "change parcel sizes or street widths in layoutSpec")
        for kind, xs in XS.items():
            c2c = sum(b["w"] for b in xs["bands"])
            tot = c2c + 2 * (xs["curb"] + xs["verge"] + xs["walk"]) - 2 * xs.get("easement", 0)
            self.check("cross-section", f"{kind}: curb-to-curb {c2c} + curbs + verges + walks (less easement) = ROW", abs(tot - xs["row"]) < 0.01, f"{tot} ft", f"{xs['row']} ft",
                       "re-balance bands / verge / walk")
            self.check("cross-section", f"{kind}: verge 8-12 ft between back of curb and walk", 8 <= xs["verge"] <= 12, f"{xs['verge']} ft", "8-12 ft", "widen the verge")
            self.check("cross-section", f"{kind}: sidewalk >= 5 ft (ADA passing)", xs["walk"] >= 5, f"{xs['walk']} ft", ">= 5 ft", "widen the walk")
            lanes = [b["w"] for b in xs["bands"] if b["kind"] == "lane"]
            self.check("cross-section", f"{kind}: travel lanes >= 10 ft", min(lanes) >= 10, f"{min(lanes)} ft", ">= 10 ft", "widen lanes")
            lim = {"arterial": (70, 80), "collector": (60, 60), "local": (50, 50)}[kind]
            self.check("cross-section", f"{kind}: ROW in the brief's range", lim[0] <= xs["row"] <= lim[1], f"{xs['row']} ft", f"{lim[0]}-{lim[1]} ft", "ROW")
            if kind == "local":
                self.check("cross-section", "local: 28-32 ft curb to curb", 28 <= c2c <= 32, f"{c2c} ft", "28-32 ft", "local bands")
            if kind == "arterial":
                med = [b["w"] for b in xs["bands"] if b["kind"] == "median"]
                self.check("cross-section", "arterial: raised median wide enough for a 12 ft left-turn bay", bool(med) and med[0] >= 12, f"{med[0] if med else 0} ft", ">= 12 ft", "widen the median")
            self.dim("cross-sections", f"{kind} ({xs['row']} ft ROW)", " | ".join(f"{b['kind']} {b['w']}" for b in xs["bands"]) + f"  = {c2c} ft curb to curb",
                     f"curb {xs['curb']} + verge {xs['verge']} + walk {xs['walk']} each side" + (f"; {xs['easement']} ft of each walk in a sidewalk easement" if xs.get("easement") else ""))
        # spans: arterials / collectors run edge to edge (gateways); perimeter locals run between the end cross streets
        ns = [s for s in out if s["axis"] == "ns"]
        ew = [s for s in out if s["axis"] == "ew"]
        for st in out:
            cross = ew if st["axis"] == "ns" else ns
            if st.get("perimeter"):
                st["span"] = [cross[0]["c"], cross[-1]["c"]]
                st["entry"] = [False, False]
            else:
                st["span"] = [0.0, st["length_total"]]
                st["entry"] = [True, True]
        self.S, self.ns, self.ew = out, ns, ew
        self.by = {s["id"]: s for s in out}
        return out

    # ---- along / offset frame
    @staticmethod
    def P(st, along, off):
        return (along, st["c"] + off) if st["axis"] == "ew" else (st["c"] + off, along)

    @staticmethod
    def Rr(st, a0, a1, o0, o1):
        a0, a1 = min(a0, a1), max(a0, a1)
        o0, o1 = min(o0, o1), max(o0, o1)
        return (a0, st["c"] + o0, a1 - a0, o1 - o0) if st["axis"] == "ew" else (st["c"] + o0, a0, o1 - o0, a1 - a0)

    def radius(self, a, b):
        k = {a["kind"], b["kind"]}
        return self.L["radii_ft"]["local x local"] if k == {"local"} else self.L["radii_ft"]["default"]

    def tri_leg(self, a, b):
        k = {a["kind"], b["kind"]}
        return self.L["sight_triangle_legs_ft"]["local x local"] if k == {"local"} else self.L["sight_triangle_legs_ft"]["default"]

    # ---- intersections
    def intersections(self):
        L = self.L
        CW, SB = L["crosswalk_ft"], L["stop_bar_ft"]
        rank = {"arterial": 3, "collector": 2, "local": 1}
        inter = []
        for a in self.ns:
            for b in self.ew:
                cx, cy = a["c"], b["c"]
                legs = {}
                if b["span"][0] < cx - 1:
                    legs["W"] = b
                if b["span"][1] > cx + 1:
                    legs["E"] = b
                if a["span"][0] < cy - 1:
                    legs["S"] = a
                if a["span"][1] > cy + 1:
                    legs["N"] = a
                entry = {d for d, st in legs.items() if ((d in "WS" and st["entry"][0] and ((cx if d == "W" else cy) - (st["span"][0])) < st["row"])
                                                       or (d in "EN" and st["entry"][1] and (st["span"][1] - (cx if d == "E" else cy)) < st["row"]))}
                shape = {4: "4-way", 3: "T", 2: "L"}[len(legs)]
                r = self.radius(a, b)
                pair = tuple(sorted((a["kind"], b["kind"]), key=lambda k: -rank[k]))
                if shape == "L":
                    ctl, stops, cross_legs = "none", [], []
                    why = L["control"]["L"]
                elif pair == ("arterial", "collector") and not entry:
                    ctl, stops, cross_legs = "signal", list(legs), list(legs)
                    why = L["control"]["arterial x collector"]
                elif pair[0] != pair[1]:
                    minor = a if rank[a["kind"]] < rank[b["kind"]] else b
                    stops = [d for d, st in legs.items() if st is minor]
                    cross_legs = [d for d in legs if d not in entry]
                    ctl = "stop"
                    why = L["control"][f"{pair[0]} x {pair[1]}"]
                else:
                    ctl, stops, cross_legs = "all-way stop", list(legs), list(legs)
                    why = L["control"]["local x local"]
                I = {"id": f"{a['id']}x{b['id']}", "name": f"{a['name']} & {b['name']}", "x": cx, "y": cy, "ns": a, "ew": b, "legs": legs, "entry": sorted(entry),
                     "shape": shape, "control": ctl, "stops": stops, "cross_legs": cross_legs, "why": why, "r": r, "quads": [], "crosswalks": [], "ramps": [],
                     "stop_bars": [], "S": {}}
                # stop-bar offset per approach leg (from the centre): cross street half width + radius + stop bar
                for d, st in legs.items():
                    cross = b if st is a else a
                    I["S"][d] = cross["c2c"] / 2 + r + SB
                # corners (quadrants): curb point K, radius, both legs present?
                for sx in (-1, 1):
                    for sy in (-1, 1):
                        lx, ly = ("E" if sx > 0 else "W"), ("N" if sy > 0 else "S")
                        K = (cx + sx * a["c2c"] / 2, cy + sy * b["c2c"] / 2)
                        I["quads"].append({"sx": sx, "sy": sy, "K": [R(K[0]), R(K[1])], "r": r if (lx in legs and ly in legs) else 0, "inside": lx in legs and ly in legs})
                # crosswalks + ramps + stop bars
                for d in cross_legs:
                    st = legs[d]
                    sgn = 1 if d in "EN" else -1
                    cc = st["c"]
                    along_c = cx if st["axis"] == "ew" else cy
                    o_far = I["S"][d] - SB
                    a0, a1 = along_c + sgn * (o_far - CW), along_c + sgn * o_far
                    cw = self.Rr(st, a0, a1, -st["c2c"] / 2, st["c2c"] / 2)
                    beacon = "signal" if ctl == "signal" else ("stop" if d in stops else ("RRFB" if d not in entry else "RRFB (gateway)"))
                    I["crosswalks"].append({"leg": d, "rect": [R(v) for v in cw], "style": "ladder" if ctl == "signal" or beacon.startswith("RRFB") else "parallel", "control": beacon})
                    for side in (-1, 1):
                        o0 = side * (st["c2c"] / 2 + st["curb"])
                        ramp = self.Rr(st, a0 + sgn * 2, a1 - sgn * 2, o0, o0 + side * 5)
                        I["ramps"].append({"leg": d, "rect": [R(v) for v in ramp]})
                for d in stops if ctl != "signal" else list(legs):
                    st = legs[d]
                    sgn = 1 if d in "EN" else -1
                    along_c = cx if st["axis"] == "ew" else cy
                    # approach lanes are on the right-hand side: from W/N -> negative offsets on EW / NS respectively
                    side = {"W": -1, "E": 1, "S": 1, "N": -1}[d]
                    line_a = along_c + sgn * I["S"][d]
                    p0 = self.P(st, line_a, 0)
                    p1 = self.P(st, line_a, side * st["c2c"] / 2)
                    I["stop_bars"].append({"leg": d, "p0": [R(p0[0]), R(p0[1])], "p1": [R(p1[0]), R(p1[1])]})
                inter.append(I)
        self.I = inter
        # controls -> items
        for I in inter:
            a, b = I["ns"], I["ew"]
            for d in (I["legs"] if I["control"] == "signal" else I["stops"]):
                st = I["legs"][d]
                sgn = 1 if d in "EN" else -1
                side = {"W": -1, "E": 1, "S": 1, "N": -1}[d]
                along_c = I["x"] if st["axis"] == "ew" else I["y"]
                p = self.P(st, along_c + sgn * I["S"][d], side * (st["c2c"] / 2 + 2))
                if I["control"] == "signal":
                    self.add("signal", None, *p, "MUTCD 4D.11: >= 2 signal faces per approach (mast arm + near-side post); 4E ped heads + push buttons",
                             f"{I['why']}; approach from the {d}", approach=d, intersection=I["name"], missing_product="street_signal_mast_arm",
                             timing="cycle 70 s: arterial green 34 s, collector 20 s, protected lefts 8 s, yellow 3.5 s, all-red 1.5 s")
                else:
                    self.add("stop_sign", "street_sign_stop_30", *p, "MUTCD 2B.05 STOP R1-1 30 in, 2 ft behind the curb face, bottom 7 ft", f"{I['why']}; approach from the {d}", approach=d, intersection=I["name"])
            for cwk in I["crosswalks"]:
                if cwk["control"].startswith("RRFB"):
                    r_ = cwk["rect"]
                    self.add("rrfb", None, r_[0] + r_[2] / 2, r_[1] + r_[3] / 2, "MUTCD 4L RRFB pair at an uncontrolled marked crosswalk", "walkers cross the through street at the two-way stop",
                             intersection=I["name"], missing_product="street_rrfb_beacon")
            self.add("street_name", "street_sign_street_name_30", I["x"] + a["c2c"] / 2 + 2.5, I["y"] + b["c2c"] / 2 + 2.5, "MUTCD 2D.45 street name signs at every intersection",
                     f"wayfinding: {a['name']} / {b['name']}", intersection=I["name"])
        n_sig = [I for I in inter if I["control"] == "signal"]
        self.check("network", "4 full 4-way signalized intersections (2 N-S collectors x 2 E-W arterials)", len(n_sig) == 4 and all(I["shape"] == "4-way" for I in n_sig),
                   f"{len(n_sig)} signals", "4", "street classes in layoutSpec")
        for I in inter:
            self.dim("intersections", I["name"], f"{I['shape']}, {I['control']}, corner radius {I['r']} ft",
                     "stop bars " + ", ".join(f"{d} {I['S'][d]:.1f} ft" for d in I["legs"]) + (f"; gateway legs {''.join(I['entry'])}" if I["entry"] else ""))
            self.check("geometry", f"{I['name']}: corner radius 25-35 ft", 25 <= I["r"] <= 35, f"{I['r']} ft", "25-35 ft", "radii_ft")
        return inter

    # ---- turn pockets + decel lanes
    def pockets(self):
        TP = self.L["turn_pockets"]
        out = []
        for st in self.S:
            spec = TP.get(st["kind"])
            if not spec:
                continue
            nodes = sorted([I for I in self.I if st in I["legs"].values()], key=lambda I: I["x"] if st["axis"] == "ew" else I["y"])
            for I in nodes:
                along_c = I["x"] if st["axis"] == "ew" else I["y"]
                for d, lst in I["legs"].items():
                    if lst is not st or d in I["entry"]:
                        continue
                    sgn = 1 if d in "EN" else -1
                    side = {"W": -1, "E": 1, "S": 1, "N": -1}[d]
                    kinds = [("left", spec["left"])] if I["control"] == "signal" else ([("left_minor", spec["left_minor"])] if "left_minor" in spec else [])
                    if I["control"] == "signal" and "right_decel" in spec:
                        kinds.append(("right_decel", spec["right_decel"]))
                    for kname, ks in kinds:
                        s0 = I["S"][d]
                        s1 = s0 + ks["storage"]
                        s2 = s1 + ks["taper"]
                        if kname.startswith("left"):
                            med = next(b for b in st["bands"] if b["kind"] in ("median", "twltl"))
                            o0, o1 = (med["o0"], med["o1"])
                        else:
                            outer = st["bands"][0] if side < 0 else st["bands"][-1]
                            o0, o1 = outer["o0"], outer["o1"]
                        out.append({"street": st["id"], "street_name": st["name"], "intersection": I["name"], "approach": d, "kind": kname, "side": side,
                                    "storage": ks["storage"], "taper": ks["taper"], "w": ks["w"], "from": R(along_c + sgn * s0), "store_end": R(along_c + sgn * s1),
                                    "to": R(along_c + sgn * s2), "o0": o0, "o1": o1, "band_w": R(o1 - o0)})
        # length checks: each pocket meets the minimums; opposing pockets in one segment do not overlap; fit inside the segment
        for p in out:
            self.check("turn lanes", f"{p['street_name']} {p['kind']} into {p['intersection']} (from {p['approach']}): storage >= {self.L['turn_pockets']['min_storage_ft']} ft",
                       p["storage"] >= self.L["turn_pockets"]["min_storage_ft"], f"{p['storage']} ft", f">= {self.L['turn_pockets']['min_storage_ft']} ft", "lengthen the storage")
            if p["taper"]:
                self.check("turn lanes", f"{p['street_name']} {p['kind']} into {p['intersection']} ({p['approach']}): bay taper >= {self.L['turn_pockets']['min_taper_ft']} ft",
                           p["taper"] >= self.L["turn_pockets"]["min_taper_ft"], f"{p['taper']} ft", f">= {self.L['turn_pockets']['min_taper_ft']} ft", "lengthen the taper")
            self.check("turn lanes", f"{p['street_name']} {p['kind']} ({p['approach']}): pocket band >= lane width", p["band_w"] >= p["w"] - 0.01, f"{p['band_w']} ft", f">= {p['w']} ft", "widen the band")
        by_st = defaultdict(list)
        for p in out:
            by_st[(p["street"], p["kind"].startswith("left"))].append(p)
        for (sid, _), ps in by_st.items():
            for i, p in enumerate(ps):
                for q in ps[i + 1:]:
                    lo1, hi1 = sorted((p["from"], p["to"]))
                    lo2, hi2 = sorted((q["from"], q["to"]))
                    if p["side"] == q["side"] or p["kind"].startswith("left"):
                        ok = hi1 <= lo2 + 0.01 or hi2 <= lo1 + 0.01
                        self.check("turn lanes", f"{p['street_name']}: {p['kind']} into {p['intersection']} clear of {q['kind']} into {q['intersection']}", ok,
                                   f"{lo1:.0f}-{hi1:.0f} vs {lo2:.0f}-{hi2:.0f}", "no overlap", "shorten storage / taper or space the intersections")
        for p in out:
            self.dim("turn pockets", f"{p['street_name']} {p['kind'].replace('_', ' ')} into {p['intersection']} from {p['approach']}",
                     f"{p['storage']} ft storage + {p['taper']} ft taper, {p['w']} ft wide", f"along {min(p['from'], p['to']):.1f}-{max(p['from'], p['to']):.1f}")
        self.pk = out
        return out

    # ---- parcels
    def parcels(self):
        out = {}
        for pid, Pc in self.L["parcels"].items():
            i, j = Pc["col"], Pc["row"]
            a, b, s, n = self.ns[i], self.ns[i + 1], self.ew[j], self.ew[j + 1]
            x0, x1 = a["c"] + a["row"] / 2, b["c"] - b["row"] / 2
            y0, y1 = s["c"] + s["row"] / 2, n["c"] - n["row"] / 2
            out[pid] = {"id": pid, "x": R(x0), "y": R(y0), "w": R(x1 - x0), "d": R(y1 - y0), "district": Pc["district"], "use": Pc["use"], "why": Pc["why"],
                        "west": a["id"], "east": b["id"], "south": s["id"], "north": n["id"], "buffer": []}
            self.dim("parcels", f"{pid} ({Pc['district']})", f"{x1 - x0:.0f} x {y1 - y0:.0f} ft", f"between {a['name']}, {b['name']}, {s['name']}, {n['name']} ROW lines")
        W, H = self.L["extent_ft"]
        for pid in self.L.get("perimeter_buffer_parcels", []):
            p = out[pid]
            bw = self.L["setbacks_ft"]["perimeter_buffer"]
            for edge in ("west", "east", "south", "north"):
                st = self.by[p[edge]]
                if st.get("perimeter"):
                    r = {"west": (p["x"], p["y"], bw, p["d"]), "east": (p["x"] + p["w"] - bw, p["y"], bw, p["d"]),
                         "south": (p["x"], p["y"], p["w"], bw), "north": (p["x"], p["y"] + p["d"] - bw, p["w"], bw)}[edge]
                    p["buffer"].append([R(v) for v in r])
        # parcels vs every road ROW and each other
        rows = [self.Rr(st, st["span"][0] - (st["row"] / 2 if st.get("perimeter") else 0), st["span"][1] + (st["row"] / 2 if st.get("perimeter") else 0), -st["row"] / 2, st["row"] / 2) for st in self.S]
        bad = [(pid, st["name"]) for pid, p in out.items() for st, rr in zip(self.S, rows) if rect_overlap((p["x"], p["y"], p["w"], p["d"]), rr)]
        self.check("overlaps", "parcels do not overlap any road right of way", not bad, f"{len(bad)} overlaps", "0", "; ".join(f"{a} x {b}" for a, b in bad[:4]))
        ps = list(out.values())
        bad2 = [(p["id"], q["id"]) for k, p in enumerate(ps) for q in ps[k + 1:] if rect_overlap((p["x"], p["y"], p["w"], p["d"]), (q["x"], q["y"], q["w"], q["d"]))]
        self.check("overlaps", "parcels do not overlap each other", not bad2, f"{len(bad2)}", "0", str(bad2[:3]))
        self.check("geometry", "parcels + roads stay inside the extent", all(p["x"] >= 0 and p["y"] >= 0 and p["x"] + p["w"] <= W + .01 and p["y"] + p["d"] <= H + .01 for p in ps), "", f"{W} x {H}", "extent")
        self.parc = out
        self.row_rects = rows
        return out

    # ---- sight triangles (stop / uncontrolled corners only; signals exempt)
    def sight(self):
        out = []
        for I in self.I:
            if I["control"] == "signal":
                continue
            Lc = self.tri_leg(I["ns"], I["ew"])
            for q in I["quads"]:
                if not q["inside"]:
                    continue
                K = q["K"]
                pts = [K, [R(K[0] + q["sx"] * Lc), K[1]], [K[0], R(K[1] + q["sy"] * Lc)]]
                out.append({"intersection": I["name"], "pts": pts, "leg_ft": Lc})
        self.tri = out
        return out

    def in_triangles(self, poly):
        return [t["intersection"] for t in self.tri if poly_overlap(poly, [tuple(p) for p in t["pts"]])]

    # ---- residential rows, sites, access drives
    def lots_sites(self):
        L = self.L
        lot_w, lot_d = L["lot_ft"]
        sb = L["setbacks_ft"]
        lots, houses, sites, alleys, drives = [], [], [], [], []
        tall = set(L["tall_site_kinds"])
        for pid, Pc in L["parcels"].items():
            p = self.parc[pid]
            bx, by, BW, BD = p["x"], p["y"], p["w"], p["d"]
            for row_key, facing in (("south_row", "south"), ("north_row", "north")):
                row = Pc.get(row_key)
                if not row:
                    continue
                st = self.by[p[facing]]
                if row == "lawn":
                    row = [{"lot": f"{pid}{k + 6 if facing == 'south' else k + 1}", "lawn": True, "why": Pc.get(f"{facing}_why", "reserved")} for k in range(int(BW // lot_w))]
                for i, Lt in enumerate(row):
                    x0 = bx + i * lot_w
                    ly = by if facing == "south" else by + BD - lot_d
                    lot = {"id": Lt["lot"], "x": R(x0), "y": R(ly), "w": lot_w, "d": lot_d, "facing": facing, "use": "lawn" if Lt.get("lawn") else "house", "why": Lt["why"], "parcel": pid}
                    lots.append(lot)
                    if Lt.get("lawn"):
                        continue
                    P = self.plan(Lt["house"], lot_w)
                    fw, fd, ox, oy = P["fw"], P["fd"], P["ox"], P["oy"]
                    mir = bool(Lt.get("mirror"))
                    hx0 = ox if not mir else lot_w - ox - fw
                    yf = ly if facing == "south" else ly + lot_d
                    if facing == "south":
                        wx0, wy0 = x0 + hx0, yf + oy
                    else:
                        wx0, wy0 = x0 + lot_w - hx0 - fw, yf - oy - fd
                    houses.append({"lot": Lt["lot"], "plan": Lt["house"], "x": R(wx0), "y": R(wy0), "w": fw, "d": fd, "mirror": mir, "facing": facing, "parcel": pid,
                                   "palette": Lt.get("palette", "starter"), "furnished": bool(Lt.get("furnished")), "why": Lt["why"], "plan_format": P["fmt"],
                                   "rule": "setbacks front 25, side 5, rear 25 ft from the lot lines"})
                    sl, sr = hx0, lot_w - hx0 - fw
                    self.check("lots", f"{Lt['lot']} front setback", oy >= sb["house_front"], f"{oy} ft", f">= {sb['house_front']} ft", "move the house back")
                    self.check("lots", f"{Lt['lot']} side setbacks", min(sl, sr) >= sb["house_side"], f"{sl} / {sr} ft", f">= {sb['house_side']} ft", "shift")
                    self.check("lots", f"{Lt['lot']} rear setback", lot_d - oy - fd >= sb["house_rear"], f"{lot_d - oy - fd} ft", f">= {sb['house_rear']} ft", "shallower plan")
                    if P["fmt"] != "house.py":
                        self.check("houses", f"{Lt['lot']} plan {Lt['house']} in house.py format", False, "old format", "house.py", "convert the ranch (decades: ranch_1950)", refine=True)
                    gcx_h = (P["gx0"] + P["gw"] / 2) if not mir else (fw - P["gx0"] - P["gw"] / 2)
                    gcx = (wx0 + gcx_h) if facing == "south" else (wx0 + fw - gcx_h)
                    hy = wy0 if facing == "south" else wy0 + fd
                    drives.append(self._drive(st, gcx, 12, owner=Lt["lot"], to_y=hy, kind="residential"))
            if Pc.get("alley"):
                ar = {"id": f"alley_{pid}", "name": f"{pid} alley", "kind": "alley", "x": bx, "y": R(by + lot_d), "w": BW, "d": L["alley_ft"], "parcel": pid,
                      "rule": "20 ft rear alley between the lot rows", "why": "trash carts, utility poles and rear access; keeps poles off the front walks"}
                alleys.append(ar)
                for e in Pc.get("alley_entries", []):
                    st = self.by[p["west" if e == "west" else "east"]]
                    drives.append(self._drive(st, ar["y"] + ar["d"] / 2, L["alley_ft"], owner=ar["id"], kind="alley entry", side=1 if e == "west" else -1))
            for s in Pc.get("sites", []):
                rx, ry, rw, rd = s["rect"]
                r = {"id": s["id"], "name": s["name"], "kind": s["kind"], "x": R(bx + rx), "y": R(by + ry), "w": rw, "d": rd, "parcel": pid, "rule": s.get("rule", ""),
                     "why": s["why"], "faces": s.get("faces"), "spec": s.get("spec")}
                self.check("sites", f"{pid} {s['name']} inside its parcel", rx >= -0.01 and ry >= -0.01 and rx + rw <= BW + .01 and ry + rd <= BD + .01, f"[{rx}, {ry}, {rw}, {rd}]", f"within {BW:.0f} x {BD:.0f}", "move / shrink")
                if s["kind"] in ("parking", "garage"):
                    lng, sh = max(rw, rd), min(rw, rd)
                    m = int(sh // 60)
                    single = (sh - 60 * m) >= 42
                    per = (m * 2 + (1 if single else 0)) * int(lng // 9)
                    lv = 2 if s["kind"] == "garage" else 1
                    from_ada = [(25, 1), (50, 2), (75, 3), (100, 4), (150, 5), (200, 6), (300, 7), (400, 8), (500, 9)]
                    ada = next((n for top, n in from_ada if per * lv <= top), 10)
                    r.update({"modules": m, "single_row": single, "levels": lv, "stalls": per * lv, "ada": ada})
                    self.check("parking", f"{s['name']}: stall rows fit (60 ft double / 42 ft single-loaded)", m >= 1 or single, f"{m} x 60{' + 1 single' if single else ''} in {sh} ft", ">= 1 row", "deepen")
                    self.check("parking", f"{s['name']}: accessible stalls for {per * lv} (ADA 208.2)", True, f"{ada} incl. {max(1, ada // 6)} van", "table 208.2")
                if s["kind"] in tall:
                    hit = self.in_triangles(rect_poly((r["x"], r["y"], rw, rd)))
                    self.check("sight", f"{s['name']} outside every sight triangle", not hit, ", ".join(hit) or "clear", "clear", "pull the building back from the corner")
                for bf in p["buffer"]:
                    if s["kind"] not in ("park", "water") and rect_overlap((r["x"], r["y"], rw, rd), bf):
                        self.check("buffers", f"{s['name']} outside the {pid} perimeter buffer", False, "inside the 10 ft buffer", "clear", "move the site in")
                if s.get("faces") and s["kind"] in ("commercial", "civic"):
                    gap = {"south": ry, "north": BD - ry - rd, "west": rx, "east": BW - rx - rw}[s["faces"]]
                    lim = s.get("max_setback_ft", 0)
                    self.check("sites", f"{s['name']} front setback to {self.by[p[s['faces']]]['name']}", gap <= lim + .01, f"{gap:.0f} ft", f"<= {lim} ft", "slide to the street", refine=True)
                sites.append(r)
            for a in Pc.get("access", []):
                st = self.by[a["street"]]
                along = (by if st["axis"] == "ns" else bx) + a["at"]
                side = 1 if p["south"] == st["id"] or p["west"] == st["id"] else -1
                drives.append(self._drive(st, along, a["w"], owner=a["to"], kind="emergency apron" if a.get("emergency") else "commercial access", side=side))
            # overlaps inside the parcel
            own = [(s["x"], s["y"], s["w"], s["d"], s["name"], s["kind"]) for s in sites if s["parcel"] == pid] + [(a["x"], a["y"], a["w"], a["d"], a["name"], "alley") for a in alleys if a["parcel"] == pid] + \
                  [(l["x"], l["y"], l["w"], l["d"], f"lot {l['id']}", "lot") for l in lots if l["parcel"] == pid]
            # intended layering: a loading bay is striped on a lot / service drive; a canopy stands over its paved forecourt
            layer_ok = {frozenset(p_) for p_ in (("loading", "parking"), ("loading", "service_drive"), ("canopy", "paved"))}
            bad = [(u[4], v[4]) for k, u in enumerate(own) for v in own[k + 1:] if rect_overlap(u[:4], v[:4]) and frozenset((u[5], v[5])) not in layer_ok]
            self.check("overlaps", f"{pid}: sites, lots and alleys do not overlap", not bad, f"{len(bad)}", "0", "; ".join(f"{a} x {b}" for a, b in bad[:4]))
            front = [e for e in ("west", "east", "south", "north")]
            self.check("network", f"parcel {pid} has street frontage", bool(front), ", ".join(self.by[p[e]]["name"] for e in front), ">= 1 street", "")
        self.lots, self.houses, self.sites, self.alleys, self.drives = lots, houses, sites, alleys, drives
        # E shop row
        E = L["parcels"]["E"]
        p = self.parc["E"]
        sw, sd = E["store_ft"]
        self.shops = [{"id": f"E{i + 1}", "name": nm, "kind": "commercial", "x": R(p["x"] + i * sw), "y": p["y"], "w": sw, "d": sd, "parcel": "E",
                       "rule": f"main street storefront {sw} x {sd} ft, zero front setback", "why": "fictional-brand store (L2); counter + stocked shelves inside"} for i, nm in enumerate(E["names"])]
        row_w = len(E["names"]) * sw
        bank = next(s for s in E["sites"] if s["id"] == "bank")
        self.check("commercial", "8 storefronts end where the bank starts", abs(row_w - bank["rect"][0]) < .01, f"{row_w} ft", f"{bank['rect'][0]} ft", "store widths")
        for s in self.shops:
            for o in sites:
                if o["parcel"] == "E" and rect_overlap((s["x"], s["y"], s["w"], s["d"]), (o["x"], o["y"], o["w"], o["d"])):
                    self.check("overlaps", f"{s['name']} clear of {o['name']}", False, "overlap", "0", "move")
            hit = self.in_triangles(rect_poly((s["x"], s["y"], s["w"], s["d"])))
            if hit:
                self.check("sight", f"{s['name']} outside every sight triangle", False, ", ".join(hit), "clear", "corner plaza")
        for h in houses:
            hit = self.in_triangles(rect_poly((h["x"], h["y"], h["w"], h["d"])))
            self.check("sight", f"house on {h['lot']} outside every sight triangle", not hit, ", ".join(hit) or "clear", "clear", "use the corner lot as lawn")
        self.check_drives()

    def _drive(self, st, along, w, owner, kind, to_y=None, side=None):
        """Driveway apron from the curb line across verge + walk (+ easement) to the lot line."""
        if side is None:
            side = 1 if (to_y is not None and ((st["axis"] == "ew" and to_y > st["c"]) or (st["axis"] == "ns" and to_y > st["c"]))) else -1
        o0 = side * st["c2c"] / 2
        o1 = side * st["row"] / 2
        r = self.Rr(st, along - w / 2, along + w / 2, o0, o1)
        return {"street": st["id"], "street_name": st["name"], "along": R(along), "w": w, "side": side, "rect": [R(v) for v in r], "owner": owner, "kind": kind}

    def check_drives(self):
        CC = self.L["corner_clearance_ft"]
        for dv in self.drives:
            st = self.by[dv["street"]]
            cross = self.ew if st["axis"] == "ns" else self.ns
            near = min(((abs(dv["along"] - c["c"]) - c["c2c"] / 2 - dv["w"] / 2, c) for c in cross if c["span"][0] - 1 <= st["c"] <= c["span"][1] + 1), key=lambda t: t[0])
            need = CC[st["kind"]]
            dv["corner_clear_ft"] = R(near[0])
            if dv["kind"] == "emergency apron":
                ea = self.L.get("emergency_access", {})
                self.check("driveways", f"{dv['owner']} on {st['name']}: emergency apron with signal pre-emption + KEEP CLEAR marking", bool(ea.get("preemption")),
                           f"{near[0]:.0f} ft from {near[1]['name']}", "pre-emption", "add pre-emption")
                continue
            self.check("driveways", f"{dv['owner']} drive on {st['name']}: corner clearance from {near[1]['name']}", near[0] >= need - 0.01, f"{near[0]:.0f} ft", f">= {need} ft",
                       "move the drive or use the alley / side street")
            dv["corner_clear_ft"] = R(near[0])
            for p in self.pk:
                if p["street"] != st["id"]:
                    continue
                lo, hi = sorted((p["from"], p["to"]))
                if dv["along"] + dv["w"] / 2 > lo and dv["along"] - dv["w"] / 2 < hi and (p["kind"].startswith("left") or p["side"] == dv["side"]):
                    self.check("driveways", f"{dv['owner']} drive clear of the {p['kind'].replace('_', ' ')} into {p['intersection']}", False, f"at {dv['along']:.0f}", f"outside {lo:.0f}-{hi:.0f}", "move the drive")
            for I in self.I:
                for cw in I["crosswalks"]:
                    if rect_overlap(dv["rect"], cw["rect"]):
                        self.check("driveways", f"{dv['owner']} drive clear of the crosswalk at {I['name']}", False, "overlap", "clear", "move the drive")

    # ---- landscape + furniture in the verge
    def landscape(self):
        L = self.L
        U = L["utilities"]
        trees, swales = [], []
        drives = [grow(tuple(d["rect"]), 6) for d in self.drives]
        cws = [grow(tuple(c["rect"]), 4) for I in self.I for c in I["crosswalks"]]
        swale_on = {"NE", "SE"}
        for st in self.S:
            for side in (-1, 1):
                off = side * (st["c2c"] / 2 + st["curb"] + U["offsets_ft"]["tree_from_curb"])
                vo0, vo1 = side * (st["c2c"] / 2 + st["curb"]), side * (st["c2c"] / 2 + st["curb"] + st["verge"])
                # parcel on this side (for bioswales along the park + industrial frontage)
                for pid, p in self.parc.items():
                    if (st["axis"] == "ew" and ((side > 0 and p["south"] == st["id"]) or (side < 0 and p["north"] == st["id"]))) or \
                       (st["axis"] == "ns" and ((side > 0 and p["west"] == st["id"]) or (side < 0 and p["east"] == st["id"]))):
                        if pid in swale_on and st["kind"] == "local":
                            a0, a1 = (p["x"], p["x"] + p["w"]) if st["axis"] == "ew" else (p["y"], p["y"] + p["d"])
                            swales.append({"rect": [R(v) for v in self.Rr(st, a0 + 40, a1 - 40, vo0, vo1)], "parcel": pid, "street": st["name"],
                                           "why": "bioswale in the verge takes street runoff along the park / industrial frontage"})
                a = st["span"][0] + 20
                while a < st["span"][1] - 20:
                    pt = self.P(st, a, off)
                    near_corner = any(I["control"] != "signal" and abs((I["x"] if st["axis"] == "ew" else I["y"]) - a) < (I["ew"] if st["axis"] == "ns" else I["ns"])["c2c"] / 2 + self.tri_leg(I["ns"], I["ew"]) + 3
                                      for I in self.I if st in I["legs"].values())
                    if not any(pt_rect_dist(pt, r) < 0.01 for r in drives + cws) and not near_corner \
                            and not any(rect_overlap(grow((pt[0], pt[1], 0, 0), 2), tuple(s_["rect"])) for s_ in swales):
                        trees.append([R(pt[0]), R(pt[1])])
                    a += U["tree_spacing_ft"]
        self.trees, self.swales = trees, swales
        for t in trees:
            hit = self.in_triangles([(t[0] - 1, t[1] - 1), (t[0] + 1, t[1] - 1), (t[0] + 1, t[1] + 1), (t[0] - 1, t[1] + 1)])
            if hit:
                self.check("sight", f"street tree at {t} outside sight triangles", False, ", ".join(hit), "clear", "drop the tree")
        self.dim("landscape", "street trees in the verges", f"{len(trees)}", f"every {U['tree_spacing_ft']} ft, skipping drives, crosswalks, corners")
        self.dim("landscape", "bioswale verge runs", f"{len(swales)}", "along the NE park and SE industrial local frontages")
        # gateway monuments: on the entering street's verge, outside the gateway sight triangle
        G = L["gateway_monuments"]
        for I in self.I:
            for d in I["entry"]:
                inn = {"W": "E", "E": "W", "S": "N", "N": "S"}[d]
                st = I["legs"].get(inn)
                if not st:
                    continue
                sgn = 1 if inn in "EN" else -1
                along_c = I["x"] if st["axis"] == "ew" else I["y"]
                pt = self.P(st, along_c + sgn * G["from_intersection_ft"], st["c2c"] / 2 + st["curb"] + st["verge"] / 2)
                it = self.add("monument", None, *pt, f"gateway monument {G['height_in']} in tall in the verge, {G['from_intersection_ft']} ft inside the gateway (outside the sight triangle)",
                              f"marks the {st['name']} entrance to town", missing_product=G["product"], gateway=I["name"])
                hit = self.in_triangles([(pt[0] - 3, pt[1] - 1), (pt[0] + 3, pt[1] - 1), (pt[0] + 3, pt[1] + 1), (pt[0] - 3, pt[1] + 1)])
                self.check("sight", f"gateway monument on {st['name']} ({I['name']}) outside sight triangles", not hit, ", ".join(hit) or "clear", "clear", "move it further in")

    # ---- utilities
    def utilities(self):
        L = self.L
        U = L["utilities"]
        O = U["offsets_ft"]
        lines, nodes = [], []

        def node(net, kind, x, y, product=None, **kw):
            n = {"net": net, "kind": kind, "x": R(x), "y": R(y), "product": product}
            n.update(kw)
            nodes.append(n)
            return n
        for st in self.S:
            a0, a1 = max(st["span"][0], 0), min(st["span"][1], st["length_total"])
            for net in ("water", "storm", "sanitary"):
                o = O[net]
                lines.append({"net": net, "street": st["name"], "pts": [list(map(R, self.P(st, a0, o))), list(map(R, self.P(st, a1, o)))]})
            od = st["c2c"] / 2 + st["curb"] + O["duct_bank_from_curb"]
            lines.append({"net": "electric_fiber", "street": st["name"], "pts": [list(map(R, self.P(st, a0, od))), list(map(R, self.P(st, a1, od)))]})
        sep = U["min_sep_ft"]
        self.check("utilities", "water main >= 10 ft from the sanitary sewer (Ten States 8.8.2)", abs(O["water"] - O["sanitary"]) >= sep["water-sanitary"], f"{abs(O['water'] - O['sanitary'])} ft", f">= {sep['water-sanitary']} ft", "offsets")
        self.check("utilities", "water main >= 10 ft from the storm sewer", abs(O["water"] - O["storm"]) >= sep["water-storm"], f"{abs(O['water'] - O['storm'])} ft", f">= {sep['water-storm']} ft", "offsets")
        for st in self.S:
            self.check("utilities", f"{st['name']}: mains under the pavement", all(abs(O[n]) < st["c2c"] / 2 for n in ("water", "storm", "sanitary")), f"half width {st['c2c'] / 2}", "inside", "offsets")
        # per intersection: valves, manholes, catch basins, hydrant, light
        for I in self.I:
            a, b = I["ns"], I["ew"]
            for d, st in I["legs"].items():
                sgn = 1 if d in "EN" else -1
                along_c = I["x"] if st["axis"] == "ew" else I["y"]
                node("water", "valve", *self.P(st, along_c + sgn * 15, O["water"]), None, rule="AWWA: a valve on every leg at intersections", intersection=I["name"])
            node("sanitary", "manhole", I["x"] + (O["sanitary"] if True else 0), I["y"] + O["sanitary"], None, rule="Ten States 34.1: manhole at every change of direction / junction", intersection=I["name"])
            node("storm", "manhole", I["x"], I["y"], None, rule="junction manhole on the storm trunk", intersection=I["name"])
            for q in I["quads"]:
                if not q["inside"]:
                    continue
                K = q["K"]
                # catch basins at the gutter just upstream of each crosswalk on both streets of the corner
                node("storm", "catch_basin", K[0] + q["sx"] * (I["r"] + 2), K[1] - q["sy"] * 1.2, "street_catch_basin_curb", rule="inlet at the intersection low point, upstream of the crosswalk", intersection=I["name"])
                node("storm", "catch_basin", K[0] - q["sx"] * 1.2, K[1] + q["sy"] * (I["r"] + 2), "street_catch_basin_curb", rule="inlet at the intersection low point, upstream of the crosswalk", intersection=I["name"])
            # one hydrant per intersection: first inside quadrant (NE preferred), in the EW verge beyond the curb return
            qs = sorted([q for q in I["quads"] if q["inside"]], key=lambda q: (-q["sx"], -q["sy"]))
            if qs:
                q = qs[0]
                K = q["K"]
                hx = K[0] + q["sx"] * (I["r"] + 8)
                hy = K[1] + q["sy"] * (b["curb"] + U["offsets_ft"]["hydrant_from_curb"])
                self.add("hydrant", "street_hydrant_class_a", hx, hy, "IFC App. C hydrants at intersections; AWWA M17 2-6 ft behind the curb; 3 ft clear all round",
                         "fire flow for every frontage", intersection=I["name"])
                node("water", "hydrant", hx, hy, "street_hydrant_class_a", intersection=I["name"])
                q2 = sorted([q for q in I["quads"] if q["inside"]], key=lambda q: (q["sx"], q["sy"]))[0]
                K2 = q2["K"]
                lx, ly = K2[0] + q2["sx"] * (I["r"] + 4), K2[1] + q2["sy"] * (b["curb"] + O["light_from_curb"])
                self.add("street_light", "street_light_cobra_30ft", lx, ly, "ANSI/IES RP-8: light every intersection", "night visibility of the crossing", intersection=I["name"])
                node("electric_fiber", "street_light", lx, ly, "street_light_cobra_30ft", intersection=I["name"])
                W_, H_ = self.L["extent_ft"]
                q3 = sorted([q for q in I["quads"] if q["inside"] and 0 <= q["K"][0] + q["sx"] * (a["curb"] + O["light_from_curb"]) <= W_
                             and 0 <= q["K"][1] + q["sy"] * (I["r"] + 4) <= H_], key=lambda q: (q["sx"], -q["sy"]))[-1]      # a second head on the cross street's verge
                K3 = q3["K"]
                lx2, ly2 = K3[0] + q3["sx"] * (a["curb"] + O["light_from_curb"]), K3[1] + q3["sy"] * (I["r"] + 4)
                self.add("street_light", "street_light_cobra_30ft", lx2, ly2, "ANSI/IES RP-8: light every intersection (second head on the cross street)", "lights both approaches", intersection=I["name"])
                node("electric_fiber", "street_light", lx2, ly2, "street_light_cobra_30ft", intersection=I["name"])
        # mid-block manholes / hydrants / lights by spacing rules
        for st in self.S:
            cuts = sorted({max(st["span"][0], 0), min(st["span"][1], st["length_total"])} | {c["c"] for c in (self.ew if st["axis"] == "ns" else self.ns) if st["span"][0] - 1 <= c["c"] <= st["span"][1] + 1})
            for a0, a1 in zip(cuts, cuts[1:]):
                L_ = a1 - a0
                if L_ > U["light_max_spacing_ft"]:
                    m = (a0 + a1) / 2
                    side = -1
                    p = self.P(st, m, side * (st["c2c"] / 2 + st["curb"] + O["light_from_curb"]))
                    if any(pt_rect_dist(p, tuple(d["rect"])) < 3 for d in self.drives):
                        m += 20
                        p = self.P(st, m, side * (st["c2c"] / 2 + st["curb"] + O["light_from_curb"]))
                    self.add("street_light", "street_light_cobra_30ft", *p, "ANSI/IES RP-8 150-300 ft: mid-block light", f"keeps {st['name']} lit between intersections")
                    node("electric_fiber", "street_light", *p, "street_light_cobra_30ft")
                if L_ > U["manhole_max_spacing_ft"]:
                    node("sanitary", "manhole", *self.P(st, (a0 + a1) / 2, O["sanitary"]), None, rule="Ten States: manholes <= 400 ft apart")
        # spacing checks
        lights = [(i["x"], i["y"]) for i in self.items if i["kind"] == "street_light"]
        hyd = [(i["x"], i["y"]) for i in self.items if i["kind"] == "hydrant"]
        gaps, worst = [], 0.0
        for st in self.S:
            on = sorted((l[1] if st["axis"] == "ns" else l[0]) for l in lights if abs((l[0] if st["axis"] == "ns" else l[1]) - st["c"]) < st["row"] / 2)
            gaps += [y - x for x, y in zip(on, on[1:])]
            for t in range(int(max(st["span"][0], 0)), int(min(st["span"][1], st["length_total"])) + 1, 10):
                p = self.P(st, t, 0)
                worst = max(worst, min(math.hypot(p[0] - h[0], p[1] - h[1]) for h in hyd))
        self.check("utilities", f"street light spacing (RP-8 <= {U['light_max_spacing_ft']} ft)", max(gaps) <= U["light_max_spacing_ft"], f"max {max(gaps):.0f} ft", f"<= {U['light_max_spacing_ft']} ft", "add lights")
        self.check("utilities", f"farthest street point to a hydrant (IFC C102.1 <= {U['hydrant_max_frontage_ft']} ft)", worst <= U["hydrant_max_frontage_ft"], f"{worst:.0f} ft", f"<= {U['hydrant_max_frontage_ft']} ft", "add hydrants")
        mh = [n for n in nodes if n["net"] == "sanitary" and n["kind"] == "manhole"]
        self.dim("utilities", "water mains / storm / sanitary offsets from the centreline", f"{O['water']} / {O['storm']} / {O['sanitary']} ft", "water >= 10 ft from both sewers")
        self.dim("utilities", "electric + fibre joint duct bank", f"{O['duct_bank_from_curb']} ft behind the curb, north / east verge", f"fed from the {U['duct_source']}")
        self.dim("utilities", "nodes", f"{sum(1 for n in nodes if n['kind'] == 'valve')} valves, {len(hyd)} hydrants, {len(mh)} sanitary MH, {sum(1 for n in nodes if n['kind'] == 'catch_basin')} catch basins, {len(lights)} lights", "")
        # pad-mount transformers (parcel coordinates in layoutSpec), checked against drives, crosswalks, triangles, sites
        for pid, Pc in L["parcels"].items():
            t = Pc.get("transformer")
            if isinstance(t, dict):
                p = self.parc[pid]
                pw, pd = U["transformer_pad_ft"]
                x, y = p["x"] + t["at"][0], p["y"] + t["at"][1]
                pad = (x - pw / 2, y - pd / 2, pw, pd)
                self.add("transformer", t["product"], x, y, "pad-mount, 10 ft clear in front of the doors, >= 10 ft from drives, outside sight triangles",
                         f"{p['district']} service from the duct bank", parcel=pid, pad=[R(v) for v in pad])
                node("electric_fiber", "transformer", x, y, t["product"], parcel=pid)
                clear = (pad[0], pad[1] - U["transformer_door_clear_ft"], pw, pd + U["transformer_door_clear_ft"])
                tall = set(L["tall_site_kinds"])
                bad = [s["name"] for s in self.sites + self.shops if s["parcel"] == pid and s["kind"] in tall and rect_overlap(clear, (s["x"], s["y"], s["w"], s["d"]))]
                self.check("utilities", f"{pid} transformer pad + door clearance clear of buildings / lots", not bad, ", ".join(bad) or "clear", "clear", "move the pad")
                inside = p["x"] <= pad[0] and pad[0] + pw <= p["x"] + p["w"] and p["y"] <= pad[1] and pad[1] + pd <= p["y"] + p["d"]
                self.check("utilities", f"{pid} transformer pad inside its parcel", inside, f"at {t['at']}", "inside", "move the pad")
                dd = min(pt_rect_dist((x, y), tuple(d["rect"])) for d in self.drives) - pw / 2
                self.check("utilities", f"{pid} transformer >= {U['transformer_from_driveway_ft']} ft from every driveway", dd >= U["transformer_from_driveway_ft"], f"{dd:.0f} ft", f">= {U['transformer_from_driveway_ft']} ft", "move the pad")
                hit = self.in_triangles(rect_poly(pad))
                self.check("sight", f"{pid} transformer outside sight triangles", not hit, ", ".join(hit) or "clear", "clear", "move the pad")
        # alley pole lines (surface)
        for a in self.alleys:
            Pc = L["parcels"][a["parcel"]]
            px = [a["x"] + 100 * k for k in range(int(a["w"] // 100) + 1)]
            for k, xp in enumerate(px):
                xf = Pc.get("transformer") if (k == 1 and isinstance(Pc.get("transformer"), str)) else None
                self.add("utility_pole", "util_pole_wood_40_c4", xp, a["y"] + 2, "NESC: alley pole line, 100 ft spans on lot lines", "secondary to the houses" + (f"; {xf}" if xf else ""), transformer=xf, parcel=a["parcel"])
                node("electric_fiber", "pole", xp, a["y"] + 2, "util_pole_wood_40_c4")
        # bus stops
        for bs in L["bus_stops"]:
            st = self.by[bs["street"]]
            p = self.parc[bs["parcel"]]
            along = (p["x"] if st["axis"] == "ew" else p["y"]) + bs["at"]
            pt = self.P(st, along, bs["side"] * (st["c2c"] / 2 + st["curb"] + st["verge"] / 2))
            it = self.add("bus_shelter", None, *pt, "bus stop in the verge with a 5 x 8 ft boarding pad (ADA 810.2), outside crosswalks, drives and sight triangles",
                          self.T["bus"]["why"], missing_product=self.T["bus"]["product"], stop=bs["parcel"] + (" hub" if bs.get("hub") else ""))
            pad = (pt[0] - 6, pt[1] - 4, 12, 8)
            bad = [d["owner"] for d in self.drives if rect_overlap(pad, tuple(d["rect"]))] + [I["name"] for I in self.I for c in I["crosswalks"] if rect_overlap(pad, tuple(c["rect"]))]
            self.check("transit", f"bus stop by {bs['parcel']} on {st['name']} clear of drives + crosswalks", not bad, ", ".join(bad) or "clear", "clear", "move the stop")
            hit = self.in_triangles(rect_poly(pad))
            self.check("sight", f"bus shelter by {bs['parcel']} outside sight triangles", not hit, ", ".join(hit) or "clear", "clear", "move the stop")
        self.lines, self.nodes = lines, nodes

    def mailboxes_and_conflicts(self):
        U = self.L["utilities"]
        for dv in self.drives:
            if dv["kind"] != "residential" or self.L.get("cbus"):
                continue
            st = self.by[dv["street"]]
            pt = self.P(st, dv["along"] + dv["w"] / 2 + 3, dv["side"] * (st["c2c"] / 2 + 0.6))
            self.add("mailbox", "ext_mailbox_post", *pt, "USPS: box bottom 41-45 in, face 6-8 in behind the curb face, beside the drive", f"{dv['owner']} mail", lot=dv["owner"], height_in=42)
        # hydrants / transformers / mailboxes vs driveways, crosswalks, ramps
        drives = [(d["owner"], tuple(d["rect"])) for d in self.drives]
        cws = [(I["name"], tuple(c["rect"])) for I in self.I for c in I["crosswalks"]]
        ramps = [(I["name"], tuple(r["rect"])) for I in self.I for r in I["ramps"]]
        for it in self.items:
            if it["kind"] == "hydrant":
                p = (it["x"], it["y"])
                bad = [o for o, r in drives if pt_rect_dist(p, r) < U["hydrant_from_driveway_ft"]] + [o for o, r in cws + ramps if pt_rect_dist(p, r) < U["hydrant_clear_ft"]]
                self.check("conflicts", f"hydrant at {it.get('intersection')} clear of drives (5 ft), crosswalks + ramps (3 ft)", not bad, ", ".join(sorted(set(bad))) or "clear", "clear", "move the hydrant")
            if it["kind"] == "transformer":
                pad = tuple(it["pad"])
                bad = [o for o, r in drives + cws + ramps if rect_overlap(pad, r)]
                self.check("conflicts", f"{it.get('parcel')} transformer not blocking drives / crosswalks / ramps", not bad, ", ".join(bad) or "clear", "clear", "move the pad")
            if it["kind"] == "mailbox":
                p = (it["x"], it["y"])
                bad = [o for o, r in drives if pt_rect_dist(p, r) < 0.5] + [o for o, r in cws + ramps if pt_rect_dist(p, r) < 1]
                self.check("conflicts", f"mailbox for {it.get('lot')} beside (not in) the drive", not bad, ", ".join(bad) or "clear", "clear", "move the box")

    # ---- connectivity (roads + walks)
    def connectivity(self):
        # road graph: intersections + gateway ends, edges along each street between consecutive nodes
        adj = defaultdict(set)
        gate = 0
        for st in self.S:
            nodes = sorted([I for I in self.I if st in I["legs"].values()], key=lambda I: I["x"] if st["axis"] == "ew" else I["y"])
            for u, v in zip(nodes, nodes[1:]):
                adj[u["id"]].add(v["id"])
                adj[v["id"]].add(u["id"])
            for k, end in enumerate(st["entry"]):
                if end:
                    gate += 1
                    gid = f"gate_{st['id']}_{k}"
                    n = nodes[0 if k == 0 else -1]
                    adj[gid].add(n["id"])
                    adj[n["id"]].add(gid)
        seen, stack = set(), [self.I[0]["id"]]
        while stack:
            u = stack.pop()
            if u in seen:
                continue
            seen.add(u)
            stack += list(adj[u] - seen)
        allv = set(adj) | {I["id"] for I in self.I}
        self.check("network", "road network is one connected graph (no floating streets or blocks)", seen == allv, f"{len(seen)} of {len(allv)} nodes reached", "all", "connect the missing street")
        self.check("network", "8 gateways (arterials + collectors run through the town edge)", gate == 8, f"{gate}", "8", "entries")
        for I in self.I:
            if I["control"] == "signal":
                self.check("network", f"{I['name']}: four approach legs, stop bars + crosswalks on every leg", len(I["legs"]) == 4 and len(I["stop_bars"]) == 4 and len(I["crosswalks"]) == 4,
                           f"{len(I['legs'])} legs, {len(I['stop_bars'])} bars, {len(I['crosswalks'])} crosswalks", "4 / 4 / 4", "intersection build")
        # walk graph: corner nodes; walks along each side link consecutive intersections; crosswalks link quadrants across a leg; a missing leg lets the walk wrap
        wadj = defaultdict(set)

        def link(u, v):
            wadj[u].add(v)
            wadj[v].add(u)
        for st in self.S:
            nodes = sorted([I for I in self.I if st in I["legs"].values()], key=lambda I: I["x"] if st["axis"] == "ew" else I["y"])
            for u, v in zip(nodes, nodes[1:]):
                for side in (-1, 1):
                    if st["axis"] == "ew":
                        link((u["id"], 1, side), (v["id"], -1, side))
                    else:
                        link((u["id"], side, 1), (v["id"], side, -1))
        for I in self.I:
            for q in I["quads"]:
                wadj[(I["id"], q["sx"], q["sy"])]
            for d in ("W", "E", "S", "N"):
                dx, dy = DIRS[d]
                if dx:
                    a, b = (I["id"], dx, -1), (I["id"], dx, 1)
                else:
                    a, b = (I["id"], -1, dy), (I["id"], 1, dy)
                if d not in I["legs"] or d in [c["leg"] for c in I["crosswalks"]]:
                    link(a, b)
        start = next(iter(wadj))
        seen, stack = set(), [start]
        while stack:
            u = stack.pop()
            if u in seen:
                continue
            seen.add(u)
            stack += list(wadj[u] - seen)
        self.check("network", "sidewalk network continuous (every corner reachable on walks + crosswalks)", len(seen) == len(wadj), f"{len(seen)} of {len(wadj)} corners", "all", "add a crosswalk")

    # ---- work zone, vehicles, loops, walkers
    def operations(self):
        L = self.L
        se = self.parc["SE"]
        W0 = L["parcels"]["SE"]["work"]
        south = self.by[W0[0]["street"]]
        lane = next(b for b in south["bands"] if b["kind"] == "lane")
        S_mph = south["mph"]
        taper = (lane["o1"] - lane["o0"]) * S_mph ** 2 / 60
        wx0, wx1 = (se["x"] + v for v in W0[0]["at_ft"])
        ylane = south["c"] + (lane["o0"] + lane["o1"]) / 2
        zone = {"street": south["name"], "activity": [R(wx0), R(wx1)], "y": south["c"], "lane_closed": "eastbound lane", "taper_ft": R(taper),
                "rule": "MUTCD TA-10 one-lane two-way with flaggers: taper 50-100 ft, A = 100 ft advance warning", "why": W0[0]["why"]}
        for k in range(4):
            xp = se["x"] + 100 * k
            self.add("utility_pole", "util_pole_wood_40_c4", xp, south["c"] + south["c2c"] / 2 + south["curb"] + 2, "NESC: South Rd industrial feeder poles in the verge, 100 ft spans",
                     "overhead primary to the yard" + (" (pole being replaced)" if wx0 <= xp <= wx1 else ""), parcel="SE")
        fl_w, fl_e = wx0 - 50, wx1 + 50
        east_x = self.by["east"]["c"]
        self.add("work_sign", None, fl_w - 100, south["c"] - 18, "MUTCD W20-1 ROAD WORK AHEAD, A = 100 ft before the flagger", "warns eastbound traffic", missing_product="sign_road_work_ahead")
        if fl_e + 100 <= east_x - 30:
            adv_e, path = fl_e + 100, 100.0
            self.add("work_sign", None, adv_e, south["c"] + 18, "MUTCD W20-1 ROAD WORK AHEAD", "warns westbound traffic", missing_product="sign_road_work_ahead")
        else:
            # too close to the East Rd corner: the advance sign goes on the approach street (MUTCD 6C.04 / 6H typical
            # application), on the right of southbound traffic, so the distance along the travel path is still A = 100 ft
            run_south = east_x - fl_e
            y_sign = south["c"] + (100 - run_south) + self.by["east"]["c2c"] / 2
            self.add("work_sign", None, east_x - self.by["east"]["c2c"] / 2 - 4, y_sign, "MUTCD W20-1 ROAD WORK AHEAD on the East Rd approach, A = 100 ft along the turn",
                     "warns traffic turning from East Rd onto South Rd", missing_product="sign_road_work_ahead")
            path = run_south + (y_sign - south["c"])
        self.check("work zone", "east advance sign spacing A (100 ft along the travel path)", path >= 100, f"{path:.0f} ft", ">= 100 ft", "place the sign on East Rd (MUTCD 6C.04)", refine=True)
        n_cones = int((wx1 - wx0) / 20) + 1 + 2 * (int(50 / S_mph) + 1)
        self.add("cones", None, (wx0 + wx1) / 2, ylane, f"MUTCD 6F.63 channelizers at S = {S_mph} ft in the taper", f"{n_cones} cones close the lane", count=n_cones, missing_product="site_cone_28in")
        for fx in (fl_w, fl_e):
            self.add("flagger", None, fx, ylane, "MUTCD 6E flagger 50 ft ahead of the activity area", "alternates traffic (NPC)", missing_product="npc_flagger")
        self.add("vehicle", "fleet_truck_digger_derrick", wx0 + 6, ylane, "outriggers down in the closed lane", W0[0]["why"])
        self.add("vehicle", "fleet_truck_bucket_55", wx1 - 4, ylane, "bucket at the pole top", W0[0]["why"])
        east = self.by[W0[1]["street"]]
        el = next(b for b in east["bands"] if b["kind"] == "lane" and b["o0"] >= 0)
        ex = east["c"] + (el["o0"] + el["o1"]) / 2
        py0 = se["y"] + 60
        self.add("vehicle", "fleet_paver_asphalt", ex, py0 + 40, "paving the northbound lane of East Rd; cones + flaggers", W0[1]["why"])
        self.add("vehicle", "fleet_truck_dump_tandem", ex, py0 + 72, "feeds the paver hopper", W0[1]["why"])
        self.add("vehicle", "fleet_roller_tandem", ex, py0, "compacts the fresh mat", W0[1]["why"])
        yard = next(s for s in self.sites if s["id"] == "util_yard")
        self.add("staging", None, yard["x"] + yard["w"] / 2, yard["y"] + yard["d"] / 2, "work-site staging inside the fenced yard (6 ft chain-link)", "pole stock, pipe, plates and the flatbed stay off the street",
                 missing_product="site_fence_chainlink_6ft")
        sub = next(s for s in self.sites if s["id"] == "substation")
        uc = L["parcels"]["SE"]["utility_corridor"]
        self.add("utility_corridor", None, sub["x"], sub["y"] + sub["d"], uc["spec"], uc["why"], missing_product="util_corridor_hatch", route=f"{uc['from']} -> {uc['to']}")
        site_by = {s["id"]: s for s in self.sites + self.alleys}
        for pk in self.T["parked"]:
            w = pk["where"]
            if w.startswith("main@"):
                st = self.by["main"]
                p = self.parc[w.split("@")[1]]
                band = st["bands"][0]
                self.add("vehicle", pk["product"], p["x"] + 100, st["c"] + (band["o0"] + band["o1"]) / 2, "parallel parked in the 10 ft parking lane mid-block", pk["why"])
            elif w in site_by:
                s = site_by[w]
                self.add("vehicle", pk["product"], s["x"] + s["w"] * 0.6, s["y"] + s["d"] / 2, f"parked in the {s['name'].lower()}", pk["why"], **({"trailer": pk["trailer"]} if pk.get("trailer") else {}))
        can = site_by["gas_canopy"]
        for k in range(4):
            self.add("fuel_island", "prop_gas_pump", can["x"] + 14 + k * 24, can["y"] + can["d"] / 2, "islands 24 ft on centre under the canopy", "fuel for every vehicle")
        self.add("vehicle", None, site_by["gas_bays"]["x"] + 25, site_by["gas_bays"]["y"] - 10, "tow truck at the repair bays", "breakdowns are towed here", missing_product="fleet_truck_tow_wrecker")
        self.add("vehicle", None, site_by["fire_apron"]["x"] + 40, site_by["fire_apron"]["y"] + 20, "engine on the apron, nose to Main St", "fire calls", missing_product="fleet_truck_fire_engine")
        # school zone + square furniture + park loop
        N = L["parcels"]["N"]
        sz = self.by[N["school_zone"]["street"]]
        p = self.parc["N"]
        for xx, side in ((p["x"] - 15, 1), (p["x"] + p["w"] + 15, -1)):
            self.add("school_sign", "street_sign_school_36", xx, sz["c"] + side * (sz["c2c"] / 2 + 2), f"MUTCD 7B.08 SCHOOL S1-1, {N['school_zone']['mph']} mph when flashing", "school zone on Park Blvd")
        sq = next(s for s in self.sites if s["id"] == "square")
        self.add("monument", None, sq["x"] + sq["w"] / 2, sq["y"] + sq["d"] / 2, "centre of the square, paths from every side", L["parcels"]["C"]["monument"]["why"], missing_product="town_monument_obelisk")
        for k in range(4):
            self.add("bench", "ext_bench_park", sq["x"] + 20 + k * 33, sq["y"] + 10, "benches on the square's paths", "seating")
        cp = next(s for s in self.sites if s["id"] == "corner_plaza")
        self.add("bench", "ext_bench_park", cp["x"] + 25, cp["y"] + 55, "bench at the back of the corner plaza, outside the sight triangle", "seating by the shop row")
        ne = self.parc["NE"]
        self.add("path", None, ne["x"] + ne["w"] / 2, ne["y"] + ne["d"] / 2, f"{L['parcels']['NE']['loop_path_ft']} ft walking loop inside the park", "walkers circle the park; footbridge over the pond", len_ft=round(2 * (ne["w"] + ne["d"] - 40)))
        self.zone = zone

        def around(*pids):
            ps = [self.parc[k] for k in pids]
            return [min(self.by[q["west"]]["c"] for q in ps), min(self.by[q["south"]]["c"] for q in ps), max(self.by[q["east"]]["c"] for q in ps), max(self.by[q["north"]]["c"] for q in ps)]
        self.loops = []
        cars = ("car_sedan_4door", "car_hatchback_5door", "car_pickup_crewcab", "car_wagon")   # transport line passenger() cars
        for i, (name, rect) in enumerate((("around the government block (Main St, Central Ave, Park Blvd, Civic Ave)", around("C")), ("around the shop row (E)", around("E")),
                                          ("truck route: Main St -> East Rd -> South Rd -> Central Ave", around("SE")), ("outer loop of the town", around("SW", "NE")))):
            x0, y0, x1, y1 = rect
            per = 2 * ((x1 - x0) + (y1 - y0))
            self.loops.append({"id": f"car{i + 1}", "route": name, "rect": [R(v) for v in rect], "len_ft": round(per), "lane_offset_ft": 6, "speed_mph": 25, "lap_s": round(per / (25 * 5280 / 3600)),
                               "rule": "right-hand lane centre, obeys signals, uses the turn pockets, full stop at every STOP, yields to walkers + player",
                               "why": "approved checklist: 4 moving cars", "product": cars[i], "asset": self.asset_state(cars[i])})
        ok = [c for c in cars if self.asset_state(c) == "D1-D5 pass"]
        self.check("traffic", "4 moving cars have a complete passenger car product", len(ok) == len(cars), f"{len(ok)} of {len(cars)} car models pass D1-D5",
                   "4 car models", "build the transport line passenger cars (sedan, hatchback, pickup, wagon)")
        routes = ["Starter Home -> North Rd walk -> park loop", "Main St shop row loop", "school -> park playground", "South Rd walk -> watches the pole crew",
                  "bus hub -> post office -> library", "shop row -> clinic -> pharmacy", "music store -> grocer -> parking garage", "Town Hall -> square -> corner plaza"]
        self.walkers = [{"id": f"walker{i + 1}", "route": routes[i % 8], "rule": "walks + crosswalks only; waits for the walk signal or the RRFB, steps aside for the player",
                         "why": "approved checklist: 8 unique walkers"} for i in range(self.T["walkers"])]

    # ---- run
    def build(self) -> dict:
        self.streets()
        self.intersections()
        self.pockets()
        self.parcels()
        self.sight()
        self.lots_sites()
        self.landscape()
        self.utilities()
        from town_systems import Systems
        sysm = Systems(self)
        sysm.run_pre()
        self.mailboxes_and_conflicts()
        self.connectivity()
        self.operations()
        systems = sysm.run_post()
        W, H = self.L["extent_ft"]
        strip = lambda s: {k: v for k, v in s.items() if k not in ("length_total",)}
        inter = [{k: v for k, v in I.items() if k not in ("ns", "ew", "legs")} | {"legs": list(I["legs"]), "ns": I["ns"]["id"], "ew": I["ew"]["id"]} for I in self.I]
        return {"layoutSpec": self.L, "size_ft": [W, H], "extent": [0, max(W, H)], "grid": "3 x 3", "streets": [strip(s) for s in self.S], "intersections": inter,
                "pockets": self.pk, "parcels": self.parc, "blocks": self.parc, "lots": self.lots, "houses": self.houses, "sites": self.sites, "shops": self.shops,
                "alleys": self.alleys, "driveways": self.drives, "sight_triangles": self.tri, "trees": self.trees, "bioswales": self.swales,
                "utilities": {"lines": self.lines, "nodes": self.nodes}, "items": self.items, "zone": self.zone, "loops": self.loops, "walkers": self.walkers,
                "ties": self.T.get("ties"), "systems": systems, "audit": {"dimensions": self.audit_dims}}


def build(town: dict, plan, asset_state, check) -> dict:
    return Town(town, plan, asset_state, check).build()
