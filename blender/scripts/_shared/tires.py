"""
Shared tire / rim / valve kit (K1: one helper for every wheel in the plant). Sizes and classes come from
assets/standards/tire_standards.json; tread block layouts come from tread_layout.py (the same polygons the reference
images and the depth audit use, so the model, the image standard and the gate can never disagree).

Frame: wheel centre at the origin, axle along Y, OUTBOARD face toward -Y (the front camera sees the wheel face),
+Z up. The caller parents the parts to a root at the origin and then lifts the root by the tire's outer radius so the
contact patch sits on z = 0. Inputs in inches, Blender units in feet.

  T = TireKit()                         materials
  tire(T, "tire_lt_mud_terrain_35x12_50r17")  -> {parts, info}   carcass, tread blocks, wear bars, sidewall
                                                                  lettering, rim protector (+ whitewall, sidebiters)
  rim(T, "rim_beadlock_17x9_6x139")      -> {parts, info}         barrel, face/spokes, hub, lug nuts, centre cap, valve
  wheel(T, "wheel_offroad_mud_17")       -> rim + tire, fitment checked
"""

from __future__ import annotations

import json
import math
import os
import re

import bmesh
import bpy

import tread_layout as TL
from lathe import lathe, sweep
from hb_helpers import add_beveled_box

IN = 1 / 12.0
_ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."))
STD = json.load(open(os.path.join(_ROOT, "assets/standards/tire_standards.json"), encoding="utf-8"))
_VEH = json.load(open(os.path.join(_ROOT, "assets/standards/vehicle_standards.json"), encoding="utf-8"))
BRAND = "HB TRAILGRIP"            # the plant's own fictional tire line (L2)


# --------------------------------------------------------------------------- sizes
def size(code: str) -> dict:
    m = re.match(r"^(\d{3})/(\d{2})R(\d{2})$", code)
    if m:
        w, a, r = int(m[1]), int(m[2]), int(m[3])
        dia, width = r + 2 * w * a / 100 / 25.4, w / 25.4
    else:
        m = re.match(r"^(\d{2}(?:\.\d+)?)x(\d{1,2}(?:\.\d+)?)R(\d{2})$", code)
        if not m:
            raise ValueError(f"not a tire size code {code!r}")
        dia, width, r = float(m[1]), float(m[2]), int(m[3])
    return {"code": code, "dia": dia, "width": width, "rim": r, "ro": dia / 2, "rr": r / 2}


def bolts(code: str) -> tuple[int, float]:
    if code not in _VEH["interfaces"]["wheel_bolt_patterns"]:
        raise ValueError(f"{code!r} is not a standard bolt pattern")
    n, pcd = code.split("x")
    return int(n), float(pcd) / 25.4


def fitment(rim_id: str, tire_id: str) -> list[str]:
    """Rim diameter must equal the tire's; rim width inside the approved share of the section width."""
    r, t = STD["rims"][rim_id], size(STD["tires"][tire_id]["code"])
    lo, hi = STD["fitment"]["rim_width_of_section"]
    bad = []
    if r["dia"] != t["rim"]:
        bad.append(f"rim {r['dia']} in does not fit a {t['code']} tire ({t['rim']} in bead)")
    if not lo * t["width"] <= r["width"] <= hi * t["width"]:
        bad.append(f"rim width {r['width']} in outside {lo:.0%}-{hi:.0%} of section {t['width']:.2f} in")
    return bad


# --------------------------------------------------------------------------- materials
class TireKit:
    def __init__(self):
        from phase12_contract import make_mat
        self.make = make_mat
        self.rubber = make_mat("Tire_Rubber", (0.045, 0.045, 0.05, 1), roughness=0.88)
        self.side = make_mat("Tire_Sidewall", (0.06, 0.06, 0.065, 1), roughness=0.8)
        self.letter = make_mat("Tire_Lettering", (0.16, 0.16, 0.17, 1), roughness=0.7)
        self.white = make_mat("Tire_Whitewall", (0.92, 0.91, 0.87, 1), roughness=0.6)
        self.valve_rubber = make_mat("Valve_Rubber", (0.03, 0.03, 0.03, 1), roughness=0.7)
        self.brass = make_mat("Valve_Brass", (0.78, 0.6, 0.3, 1), roughness=0.3, metallic=0.9)
        self.alu = make_mat("Valve_Alu", (0.7, 0.7, 0.72, 1), roughness=0.3, metallic=0.9)
        self.cap = make_mat("Valve_Cap", (0.05, 0.05, 0.05, 1), roughness=0.5)
        self.chrome = make_mat("Lug_Chrome", (0.88, 0.88, 0.9, 1), roughness=0.12, metallic=1.0)
        self.steel = make_mat("Hub_Steel", (0.45, 0.45, 0.47, 1), roughness=0.4, metallic=0.9)
        self._fin = {}

    def finish(self, key: str):
        if key not in self._fin:
            rgb = STD["rim_finishes"][key]
            metal = 0.0 if key in ("steel_black", "white", "matte_black") else 0.95
            self._fin[key] = self.make(f"Rim_{key}", (*rgb, 1), roughness=0.25 if metal else 0.45, metallic=metal)
        return self._fin[key]


