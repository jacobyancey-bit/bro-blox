"""
Hearth & Beam - shared TRUCK BODY kit (K1). Every truck / tractor front end, door, step, fuel filler, storage
compartment, reflector and lamp package comes from here, driven by assets/standards/transport_standards.json
(cab_styles, access, lamp_packages, tread_families, onboard_kit, per-vehicle storage / fuel). Generic archetypes
only (L2): the four cab styles are original shapes for "aero", "regional", "vocational" and "medium" trucks, not
copies of any maker's design.

Frame: inches in, feet out; X right, Y toward the REAR (front bumper at y = 0), Z up. `k` is the factory kit (it owns
the materials and k.add / k.mark).

Primitives
  skin(name, rings, mat)            loft closed rings (same point count) into a capped, smooth body
  se_ring(y, cx, cz, hw, hh, p)     superellipse cross-section in the XZ plane at y
  slab(name, outer, holes, t, ...)  plate with holes and eased edges (doors, grille surrounds, gussets)
  sweep_section(name, path, sec)    sweep a 2D section along a path in the YZ plane (fenders, bumpers)
Builders
  front_end, cab_body, doors, steps, fuel_tank, compartments, reflectors, conspicuity_tractor, lamp_package
"""

from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Vector, geometry

import tires
from inch_kit import IN, bx, lz, lx, ly, tube, disc, merge, cyl_prof

SHARP_DEG = 40.0


