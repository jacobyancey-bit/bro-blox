"""
Inch-unit geometry kit for the industrial lines (transport, forklift/dock, warehouse): sizes and positions in inches,
Blender units in feet, +Z up, front toward -Y. Every curved part stays under the plant's coarse-curvature gate
(profiles are filleted; boxes are eased in 3 x 30 deg steps), thin small plates may be flat (their area is tiny).

  bx(name, size_in, at_in, mat, ease=0.4)      eased box            fx(...)   flat 8-vertex plate (tape, slats)
  rb(name, size_in, at_in, mat, bevel=0.12)    superellipse panel (hoods, cabs, tanks)
  lz / lx / ly(name, prof_in, mat, at_in)      lathe about Z / X / Y (profile filleted)
  cyl_prof(r, length, cap)                     closed cylinder profile with eased rims
  tube(name, pts_in, r_in, mat)                swept tube (rails, hoses, chains)
  disc(name, at_in, r, depth, mat, axis)       lamp lens facing an axis
  merge(name, objs)                            many small parts -> one mesh (materials + smooth flags kept)
  prism(name, pts_in, z0, t, mat, bevel)       any simple outline (x, y) extruded up by t, edges eased (keys, curbs, wedges)
  place_wheel(parts, x_in, y_in, r_in, outboard)  tire-kit frame (axle Y, outboard -Y) -> vehicle frame
  wheel(T, tag, od, w, rim, x, y, outboard, tread, hub_mat)  small industrial wheel through the shared tire kit (K1)
"""
from __future__ import annotations

import math

import bmesh
import bpy

from hb_helpers import add_beveled_box
from lathe import lathe, sweep
import street_geo as G
import tires

IN = 1 / 12.0


def bx(name, size_in, at_in, mat, ease=0.4):
    return add_beveled_box(name, tuple(s * IN for s in size_in), tuple(a * IN for a in at_in), mat,
                           min(ease, min(size_in) * 0.25) * IN, 3)


def fx(name, size_in, at_in, mat):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = tuple((v.co[i] * size_in[i] + at_in[i]) * IN for i in range(3))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def rb(name, size_in, at_in, mat, bevel=0.12):
    return G.rbox(name, tuple(s * IN for s in size_in), tuple(a * IN for a in at_in), mat, bevel=bevel)


def soft(prof, r=0.35):
    return tires.fillet(prof, r)


def lz(name, prof_in, mat, at_in=(0, 0, 0), segs=40):
    ob = lathe(name, [(r * IN, z * IN) for r, z in soft(prof_in)], mat, segs=segs)
    ob.location = tuple(a * IN for a in at_in)
    return ob


def lx(name, prof_in, mat, at_in=(0, 0, 0), segs=40):
    ob = lathe(name, [(r * IN, x * IN) for r, x in soft(prof_in)], mat, segs=segs)
    ob.rotation_euler = (0, math.radians(90), 0)
    ob.location = tuple(a * IN for a in at_in)
    return ob


def ly(name, prof_in, mat, at_in=(0, 0, 0), segs=40):
    ob = lathe(name, [(r * IN, y * IN) for r, y in soft(prof_in)], mat, segs=segs)
    ob.rotation_euler = (math.radians(-90), 0, 0)
    ob.location = tuple(a * IN for a in at_in)
    return ob


def cyl_prof(r, length, cap=0.25):
    c = min(cap, r * 0.3, length * 0.2)
    return [(0.0, 0.0), (r - c, 0.0), (r, c), (r, length - c), (r - c, length), (0.0, length)]


def tube(name, pts_in, r_in, mat, segs=12):
    return sweep(name, [tuple(v * IN for v in p) for p in pts_in], r_in * IN, mat, segs=max(12, segs))


def disc(name, at_in, r, depth, mat, axis="-Y", segs=32):
    ob = lathe(name, [(r * IN, z * IN) for r, z in [(0.0, 0.0), (r, 0.0), (r, depth * 0.6), (r * 0.82, depth), (0.0, depth)]], mat, segs=segs)
    ob.rotation_euler = {"-Y": (math.radians(90), 0, 0), "Y": (math.radians(-90), 0, 0), "X": (0, math.radians(90), 0),
                         "-X": (0, math.radians(-90), 0), "Z": (0, 0, 0)}[axis]
    ob.location = tuple(a * IN for a in at_in)
    return ob