# --------------------------------------------------------------------------- geometry helpers
def cyl(a, r, th):
    """(axial inches, radius inches, angle) -> Blender feet. Axial +a = outboard = -Y."""
    return (r * math.cos(th) * IN, -a * IN, r * math.sin(th) * IN)


def fillet(profile, radius, closed=False, min_turn=28.0, steps=3):
    """Round every profile corner that turns more than min_turn degrees (keeps lathe edges under the 40 deg
    coarse-curvature gate). Profile points are (r, a) in inches."""
    pts = list(profile)
    n = len(pts)
    out = []
    for i in range(n):
        if not closed and i in (0, n - 1):
            out.append(pts[i])
            continue
        p, c, q = pts[i - 1], pts[i], pts[(i + 1) % n]
        d1 = (c[0] - p[0], c[1] - p[1])
        d2 = (q[0] - c[0], q[1] - c[1])
        l1, l2 = math.hypot(*d1), math.hypot(*d2)
        if l1 < 1e-6 or l2 < 1e-6:
            continue
        cosang = (d1[0] * d2[0] + d1[1] * d2[1]) / (l1 * l2)
        turn = math.degrees(math.acos(max(-1.0, min(1.0, cosang))))
        if turn < min_turn:
            out.append(c)
            continue
        k = max(steps, int(turn / 25.0))
        t = min(radius, 0.45 * l1, 0.45 * l2)
        a0 = (c[0] - d1[0] / l1 * t, c[1] - d1[1] / l1 * t)
        b0 = (c[0] + d2[0] / l2 * t, c[1] + d2[1] / l2 * t)
        for j in range(k + 1):                       # quadratic Bezier corner a0 -> c -> b0
            s = j / k
            out.append(((1 - s) ** 2 * a0[0] + 2 * (1 - s) * s * c[0] + s * s * b0[0],
                        (1 - s) ** 2 * a0[1] + 2 * (1 - s) * s * c[1] + s * s * b0[1]))
    return out


def revolve(name, profile_ra, mat, segs=96, closed=False, fillet_in=0.0, band=0.0):
    """Lathe a (r, a) inch profile around the axle (Y). band > 0: the open profile becomes a closed ring `band` thick
    (pushed back toward the mid-plane) - an open lathe profile would otherwise be capped to the axle."""
    if band:
        back = [(r, a - band if a > 0 else a + band) for r, a in reversed(profile_ra)]
        profile_ra, closed = list(profile_ra) + back, True
    prof = fillet(profile_ra, fillet_in, closed) if fillet_in else profile_ra
    ob = lathe(name, [(r * IN, a * IN) for r, a in prof], mat, segs=segs, closed=closed)
    ob.rotation_euler = (math.radians(90), 0, 0)        # lathe Z (axial +a) -> -Y (outboard)
    return ob


def _inset(poly, d):
    """Inset a convex CCW polygon by d (same units)."""
    n = len(poly)
    area = sum(poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1] for i in range(n))
    if area < 0:
        poly = poly[::-1]
    out = []
    for i in range(n):
        p, c, q = poly[i - 1], poly[i], poly[(i + 1) % n]
        e1 = (c[0] - p[0], c[1] - p[1])
        e2 = (q[0] - c[0], q[1] - c[1])
        l1, l2 = math.hypot(*e1) or 1, math.hypot(*e2) or 1
        n1 = (-e1[1] / l1, e1[0] / l1)
        n2 = (-e2[1] / l2, e2[0] / l2)
        k = 1.0 + n1[0] * n2[0] + n1[1] * n2[1]
        out.append((c[0] + d * (n1[0] + n2[0]) / max(k, 0.3), c[1] + d * (n1[1] + n2[1]) / max(k, 0.3)))
    return out


