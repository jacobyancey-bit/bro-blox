"""
Lathe (surface of revolution) for round goods: bulbs, cells, cans, bottles, rolls. Builds the mesh directly with bmesh
(no operators), smooth-shaded, about +Z through the origin.

    lathe(name, profile, mat, segs=48, closed=False)

profile: [(r, z), ...] in scene units, walked in order. A point with r == 0 becomes a pole (no degenerate fans).
An open profile whose first/last point has r > 0 is capped with a triangle fan to a centre pole at that height.
closed=True joins the last ring back to the first (annulus profiles such as a paper-towel roll).

    sweep(name, path, radius, mat, segs=24, radii=None, flat=1.0, up=(0, 0, 1))
One smooth tube mesh along a polyline (cords, coils, handles, flatware) with parallel-transport frames: no elbow
spheres, no per-run objects. radii tapers it per point; flat < 1 squashes the section along the `up`-derived binormal.

    profile_volume(profile) -> volume of the solid the profile sweeps (Pappus), closed through the axis.
"""
from __future__ import annotations

import math

import bmesh
import bpy

EPS = 1e-6


def lathe(name: str, profile, mat=None, segs: int = 48, closed: bool = False, location=(0.0, 0.0, 0.0)):
    segs = max(segs, 32)
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r < EPS:
            rings.append([bm.verts.new((0.0, 0.0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / segs), r * math.sin(2 * math.pi * i / segs), z))
                          for i in range(segs)])

    def bridge(a, b):
        if len(a) == 1 and len(b) == 1:
            return
        if len(a) == 1:
            for i in range(segs):
                bm.faces.new((a[0], b[(i + 1) % segs], b[i]))
        elif len(b) == 1:
            for i in range(segs):
                bm.faces.new((a[i], a[(i + 1) % segs], b[0]))
        else:
            for i in range(segs):
                j = (i + 1) % segs
                bm.faces.new((a[i], a[j], b[j], b[i]))

    for a, b in zip(rings, rings[1:]):
        bridge(a, b)
    if closed:
        bridge(rings[-1], rings[0])
    else:
        if len(rings[0]) > 1:
            bridge([bm.verts.new((0.0, 0.0, profile[0][1]))], rings[0])
        if len(rings[-1]) > 1:
            bridge(rings[-1], [bm.verts.new((0.0, 0.0, profile[-1][1]))])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    if mat is not None:
        me.materials.append(mat)
    return obj


def threads(r_major: float, r_minor: float, z0: float, z1: float, turns: int, steps_per_turn: int = 4):
    """Profile points for a screw shell (rings alternate major/minor radius): reads as threads, stays smooth."""
    n = turns * steps_per_turn
    return [(r_minor + (r_major - r_minor) * (0.5 + 0.5 * math.cos(2 * math.pi * i / steps_per_turn)), z0 + (z1 - z0) * i / n)
            for i in range(n + 1)]


def sweep(name: str, path, radius: float, mat=None, segs: int = 24, radii=None, flat: float = 1.0, up=(0.0, 0.0, 1.0), cap: bool = True):
    from mathutils import Vector

    pts = [Vector(p) for p in path]
    n = len(pts)
    if n < 2:
        raise ValueError(f"sweep({name}): needs >= 2 points")
    tans = []
    for i in range(n):
        a, b = pts[max(i - 1, 0)], pts[min(i + 1, n - 1)]
        tans.append((b - a).normalized())
    upv = Vector(up)
    nrm = tans[0].cross(upv)
    if nrm.length < 1e-6:
        nrm = tans[0].orthogonal()
    nrm.normalize()
    bm = bmesh.new()
    rings = []
    for i, (p, t) in enumerate(zip(pts, tans)):
        if i:
            nrm = (nrm - t * nrm.dot(t)).normalized()          # parallel transport: no twist along the path
        bn = t.cross(nrm).normalized()
        r = radii[i] if radii else radius
        rings.append([bm.verts.new(p + nrm * (r * math.cos(2 * math.pi * k / segs)) + bn * (r * flat * math.sin(2 * math.pi * k / segs)))
                      for k in range(segs)])
    for a, b in zip(rings, rings[1:]):
        for k in range(segs):
            j = (k + 1) % segs
            bm.faces.new((a[k], a[j], b[j], b[k]))
    if cap:
        for ring, p, sign in ((rings[0], pts[0], -1), (rings[-1], pts[-1], 1)):
            c = bm.verts.new(p)
            for k in range(segs):
                j = (k + 1) % segs
                bm.faces.new((ring[k], ring[j], c) if sign > 0 else (ring[j], ring[k], c))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    if mat is not None:
        me.materials.append(mat)
    return obj


def path_length(path) -> float:
    return sum(math.dist(a, b) for a, b in zip(path, path[1:]))


def profile_volume(profile) -> float:
    """Volume swept by a lathe profile [(r, z), ...] closed back along the axis (Pappus: 2 pi * integral r dA)."""
    pts = list(profile)
    if pts[0][0] > EPS:
        pts.insert(0, (0.0, pts[0][1]))
    if pts[-1][0] > EPS:
        pts.append((0.0, pts[-1][1]))
    acc = 0.0
    for (r0, z0), (r1, z1) in zip(pts, pts[1:] + pts[:1]):
        acc += (r0 + r1) * (r0 * z1 - r1 * z0)
    return abs(2 * math.pi * acc / 6.0)


def welt_loop(name: str, center, w: float, d: float, radius: float, mat=None, corner: float = 0.1, n: int = 5):
    """Piping / welt cord: a rounded-rectangle loop (w x d, corner radius) at center=(x, y, z), cord radius `radius`.
    Units are the caller's (Blender units). 12-sided so no facet turns > 40 deg (QA coarse-edge gate)."""
    import math as _m
    cx, cy, z = center
    pts = []
    for ox, oy, a0 in ((w / 2 - corner, -d / 2 + corner, -90), (w / 2 - corner, d / 2 - corner, 0),
                       (-w / 2 + corner, d / 2 - corner, 90), (-w / 2 + corner, -d / 2 + corner, 180)):
        for i in range(n):
            a = _m.radians(a0 + 90 * i / (n - 1))
            pts.append((cx + ox + corner * _m.cos(a), cy + oy + corner * _m.sin(a), z))
    pts.append(pts[0])
    return sweep(name, pts, radius, mat, segs=12)