# --------------------------------------------------------------------------- primitives
def _finish(name, bm, mat, mats=None):
    """Normals out, smooth shading, and edges that genuinely fold more than 40 deg marked sharp (honest corners,
    so the curvature gate only judges curved surfaces)."""
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for f in bm.faces:
        f.smooth = True
    lim = math.radians(SHARP_DEG)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > lim:
            e.smooth = False
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in (mats or [mat]):
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def skin(name, rings, mat, caps=True):
    bm = bmesh.new()
    vs = [[bm.verts.new(Vector(p) * IN) for p in r] for r in rings]
    n = len(rings[0])
    for a, b in zip(vs, vs[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if caps:
        for ring in (vs[0], vs[-1]):
            c = bm.verts.new(sum((v.co for v in ring), Vector()) / n)
            for i in range(n):
                bm.faces.new((ring[i], ring[(i + 1) % n], c))
    return _finish(name, bm, mat)


def se_ring(y, cx, cz, hw, hh, p=4.0, n=40):
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        c, s = math.cos(t), math.sin(t)
        pts.append((cx + hw * math.copysign(abs(c) ** (2 / p), c), y, cz + hh * math.copysign(abs(s) ** (2 / p), s)))
    return pts


def _area(poly):
    return 0.5 * sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(poly, poly[1:] + poly[:1]))


def offset(poly, d):
    """Move every edge of a closed 2D polygon d inches toward its interior (negative d grows it)."""
    sgn = 1.0 if _area(poly) > 0 else -1.0
    n, out = len(poly), []
    for i in range(n):
        p0, p1, p2 = Vector(poly[i - 1]), Vector(poly[i]), Vector(poly[(i + 1) % n])
        e1, e2 = (p1 - p0), (p2 - p1)
        if e1.length < 1e-9 or e2.length < 1e-9:
            out.append(tuple(p1))
            continue
        e1.normalize()
        e2.normalize()
        n1 = Vector((-e1.y, e1.x)) * sgn
        n2 = Vector((-e2.y, e2.x)) * sgn
        m = n1 + n2
        m = n1 if m.length < 1e-6 else m.normalized()
        out.append(tuple(p1 + m * (d / max(0.35, m.dot(n1)))))
    return out


def rounded(poly, r):
    return tires.fillet(poly, r, closed=True, min_turn=20.0, steps=4)


def arc(cy, cz, r, a0, a1, n=10):
    return [(cy + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cz + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def slab(name, outer, holes, thick, mat, plane="YZ", at=0.0, side=1, ease=0.35):
    """Plate with holes and quarter-round eased edges (3 steps of 30 deg). outer / holes are 2D (u, v) loops;
    plane YZ: u -> y, v -> z, depth along x from `at` toward side; XZ: u -> x, v -> z, depth along y; XY: depth z."""
    e = min(ease, thick * 0.45)
    contours = [(outer, 1.0)] + [(h, -1.0) for h in holes]

    def P(u, v, w):
        d = at + side * w
        return Vector({"YZ": (d, u, v), "XZ": (u, d, v), "XY": (u, v, d)}[plane]) * IN

    bm = bmesh.new()
    rings = []                                       # per contour: list of loops (front -> back)
    for poly, sg in contours:
        loops = []
        for th in (0, 30, 60, 90):
            r = math.radians(th)
            loops.append((offset(poly, sg * e * (1 - math.sin(r))), e * (1 - math.cos(r))))
        for th in (90, 60, 30, 0):
            r = math.radians(th)
            loops.append((offset(poly, sg * e * (1 - math.sin(r))), thick - e * (1 - math.cos(r))))
        vl = [[bm.verts.new(P(u, v, w)) for u, v in lp] for lp, w in loops]
        n = len(poly)
        for a, b in zip(vl, vl[1:]):
            for i in range(n):
                j = (i + 1) % n
                try:
                    bm.faces.new((a[i], a[j], b[j], b[i]))
                except ValueError:
                    pass
        rings.append((loops, vl))
    for face_i in (0, -1):                           # front + back caps (triangulated with holes)
        loops2d = [lp[face_i][0] for lp, _ in rings]
        verts = [vl[face_i] for _, vl in rings]
        flat = [v for vv in verts for v in vv]
        for tri in geometry.tessellate_polygon([[(u, v, 0.0) for u, v in lp] for lp in loops2d]):
            try:
                bm.faces.new([flat[i] for i in tri])
            except ValueError:
                pass
    return _finish(name, bm, mat)


def sweep_section(name, path_yz, x0, section, mat, caps=True):
    """Sweep a closed 2D section (sx across X, sn along the in-plane normal) along a (y, z) path."""
    rings = []
    for i, (y, z) in enumerate(path_yz):
        a = path_yz[max(0, i - 1)]
        b = path_yz[min(len(path_yz) - 1, i + 1)]
        ty, tz = b[0] - a[0], b[1] - a[1]
        L = math.hypot(ty, tz) or 1.0
        ny, nz = -tz / L, ty / L                     # left normal of the path in the YZ plane
        rings.append([(x0 + sx, y + sn * ny, z + sn * nz) for sx, sn in section])
    return skin(name, rings, mat, caps)


def rrect(w, h, r, cx=0.0, cy=0.0):
    return rounded([(cx - w / 2, cy - h / 2), (cx + w / 2, cy - h / 2), (cx + w / 2, cy + h / 2), (cx - w / 2, cy + h / 2)], r)


# --------------------------------------------------------------------------- geometry of a cab style
class CabGeo:
    def __init__(self, st, s, T):
        self.st, self.s = st, s
        self.W = st["cab_w_in"]
        self.zf = st["frame_top_in"]
        self.roof = st["roof_in"]
        self.floor = st["cab_floor_in"]
        self.y_bumper = 0.0
        self.y_hood0 = st["grille_setback_in"]
        self.y_cab0 = 6 + st["hood_len_in"]
        self.y_cab1 = self.y_cab0 + st["cab_len_in"]
        self.rake = math.radians(st["rake_deg"])
        self.cowl = st["cowl_top_in"]
        a0 = s["axles"][0]
        t = T["tires"][a0["tire"]]
        self.steer_y = a0["x_ft"] * 12
        self.steer_R = t["od_in"] / 2
        self.steer_w = t["w_in"]
        self.track_c = (s["width_in"] - t["w_in"] - 8.0) / 2          # steer wheel centre from the vehicle centre
        self.tire_in = self.track_c - t["w_in"] / 2                    # inner sidewall x
        self.tire_out = self.track_c + t["w_in"] / 2
        self.cab_hw = self.W / 2
        self.cab_cz = (self.zf - 2 + self.roof) / 2
        self.cab_hh = (self.roof - self.zf + 2) / 2

    def a_pillar_y(self, z):
        """y of the windshield / A-pillar line at height z (raked back from the cowl)."""
        return self.y_cab0 + max(0.0, z - (self.cowl + 2)) * math.tan(self.rake)


# --------------------------------------------------------------------------- front end
def front_end(k, s, st, T, housing=None):
    g = CabGeo(st, s, T)
    hood(k, g)
    fenders(k, g)
    grille(k, g)
    if housing:
        headlamp_housings(k, g, housing)
        for sx in (-1, 1):
            hood_side_markers(k, g, sx)
    else:
        headlamps(k, g)
    bumper(k, g, s)
    if st.get("hood_latches"):
        for sx in (-1, 1):
            hx = sx * (st["cowl_hw_in"] + 0.2)
            k.add(merge(f"Hood_Latch_{'L' if sx < 0 else 'R'}",
                        [bx("Hl_base", (1.2, 3, 2), (hx, g.y_cab0 - 10, st["cowl_top_in"] - 12), k.black, 0.4),
                         tube("Hl_strap", [(hx + sx * 0.6, g.y_cab0 - 10, st["cowl_top_in"] - 11), (hx + sx * 0.8, g.y_cab0 - 10, st["cowl_top_in"] - 4)], 0.45, k.black),
                         bx("Hl_t", (1.0, 4, 1.0), (hx + sx * 0.8, g.y_cab0 - 10, st["cowl_top_in"] - 3.5), k.black, 0.3)]))
    return g


def hood_section(g, t):
    """Hood cross-section at fraction t (0 = nose, 1 = cowl): (y, zc, hw, hh, p). Shared by the hood skin and by every
    lamp / housing placed on the hood so they sit ON the real surface (never buried in it, never floating off it)."""
    st = g.st
    y0, y1 = g.y_hood0, g.y_cab0 + 1
    prof = st["profile"]
    if prof == "flat":
        f = 1.0 if t > 0.12 else 0.92 + 0.08 * math.sin(t / 0.12 * math.pi / 2)
        top = st["nose_top_in"] + (st["cowl_top_in"] - st["nose_top_in"]) * t
        hw = (st["nose_hw_in"] + (st["cowl_hw_in"] - st["nose_hw_in"]) * t) * f
        top -= (1 - f) * 18
    else:
        e = math.sin(t * math.pi / 2) if prof == "slope" else t ** 0.7
        nose = 0.9 + 0.1 * math.sin(min(1.0, t / 0.08) * math.pi / 2)
        top = (st["nose_top_in"] + (st["cowl_top_in"] - st["nose_top_in"]) * e) * (0.985 + 0.015 * nose)
        hw = (st["nose_hw_in"] + (st["cowl_hw_in"] - st["nose_hw_in"]) * e) * nose
    hw = min(hw, g.tire_in - 1.0)
    zb = g.zf - 6
    return y0 + (y1 - y0) * t, (top + zb) / 2, hw, (top - zb) / 2, st["hood_p"]


def _se_x(hw, hh, p, dz):
    """Half width of a superellipse section at height dz from its centre (0 outside)."""
    q = abs(dz) / hh
    return 0.0 if q >= 1 else hw * (1 - q ** p) ** (1 / p)


def hood_surface_x(g, y, z):
    """Outer x of the hood skin at (y, z)."""
    t = min(1.0, max(0.0, (y - g.y_hood0) / (g.y_cab0 + 1 - g.y_hood0)))
    _, zc, hw, hh, p = hood_section(g, t)
    return _se_x(hw, hh, p, z - zc)


def hood_surface_y(g, x, z, n=280):
    """Front-most y of the hood skin at (x, z), or None when (x, z) is outside the hood silhouette."""
    for i in range(n + 1):
        t = i / n
        y, zc, hw, hh, p = hood_section(g, t)
        if abs(x) <= _se_x(hw, hh, p, z - zc):
            return y
    return None


def hood(k, g):
    st = g.st
    rings = []
    n = 14
    for i in range(n + 1):
        y, zc, hw, hh, p = hood_section(g, i / n)
        rings.append(se_ring(y, 0.0, zc, hw, hh, p, 44))
    k.add(skin("Hood_Body", rings, k.paint))
    k.add(bx("Hood_Cowl_Seal", (st["cowl_hw_in"] * 2 - 4, 1.2, 1.0), (0, g.y_cab0 + 0.4, st["cowl_top_in"] + 0.6), k.black, 0.3))
    k.add(merge("Hood_Hinge_Pivots", [lx(f"Hp{sx}", cyl_prof(1.4, 3), k.frame, (sx * 12 - 1.5, g.y_hood0 + 4, g.zf - 2), segs=20) for sx in (-1, 1)]))


def fenders(k, g):
    st = g.st
    yc, R = g.steer_y, g.steer_R
    rr = R + 3.0
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        if st["fender"] == "flare":
            # wide flare that rises into the hood shoulder, plus a skirt behind the wheel back to the cab
            x_in, x_out = st["cowl_hw_in"] - 3, g.tire_out + 1.5
            w = x_out - x_in
            sec = [(-w / 2, 6.0), (w / 2, 0.5), (w / 2 + 0.6, -2.5), (w / 2 - 0.4, -2.5), (w / 2 - 0.6, -0.4), (-w / 2 + 0.6, 4.6)]
            sec = [(sx * a, b) for a, b in sec]          # o (outward) -> x
            path = arc(yc, R, rr, 168, 12, 20)
            k.add(sweep_section(f"Fender_Front_{sd}", path, sx * (x_in + w / 2), sec, k.paint))
            ya = yc + rr * math.cos(math.radians(12))
            skirt = [(ya, R + rr * math.sin(math.radians(12)) - 1)] + [(yy, zz) for yy, zz in arc(yc, R, rr - 1, 12, 60, 6)] \
                + [(g.y_cab0 + 2, st["cowl_top_in"] - 8), (g.y_cab0 + 2, g.zf - 12), (ya + 2, g.zf - 12)]
            if g.y_cab0 - (yc + rr) > 4 and abs(_area(skirt)) > 4:
                k.add(slab(f"Fender_Skirt_{sd}", skirt, [], 1.6, k.paint, "YZ", sx * (x_out - 3.5), 1, 0.5))
            k.add(merge(f"Fender_Liner_{sd}", [sweep_section("Fl", arc(yc, R, rr - 0.8, 160, 20, 14), sx * g.track_c,
                                                                 [(-g.steer_w / 2 - 1, 0), (g.steer_w / 2 + 1, 0), (g.steer_w / 2 + 1, 0.6), (-g.steer_w / 2 - 1, 0.6)], k.black)]))
        else:
            # rolled steel fender: flat run forward to the bumper, arch over the wheel, drop to the step
            x_c, w = sx * g.track_c, g.steer_w + 6
            top = 2 * R + 4
            path = [(g.y_hood0 + 2, top - 6), (yc - rr - 2, top - 2)] + arc(yc, R, rr + 1, 150, 30, 14)[1:-1] + [(yc + rr + 2, top - 4), (g.y_cab0 + 1, top - 10)]
            sec = [(-w / 2, 0), (w / 2, 0), (w / 2 + 0.4, -2.6), (w / 2 - 0.2, -2.8), (w / 2 - 0.4, -0.5), (-w / 2 + 0.4, -0.5), (-w / 2 + 0.2, -2.8), (-w / 2 - 0.4, -2.6)]
            k.add(sweep_section(f"Fender_Front_{sd}", path, x_c, sec, k.paint))
            k.add(merge(f"Fender_Brace_{sd}", [tube("Fb1", [(sx * (st["cowl_hw_in"] - 1), g.y_hood0 + 10, g.zf - 2), (x_c, g.y_hood0 + 6, top - 7)], 0.7, k.frame),
                                               tube("Fb2", [(sx * (st["cowl_hw_in"] - 1), g.y_cab0 - 2, g.zf), (x_c, g.y_cab0, top - 10)], 0.7, k.frame)]))


def grille(k, g):
    st, gr = g.st, g.st["grille"]
    w, h = gr["w_in"], gr["h_in"]
    zb = g.zf - 4
    zc = zb + h / 2
    y = g.y_hood0 - 0.8
    finish = {"chrome": k.chrome, "paint": k.paint, "black": k.black}[gr["finish"]]
    shp = gr["shape"]
    if shp == "tall_trapezoid":
        outer = rounded([(-w / 2 + 3, zb), (w / 2 - 3, zb), (w / 2, zb + h), (-w / 2, zb + h)], 4)
    elif shp == "bezel":
        outer = rounded([(-w / 2, zb + 3), (-w / 2 + 6, zb), (w / 2 - 6, zb), (w / 2, zb + 3), (w / 2 - 2, zb + h), (-w / 2 + 2, zb + h)], 3)
    elif shp == "tall_rect":
        outer = rrect(w, h, 5, 0, zc)
    else:
        outer = rrect(w, h, 2, 0, zc)
    hole = offset(outer, 2.6)
    k.add(slab("Grille_Surround", outer, [hole], 2.2, finish, "XZ", y, -1, 0.5))
    bars = []
    lo = min(v for _, v in hole) + 1
    hi = max(v for _, v in hole) - 1
    hw = (max(u for u, _ in hole) - min(u for u, _ in hole)) / 2 - 1
    kind = gr["bars"]
    if kind in ("horizontal_chrome", "bezel_slats"):
        nb = 5 if kind == "horizontal_chrome" else 4
        for i in range(nb):
            z = lo + (hi - lo) * (i + 0.5) / nb
            ww = 2 * hw * (0.9 if shp == "tall_trapezoid" and z < zc else 1.0)
            bars.append(bx(f"Gb{i}", (ww, 1.6, 2.4 if kind == "horizontal_chrome" else 1.6), (0, y + 0.6, z), k.chrome if kind == "horizontal_chrome" else k.black, 0.6))
        mesh_mat = k.black
    elif kind == "vertical_chrome":
        nb = 13
        for i in range(nb):
            bars.append(bx(f"Gv{i}", (1.2, 1.4, hi - lo), (-hw + 2 * hw * (i + 0.5) / nb, y + 0.6, (lo + hi) / 2), k.chrome, 0.4))
        mesh_mat = k.black
    else:                                            # punched mesh + painted crossbar with the badge
        for i in range(9):
            bars.append(bx(f"Gm{i}", (2 * hw, 0.8, 0.8), (0, y + 1.2, lo + (hi - lo) * (i + 0.5) / 9), k.black, 0.3))
        for i in range(11):
            bars.append(bx(f"Gn{i}", (0.8, 0.8, hi - lo), (-hw + 2 * hw * (i + 0.5) / 11, y + 1.4, (lo + hi) / 2), k.black, 0.3))
        bars.append(bx("Gx", (2 * hw + 2, 2.2, 4), (0, y + 0.2, zc), k.paint, 0.8))
        mesh_mat = k.black
    k.add(merge("Grille_Bars", bars))
    k.add(slab("Grille_Backing_Mesh", hole, [], 0.6, mesh_mat, "XZ", y + 3.5, 1, 0.2))
    k.add(bx("Badge_HB_ROADWORKS", (10, 0.6, 2.4), (0, y - 0.6, min(hi + 1.4, zb + h - 1.2)), k.chrome, 0.2))


def headlamps(k, g):
    st = g.st
    kind = st["headlamp"]
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        hwn = min(st["nose_hw_in"], g.tire_in - 1)
        if kind == "swept_composite":                # long housing swept back along the hood corner
            x0, y0, z0 = sx * (hwn - 7.5), g.y_hood0 + 2.5, g.zf + 6
            rings = []
            for i in range(6):
                t = i / 5
                rings.append([(x0 + sx * t * 2.0 + a * (1 - 0.3 * t), y0 + t * 16 + 0, z0 + b * (1 - 0.35 * t)) for a, b in
                              [(sx * c, d) for c, d in rrect(14, 7, 2.5)]])
            k.add(skin(f"Lamp_Head_{sd}_Housing", rings, k.black))
            k.add(disc(f"Lamp_Head_{sd}", (x0 - sx * 3, y0 + 0.4, z0 + 1), 2.2, 1.2, k.lamp))           # seated in the housing
            k.add(disc(f"Lamp_Head_{sd}_HighBeam", (x0 + sx * 2.5, y0 + 0.9, z0 + 0.5), 2.0, 1.2, k.lamp))
            k.add(bx(f"Lamp_Turn_Front_{sd}", (1.2, 12, 1.4), (x0 + sx * 6.6, y0 + 9, z0 - 2.2), k.amber, 0.4))
            k.add(bx(f"Lamp_DRL_{sd}", (10, 1.0, 0.8), (x0, y0 - 0.3, z0 - 2.6), k.lamp, 0.3))
        elif kind == "quad_round":                   # two round lamps in a bezel pod on each side of the grille
            x0, y0, z0 = sx * (st["grille"]["w_in"] / 2 + 6), g.y_hood0 + 1, g.zf + 8
            k.add(bx(f"Lamp_Head_{sd}_Bezel", (16, 2.4, 8.5), (x0, y0, z0), k.chrome, 1.6))
            k.add(disc(f"Lamp_Head_{sd}", (x0 - sx * 3.8, y0 - 0.4, z0), 2.9, 1.3, k.lamp))
            k.add(disc(f"Lamp_Head_{sd}_HighBeam", (x0 + sx * 3.8, y0 - 0.4, z0), 2.9, 1.3, k.lamp))
            lamp(k, f"Lamp_Turn_Front_{sd}", (sx * (g.track_c + 3), g.steer_y - g.steer_R - 3, 2 * g.steer_R + 6), "-Y", 1.8, k.amber, k.paint, 1.2)
        elif kind == "composite_wrap":               # rounded composite lamp wrapping the corner beside the bezel grille
            x0, y0, z0 = sx * (st["grille"]["w_in"] / 2 + 4.5), g.y_hood0 + 2, g.zf + 9
            rings = []
            for i in range(5):
                t = i / 4
                rings.append([(x0 + sx * (t * 5) + a * (1 - 0.2 * t), y0 + t * 9, z0 + b * (1 - 0.25 * t)) for a, b in [(sx * c, d) for c, d in rrect(9, 6.5, 2.6)]])
            k.add(skin(f"Lamp_Head_{sd}_Housing", rings, k.black))
            k.add(disc(f"Lamp_Head_{sd}", (x0 - sx * 1.2, y0 + 0.5, z0 + 0.6), 2.2, 1.1, k.lamp))
            k.add(bx(f"Lamp_Turn_Front_{sd}", (3.5, 6, 1.4), (x0 + sx * 4.6, y0 + 5, z0 - 2), k.amber, 0.4))
        else:                                        # rect_stacked: two rectangular sealed beams stacked in a chrome bezel
            x0, y0, z0 = sx * (st["grille"]["w_in"] / 2 + 5), g.y_hood0 + 1, g.zf + 10
            k.add(bx(f"Lamp_Head_{sd}_Bezel", (8.6, 2.0, 12.6), (x0, y0, z0), k.chrome, 1.0))
            for j, zz in enumerate((z0 + 3, z0 - 3)):
                k.add(bx(f"Lamp_Head_{sd}" + ("" if j == 0 else "_HighBeam"), (6.6, 1.0, 4.6), (x0, y0 - 1.3, zz), k.lamp, 0.8))
            lamp(k, f"Lamp_Turn_Front_{sd}", (x0 + sx * 4.6, y0 + 3, z0), "-X" if sx < 0 else "X", 1.7, k.amber, k.chrome, 1.6)
        # FMVSS 108 front side marker lamp + amber side reflex on the hood / fender side
        # side marker + reflex set into the hood side just ahead of the wheel arch (on the body, never in the air)
        hood_side_markers(k, g, sx)


def hood_side_markers(k, g, sx):
    """FMVSS 108 front side marker + amber side reflex ahead of the wheel arch, cast onto whatever body is outermost
    there (hood side, flared fender or skirt) so the lens is neither buried behind a fender nor standing off the paint.
    Hood-corner headlamp housings carry them on their own wall instead (headlamp_housings)."""
    if getattr(g, "hl_marker", False):
        return
    sd = "L" if sx < 0 else "R"
    ym = max(g.y_hood0 + 4, g.steer_y - g.steer_R - 12)
    if getattr(g, "hl_back", None) is not None:
        ym = max(ym, g.hl_back + 3)                  # behind the headlamp housing / fender pod                  # clear of the headlamp housing that wraps the hood side
    body = [o for o in k.parts if o.name in ("Hood_Body", f"Fender_Front_{sd}", f"Fender_Skirt_{sd}")]
    for name, z, size, depth in ((f"Lamp_SideMarker_Front_{sd}", g.zf + 2, (4, 1.6), 1.2), (f"Reflector_Side_Front_{sd}", g.zf + 5.5, (3, 1.3), 1.0)):
        f = "-X" if sx < 0 else "X"
        lamp(k, name, surface_point(body, (sx * 120.0, ym, z), f), f, size, k.amber, k.paint, depth)


def surface_point(objs, start_in, face, proud=0.05, required=True):
    """Where a lamp facing `face` sits on the real mesh: cast from start_in back along -face onto objs and return the
    hit (in) nudged `proud` out, so the housing face lies ON the surface (lens never sunk into it, never off it)."""
    from mathutils import Vector as V
    n = V(_DIR[face])
    o0 = V(start_in) * IN
    best = None
    bpy.context.view_layer.update()
    for o in objs:
        mi = o.matrix_world.inverted()
        lo, ld = mi @ o0, (mi.to_3x3() @ -n).normalized()
        ok, loc, _, _ = o.ray_cast(lo, ld)
        if ok:
            w = o.matrix_world @ loc
            if best is None or (w - o0).length < (best - o0).length:
                best = w
    if best is None:
        if not required:
            return None
        raise ValueError(f"no surface under the lamp at {start_in} facing {face}")
    return tuple(best / IN + n * proud)


# --------------------------------------------------------------------------- per-vehicle headlamp housings
def _hl_outline(shape, w, h):
    """Front outline of a headlamp housing, (u outward, v up), counter-clockwise, star-shaped about its centre."""
    if shape == "rect":
        o = rrect(w, h, min(w, h) * 0.18)
    elif shape in ("oval", "tall_oval"):
        o = rrect(w, h, min(w, h) * 0.46)
    elif shape == "trapezoid":                       # inboard top corner cut along the hood line
        o = rounded([(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2 + h * 0.3, h / 2)], min(w, h) * 0.2)
    elif shape == "teardrop":                        # narrow inboard tip, full height outboard where it wraps the corner
        o = rounded([(-w / 2, -h * 0.18), (-w / 2 + h * 0.25, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2 + h * 0.5, h * 0.34)], min(w, h) * 0.24)
    elif shape == "boomerang":                       # high inboard brow, outboard drop
        o = rounded([(-w / 2, -h * 0.05), (-w / 2 + h * 0.2, -h / 2 + h * 0.3), (w * 0.1, -h / 2), (w / 2, -h / 2), (w / 2, h * 0.2), (w * 0.15, h / 2), (-w / 2, h / 2)], min(w, h) * 0.2)
    else:
        raise ValueError(f"headlamp housing shape {shape!r} unknown")
    return o if _area(o) > 0 else o[::-1]


def _inside2(pt, poly):
    x, y = pt
    c = False
    for (x1, y1), (x2, y2) in zip(poly, poly[1:] + poly[:1]):
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
            c = not c
    return c


def lens_misfit(fit, uc, vc, ln):
    """First point of the lens's own housing ring that falls outside the housing face (None when it fits)."""
    if ln["shape"] == "round":
        R = ln["r_in"] + 0.7
        pts = [(uc + R * math.cos(a * math.pi / 8), vc + R * math.sin(a * math.pi / 8)) for a in range(16)]
    else:
        pts = [(uc + x, vc + y) for x, y in rrect(ln["w_in"] + 1.0, ln["h_in"] + 1.0, min(ln["w_in"], ln["h_in"]) * 0.22 + 0.5)[::2]]
    for q in pts:
        if not _inside2(q, fit):
            return (round(q[0], 2), round(q[1], 2))
    return None


_HL_NAME = {"low": "Lamp_Head_{sd}", "high": "Lamp_Head_{sd}_HighBeam", "drl": "Lamp_DRL_{sd}", "park": "Lamp_Park_{sd}", "turn": "Lamp_Turn_Front_{sd}"}


def headlamp_housings(k, g, spec):
    """One housing made for this vehicle variation (transport_standards.headlamp_housings[<id>]): a shell in the body
    paint (or the bezel finish) set into the hood corner / beside the grille / on the fender, its face ON the body
    surface, a face plate, every lens seated in it (lamp()), and the amber turn lens on the shell's outboard wall."""
    st = g.st
    w, h, wrap, taper = spec["w_in"], spec["h_in"], spec["wrap_in"], spec.get("taper", 0.2)
    fin = {"body": k.paint, "chrome": k.chrome, "black": k.black}
    podm, facem = fin[spec["pod"]], fin[spec["face"]]
    outline = _hl_outline(spec["shape"], w, h)
    fit = offset(outline, 0.45)
    mount = spec["mount"]
    hwn = min(st["nose_hw_in"], g.tire_in - 1)
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        if mount == "beside_grille":
            u0, z0 = st["grille"]["w_in"] / 2 + 1.2 + w / 2, g.zf + spec["z_in"]
        elif mount == "hood_corner":
            u0, z0 = max(hwn - w / 2 + 0.8, st["grille"]["w_in"] / 2 + 1.2 + w / 2), g.zf + spec["z_in"]   # clear of the grille surround
        elif mount == "fender_top":
            if st["fender"] == "flare":
                raise ValueError("fender_top headlamp housing needs rolled steel fenders")
            top = 2 * g.steer_R + 4
            fy0, fz0, fy1, fz1 = g.y_hood0 + 2, top - 6, g.steer_y - g.steer_R - 5, top - 2
            u0 = g.track_c
        else:
            raise ValueError(f"headlamp mount {mount!r} unknown")
        if mount == "fender_top":
            yf = fy0 + 1.5
            fend = [o for o in k.parts if o.name == f"Fender_Front_{sd}"]
            hits = [surface_point(fend, (sx * (u0 + du), yy, 200.0), "Z", 0.0, required=False)
                    for du in (-w / 2, -w / 4, 0.0, w / 4, w / 2) for yy in (fy0 - 4, fy0 - 2, fy0, yf, yf + 2, yf + wrap * 0.3)]
            zfend = max(p[2] for p in hits if p)
            z0 = zfend - 0.4 + h / 2                 # base sits on the fender crown ahead of the lens: nothing in its beam
        else:
            ys = [hood_surface_y(g, sx * (u0 + u), z0 + v) for u, v in outline[::3] + [(0.0, 0.0)]]
            ys = [y for y in ys if y is not None]
            if not ys:
                raise ValueError(f"headlamp housing {sd} is off the hood silhouette")
            yf = min(ys) - 0.5                       # face plate stands 0.5 in proud of the paint, never behind it
        rings, xo = [], []
        for i in range(7):
            tt = i / 6
            y = yf + wrap * tt
            sc = 1 - taper * tt
            shift = 0.0
            if mount == "hood_corner":               # hug the hood side as the shell sweeps back
                need = hood_surface_x(g, y, z0) + 0.6
                shift = max(0.0, need - (u0 + w / 2 * sc))
            xo.append((y, u0 + shift + w / 2 * sc, sc))
            rings.append([(sx * (u0 + shift + u * sc), y, z0 + v * sc) for u, v in outline])
        k.add(skin(f"Headlamp_Housing_{sd}_Shell", rings, podm))
        g.hl_back = max(getattr(g, "hl_back", -1e9), yf + wrap)
        g.hl_x_in = min(getattr(g, "hl_x_in", 1e9), u0 - w / 2)
        face = [(sx * (u0 + u), z0 + v) for u, v in offset(outline, 0.6)]
        k.add(slab(f"Headlamp_Housing_{sd}_Face", face if sx > 0 else face[::-1], [], 0.4, facem, "XZ", yf - 0.3, 1, 0.12))
        for ln in spec["lenses"]:
            uc, vc = ln["u"] * w / 2, ln["v"] * h / 2
            if ln["shape"] == "round":
                size, ext = ln["r_in"], (ln["r_in"] + 0.75, ln["r_in"] + 0.75)
            else:
                size, ext = (ln["w_in"], ln["h_in"]), (ln["w_in"] / 2 + 0.5, ln["h_in"] / 2 + 0.5)
            bad = lens_misfit(fit, uc, vc, ln)
            if bad:
                raise ValueError(f"headlamp housing {spec['shape']}: {ln['fn']} lens leaves the housing face at {bad}")
            mat = k.amber if ln["fn"] in ("turn", "park") else k.lamp
            lamp(k, _HL_NAME[ln["fn"]].format(sd=sd), (sx * (u0 + uc), yf - 0.3, z0 + vc), "-Y", size, mat, facem, 1.2)
        ts = spec.get("turn_side")
        if ts:
            y_m = yf + wrap * ts["t"]
            span = [x for y, x, _ in xo if abs(y - y_m) <= ts["w_in"] / 2 + wrap / 6]
            x_wall = max(span) + 0.1                 # lens face on the outermost wall it spans: never sunk into the shell
            if mount == "hood_corner" and x_wall < hood_surface_x(g, y_m, z0) + 0.2:
                raise ValueError("turn_side lens would be buried in the hood side")
            lamp(k, _HL_NAME["turn"].format(sd=sd), (sx * x_wall, y_m, z0), "X" if sx > 0 else "-X", (ts["w_in"], ts["h_in"]), k.amber, podm, 1.2)
            if mount == "hood_corner":                   # FMVSS 108 front side marker + amber reflex built into the housing wall
                for name, tt, size in ((f"Lamp_SideMarker_Front_{sd}", 0.9, (3.0, 1.4)), (f"Reflector_Side_Front_{sd}", 0.12, (2.4, 1.2))):
                    yy = yf + wrap * tt
                    span = [x for y, x, _ in xo if abs(y - yy) <= size[0] / 2 + wrap / 6]
                    lamp(k, name, (sx * (max(span) + 0.1), yy, z0), "X" if sx > 0 else "-X", size, k.amber, podm, 1.0)
                g.hl_marker = True


def bumper(k, g, s):
    """Front bumper by style, always tied to the frame rail fronts by two brackets."""
    st = g.st
    W = s["width_in"] - 2
    kind = st["bumper"]
    z0 = g.zf - 18
    if kind == "aero_wrap":                          # one-piece wrap: curves back at the ends, valance + tow slots
        path = []
        for i in range(21):
            t = -1 + 2 * i / 20
            x = t * W / 2
            path.append((x, 2.0 + 10 * abs(t) ** 4))
        rings = []
        for i, (x, yy) in enumerate(path):
            sec = rounded([(0, -8), (8, -6), (9, 6), (0, 8.5)], 1.8)
            rings.append([(x, yy + u, z0 + 6 + v) for u, v in sec])
        k.add(skin("Bumper_Front", rings, k.paint))
        k.add(merge("Bumper_Tow_Slots", [bx(f"Ts{sx}", (4, 0.6, 3), (sx * 16, 1.6, z0 + 2), k.black, 0.3) for sx in (-1, 1)]))
        k.add(bx("Bumper_Valance", (W - 30, 3, 4), (0, 4.0, z0 - 4), k.black, 0.8))
        yb = 10
    elif kind == "steel_extended":                   # heavy steel, set forward on frame extensions, tow hooks
        k.add(bx("Bumper_Front", (W - 6, 10, 14), (0, 5, z0 + 6), k.steel, 0.8))
        for sx in (-1, 1):
            e = bx(f"Bumper_Front_End_{'L' if sx < 0 else 'R'}", (8, 9, 13), (sx * (W / 2 - 5), 7.5, z0 + 6), k.steel, 0.8)
            e.rotation_euler = (0, 0, math.radians(sx * 18))
            k.add(e)
        k.add(merge("Bumper_TreadPlate", [bx(f"Tp{i}", (1.8, 8, 0.4), (-W / 2 + 10 + i * 4, 5, z0 + 13.2), k.steel, 0.15) for i in range(int((W - 20) / 4))]))
        for sx in (-1, 1):
            k.add(tube(f"Tow_Hook_{'L' if sx < 0 else 'R'}", [(sx * 20, 0.5, z0 + 2)] + [(sx * 20, 0.5 - 3 * math.sin(t), z0 + 2 + 3 * (1 - math.cos(t))) for t in [j * math.pi / 6 for j in range(1, 7)]], 0.8, k.yellow))
            k.add(bx(f"Frame_Extension_{'L' if sx < 0 else 'R'}", (3.5, g.y_hood0 + 2, 9), (sx * 17, 10 + (g.y_hood0 + 2) / 2 - 1, g.zf - 5), k.frame, 0.25))
        yb = 10
    elif kind == "wrap_painted":                     # medium duty: painted wrap with fog lamp pockets
        rings = []
        for i in range(17):
            t = -1 + 2 * i / 16
            x = t * (W / 2 - 1)
            yy = 3 + 7 * abs(t) ** 3
            sec = rounded([(0, -6), (7, -5), (7.5, 5), (0, 6.5)], 1.6)
            rings.append([(x, yy + u, z0 + 7 + v) for u, v in sec])
        k.add(skin("Bumper_Front", rings, k.paint))
        k.add(merge("Bumper_Lower_Grille", [bx(f"Lg{i}", (24, 0.8, 0.8), (0, 2.6, z0 + 3 + i * 1.6), k.black, 0.3) for i in range(3)]))
        yb = 10
    else:                                            # channel_chrome: deep channel with tapered ends
        k.add(bx("Bumper_Front", (W - 14, 9, 13), (0, 4.5, z0 + 6), k.chrome, 1.4))
        for sx in (-1, 1):
            e = bx(f"Bumper_Front_End_{'L' if sx < 0 else 'R'}", (10, 8, 12), (sx * (W / 2 - 6), 7.0, z0 + 6), k.chrome, 1.4)
            e.rotation_euler = (0, 0, math.radians(sx * 14))
            k.add(e)
        k.add(merge("Bumper_Bolts", [lz(f"Bb{i}", [(0, 0), (0.6, 0), (0.6, 0.3), (0, 0.4)], k.chrome, (x, -0.2, z0 + 6), segs=12) for i, x in enumerate((-30, -24, 24, 30))]))
        yb = 9
    if "fog" in s.get("lights", []):
        for sx in (-1, 1):
            bm = {"aero_wrap": k.paint, "wrap_painted": k.paint, "steel_extended": k.steel}.get(kind, k.chrome)
            at = surface_point([o for o in k.parts if o.name == "Bumper_Front"], (sx * (W / 2 - 14), -30.0, z0 + 4), "-Y")
            lamp(k, f"Lamp_Fog_{'L' if sx < 0 else 'R'}", at, "-Y", 1.9, k.lamp, bm, 1.6)
    for sx in (-1, 1):                               # brackets: bumper back face -> frame rail front (bolted)
        sd = "L" if sx < 0 else "R"
        y_rail = 8.0 if kind != "steel_extended" else 9.0
        k.add(bx(f"Bumper_Bracket_{sd}", (4.5, y_rail + 6 - yb + 4, 8), (sx * 17, (yb - 2 + y_rail + 6) / 2, g.zf - 8), k.frame, 0.4))
        k.add(merge(f"Bumper_Bracket_Bolts_{sd}", [lx(f"Bk{j}", cyl_prof(0.55, 1.2), k.steel, (sx * (17 + 2.25) - (1.2 if sx < 0 else 0), y_rail + 2 + j * 2.5, g.zf - 8), segs=12) for j in range(2)]))


# --------------------------------------------------------------------------- cab body, windshield, doors
def cab_body(k, g, sleeper=None):
    """Cab shell as ONE loft: raked windshield, roof, and - for a sleeper (sleeper = (length_in, roof_in)) - an eased
    roof fairing that rises from the windshield header into the sleeper roof, rounded at every edge and at the back."""
    st = g.st
    W, zf, roof = g.W, g.zf, g.roof
    p = 8.0
    hw = W / 2
    zb = zf - 2
    run = (roof - g.cowl - 2) * math.tan(g.rake)
    secs = [(g.y_cab0 - 0.5, hw - 2, g.cowl + 1), (g.y_cab0 + run * 0.15, hw - 0.8, g.cowl + 2 + (roof - g.cowl - 2) * 0.15)]
    for f in (0.35, 0.6, 0.85, 0.97):
        secs.append((g.y_cab0 + run * f, hw, g.cowl + 2 + (roof - g.cowl - 2) * f - (1 - f) * 0.0))
    if sleeper:
        sl, sroof = sleeper
        ya, yb = g.y_cab0 + run + 2, g.y_cab1 + 10
        for i in range(10):
            u = i / 9
            e = u * u * (3 - 2 * u)                  # smoothstep: no kink at either end of the fairing
            secs.append((ya + (yb - ya) * u, hw, roof - 0.5 + (sroof - roof) * e))
        end = g.y_cab1 + sl
        secs += [(end - 8, hw, sroof - 0.5), (end - 3, hw - 0.8, sroof - 1.6), (end - 0.8, hw - 2.2, sroof - 3.6), (end, hw - 4.0, sroof - 6.0)]
    else:
        secs += [(g.y_cab0 + run + 2, hw, roof - 0.5), (g.y_cab1 - 3, hw, roof - 0.5), (g.y_cab1 - 0.8, hw - 0.8, roof - 1.4), (g.y_cab1, hw - 2.0, roof - 3.0)]
    rings = [se_ring(y, 0.0, (zb + top) / 2, w, (top - zb) / 2, p, 48) for y, w, top in secs]
    k.add(skin("Cab_Shell", rings, k.paint))
    # windshield on the rake: centre on the A-pillar line, depth outward along the slope normal
    zb_g, zt_g = g.cowl + 4, roof - 4
    yb_g, yt_g = g.a_pillar_y(zb_g), g.a_pillar_y(zt_g)
    gl_h = math.hypot(yt_g - yb_g, zt_g - zb_g)
    ym, zm = (yb_g + yt_g) / 2, (zb_g + zt_g) / 2
    gw = W - 12
    panes = ((0.0, gw),) if st["windshield"] == "one_piece" else ((-gw / 4 - 0.6, gw / 2 - 1.2), (gw / 4 + 0.6, gw / 2 - 1.2))
    for i, (cx, ww) in enumerate(panes):
        nm = "Glass_Windshield" if len(panes) == 1 else f"Glass_Windshield_{'L' if i == 0 else 'R'}"
        for part, poly, holes, th, mat in ((nm, rrect(ww, gl_h, 4.0), [], 0.35, k.glass),
                                           (f"{nm}_Gasket", rrect(ww + 1.6, gl_h + 1.6, 4.6), [rrect(ww - 0.6, gl_h - 0.6, 3.8)], 0.5, k.black)):
            ob = slab(part, poly, holes, th, mat, "XZ", 0.0, -1, 0.15)
            ob.location = (cx * IN, ym * IN, zm * IN)
            ob.rotation_euler = (-g.rake, 0, 0)
            k.add(ob)
    if len(panes) == 2:
        dv = bx("Windshield_Divider", (2.0, 1.0, gl_h), (0, 0, 0), k.black, 0.3)
        dv.location = (0, ym * IN, zm * IN)
        dv.rotation_euler = (-g.rake, 0, 0)
        k.add(dv)
    k.add(bx("Wiper_Arm_L", (16, 0.8, 0.8), (-W / 4, g.y_cab0 - 0.4, g.cowl + 3.2), k.black, 0.3))
    k.add(bx("Wiper_Arm_R", (16, 0.8, 0.8), (W / 4 - 4, g.y_cab0 - 0.4, g.cowl + 3.2), k.black, 0.3))
    y_back = g.y_cab1 + (sleeper[0] if sleeper else 0)
    if not sleeper:
        k.add(slab("Rear_Window", rrect(30, 14, 3), [], 0.3, k.glass, "XZ", g.y_cab1 - 0.6, 1, 0.1))
        k.add(slab("Rear_Window_Gasket", rrect(31.6, 15.6, 3.6), [rrect(29.4, 13.4, 2.8)], 0.5, k.black, "XZ", g.y_cab1 - 0.4, 1, 0.15))
        for o in k.parts[-2:]:
            o.location.z += (roof - 24) * IN
    # cab extenders: side panels carrying the cab sides back toward the trailer nose
    for sx in (-1, 1):
        ext = [(y_back - 4, zf + 10), (y_back + 12, zf + 14), (y_back + 12, (sleeper[1] if sleeper else roof) - 10), (y_back - 4, (sleeper[1] if sleeper else roof) - 6)]
        k.add(slab(f"Cab_Extender_{'L' if sx < 0 else 'R'}", ext, [], 0.8, k.paint, "YZ", sx * (hw - 1.2), sx, 0.3))
    # CB antenna on the left mirror arm, air horns on the roof (aero cabs carry theirs under the cab)
    k.add(merge("Antenna_CB", [lz("Ab", cyl_prof(0.6, 2.5), k.chrome, (-(hw + 6), g.y_cab0 + 4, g.cowl + 26), segs=12),
                                lz("As", cyl_prof(0.25, 34, 0.05), k.black, (-(hw + 6), g.y_cab0 + 4, g.cowl + 28.5), segs=8)]))
    if st["headlamp"] != "swept_composite":
        for sx in (-1, 1):
            k.add(lz(f"Air_Horn_{'L' if sx < 0 else 'R'}", [(0.0, 0.0), (0.9, 0.0), (1.1, 8), (2.4, 15), (2.6, 16), (0.0, 16)], k.chrome,
                     (sx * 14, g.a_pillar_y(roof) + 16, roof + 1.2), segs=24))
        for o in k.parts[-2:]:
            o.rotation_euler = (math.radians(90), 0, 0)
            o.location.y += 8 * IN
        k.add(merge("Air_Horn_Mounts", [bx(f"Hm{sx}", (3, 4, 1.6), (sx * 14, g.a_pillar_y(roof) + 12, roof + 0.4), k.chrome, 0.4) for sx in (-1, 1)]))


def _door_outline(g, style):
    """(door polygon, window holes) in (y, z) for the left side; the right side mirrors in x only."""
    st = g.st
    yf = g.y_cab0 + 3
    zb = g.cab_cz - g.cab_hh * 0.82
    zt = g.cab_cz + g.cab_hh * 0.78
    belt = g.cowl + 2
    yr = min(g.y_cab1 - 6, yf + st["cab_len_in"] * 0.78)
    ya = lambda z: g.a_pillar_y(z) + 3.5           # noqa: E731 - door front edge follows the A-pillar
    holes = []
    if style == "aero_sweep":
        outer = [(yf, zb + 6), (yr - 4, zb - 2), (yr, zb - 2), (yr, zt - 2), (yr - 6, zt), (ya(zt), zt), (ya(belt), belt), (yf, belt - 2)]
        win = [(ya(belt) + 3, belt + 2), (yr - 4, belt + 4), (yr - 4, zt - 4), (ya(zt - 3) + 2.5, zt - 3)]
        holes.append(rounded(win, 3.0))
        outer = rounded(outer, 3.0)
    elif style == "utility_vent":
        outer = rounded([(yf, zb), (yr, zb), (yr, zt), (ya(zt), zt), (ya(belt), belt), (yf, belt - 1)], 4.5)
        yv = ya(belt) + 11
        holes.append(rounded([(ya(belt) + 3, belt + 2), (yv - 1.2, belt + 2), (yv - 1.2, zt - 3), (ya(zt - 3) + 2.5, zt - 3)], 1.6))   # vent wing
        holes.append(rounded([(yv + 1.2, belt + 2), (yr - 3.5, belt + 2), (yr - 3.5, zt - 3), (yv + 1.2, zt - 3)], 3.2))
    elif style == "medium_round":
        top = [(ya(zt - 2) + i * (yr - 4 - ya(zt - 2)) / 6, zt - 2 + 2.5 * math.sin(math.pi * i / 6)) for i in range(7)]
        outer = [(yf, zb), (yr, zb), (yr, zt - 3)] + list(reversed(top)) + [(ya(belt), belt), (yf, belt - 1)]
        yc, R = g.steer_y, g.steer_R
        rr = R + 3.5
        if yc + rr > yf:                             # wheel-arch cut in the lower front corner
            zc = R
            pts = []
            for i in range(9):
                a = math.radians(90 - 80 * i / 8)
                yy, zz = yc + rr * math.cos(a), zc + rr * math.sin(a)
                if yy >= yf and zz >= zb:
                    pts.append((yy, zz))
            if pts:
                outer = [(yf, pts[0][1])] + pts + [(max(pts[-1][0], yf + 2), zb)] + outer[1:]
        holes.append(rounded([(ya(belt) + 6, belt + 2), (yr - 4, belt + 2), (yr - 4, zt - 5), (ya(zt - 5) + 3, zt - 5), (ya(belt + 6) + 2.5, belt + 6)], 2.8))
        outer = rounded(outer, 2.5)
    else:                                            # regional_tall
        outer = rounded([(yf, zb), (yr, zb), (yr, zt - 6), (yr - 8, zt), (ya(zt), zt), (ya(belt), belt), (yf, belt - 1)], 3.5)
        holes.append(rounded([(ya(belt) + 3, belt + 1), (yr - 3.5, belt + 1), (yr - 3.5, zt - 8), (yr - 10, zt - 3), (ya(zt - 3) + 2.5, zt - 3)], 3.0))
    return outer, holes, (yf, yr, zb, zt, belt)


def doors(k, g, op):
    """Door shell = ONE piece of metal around the window opening(s); separate glass (rolls down into the door: power or
    manual), run channel, hinges on the front edge, handle, lock, mirrors on the door. Product data: doors / windows."""
    st = g.st
    outer, holes, (yf, yr, zb, zt, belt) = _door_outline(g, st["door"])
    info = {}
    t = 2.2
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        x_in = sx * (g.cab_hw - 0.6)
        k.add(slab(f"Door_{sd}_Shell", outer, holes, t, k.paint, "YZ", x_in, sx, 0.6))
        main = holes[-1]
        glass = offset(main, -0.8)                   # larger than the opening: held in the channel inside the door
        k.add(slab(f"Door_{sd}_Glass", glass, [], 0.25, k.glass, "YZ", x_in + sx * (t * 0.55), sx, 0.1))
        k.add(slab(f"Door_{sd}_Glass_RunChannel", offset(main, -0.5), [offset(main, 0.35)], 0.5, k.black, "YZ", x_in + sx * (t - 0.1), sx, 0.15))
        if len(holes) > 1:
            k.add(slab(f"Door_{sd}_VentGlass", offset(holes[0], -0.6), [], 0.25, k.glass, "YZ", x_in + sx * (t * 0.55), sx, 0.1))
        for j, zz in enumerate((zb + 10, belt - 4)):
            k.add(lz(f"Door_{sd}_Hinge_{j + 1}", cyl_prof(0.9, 5), k.steel, (sx * (g.cab_hw + 1.2), yf + 0.6, zz - 2.5), segs=16))
        hy, hz = yr - 7, belt - 6
        k.add(merge(f"Door_{sd}_Handle", [bx("Hp", (0.6, 8, 3), (x_in + sx * (t + 0.2), hy, hz), k.black, 0.3),
                                          bx("Hl", (1.0, 6, 1.2), (x_in + sx * (t + 0.7), hy, hz), k.chrome, 0.4),
                                          lx("Ky", cyl_prof(0.5, 0.6), k.chrome, (x_in + sx * (t + 0.1) - (0.6 if sx < 0 else 0), hy + 5.5, hz), segs=12)]))
        if op == "manual":
            k.add(merge(f"Door_{sd}_Window_Crank", [lx("Cb", cyl_prof(1.2, 0.8), k.black, (x_in - sx * 0.8 - (0 if sx < 0 else 0.8), yf + 14, belt - 8), segs=16),
                                                    bx("Ca", (0.6, 4.5, 0.8), (x_in - sx * 1.3, yf + 16, belt - 8), k.black, 0.25),
                                                    lx("Ck", cyl_prof(0.6, 1.6), k.black, (x_in - sx * 1.6 - (1.6 if sx < 0 else 0), yf + 18, belt - 8), segs=12)]))
        else:
            k.add(bx(f"Door_{sd}_Window_Switch", (1.2, 5, 2.4), (x_in - sx * 1.0, yf + 18, belt - 4), k.black, 0.4))
        mx, my, mz = sx * (g.cab_hw + 10), yf + 2, belt + 12
        k.add(tube(f"Mirror_Arm_Upper_{sd}", [(x_in + sx * t, yf + 3, belt + 22), (mx, my, mz + 10)], 0.5, k.chrome))
        k.add(tube(f"Mirror_Arm_Lower_{sd}", [(x_in + sx * t, yf + 3, belt - 2), (mx, my, mz - 10)], 0.5, k.chrome))
        k.add(bx(f"Mirror_Head_{sd}", (2.5, 7.5, 16), (mx, my, mz), k.black, 0.8))
        k.add(bx(f"Mirror_Glass_{sd}", (0.4, 6.5, 14.5), (mx, my + 3.9, mz), getattr(k, "mirror", k.glass), 0.15))
        k.add(disc(f"Mirror_Convex_{sd}_Housing", (mx, my + 1.6, mz - 10.2), 3.3, 2.0, k.black, "Y"))
        k.add(disc(f"Mirror_Convex_{sd}", (mx, my + 3.4, mz - 10.2), 2.8, 0.8, getattr(k, "mirror", k.glass), "Y"))
        k.mark(f"Mount_Door_{sd}", (sx * (g.cab_hw + 1.2), yf + 0.6, (zb + belt) / 2))
        k.mark(f"Mount_Door_{sd}_Hinge", (sx * (g.cab_hw + 1.2), yf + 0.6, zb + 10))
        travel = round(max(v for _, v in main) - belt, 1)
        k.mark(f"Mount_Window_{sd}", (x_in + sx * (t * 0.55), (yf + yr) / 2, belt))
        info[sd] = {"hinge": "front", "window_op": op, "glass_travel_in": travel, "shell": "one-piece frame around the glass",
                    "outline": st["door"], "vent_window": len(holes) > 1}
    return info, (yf, yr, zb, zt, belt)


# --------------------------------------------------------------------------- access steps (399.207)
def step_count(floor_in, acc):
    if floor_in <= acc["first_step_max_in"]:
        return 0, 0.0
    n = max(1, math.ceil(floor_in / acc["rise_max_in"]) - 1)
    return n, floor_in / (n + 1)


def tread(name, w, d, at, style, k):
    """One tread: grate (serrated grip-strut: perforated so mud falls through), ribbed aluminium or diamond plate."""
    x, y, z = at
    if style == "grate":
        parts = [bx("Gs0", (w, 1.0, 1.4), (x, y - d / 2 + 0.5, z), k.alu, 0.2), bx("Gs1", (w, 1.0, 1.4), (x, y + d / 2 - 0.5, z), k.alu, 0.2),
                 bx("Ge0", (1.0, d, 1.4), (x - w / 2 + 0.5, y, z), k.alu, 0.2), bx("Ge1", (1.0, d, 1.4), (x + w / 2 - 0.5, y, z), k.alu, 0.2)]
        nl = max(3, int(w / 2.0))
        for i in range(nl):                          # serrated bearing bars
            parts.append(bx(f"Gb{i}", (0.35, d - 1.6, 1.1), (x - w / 2 + 1.2 + (w - 2.4) * i / (nl - 1), y, z + 0.15), k.alu, 0.1))
        for j in range(max(2, int(d / 2.4))):        # cross rods
            parts.append(bx(f"Gc{j}", (w - 1.6, 0.35, 0.5), (x, y - d / 2 + 1.4 + (d - 2.8) * j / max(1, int(d / 2.4) - 1), z + 0.5), k.alu, 0.1))
        return merge(name, parts)
    if style == "ribbed":
        parts = [bx("Rp", (w, d, 1.2), (x, y, z), k.alu, 0.4)]
        parts += [bx(f"Rr{i}", (w - 1.0, 0.45, 0.35), (x, y - d / 2 + 0.9 + (d - 1.8) * i / 5, z + 0.75), k.alu, 0.12) for i in range(6)]
        return merge(name, parts)
    parts = [bx("Dp", (w, d, 0.9), (x, y, z), k.steel, 0.3)]
    for i in range(int(w / 1.6)):
        for j in range(int(d / 1.6)):
            if (i + j) % 2 == 0:
                o = bx(f"Dd{i}_{j}", (1.0, 0.35, 0.2), (x - w / 2 + 0.8 + i * 1.6, y - d / 2 + 0.8 + j * 1.6, z + 0.5), k.steel, 0.08)
                o.rotation_euler = (0, 0, math.radians(45 if (i // 1) % 2 else -45))
                parts.append(o)
    return merge(name, parts)


def cab_steps(k, g, acc, style, y_center, depth=None):
    """Cab entry steps under each door: hanger plates bolted to the frame rail through an outrigger bracket; the lowest
    step no more than 24 in above the ground; one grab handle beside the door."""
    n, rise = step_count(g.floor, acc)
    info = {"floor_in": g.floor, "steps": n, "rise_in": round(rise, 1), "tread": style, "first_step_in": round(rise, 1)}
    if n == 0:
        return info
    w, d = 18.0, max(acc["tread_min_depth_in"] + 1, 7.0)
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        x_out = sx * (g.cab_hw - 1)
        xc = x_out - sx * (d / 2 + 0.5)
        z_top = g.zf - 10.5                          # under the frame rail
        k.add(bx(f"Step_{sd}_Bracket", (abs(x_out) - 17 + 2, 4, 3), (sx * ((abs(x_out) + 17) / 2), y_center, z_top + 1.5), k.frame, 0.4))
        for j, dy in enumerate((-w / 2 - 0.4, w / 2 + 0.4)):
            hp = [(xc - d / 2 - 0.5, z_top + 3), (xc + d / 2 + 0.5, z_top + 3), (xc + d / 2 + 0.5, rise - 2), (xc - d / 2 - 0.5, rise - 2)]
            k.add(slab(f"Step_{sd}_Hanger_{j + 1}", hp, [], 0.5, k.frame, "XZ", y_center + dy - 0.25, 1, 0.15))
        for i in range(n):
            z = rise * (i + 1)
            k.add(tread(f"Step_{sd}_{i + 1}", d, w, (xc, y_center, z), style, k))
        k.add(tube(f"Grab_Handle_{sd}", [(sx * (g.cab_hw + 1.6), g.y_cab0 + 2, g.floor + 4), (sx * (g.cab_hw + 2.4), g.y_cab0 + 2.5, g.floor + 22),
                                         (sx * (g.cab_hw + 1.6), g.y_cab0 + 3, g.floor + 40)], 0.65, k.chrome))
        k.mark(f"Mount_Step_{sd}", (xc, y_center, rise))
    return info


def body_step(k, name, x, y, z_top_mount, floor_in, acc, style, w=16.0, d=8.0, grab=None):
    """Rear / body access step on a hanger from the body or bumper; grab handle when the floor is above 24 in."""
    n, rise = step_count(floor_in, acc)
    n = max(1, n)
    rise = floor_in / (n + 1)
    for j, dx in enumerate((-w / 2 - 0.3, w / 2 + 0.3)):
        k.add(bx(f"{name}_Hanger_{j + 1}", (0.5, d + 1, z_top_mount - rise + 3), (x + dx, y, (z_top_mount + rise - 3) / 2), k.frame, 0.15))
    for i in range(n):
        k.add(tread(f"{name}_{i + 1}", w, d, (x, y, rise * (i + 1)), style, k))
    if grab:
        (gx, gy, gz0, gz1) = grab
        k.add(tube(f"{name}_Grab_Handle", [(gx, gy, gz0), (gx, gy + 1.5, (gz0 + gz1) / 2), (gx, gy, gz1)], 0.65, k.chrome))
    return {"steps": n, "rise_in": round(rise, 1), "tread": style}


# --------------------------------------------------------------------------- fuel
def fuel_tank(k, sd, x_c, y0, length, r, zc, rail_x=17.0, filler=True, kind="diesel"):
    """Cylindrical tank on two straps + saddle brackets bolted to the frame rail, filler neck with vented cap on top."""
    sx = -1 if sd == "L" else 1
    nm = f"Fuel_Tank_{sd}"
    k.add(ly(nm, cyl_prof(r, length, 1.5), k.alu, (x_c, y0, zc), segs=40))
    for j in (0.18, 0.82):
        yy = y0 + length * j
        k.add(ly(f"{nm}_Strap_{int(j * 100)}", [(0, 0), (r + 0.4, 0), (r + 0.4, 2), (0, 2)], k.steel, (x_c, yy, zc), segs=40))
        k.add(bx(f"{nm}_Bracket_{int(j * 100)}", (abs(x_c) - rail_x + 1.5, 3, r + 4), (sx * (rail_x + (abs(x_c) - rail_x) / 2), yy + 1, zc + 2), k.frame, 0.3))
    fy = y0 + length * 0.3
    k.add(lz(f"{nm}_Filler_Neck", cyl_prof(1.9, 2.4, 0.3), k.alu, (x_c + sx * r * 0.35, fy, zc + r * 0.9), segs=24))
    k.add(lz(f"{nm}_Filler_Cap", [(0, 0), (2.3, 0), (2.4, 0.4), (2.4, 1.0), (2.0, 1.4), (0, 1.5)], k.black, (x_c + sx * r * 0.35, fy, zc + r * 0.9 + 2.2), segs=24))
    k.add(bx(f"{nm}_Label_ULSD", (0.4, 6, 1.6), (x_c + sx * (r + 0.1), fy, zc + r * 0.45), k.yellow, 0.15))
    k.mark(f"Port_Fuel_{sd}", (x_c + sx * r * 0.35, fy, zc + r * 0.9 + 3.6))
    return {"side": sd, "type": kind, "length_in": length, "dia_in": 2 * r, "gal": round(math.pi * r * r * length / 231.0, 0)}


def def_tank(k, x, y, z, k_blue):
    k.add(bx("DEF_Tank", (12, 14, 14), (x, y, z), k.white, 2.0))
    k.add(lz("DEF_Filler_Cap_Blue", [(0, 0), (1.6, 0), (1.7, 0.4), (1.6, 1.0), (0, 1.1)], k_blue, (x, y, z + 7), segs=24))
    k.mark("Port_DEF", (x, y, z + 8.2))


# --------------------------------------------------------------------------- storage compartments
def latch(k, name, x, y, z, sx, kind="paddle"):
    """Flush paddle latch (body compartments) or T-handle (toolboxes) with key cylinder."""
    if kind == "paddle":
        parts = [bx("Lh", (0.5, 5.0, 3.2), (x + sx * 0.15, y, z), k.chrome, 0.4), bx("Lp", (0.5, 3.6, 1.6), (x + sx * 0.45, y, z - 0.2), k.black, 0.3),
                 lx("Lk", cyl_prof(0.45, 0.4), k.chrome, (x + sx * 0.4 - (0.4 if sx < 0 else 0), y + 1.6, z + 0.9), segs=12)]
    else:
        parts = [lx("Tb", cyl_prof(0.9, 0.5), k.chrome, (x + sx * 0.1 - (0.5 if sx < 0 else 0), y, z), segs=16), bx("Tt", (0.6, 3.6, 0.8), (x + sx * 0.75, y, z), k.chrome, 0.25)]
    return merge(name, parts)


def compartments(k, comps, side, y0, z0, x_face, outward, door_mat, prefix="Compartment", rear_y=None):
    """Row of usable storage compartments on one side: open-front box (back, top, floor, end walls), shelves, a door that
    swings on a hinge (vertical doors: side hinge; horizontal / drop doors: top or bottom hinge), paddle latch, and a
    Mount_Storage_<id> empty at the floor centre. Returns the storage records written into the product sheet."""
    out, y = [], y0
    sx = outward
    for c in [c for c in comps if c["side"] == side]:
        w, h, d = c["w_in"], c["h_in"], c["d_in"]
        cid = c["id"]
        xb = x_face - sx * d                         # back wall x
        xm = (x_face + xb) / 2
        yc, zc = y + w / 2 + 0.75, z0 + h / 2 + 0.75
        box = [bx("Bk", (0.75, w + 1.5, h + 1.5), (xb - sx * 0.375, yc, zc), door_mat, 0.2),
               bx("Tp", (d, w + 1.5, 0.75), (xm, yc, z0 + h + 1.125), door_mat, 0.2),
               bx("Fl", (d, w + 1.5, 0.75), (xm, yc, z0 + 0.375), k.steel, 0.2),
               bx("E0", (d, 0.75, h + 1.5), (xm, y + 0.375, zc), door_mat, 0.2),
               bx("E1", (d, 0.75, h + 1.5), (xm, y + w + 1.125, zc), door_mat, 0.2)]
        for i in range(c.get("shelves", 0)):
            box.append(bx(f"Sh{i}", (d - 1.5, w, 0.6), (xm + sx * 0.5, yc, z0 + 0.75 + h * (i + 1) / (c["shelves"] + 1)), k.steel, 0.15))
        k.add(merge(f"{prefix}_{cid}_Box", box))
        dw, dh = w + 1.0, h + 1.0
        poly = rrect(dw, dh, 1.2, yc, zc)
        k.add(slab(f"{prefix}_{cid}_Door", poly, [], 0.9, door_mat, "YZ", x_face, sx, 0.3))
        k.add(merge(f"{prefix}_{cid}_Door_Stiffener", [bx("Ds", (0.5, dw - 6, 1.2), (x_face + sx * 1.1, yc, zc + dh * 0.25), door_mat, 0.15),
                                                       bx("Ds2", (0.5, dw - 6, 1.2), (x_face + sx * 1.1, yc, zc - dh * 0.25), door_mat, 0.15)]))
        if c["door"] == "vertical":
            hinge_at = (x_face + sx * 1.0, y + 0.9, zc)
            k.add(lz(f"{prefix}_{cid}_Hinge", cyl_prof(0.45, dh - 2, 0.1), k.chrome, (x_face + sx * 1.0, y + 0.9, zc - dh / 2 + 1), segs=12))
            k.add(latch(k, f"{prefix}_{cid}_Latch", x_face + sx * 0.9, y + w - 2.5, zc, sx))
            axis = "z"
        elif c["door"] in ("horizontal", "side"):
            hinge_at = (x_face + sx * 1.0, yc, z0 + h + 1.2)
            k.add(ly(f"{prefix}_{cid}_Hinge", cyl_prof(0.45, dw - 2, 0.1), k.chrome, (x_face + sx * 1.0, y + 1.5, z0 + h + 1.2), segs=12))
            k.add(latch(k, f"{prefix}_{cid}_Latch", x_face + sx * 0.9, yc, z0 + 3.5, sx))
            axis = "y"
        else:                                        # drop door (underbody toolbox): bottom hinge, T-handle on top
            hinge_at = (x_face + sx * 1.0, yc, z0 + 0.6)
            k.add(ly(f"{prefix}_{cid}_Hinge", cyl_prof(0.45, dw - 2, 0.1), k.chrome, (x_face + sx * 1.0, y + 1.5, z0 + 0.6), segs=12))
            k.add(latch(k, f"{prefix}_{cid}_Latch", x_face + sx * 0.9, yc, z0 + h - 2.5, sx, "t_handle"))
            axis = "y"
        k.mark(f"Mount_Storage_{cid}", (xm, yc, z0 + 0.8))
        k.mark(f"Mount_{prefix}_{cid}_Hinge", hinge_at)
        out.append({"id": cid, "side": side, "interior_in": [w, d, h], "volume_ft3": round(w * d * h / 1728.0, 2), "max_lb": c["max_lb"],
                    "door": c["door"], "hinge_axis": axis, "shelves": c.get("shelves", 0), "mount": f"Mount_Storage_{cid}",
                    "y_in": [round(y, 1), round(y + w + 1.5, 1)]})
        y += w + 1.5
    return out, y


def toolbox(k, comp, x_face, y0, z_top, outward, rail_x=17.0):
    """Underbody toolbox hung from the frame rail on two angle brackets (drop door, T-handle)."""
    sx = outward
    h = comp["h_in"]
    recs, y1 = compartments(k, [comp], comp["side"], y0, z_top - h - 1.5, x_face, sx, k.alu, "Toolbox")
    for j, yy in enumerate((y0 + 3, y1 - 3)):
        k.add(bx(f"Toolbox_{comp['id']}_Bracket_{j + 1}", (abs(x_face) - rail_x + 1.0, 2.5, 2.5), (sx * (rail_x + (abs(x_face) - rail_x) / 2), yy, z_top + 1.2), k.frame, 0.3))
        k.add(bx(f"Toolbox_{comp['id']}_Hanger_{j + 1}", (2.5, 2.5, 6), (x_face - sx * (comp["d_in"] - 2), yy, z_top - 1.5), k.frame, 0.3))
    return recs


# --------------------------------------------------------------------------- lamps, reflectors, tape
_FACE_ROT = {"-Y": (0.0, 0.0, 0.0), "Y": (0.0, 0.0, math.pi), "X": (0.0, 0.0, math.pi / 2), "-X": (0.0, 0.0, -math.pi / 2),
             "Z": (-math.pi / 2, 0.0, 0.0), "-Z": (math.pi / 2, 0.0, 0.0)}


def lamp(k, name, at, face, size, lens_mat, mount_mat=None, depth=1.4, shape=None, bezel=None):
    """A lamp or reflector that is SET INTO the body: housing (outer ring in the material of the surface it sits on, so
    it blends into the paint / bumper / bezel) reaching `depth` back into the surface, lens flush and 0.25 in proud.
    at = lens face centre (in), face = -Y / Y / X / -X / Z, size = radius (round) or (w, h) (rect).
    Returns (lens, housing); both are also added to k."""
    rect = shape == "rect" or isinstance(size, (tuple, list))
    m = mount_mat or k.paint
    if rect:
        w, h = size
        lens = slab(name, rrect(w, h, min(w, h) * 0.22), [], depth * 0.5, lens_mat, "XZ", -0.25, 1, 0.12)
        hous = slab(f"{name}_Housing", rrect(w + 1.0, h + 1.0, min(w, h) * 0.22 + 0.5), [], depth + 0.2, m, "XZ", 0.0, 1, 0.3)
    else:
        r = size
        # tires.revolve: +a points along -Y (the lamp face); lens 0.25 in proud of the housing face
        lens = tires.revolve(name, [(0.0, 0.25), (r * 0.82, 0.25), (r, 0.0), (r, -depth * 0.5), (0.0, -depth * 0.5)], lens_mat, segs=28)
        hous = tires.revolve(f"{name}_Housing", [(0.0, 0.0), (r + 0.55, 0.0), (r + 0.75, -0.25), (r + 0.75, -depth - 0.2), (0.0, -depth - 0.2)], m, segs=28, fillet_in=0.2)
    parts = [lens, hous]
    if bezel is not None:
        bz = slab(f"{name}_Bezel", rrect(size[0] + 2.0, size[1] + 2.0, 1.0) if rect else rrect(2 * size + 2.0, 2 * size + 2.0, size + 1.0),
                  [rrect(size[0] + 0.6, size[1] + 0.6, 0.8) if rect else rrect(2 * size + 0.4, 2 * size + 0.4, size + 0.2)], 0.5, bezel, "XZ", -0.15, 1, 0.15)
        parts.append(bz)
    bpy.context.view_layer.update()
    from mathutils import Euler, Matrix
    M = Matrix.Translation(Vector(at) * IN) @ Euler(_FACE_ROT[face]).to_matrix().to_4x4()
    for o in parts:
        o.matrix_world = M @ o.matrix_world.copy()
        k.add(o)
    getattr(k, "lights", None) is None and setattr(k, "lights", [])
    k.lights.append({"lamp": name, "housing_mat": m.name, "face": face, "at": [float(a) for a in at], "depth": float(depth),
                     "size": [float(a) for a in size] if rect else [float(size), float(size)]})
    return lens, hous



_DIR = {"-Y": (0, -1, 0), "Y": (0, 1, 0), "X": (1, 0, 0), "-X": (-1, 0, 0), "Z": (0, 0, 1), "-Z": (0, 0, -1)}


def _gap(bvh, obj):
    """Smallest distance from obj's vertices to the body surface; a vertex INSIDE the body (behind the surface it is
    nearest to) counts as 0 - a housing set into the paint touches it even though its buried corners are far from it."""
    mw = obj.matrix_world
    best = 1e9
    for v in obj.data.vertices:
        w = mw @ v.co
        loc, nrm, _, dist = bvh.find_nearest(w)
        if loc is None:
            continue
        if (w - loc).dot(nrm) < 0:
            return 0.0
        best = min(best, dist)
    return best


def inspect_lamps(k, reach_in=12.0, touch_in=0.3, seat=True):
    """Final vehicle lamp inspection on the real meshes (not boxes): for every lamp built by lamp()
      buried / occluded - rays from just in front of the lens (centre + 4 points across it) toward where the lamp shines
                          must not hit the body within reach_in (a lens sunk in the hood or behind a fender fails);
      floating          - its housing must come within touch_in of a body surface. With seat=True a lamp standing up to
                          4 in off a curved surface (roof crown, fender) is first slid along its axis onto it.
    Glass is ignored (lamps behind glass are seen through it). Returns a list of problems."""
    from mathutils.bvhtree import BVHTree
    bpy.context.view_layer.update()
    lights = getattr(k, "lights", None) or []
    names = {d["lamp"] for d in lights}
    lamp_part = lambda n: any(n == L or n.startswith(L + "_") for L in names)  # noqa: E731
    verts, polys, owner = [], [], []
    for o in k.parts:
        if o.type != "MESH" or lamp_part(o.name) or any(s.material and "glass" in s.material.name.lower() for s in o.material_slots):
            continue
        mw, off = o.matrix_world, len(verts)
        verts += [mw @ v.co for v in o.data.vertices]
        for p in o.data.polygons:
            polys.append([off + i for i in p.vertices])
            owner.append(o.name)
    if not polys:
        return []
    bvh = BVHTree.FromPolygons(verts, polys)
    byname = {o.name: o for o in k.parts}
    out = []
    for d in lights:
        if "face" not in d:
            continue
        n = Vector(_DIR[d["face"]])
        hs = byname.get(f"{d['lamp']}_Housing")
        if seat and hs is not None and _gap(bvh, hs) > touch_in * IN:
            # seat a lamp standing off a curved surface: cast from its housing's back along -n, slide the whole lamp
            # (lens, housing, bezel) along its own axis by the shortest hit so the housing just sinks into the body
            mw = hs.matrix_world
            hits = [bvh.ray_cast(mw @ v.co + n * (0.05 * IN), -n, 6 * IN) for v in hs.data.vertices]
            ds = [h[3] for h in hits if h[0] is not None]
            if ds:
                move = min(ds) - 0.05 * IN + 0.15 * IN
                for o in k.parts:
                    if o.name == d["lamp"] or o.name.startswith(d["lamp"] + "_"):
                        o.location -= n * move
                d["at"] = list(Vector(d["at"]) - n * (move / IN))
                bpy.context.view_layer.update()
        a = Vector((1, 0, 0)) if abs(n.x) < 0.5 else Vector((0, 1, 0))
        b = n.cross(a)
        c = Vector(d["at"]) + n * 0.32
        sw, sh = d["size"][0] * 0.55, d["size"][1] * 0.55
        pts = [c] + [c + a * sw * i + b * sh * j for i in (-1, 1) for j in (-1, 1)]
        hits = []
        for q in pts:
            loc, _, idx, dist = bvh.ray_cast(q * IN, n, reach_in * IN)
            hits.append((owner[idx], tuple(round(x / IN, 1) for x in loc)) if loc is not None else None)
        if hits[0] or sum(1 for x in hits[1:] if x) > 1:
            h0 = next(x for x in hits if x)
            out.append(f"{d['lamp']}: lens at {tuple(round(x, 1) for x in d['at'])} buried / blocked by {h0[0]} at {h0[1]}")
        if hs is not None:
            mw = hs.matrix_world
            gap = _gap(bvh, hs)
            if gap > touch_in * IN:
                out.append(f"{d['lamp']}: housing floats {gap / IN:.2f} in off the body")
    return out


def dash_switches(k, at, names, face="Y"):
    """Switch panel: bezel with a rotary headlamp knob (off / park / head) and rocker switches for every light circuit
    the vehicle has; each gets a Mount_<switch> empty the game binds to (vehicleLights.ts)."""
    x0, y0, z0 = at
    n = len(names)
    w = 4.0 + 3.4 * n
    sy = 1 if face == "Y" else -1
    k.add(slab("Switch_Panel_Bezel", rrect(w, 5.0, 1.0, x0, z0), [], 0.8, k.black, "XZ", y0, -sy, 0.25))
    for i, nm in enumerate(names):
        x = x0 - w / 2 + 2.6 + i * 3.4
        if nm == "Switch_Headlamp":
            k.add(merge(nm, [ly("Kb", cyl_prof(1.1, 0.8), k.chrome, (x, y0 + (0.2 if sy > 0 else -1.0), z0), segs=20),
                             bx("Kg", (0.4, 0.8, 1.6), (x, y0 + sy * 1.3, z0), k.black, 0.15)]))
        else:
            k.add(bx(nm, (1.4, 0.9, 2.6), (x, y0 + sy * 0.8, z0), k.black, 0.3))
            k.add(bx(f"{nm}_Indicator", (0.8, 0.3, 0.4), (x, y0 + sy * 1.3, z0 + 0.9), k.amber, 0.1))
        k.mark(f"Mount_{nm}", (x, y0 + sy * 1.2, z0))


def side_markers(k, y_front, y_rear, z, half_w, length_ft, mat=None):
    """FMVSS 108 rear side marker + red reflex at the rear; amber intermediate pair on 30 ft or longer vehicles. Each lens
    is cast onto the outermost body surface at its spot (rub rail, scuff band, stake pocket, cab side) so it is never
    hidden behind one and never stands off one."""
    body = [o for o in k.parts if o.type == "MESH" and not o.name.startswith(("Lamp_", "Reflector_", "Tire_", "Rim_", "Mud_Flap"))]
    def put(name, y, zz, size, lens, depth):
        f = "-X" if name.endswith("_L") else "X"
        sx = -1 if f == "-X" else 1
        best = None
        for dy in (0, -3, 3, -6, 6, -9, 9, -12, 12, -16, 16):       # nearest FLAT spot: all four corners on one surface
            c = surface_point(body, (sx * (half_w + 30), y + dy, zz), f, 0.05, required=False)
            if not c:
                continue
            xs = [surface_point(body, (sx * (half_w + 30), y + dy + a * size[0] * 0.55, zz + b * size[1] * 0.55), f, 0.05, required=False) for a in (-1, 1) for b in (-1, 1)]
            if all(p and abs(p[0] - c[0]) < 0.3 for p in xs):
                best = c
                break
        lamp(k, name, best or (sx * (half_w + 0.25), y, zz), f, size, lens, mat, depth)
    for sd in ("L", "R"):
        put(f"Lamp_SideMarker_Rear_{sd}", y_rear - 4, z, (4, 1.6), k.red, 1.2)
        put(f"Reflector_Side_Rear_{sd}", y_rear - 10, z, (3, 1.3), k.red, 1.0)
        if length_ft >= 30:
            ym = (y_front + y_rear) / 2
            put(f"Lamp_SideMarker_Mid_{sd}", ym, z, (4, 1.6), k.amber, 1.2)
            put(f"Reflector_Side_Mid_{sd}", ym - 6, z, (3, 1.3), k.amber, 1.0)


def reflective_tape(k, name, segs_):
    """Alternating red / white DOT-C2 retroreflective tape strips: segs_ = [(size_in, at_in, is_red), ...]."""
    k.add(merge(name, [bx(f"Rt{i}", sz, at, k.tape_r if red else k.tape_w, 0.1) for i, (sz, at, red) in enumerate(segs_)]))


def tape_band(y0, y1, z, x, seg=18.0):
    out, n = [], max(1, int((y1 - y0) / seg))
    for i in range(n):
        out.append(((0.3, seg - 0.5, 2.0), (x, y0 + i * seg + seg / 2, z), i % 2 == 1))
    return out


def lamp_package(k, g, s, y_rear, z_rear):
    pk = s.get("lights", [])
    W = g.W
    if "roof_id" in pk:
        for i, x in enumerate((-W / 2 + 6, -8, 0, 8, W / 2 - 6)):
            yr = g.a_pillar_y(g.roof) + 3
            top = surface_point([o for o in k.parts if o.name == "Cab_Shell"], (x, yr, g.roof + 40), "Z", 0.0, required=False)
            zr = (top[2] if top else g.roof) + 1.3 + 0.75 - 0.25                        # housing bottom sunk 1/4 in into the roof skin
            lamp(k, f"Lamp_Clearance_F_{i + 1}", (x, yr, zr), "-Y", 1.3, k.amber, k.paint, 1.8)   # FMVSS 108 ID lamps face forward
    if "visor_id" in pk:
        yv = g.a_pillar_y(g.roof) - 1
        k.add(bx("Sun_Visor", (W - 4, 10, 1.6), (0, yv - 4, g.roof - 2), k.paint, 0.7))
        for i, x in enumerate((-W / 2 + 8, -8, 0, 8, W / 2 - 8)):
            lamp(k, f"Lamp_Clearance_F_{i + 1}", (x, yv - 9.0, g.roof - 2.1), "-Y", 1.0, k.amber, k.paint, 1.6)
    if "amber_lightbar" in pk:
        yb = g.y_cab0 + (g.roof - g.cowl) * math.tan(g.rake) + 16
        k.add(bx("Lightbar_Amber_Base", (48, 9, 2.2), (0, yb, g.roof + 1.2), k.black, 0.6))
        k.add(merge("Lightbar_Amber_Lenses", [bx(f"Lab{i}", (10.5, 8, 3.2), (-18 + i * 12, yb, g.roof + 3.6), k.amber, 1.2) for i in range(4)]))
        for sx in (-1, 1):
            k.add(bx(f"Lightbar_Bracket_{'L' if sx < 0 else 'R'}", (2, 8, 3), (sx * 25, yb, g.roof + 0.6), k.black, 0.4))
    if "red_lightbar" in pk:                                         # fire apparatus: red / white LED bar (NFPA 1900 zone A)
        yb = g.y_cab0 + (g.roof - g.cowl) * math.tan(g.rake) + 16
        k.add(bx("Lightbar_Red_Base", (60, 10, 2.2), (0, yb, g.roof + 1.2), k.black, 0.6))
        k.add(merge("Lightbar_Red_Lenses", [bx(f"Lrb{i}", (10.5, 9, 3.4), (-24 + i * 12, yb, g.roof + 3.7), k.red if i % 2 == 0 else k.white, 1.2) for i in range(5)]))
        for sx in (-1, 1):
            k.add(bx(f"Lightbar_Red_Bracket_{'L' if sx < 0 else 'R'}", (2, 9, 3), (sx * 31, yb, g.roof + 0.6), k.black, 0.4))
    if "work_lamps" in pk:
        for sx in (-1, 1):
            lamp(k, f"Lamp_Work_Rear_{'L' if sx < 0 else 'R'}", (sx * (s["width_in"] / 2 - 6), y_rear + 0.25, z_rear), "Y", (5, 3.6), k.lamp, k.black, 3.0)


def tractor_tape(k, g, y_back):
    """393.11(b): truck tractors - white retroreflective tape on the upper rear cab corners (the mud flap hangers carry
    the red/white band, see the factory)."""
    segs_ = []
    for sx in (-1, 1):
        segs_ += [((12, 0.3, 2), (sx * (g.cab_hw - 7), y_back + 0.3, g.roof - 3), False),
                  ((2, 0.3, 12), (sx * (g.cab_hw - 2), y_back + 0.3, g.roof - 9), False)]
    reflective_tape(k, "Conspicuity_Tape_Tractor_Cab", segs_)