def _mesh(name, verts, faces, mat, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set("use_smooth", [smooth] * len(me.polygons))
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if mat is not None:
        me.materials.append(mat)
    return ob


def rounded_blocks(name, quads, r_base, r_top, mat, round_in):
    """Tread blocks: each (a, s) quad (inches; s = arc length at r_top) is raised from r_base to r_top with its top
    edges rounded in 3 x 30 deg steps (rubber lugs read as molded, and stay under the coarse-edge gate)."""
    verts, faces = [], []
    for q in quads:
        m = min(math.dist(q[i], q[(i + 1) % 4]) for i in range(4))
        e = min(round_in, 0.3 * m)
        rings = [(0.0, r_base), (0.0, r_top - e)]
        for deg in (30, 60, 90):
            ph = math.radians(deg)
            rings.append((e * (1 - math.cos(ph)), r_top - e + e * math.sin(ph)))
        base = len(verts)
        for inset, r in rings:
            for a, s in _inset(q, inset):
                verts.append(cyl(a, r, s / r_top))
        for k in range(len(rings) - 1):
            for i in range(4):
                j = (i + 1) % 4
                faces.append((base + k * 4 + i, base + k * 4 + j, base + (k + 1) * 4 + j, base + (k + 1) * 4 + i))
        top = base + (len(rings) - 1) * 4
        faces.append((top, top + 1, top + 2, top + 3))
    return _mesh(name, verts, faces, mat, smooth=True)


def flat_boxes(name, boxes, mat):
    """Small raised boxes given as (a0, a1, r0, r1, th0, th1) - lettering / wear bars / bolts (flat-shaded)."""
    verts, faces = [], []
    for a0, a1, r0, r1, t0, t1 in boxes:
        b = len(verts)
        for a in (a0, a1):
            for r, t in ((r0, t0), (r0, t1), (r1, t1), (r1, t0)):
                verts.append(cyl(a, r, t))
        faces += [(b, b + 1, b + 2, b + 3), (b + 4, b + 7, b + 6, b + 5), (b, b + 4, b + 5, b + 1),
                  (b + 1, b + 5, b + 6, b + 2), (b + 2, b + 6, b + 7, b + 3), (b + 3, b + 7, b + 4, b)]
    return _mesh(name, verts, faces, mat, smooth=False)


def _orient(ob, origin_ft, direction):
    from mathutils import Vector
    ob.location = origin_ft
    ob.rotation_mode = "QUATERNION"
    ob.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(Vector(direction).normalized())
    return ob


# --------------------------------------------------------------------------- 5x7 sidewall font (raised letters)
FONT = {
    "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"], "B": ["11110", "10001", "11110", "10001", "10001", "10001", "11110"],
    "G": ["01111", "10000", "10000", "10011", "10001", "10001", "01110"], "H": ["10001", "10001", "11111", "10001", "10001", "10001", "10001"],
    "I": ["11111", "00100", "00100", "00100", "00100", "00100", "11111"], "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    "P": ["11110", "10001", "10001", "11110", "10000", "10000", "10000"], "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"], "X": ["10001", "01010", "00100", "00100", "00100", "01010", "10001"],
    "0": ["01110", "10011", "10101", "10101", "11001", "10001", "01110"], "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"], "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
    "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"], "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    "6": ["01110", "10000", "11110", "10001", "10001", "10001", "01110"], "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    "8": ["01110", "10001", "01110", "10001", "10001", "10001", "01110"], "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
    "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"], ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
    " ": ["00000"] * 7,
}


