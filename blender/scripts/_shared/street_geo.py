"""
Geometry helpers for the street & town factories (signage, street_furniture). All built with bmesh, smooth-shaded,
no sharp creases: flat sign faces meet a half-round rim in 30 deg steps, so the smooth/coarse gates see honest panels.

    plate(name, outline_in, t_in, mats=(front, back_rim), fillet_in)   sign blank facing -Y, outline in the x/z plane (in)
    band(name, outline_in, inset0_in, inset1_in, y_in, mat)           flat border ribbon inside the outline (in front)
    fan(name, outline_in, y_in, mat)                                    flat convex polygon (in front)
    ribbon(name, pts_in, w_in, y_in, mat)                               flat stroke along a polyline (symbols)
    text(name, string, size_in, y_in, mat, z_in=0, x_in=0)             flat legend (no extrusion, no side walls)
    prism(name, outline_ft, z0, z1, mat, round_ft)                      rounded-edge prism along +Z (nuts, posts)
    rbox(name, size_ft, center_ft, mat, bevel)                          superellipsoid box
Sign-plane helpers take inches; prism/rbox take feet. The sign plane is y = 0 at the sign face; -Y is the viewer.
"""
from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Vector

IN = 1 / 12


def _obj(name, bm, mats):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for m in mats:
        me.materials.append(m)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    return ob


def fillet(poly, r, steps=6):
    """Round every corner of a convex polygon (2D, CCW) with radius r."""
    out = []
    n = len(poly)
    for i in range(n):
        p0, p1, p2 = Vector(poly[i - 1]), Vector(poly[i]), Vector(poly[(i + 1) % n])
        a, b = (p0 - p1).normalized(), (p2 - p1).normalized()
        ang = a.angle(b)
        d = r / math.tan(ang / 2)
        d = min(d, (p0 - p1).length * 0.45, (p2 - p1).length * 0.45)
        rr = d * math.tan(ang / 2)
        s, e = p1 + a * d, p1 + b * d
        bis = (a + b).normalized()
        c = p1 + bis * (rr / math.sin(ang / 2))
        a0 = math.atan2(s.y - c.y, s.x - c.x)
        a1 = math.atan2(e.y - c.y, e.x - c.x)
        da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        for k in range(steps + 1):
            t = a0 + da * k / steps
            out.append((c.x + rr * math.cos(t), c.y + rr * math.sin(t)))
    return out


def _ccw(poly):
    area = sum(poly[i - 1][0] * poly[i][1] - poly[i][0] * poly[i - 1][1] for i in range(len(poly)))
    return poly if area > 0 else poly[::-1]


def _normals(poly):
    n = len(poly)
    out = []
    for i in range(n):
        p0, p1, p2 = Vector(poly[i - 1]), Vector(poly[i]), Vector(poly[(i + 1) % n])
        e0, e1 = (p1 - p0).normalized(), (p2 - p1).normalized()
        nrm = Vector((e0.y + e1.y, -(e0.x + e1.x)))                 # outward for CCW
        out.append(nrm.normalized() if nrm.length > 1e-9 else Vector((e1.y, -e1.x)))
    return out


def inset(poly, d):
    nr = _normals(poly)
    return [(p[0] - n.x * d, p[1] - n.y * d) for p, n in zip(poly, nr)]