def prism(name, pts_in, z0, t, mat, bevel=0.015):
    """Simple (convex or not) outline in the XY plane, inches, extruded from z0 up by t; edges eased by an angle-limited
    bevel so the part shades smooth without creases (keys, tags, hooks, curb profiles, ramp wedges)."""
    bm = bmesh.new()
    lo = [bm.verts.new((x * IN, y * IN, z0 * IN)) for x, y in pts_in]
    hi = [bm.verts.new((x * IN, y * IN, (z0 + t) * IN)) for x, y in pts_in]
    n = len(pts_in)
    bm.faces.new(lo[::-1])
    bm.faces.new(hi)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    bv = ob.modifiers.new("Ease", "BEVEL")
    bv.width = bevel * IN
    bv.segments = 3                                       # 30 deg steps on a 90 deg edge (coarse-curvature gate is 40)
    bv.limit_method = "ANGLE"
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=bv.name)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    return ob


def merge(name, objs):
    objs = [o for o in objs if o is not None]
    bpy.context.view_layer.update()
    mats, bm = [], bmesh.new()
    for o in objs:
        me = o.data.copy()
        remap = []
        for m in me.materials:
            if m not in mats:
                mats.append(m)
            remap.append(mats.index(m))
        if remap:
            for p in me.polygons:
                p.material_index = remap[p.material_index]
        me.transform(o.matrix_world)
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)
    return ob


def place_wheel(parts, x_in, y_in, r_in, outboard):
    from mathutils import Matrix
    bpy.context.view_layer.update()
    M = Matrix.Translation((x_in * IN, y_in * IN, r_in * IN)) @ Matrix.Rotation(math.radians(90 if outboard > 0 else -90), 4, "Z")
    for o in parts:
        o.matrix_world = M @ o.matrix_world.copy()
    return parts


def wheel(T, tag, od, w, rim, x_in, y_in, outboard, tread="smooth", hub_mat=None, rubber=None):
    """Small industrial wheel (forklift pneumatic / cushion, pallet-jack poly, caster): carcass with optional lug or
    rib tread, steel centre, hub. Diameters in inches; returns the parts placed with the contact patch on z = 0."""
    R, hw, rr = od / 2, w / 2, rim / 2
    prof = [(rr, -hw * 0.9), (R - 0.6, -hw), (R, -hw * 0.75)]
    if tread == "rib":
        for g in (-0.33, 0.0, 0.33):
            prof += [(R, g * hw - 0.3), (R - 0.3, g * hw - 0.1), (R - 0.3, g * hw + 0.1), (R, g * hw + 0.3)]
    prof += [(R, hw * 0.75), (R - 0.6, hw), (rr, hw * 0.9), (rr - 0.3, hw * 0.85), (rr - 0.3, -hw * 0.85)]
    parts = [tires.revolve(f"Tire_{tag}", prof, rubber or T.rubber, segs=40, closed=True, fillet_in=0.12)]
    if tread == "lug":
        quads, n = [], 18
        circ = 2 * math.pi * R
        for i in range(n):
            s0 = circ * i / n
            for side in (-1, 1):
                lo, hi = sorted((side * hw * 0.1, side * hw * 0.85))
                quads.append([(lo, s0), (hi, s0 + side * 0.6), (hi, s0 + circ / n * 0.5 + side * 0.6), (lo, s0 + circ / n * 0.5)])
        parts.append(tires.rounded_blocks(f"Tire_{tag}_Lugs", quads, R - 0.2, R + 0.35, rubber or T.rubber, 0.15))
    parts.append(tires.revolve(f"Wheel_{tag}_Centre", [(rr - 0.2, -hw * 0.8), (rr - 0.2, hw * 0.7), (rr * 0.5, hw * 0.75),
                                                       (rr * 0.3, hw * 0.95), (0.0, hw)], hub_mat or T.steel, segs=32, fillet_in=0.15))
    return place_wheel(parts, x_in, y_in, R, outboard)