def _text_boxes(text, r_mid, a_of_r, cell, height, top=True, raise_in=0.045):
    """Raised letters around the sidewall: horizontal runs of each glyph row become one box."""
    boxes = []
    text = text.upper()
    cols = len(text) * 6 - 1
    dth = cell / r_mid
    for ci, ch in enumerate(text):
        g = FONT.get(ch, FONT[" "])
        for row in range(7):
            # row 0 = top of the glyph: outward on the top arc, inward on the bottom arc
            rr = r_mid + (3 - row) * cell if top else r_mid - (3 - row) * cell
            line = g[row] + "0"
            x = 0
            while x < 5:
                if line[x] == "1":
                    x1 = x
                    while line[x1] == "1":
                        x1 += 1
                    c0, c1 = ci * 6 + x, ci * 6 + x1
                    if top:
                        t0, t1 = math.pi / 2 - (c1 - cols / 2) * dth, math.pi / 2 - (c0 - cols / 2) * dth
                    else:
                        t0, t1 = 1.5 * math.pi + (c0 - cols / 2) * dth, 1.5 * math.pi + (c1 - cols / 2) * dth
                    r0, r1 = rr - cell * 0.5, rr + cell * 0.5
                    a = a_of_r((r0 + r1) / 2)
                    boxes.append((a - 0.02, a + raise_in, r0, r1, t0, t1))
                    x = x1
                else:
                    x += 1
    return boxes


# --------------------------------------------------------------------------- tire
def carcass_profile(t: dict, rim_w: float, depth: float):
    """Outboard half (r, a) from bead to crown centre, inches. Mirrored for the inboard half."""
    S = t["ro"] - t["rr"]
    W2, Wb = t["width"] / 2, rim_w / 2 - 0.05
    tw = t["width"] * STD["fitment"]["tread_width_of_section"] / 2
    rb = t["ro"] - depth
    pts = []
    for k in range(9):                                   # bead -> max section width (55 % of the sidewall)
        s = k / 8
        pts.append((t["rr"] + 0.55 * S * s if k else t["rr"], Wb + (W2 - Wb) * math.sin(s * math.pi / 2)))
    shoulder_r = rb - min(0.35, 0.12 * S)
    for k in range(1, 8):                                # max width -> shoulder
        s = k / 7
        pts.append((t["rr"] + 0.55 * S + (shoulder_r - t["rr"] - 0.55 * S) * s,
                    W2 - (W2 - (tw + 0.25)) * (1 - math.cos(s * math.pi / 2))))
    pts += [(rb - 0.08, tw + 0.08), (rb, tw), (rb + 0.03, tw * 0.5), (rb + 0.04, 0.0)]
    return pts


def _a_of_r(half):
    side = [p for p in half if p[1] > 0.2]
    side = side[:max(2, [i for i, p in enumerate(side) if p[0] == max(q[0] for q in side)][0] + 1)]

    def f(r):
        for (r0, a0), (r1, a1) in zip(side, side[1:]):
            if r0 <= r <= r1 and r1 > r0:
                return a0 + (a1 - a0) * (r - r0) / (r1 - r0)
        return side[-1][1] if r > side[-1][0] else side[0][1]
    return f