def plate(name, outline_in, t_in, mats, fillet_in=1.5):
    """Sign blank: flat front (material 0) + back and half-round rim (material 1), faces -Y. Inches in, feet out."""
    poly = fillet(_ccw(list(outline_in)), fillet_in)
    nr = _normals(poly)
    bm = bmesh.new()
    h = t_in / 2
    rings = []
    for k in range(7):                                             # half-round rim, 30 deg steps
        ph = math.pi * k / 6
        y = -h * math.cos(ph)
        o = h * math.sin(ph)
        rings.append([bm.verts.new(((p[0] + n.x * o) * IN, y * IN, (p[1] + n.y * o) * IN)) for p, n in zip(poly, nr)])
    m = len(poly)
    for a, b in zip(rings, rings[1:]):
        for i in range(m):
            f = bm.faces.new([a[i], a[(i + 1) % m], b[(i + 1) % m], b[i]])
            f.material_index = 1
    cx = sum(p[0] for p in poly) / m
    cz = sum(p[1] for p in poly) / m
    cf = bm.verts.new((cx * IN, -h * IN, cz * IN))
    cb = bm.verts.new((cx * IN, h * IN, cz * IN))
    for i in range(m):
        bm.faces.new([rings[0][i], rings[0][(i + 1) % m], cf]).material_index = 0
        bm.faces.new([rings[-1][(i + 1) % m], rings[-1][i], cb]).material_index = 1
    return _obj(name, bm, list(mats))


def offset_miter(poly, d):
    """Convex polygon (CCW) shrunk by d: every edge moved inward by d, consecutive edge lines intersected."""
    poly = _ccw(list(poly))
    n = len(poly)
    lines = []
    for i in range(n):
        p, q = Vector(poly[i]), Vector(poly[(i + 1) % n])
        e = (q - p).normalized()
        nin = Vector((-e.y, e.x))                                  # inward for CCW
        lines.append((p + nin * d, e))
    out = []
    for i in range(n):
        (p1, e1), (p2, e2) = lines[i - 1], lines[i]
        den = e1.x * e2.y - e1.y * e2.x
        t = ((p2.x - p1.x) * e2.y - (p2.y - p1.y) * e2.x) / den
        out.append(tuple(p1 + e1 * t))
    return out


def band(name, outline_in, inset0_in, inset1_in, y_in, mat, fillet_in=1.5):
    """Border ribbon between two mitred insets of the outline (exact at sharp corners), each re-filleted."""
    base = _ccw(list(outline_in))
    a = fillet(offset_miter(base, inset0_in), max(0.3, fillet_in - inset0_in))
    b = fillet(offset_miter(base, inset1_in), max(0.2, fillet_in - inset1_in))
    poly = a
    bm = bmesh.new()
    va = [bm.verts.new((p[0] * IN, y_in * IN, p[1] * IN)) for p in a]
    vb = [bm.verts.new((p[0] * IN, y_in * IN, p[1] * IN)) for p in b]
    m = len(poly)
    for i in range(m):
        bm.faces.new([va[i], va[(i + 1) % m], vb[(i + 1) % m], vb[i]])
    return _obj(name, bm, [mat])


def fan(name, outline_in, y_in, mat, fillet_in=0.0):
    poly = fillet(_ccw(list(outline_in)), fillet_in) if fillet_in else _ccw(list(outline_in))
    bm = bmesh.new()
    vs = [bm.verts.new((p[0] * IN, y_in * IN, p[1] * IN)) for p in poly]
    c = bm.verts.new((sum(p[0] for p in poly) / len(poly) * IN, y_in * IN, sum(p[1] for p in poly) / len(poly) * IN))
    for i in range(len(vs)):
        bm.faces.new([vs[i], vs[(i + 1) % len(vs)], c])
    return _obj(name, bm, [mat])