def tire(T: TireKit, tire_id: str, rim_w: float | None = None) -> dict:
    spec = STD["tires"][tire_id]
    cls = STD["tread_classes"][spec["tread"]]
    t = size(spec["code"])
    rim_w = rim_w or round(t["width"] * 0.8 * 2) / 2
    depth = cls["depth_32"] / 32.0
    half = carcass_profile(t, rim_w, depth)
    full = [(r, -a) for r, a in half] + [(r, a) for r, a in reversed(half[:-1])]
    parts = [revolve("Tire_Carcass", full, T.side, segs=96, closed=True, fillet_in=0.15)]

    # tread blocks from the class layout (same polygons as the reference image)
    tw = t["width"] * STD["fitment"]["tread_width_of_section"]
    P = int(cls["pitches"])
    circ = 2 * math.pi * t["ro"]
    pitch = circ / P
    blocks = TL.layout(cls)
    quads = []
    for k in range(P):
        for poly in blocks:
            quads.append([(u * tw, (k + v) * pitch) for u, v in poly])
    rb = t["ro"] - depth
    parts.append(rounded_blocks("Tread_Blocks", quads, rb - 0.02, t["ro"], T.rubber, min(0.09, depth * 0.35)))

    # tread-wear bars (2/32 in tall across the main grooves, 6 around) + stone ejectors on A/T and M/T
    spans = TL._ribs(int(cls["grooves"]), float(cls["groove_w"])) if cls["blocks"] != "lugs" else []
    bars = []
    for g in range(len(spans) - 1):
        a0, a1 = spans[g][1] * tw, spans[g + 1][0] * tw
        for k in range(6):
            th = (k + 0.3) * math.pi / 3
            bars.append((a0, a1, rb - 0.02, rb + 2 / 32, th, th + 0.45 / t["ro"]))
    if bars:
        parts.append(flat_boxes("Tread_WearBars", bars, T.rubber))
    if cls.get("stone_ejectors") and spans:
        ej = []
        for g in range(len(spans) - 1):
            mid = (spans[g][1] + spans[g + 1][0]) / 2 * tw
            for k in range(P):
                th = (k + 0.5) * 2 * math.pi / P
                ej.append((mid - 0.06, mid + 0.06, rb - 0.02, rb + depth * 0.3, th, th + 0.3 / t["ro"]))
        parts.append(flat_boxes("Tread_StoneEjectors", ej, T.rubber))

    # sidewall: rim protector rib + raised lettering (brand top arc, size code bottom arc) on the outboard side
    S = t["ro"] - t["rr"]
    a_of_r = _a_of_r(half)
    prot_r = t["rr"] + 0.9
    pa = a_of_r(prot_r)
    for side, sgn in (("Out", 1), ("In", -1)):
        prof = [(prot_r - 0.35, sgn * (a_of_r(prot_r - 0.35) - 0.02)), (prot_r - 0.1, sgn * (pa + 0.12)),
                (prot_r + 0.15, sgn * (pa + 0.12)), (prot_r + 0.4, sgn * (a_of_r(prot_r + 0.4) - 0.02))]
        parts.append(revolve(f"Sidewall_RimProtector_{side}", prof, T.side, segs=96, fillet_in=0.06, band=0.08))
    cell = max(0.07, min(0.13, S * 0.022))
    r_text = t["rr"] + 0.58 * S
    boxes = _text_boxes(BRAND, r_text, a_of_r, cell, 7 * cell, top=True)
    boxes += _text_boxes(spec["code"], r_text, a_of_r, cell, 7 * cell, top=False)
    parts.append(flat_boxes("Sidewall_Lettering", boxes, T.letter))

    if cls.get("whitewall_in"):
        w0, w1 = t["rr"] + 1.3, min(t["rr"] + 1.3 + cls["whitewall_in"], t["rr"] + 0.8 * S)
        prof = [(w0, a_of_r(w0) + 0.005)] + [(w0 + (w1 - w0) * k / 6, a_of_r(w0 + (w1 - w0) * k / 6) + 0.03) for k in range(1, 6)] \
            + [(w1, a_of_r(w1) + 0.005)]
        parts.append(revolve("Sidewall_Whitewall", prof, T.white, segs=128, band=0.06))
    if cls.get("shoulder") == "sidebiters":                 # M/T sidewall lugs below the shoulder
        sb = []
        for k in range(P):
            th0 = k * 2 * math.pi / P
            for sgn in (1, -1):
                r0, r1 = rb - 1.6, rb - 0.2
                a = a_of_r((r0 + r1) / 2)
                sb.append((sgn * a - 0.02 if sgn > 0 else -a - 0.14, sgn * a + 0.14 if sgn > 0 else -a + 0.02,
                           r0, r1, th0 + (0.0 if sgn > 0 else math.pi / P), th0 + 0.45 * 2 * math.pi / P + (0.0 if sgn > 0 else math.pi / P)))
        parts.append(flat_boxes("Sidewall_Sidebiters", sb, T.rubber))

    info = {"tire": tire_id, "code": t["code"], "tread_class": spec["tread"], "tread_label": cls["label"],
            "tread_depth_in": round(depth, 4), "tread_depth_32": cls["depth_32"], "wear_bar_32": 2, "pitches": P,
            "tread_width_in": round(tw, 2), "diameter_in": round(t["dia"], 2), "section_in": round(t["width"], 2),
            "rim_in": t["rim"], "valve": spec["valve"], "brand": BRAND, "reference_image": f"assets/standards/tire_treads/{spec['tread']}.png"}
    return {"parts": parts, "info": info, "ro": t["ro"], "size": t}


# --------------------------------------------------------------------------- valve stems
def valve(T: TireKit, kind: str, r_seat: float, a_seat: float, th: float = math.radians(-35)) -> list:
    v = STD["valves"][kind]
    L, D, C = v["len_in"], v["dia_in"], v["cap_dia_in"]
    body = {"rubber": T.valve_rubber, "aluminum": T.alu, "brass": T.brass}[v["body"]]
    base = cyl(a_seat, r_seat, th)
    out_dir = (-0.3 * math.cos(th), -1.0, -0.3 * math.sin(th))      # outboard, leaning toward the hub
    parts = []
    stem = lathe("Valve_Stem", [(D * 0.62 * IN, 0), (D / 2 * IN, 0.12 * IN), (D * 0.42 * IN, 0.45 * L * IN),
                                (C * 0.42 * IN, 0.8 * L * IN), (C * 0.42 * IN, L * IN)], body, segs=32)
    parts.append(_orient(stem, base, out_dir))
    cap = lathe("Valve_Cap", [(C / 2 * IN, 0), (C / 2 * IN, 0.38 * IN), (C * 0.4 * IN, 0.45 * IN), (0, 0.47 * IN)], T.cap, segs=32)
    from mathutils import Vector
    tip = Vector(base) + Vector(out_dir).normalized() * (L * IN)
    parts.append(_orient(cap, tuple(tip), out_dir))
    if v.get("nut"):
        nut = bpy.data.meshes.new("Valve_Nut")
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.25 * IN, radius2=0.25 * IN, depth=0.12 * IN)
        bm.to_mesh(nut)
        bm.free()
        ob = bpy.data.objects.new("Valve_Nut", nut)
        bpy.context.collection.objects.link(ob)
        nut.materials.append(T.alu)
        parts.append(_orient(ob, tuple(Vector(base) + Vector(out_dir).normalized() * 0.2 * IN), out_dir))
        # the TPMS sensor body clamps to the inside of the drop centre
        s = add_beveled_box("Valve_TPMS_Sensor", (1.4 * IN, 0.6 * IN, 0.5 * IN), cyl(a_seat - 0.5, r_seat - 0.35, th), T.alu, 0.06 * IN, 3)
        s.rotation_euler = (0, -th, 0)
        parts.append(s)
    return parts


# --------------------------------------------------------------------------- rims
def lug_nuts(T: TireKit, n: int, pcd_r: float, a_face: float, nut_in=0.85, mat=None) -> list:
    """Hex lug nuts with a conical seat on the bolt circle (n = the bolt pattern's lug count)."""
    parts = []
    for i in range(n):
        th = math.pi / 2 + i * 2 * math.pi / n
        me = bpy.data.meshes.new(f"Lug_Nut_{i + 1}")
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=nut_in / 2 / math.cos(math.pi / 6) * IN,
                              radius2=nut_in / 2 / math.cos(math.pi / 6) * IN, depth=0.55 * IN)
        bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, 0.28 * IN))
        top = bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=nut_in * 0.42 * IN, radius2=nut_in * 0.25 * IN, depth=0.18 * IN)
        bmesh.ops.translate(bm, verts=top["verts"], vec=(0, 0, 0.64 * IN))
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(f"Lug_Nut_{i + 1}", me)
        bpy.context.collection.objects.link(ob)
        me.materials.append(mat or T.chrome)
        parts.append(_orient(ob, cyl(a_face, pcd_r, th), (0, -1, 0)))
    return parts


def _spoke(name, r0, a0, r1, a1, th, w, t, mat, twist=0.0):
    """Tapered spoke from the hub (r0, a0) out to the barrel lip (r1, a1) at angle th (rounded box)."""
    p0, p1 = cyl(a0, r0, th), cyl(a1, r1, th + twist)
    mid = tuple((p0[i] + p1[i]) / 2 for i in range(3))
    L = math.dist(p0, p1)
    ob = add_beveled_box(name, (w * IN, t * IN, L), (0, 0, 0), mat, min(w, t) * 0.25 * IN, 3)
    return _orient(ob, mid, tuple(p1[i] - p0[i] for i in range(3)))