def ribbon(name, strokes_in, w_in, y_in, mat):
    """Flat strokes (list of polylines, inches) with round-ish ends - pictograms."""
    bm = bmesh.new()
    for pts in strokes_in:
        prev = None
        for i, p in enumerate(pts):
            p = Vector(p)
            d = (Vector(pts[min(i + 1, len(pts) - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
            nrm = Vector((-d.y, d.x)) * (w_in / 2)
            l = bm.verts.new(((p.x + nrm.x) * IN, y_in * IN, (p.y + nrm.y) * IN))
            r = bm.verts.new(((p.x - nrm.x) * IN, y_in * IN, (p.y - nrm.y) * IN))
            if prev:
                bm.faces.new([prev[0], prev[1], r, l])
            prev = (l, r)
    return _obj(name, bm, [mat])


def disc(name, c_in, r_in, y_in, mat, n=24):
    return fan(name, [(c_in[0] + r_in * math.cos(2 * math.pi * k / n), c_in[1] + r_in * math.sin(2 * math.pi * k / n)) for k in range(n)], y_in, mat)


def text(name, string, size_in, y_in, mat, z_in=0.0, x_in=0.0, back=False, max_w_in=None):
    """Flat legend in the sign plane, centred at (x_in, z_in), cap height ~ size_in. back=True mirrors it onto +Y."""
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = string
    cu.align_x, cu.align_y = "CENTER", "CENTER"
    cu.size = size_in * IN * 1.38                                  # builtin font: cap height ~ 0.72 em
    cu.fill_mode = "BOTH"
    cu.extrude = 0.0
    tmp = bpy.data.objects.new(name + "_tmp", cu)
    bpy.context.collection.objects.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
    bpy.data.objects.remove(tmp)
    if max_w_in and me.vertices:                                   # condense to fit (MUTCD narrow series)
        xs = [v.co.x for v in me.vertices]
        w = (max(xs) - min(xs)) / IN
        if w > max_w_in:
            for v in me.vertices:
                v.co.x *= max_w_in / w
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(mat)
    ob.rotation_euler = (math.pi / 2, 0, math.pi if back else 0)
    ob.location = (x_in * IN * (-1 if back else 1), y_in * IN, z_in * IN)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    return ob


def prism(name, outline_ft, z0, z1, mat, round_ft=0.0, steps=4):
    """Prism along +Z from a convex outline (feet); top and bottom edges rounded by round_ft in `steps` (no creases)."""
    poly = _ccw(list(outline_ft))
    nr = _normals(poly)
    bm = bmesh.new()
    rings = []
    rf = round_ft
    prof = []
    for k in range(steps + 1):                                     # bottom round: (z0, inset rf) -> (z0 + rf, full)
        ph = math.pi / 2 * k / steps
        prof.append((z0 + rf * (1 - math.cos(ph)), -rf * (1 - math.sin(ph))))
    for k in range(steps + 1):                                     # top round: (z1 - rf, full) -> (z1, inset rf)
        ph = math.pi / 2 * k / steps
        prof.append((z1 - rf + rf * math.sin(ph), -rf * (1 - math.cos(ph))))
    if rf <= 0:                                                    # no rounding: avoid duplicate (zero-area) rings
        prof = [(z0, 0.0), (z1, 0.0)]
    for z, off in prof:
        rings.append([bm.verts.new((p[0] + n.x * off, p[1] + n.y * off, z)) for p, n in zip(poly, nr)])
    m = len(poly)
    for a, b in zip(rings, rings[1:]):
        for i in range(m):
            bm.faces.new([a[i], a[(i + 1) % m], b[(i + 1) % m], b[i]])
    cx, cy = sum(p[0] for p in poly) / m, sum(p[1] for p in poly) / m
    cb, ct = bm.verts.new((cx, cy, prof[0][0])), bm.verts.new((cx, cy, prof[-1][0]))
    for i in range(m):
        bm.faces.new([rings[0][(i + 1) % m], rings[0][i], cb])
        bm.faces.new([rings[-1][i], rings[-1][(i + 1) % m], ct])
    return _obj(name, bm, [mat])


def rbox(name, size, center, mat, bevel=0.15, cuts=6):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    sx, sy, sz = (s / 2 for s in size)
    n = 2 / max(0.05, bevel)
    for v in bm.verts:
        p = v.co * 2
        mm = (abs(p.x) ** n + abs(p.y) ** n + abs(p.z) ** n) ** (1 / n)
        p = p / mm if mm > 0 else p
        v.co = Vector((center[0] + p.x * sx, center[1] + p.y * sy, center[2] + p.z * sz))
    return _obj(name, bm, [mat])