def rim(T: TireKit, rim_id: str, valve_kind: str = "tr413") -> dict:
    spec = STD["rims"][rim_id]
    st = STD["rim_styles"][spec["style"]]
    F = STD["fitment"]
    mat = T.finish(st["finish"])
    rr, W = spec["dia"] / 2, spec["width"]
    off = spec["offset_mm"] / 25.4
    fl, drop, wall = F["flange_h_in"], F["bead_seat_drop_in"], F["barrel_wall_in"]
    # barrel: flange - bead seat - drop centre - bead seat - flange, as a closed wall `wall` thick
    outer = [(rr + fl, -W / 2 - 0.25), (rr + 0.15, -W / 2 - 0.1), (rr, -W / 2 + 0.2), (rr, -W / 2 + 1.0),
             (rr - drop, -W / 2 + 1.6), (rr - drop, W / 2 - 2.2), (rr, W / 2 - 1.6), (rr, W / 2 - 0.2),
             (rr + 0.15, W / 2 + 0.1), (rr + fl, W / 2 + 0.25)]
    inner = [(r - wall, a) for r, a in reversed(outer)]
    parts = [revolve("Rim_Barrel", outer + [(rr + fl - 0.05, W / 2 + 0.25 + wall)] + inner + [(rr + fl - 0.05, -W / 2 - 0.25 - wall)],
                     mat, segs=128, closed=True, fillet_in=0.12)]
    n, pcd = bolts(spec["bolts"])
    bore = max(2.1, pcd / 2 - 0.9)
    hub_r = pcd / 2 + 0.95
    lip_a = W / 2 - 0.4                                   # spokes meet the barrel just inside the outboard flange
    face_a = off
    hub = [(bore, face_a + 0.5), (bore, face_a - 0.2), (hub_r, face_a - 0.2), (hub_r + 0.3, face_a + 0.35), (hub_r, face_a + 0.6)]
    parts.append(revolve("Rim_Hub", hub, mat, segs=64, closed=True, fillet_in=0.1))
    style = spec["style"]
    r_in = rr - drop - wall
    if style in ("steel_vent", "steel_hubcap", "trailer_modular"):
        # stamped disc: inner plate + outer ring joined by bridges; the gaps are the vent windows
        ring = [(r_in, lip_a - 0.2), (r_in - 1.2, lip_a - 0.9), (r_in - 1.2, lip_a - 1.2), (r_in, lip_a - 0.6)]
        parts.append(revolve("Rim_Face_OuterRing", ring, mat, segs=96, closed=True, fillet_in=0.08))
        plate = [(hub_r, face_a + 0.6), (hub_r + 1.6, face_a + 0.25), (hub_r + 1.6, face_a - 0.05), (hub_r, face_a + 0.3)]
        parts.append(revolve("Rim_Face_Plate", plate, mat, segs=96, closed=True, fillet_in=0.08))
        k = st.get("windows", 8) or 8
        for i in range(k):
            th = (i + 0.5) * 2 * math.pi / k
            parts.append(_spoke(f"Rim_Spoke_{i + 1}", hub_r + 1.3, face_a + 0.2, r_in - 1.0, lip_a - 0.9, th,
                                2 * math.pi * (hub_r + 2.5) / k * 0.55, 0.22, mat))
        if st.get("cover"):
            cov = [(0, lip_a + 0.95), (hub_r + 1.0, lip_a + 0.75), (r_in - 0.4, lip_a + 0.25), (r_in + 0.45, lip_a - 0.05),
                   (r_in + 0.4, lip_a - 0.2), (r_in - 0.5, lip_a + 0.08), (hub_r + 1.0, lip_a + 0.6), (0, lip_a + 0.8)]
            parts.append(revolve("Rim_Hubcap", cov, mat, segs=96, closed=True, fillet_in=0.15))
            for i in range(10):                              # raised ribs pressed into the cover
                th = i * 2 * math.pi / 10
                parts.append(_spoke(f"Rim_HubcapRib_{i + 1}", hub_r + 1.4, lip_a + 0.74, r_in - 1.0, lip_a + 0.36, th, 0.35, 0.14, mat))
    elif style == "wire_vintage":
        fl_in = [(hub_r + 0.2, face_a - 1.4), (hub_r + 0.2, face_a - 1.0), (bore, face_a - 1.0), (bore, face_a - 1.4)]
        parts.append(revolve("Rim_WireFlange", fl_in, mat, segs=64, closed=True, fillet_in=0.05))
        k = st["wire_spokes"]
        for i in range(k):
            th = i * 2 * math.pi / k
            a_h = face_a - 1.2 if i % 2 else face_a + 0.3
            lean = 0.22 if i % 4 < 2 else -0.22
            p0, p1 = cyl(a_h, hub_r, th), cyl(0.2 if i % 2 else lip_a - 1.0, r_in - 0.05, th + lean)
            parts.append(sweep(f"Rim_WireSpoke_{i + 1}", [p0, p1], 0.06 * IN, mat, segs=6))
        spin = [(0, lip_a - 0.6), (1.9, lip_a - 0.6), (1.6, lip_a + 0.2), (1.2, lip_a + 0.9), (0, lip_a + 1.0)]
        parts.append(revolve("Rim_Spinner", spin, T.chrome, segs=48, fillet_in=0.1))
        for i in range(3):
            parts.append(_spoke(f"Rim_SpinnerEar_{i + 1}", 1.4, lip_a + 0.3, 3.2, lip_a + 0.3, math.pi / 2 + i * 2 * math.pi / 3,
                                0.6, 0.35, T.chrome))
    else:
        k = st["spokes"]
        sw = st["spoke_w"] * rr
        twist = math.radians(st.get("twist_deg", 0))
        for i in range(k):
            th = math.pi / 2 + i * 2 * math.pi / k
            if st.get("paired"):
                th += (0.09 if i % 2 else -0.09) - (i % 2) * 2 * math.pi / k * 0
                th = math.pi / 2 + (i // 2) * 4 * math.pi / k + (0.09 if i % 2 else -0.09)
            parts.append(_spoke(f"Rim_Spoke_{i + 1}", hub_r - 0.2, face_a + 0.1, r_in - 0.1, lip_a - 0.5, th, sw, 0.55, mat, twist))
            if st.get("cross"):
                parts.append(_spoke(f"Rim_SpokeX_{i + 1}", hub_r - 0.2, face_a + 0.1, r_in - 0.1, lip_a - 0.5,
                                    th + math.pi / k, sw, 0.45, mat, -0.35))
        if st.get("beadlock_bolts"):
            ringp = [(rr + fl + 0.1, -W / 2 - 0.3), (rr - 0.6, -W / 2 - 0.3), (rr - 0.6, -W / 2 - 0.85), (rr + fl + 0.1, -W / 2 - 0.85)]
            # outboard side is +a; mirror the ring to the outboard flange
            ringp = [(r, -a) for r, a in ringp]
            parts.append(revolve("Rim_Beadlock_Ring", ringp, mat, segs=128, closed=True, fillet_in=0.08))
            bb = []
            for i in range(st["beadlock_bolts"]):
                th = i * 2 * math.pi / st["beadlock_bolts"]
                rm = rr + fl / 2 - 0.25
                bb.append((W / 2 + 0.85, W / 2 + 1.1, rm - 0.15, rm + 0.15, th - 0.15 / rm, th + 0.15 / rm))
            parts.append(flat_boxes("Rim_Beadlock_Bolts", bb, T.chrome))
    cap_r = bore + 0.25
    cap = [(0, face_a + 0.4), (cap_r, face_a + 0.4), (cap_r, face_a + 0.9), (cap_r * 0.8, face_a + 1.25), (0, face_a + 1.35)]
    if style not in ("steel_hubcap", "wire_vintage"):
        parts.append(revolve("Rim_CenterCap", cap, T.chrome if st["finish"] != "chrome" else T.steel, segs=48, fillet_in=0.12))
    parts += lug_nuts(T, n, pcd / 2, face_a + 0.55)
    parts += valve(T, valve_kind, rr - 0.1, W / 2 - 1.2)
    info = {"rim": rim_id, "diameter_in": spec["dia"], "width_in": W, "bolt_pattern": spec["bolts"], "lugs": n,
            "pcd_in": round(pcd, 3), "offset_mm": spec["offset_mm"], "style": style, "style_label": st["label"],
            "finish": st["finish"], "barrel_depth_in": round(W / 2 + fl - face_a, 2), "valve": valve_kind,
            "center_bore_in": round(2 * bore, 2)}
    return {"parts": parts, "info": info, "ro": rr + fl}


def wheel(T: TireKit, wheel_id: str) -> dict:
    w = STD["wheels"][wheel_id]
    bad = fitment(w["rim"], w["tire"])
    if bad:
        raise ValueError(f"{wheel_id}: " + "; ".join(bad))
    r = rim(T, w["rim"], STD["tires"][w["tire"]]["valve"])
    t = tire(T, w["tire"], STD["rims"][w["rim"]]["width"])
    info = {"wheel": wheel_id, **{f"tire_{k}": v for k, v in t["info"].items()}, **{f"rim_{k}": v for k, v in r["info"].items()},
            "fitment": "ok"}
    return {"parts": r["parts"] + t["parts"], "info": info, "ro": t["ro"]}
