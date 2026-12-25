"""
Shared light-aircraft parts (Blender): one member per part family, used by the airframe, aero_engine and landing_gear
factories so a plane's prop and wheels are the very parts those factories ship (reuse rule R).

All inputs in feet unless named *_in. Every function returns a list of objects (unparented) with smooth shading and
crisp edges above 40 degrees.
  wing_loft()   NACA wing from root/tip chord, span, dihedral; sections along the semi-span, mirrored
  body_loft()   superellipse fuselage loft from a radius profile
  prop()        2-blade fixed-pitch propeller + spinner (diameter from the engine class)
  wheel()       aircraft tire (TRA size) on a rim, with optional wheel pant
  engine_block() flat-four / two-stroke twin from the engine class dims (the aero_engine product and the visible
                pusher install on the ultralight are the same part)
  spring_leg()  spring-steel main gear leg (flattened rod, hub to axle)
"""
from __future__ import annotations

import math

import bmesh
import bpy

import aero
from lathe import lathe

IN = 1 / 12.0


def _obj(name, bm, mat, sharp=40.0):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if mat:
        me.materials.append(mat)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    try:
        me.set_sharp_from_angle(angle=math.radians(sharp))
    except AttributeError:
        pass
    return ob


def _loft(bm, rings, close_ends=True):
    for a, b in zip(rings, rings[1:]):
        n = len(a)
        for i in range(n):
            q = [a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]]
            if len({id(v) for v in q}) == 4:            # BMVert.index is -1 until index_update()
                bm.faces.new(q)
    if close_ends:
        for ring, flip in ((rings[0], True), (rings[-1], False)):
            if len(ring) > 2:
                bm.faces.new(ring[::-1] if flip else ring)


def wing_loft(name, airfoil, cr, ct, semi, dihedral_deg, x_le, z_root, mat, sweep_le=None, rows=14, n=20,
              vertical=False, twist_deg=-2.0):
    """Full wing (both halves). x_le = root leading-edge station (game: -Y forward), z_root = root chord height.
    Straight trailing edge for tapered wings unless sweep_le given. vertical=True -> fin (one half, up)."""
    sec = aero.naca4(airfoil, n)
    bm = bmesh.new()
    rings = []
    steps = range(0, rows + 1) if vertical else range(-rows, rows + 1)     # one loft tip-to-tip: no root seam
    for r in steps:
        side, f = (1 if r >= 0 else -1), abs(r) / rows
        y = semi * f
        c = cr + (ct - cr) * f
        le = x_le + (sweep_le * y if sweep_le is not None else (cr - c))   # TE stays straight by default
        tw = math.radians(twist_deg * f)
        dz = y * math.tan(math.radians(dihedral_deg))
        ring = []
        for (sx, sz) in sec:
            px, pz = sx * c, sz * c
            px, pz = px * math.cos(tw) + pz * math.sin(tw), -px * math.sin(tw) + pz * math.cos(tw)
            if vertical:
                ring.append(bm.verts.new((pz, le + px, z_root + y)))
            else:
                ring.append(bm.verts.new((side * y, le + px, z_root + dz + pz)))
        rings.append(ring)
    _loft(bm, rings)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _obj(name, bm, mat, sharp=60.0)


def body_loft(name, stations, mat, n=24, expo=2.4):
    """stations: [(x_from_nose_ft, half_width, half_height, z_centre), ...]; superellipse sections, nose/tail pinched."""
    bm = bmesh.new()
    rings = []
    e = 2 / expo
    for x, hw, hh, zc in stations:
        ring = []
        for i in range(n):
            t = 2 * math.pi * i / n
            c, s = math.cos(t), math.sin(t)
            ring.append(bm.verts.new((hw * math.copysign(abs(c) ** e, c), x, zc + hh * math.copysign(abs(s) ** e, s))))
        rings.append(ring)
    _loft(bm, rings)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _obj(name, bm, mat, sharp=50.0)


def prop(prefix, dia_in, loc, metal, spinner_mat, pusher=False, nr=12, nc=8):
    """2-blade fixed-pitch prop, disc in the XZ plane at loc (game Y forward = -Y). Pitch ~ 0.75 D (cruise class)."""
    R = dia_in / 2 * IN
    pitch = 0.75 * dia_in * IN
    hub = 0.09 * R + 0.06
    out = []
    for b in range(2):
        bm = bmesh.new()
        grid = []
        ang = math.pi * b
        for i in range(nr + 1):
            r = hub + (R - hub) * i / nr
            chord = (0.13 * R) * (0.55 + 0.6 * math.sin(math.pi * (0.25 + 0.75 * i / nr))) * (1 - 0.6 * (i / nr) ** 4)
            beta = math.atan2(pitch, 2 * math.pi * r)
            row = []
            tan = (-math.sin(ang), 0.0, math.cos(ang))             # rotation direction at this blade
            for k in range(nc + 1):
                u = (k / nc - 0.5) * chord
                cam = 0.05 * chord * (1 - (2 * k / nc - 1) ** 2)
                t_ = u * math.cos(beta) - cam * math.sin(beta)    # along the rotation
                a_ = (u * math.sin(beta) + cam * math.cos(beta)) * (1 if pusher else -1)   # along the thrust axis
                row.append(bm.verts.new((loc[0] + r * math.cos(ang) + t_ * tan[0], loc[1] + a_,
                                         loc[2] + r * math.sin(ang) + t_ * tan[2])))
            grid.append(row)
        for a, c in zip(grid, grid[1:]):
            for k in range(nc):
                bm.faces.new([a[k], a[k + 1], c[k + 1], c[k]])
        ob = _obj(f"{prefix}_Blade_{b}", bm, metal, sharp=70.0)
        mod = ob.modifiers.new("Skin", "SOLIDIFY")
        mod.thickness, mod.offset = 0.04, 0.0
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier=mod.name)
        out.append(ob)
    sp_len = 0.32 * R + 0.15
    bm = bmesh.new()
    rings = []
    for i in range(9):
        f = i / 8
        rr = (hub * 1.25) * math.sqrt(max(0.0, 1 - f ** 2)) if f < 1 else 0.0
        y = loc[1] + (sp_len * f) * (1 if pusher else -1)
        rings.append([bm.verts.new((loc[0] + rr * math.cos(2 * math.pi * j / 24), y, loc[2] + rr * math.sin(2 * math.pi * j / 24)))
                      for j in range(24)])
    _loft(bm, rings)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    out.append(_obj(f"{prefix}_Spinner", bm, spinner_mat, sharp=80.0))
    return out


def wheel(prefix, tire_key, loc, rubber, rim_mat, pant_mat=None, segs=40):
    """Aircraft tire on its rim, axle along X, centred at loc (ft). Optional streamlined wheel pant."""
    t = aero.spec()["tires"][tire_key]
    R, W, rr = t["od_in"] / 2 * IN, t["w_in"] * IN, t["rim_in"] / 2 * IN
    bm = bmesh.new()
    rings = []
    prof = []
    for i in range(13):                                   # tire cross-section: rounded balloon from rim to rim
        a = math.pi * i / 12
        prof.append((rr + (R - rr) * math.sin(a) ** 0.8, -W / 2 * math.cos(a)))
    for j in range(segs):
        th = 2 * math.pi * j / segs
        rings.append([bm.verts.new((loc[0] + x, loc[1] + r * math.cos(th), loc[2] + r * math.sin(th))) for r, x in prof])
    for j in range(segs):
        a, b = rings[j], rings[(j + 1) % segs]
        for i in range(len(prof) - 1):
            bm.faces.new([a[i], a[i + 1], b[i + 1], b[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    out = [_obj(f"{prefix}_Tire", bm, rubber, sharp=80.0)]
    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=rr * 1.02, depth=W * 0.9, location=loc, rotation=(0, math.pi / 2, 0))
    rim = bpy.context.active_object
    rim.name = f"{prefix}_Rim"
    rim.data.materials.append(rim_mat)
    rim.data.polygons.foreach_set("use_smooth", [True] * len(rim.data.polygons))
    try:
        rim.data.set_sharp_from_angle(angle=math.radians(40))
    except AttributeError:
        pass
    out.append(rim)
    if pant_mat is not None:
        out.append(body_loft(f"{prefix}_Pant", [(loc[1] + d, (W / 2 + 0.12) * f, (R + 0.1) * f, loc[2] + 0.05)
                                                for d, f in ((-R * 1.6, 0.05), (-R * 1.2, 0.7), (-R * 0.4, 1.0),
                                                             (R * 0.6, 0.95), (R * 1.6, 0.45), (R * 2.4, 0.05))], pant_mat, n=20))
    return out


def _cyl_barrel(name, r, length, mat, fins=7, segs=28):
    """Finned air-cooled cylinder barrel along +Z from 0..length: fins as a smooth radial ripple (no knife edges)."""
    prof = [(0.0, 0.0), (r * 0.98, 0.0)]
    for i in range(1, 4 * fins):
        z = length * i / (4 * fins)
        prof.append((r * (1.0 + 0.14 * (0.5 + 0.5 * math.cos(2 * math.pi * i / 4))), z))
    prof += [(r * 0.9, length), (r * 0.55, length * 1.04), (0.0, length * 1.05)]
    return lathe(name, prof, mat, segs=segs)


def engine_block(prefix, key, origin, case_mat, cyl_mat, dark_mat, pusher=False):
    """Engine of class `key` (aero_standards engines) with its prop flange centre at origin; crank along Y,
    the flange faces forward (-Y) for a tractor and aft (+Y) for a pusher. Returns objects."""
    from hb_helpers import add_beveled_box, add_cylinder
    e = aero.spec()["engines"][key]
    w, l, h = (v * IN for v in e["dims_in"])
    sy = 1 if pusher else -1                       # direction the flange faces
    ox, oy, oz = origin
    yc = oy - sy * (l * 0.55)                      # block centre behind the flange
    out = [add_beveled_box(f"{prefix}_Crankcase", (w * 0.34, l * 0.8, h * 0.5), (ox, yc, oz), case_mat, h * 0.08, 4),
           add_beveled_box(f"{prefix}_Sump", (w * 0.26, l * 0.5, h * 0.25), (ox, yc - sy * l * 0.05, oz - h * 0.33), dark_mat, h * 0.06, 3),
           add_cylinder(f"{prefix}_Flange", h * 0.17, l * 0.16, (ox, oy - sy * l * 0.08, oz), (math.pi / 2, 0, 0), dark_mat, 32)]
    if e["cyl"] == 4:                              # horizontally opposed: 2 per side, staggered along the crank
        r, cl = h * 0.15, (w - w * 0.34) / 2 * 0.62          # finned barrel ~ 7-8 in over the fins
        for side in (-1, 1):
            for k in range(2):
                y = yc + (k - 0.5) * l * 0.36 + side * l * 0.05
                b = _cyl_barrel(f"{prefix}_Cyl_{'L' if side < 0 else 'R'}{k}", r, cl, cyl_mat)
                b.rotation_euler = (0, side * math.pi / 2, 0)
                b.location = (ox + side * w * 0.15, y, oz)
                head = add_beveled_box(f"{prefix}_Head_{'L' if side < 0 else 'R'}{k}", (cl * 0.36, r * 2.0, r * 2.1),
                                       (ox + side * (w * 0.15 + cl + cl * 0.18), y, oz), case_mat, r * 0.3, 3)
                out += [b, head]
    else:                                          # two-stroke twin: upright inline cylinders
        r, cl = w * 0.17, h * 0.45
        for k in range(2):
            y = yc + (k - 0.5) * l * 0.42
            b = _cyl_barrel(f"{prefix}_Cyl_{k}", r, cl, cyl_mat)
            b.location = (ox, y, oz + h * 0.2)
            out.append(b)
        out.append(add_cylinder(f"{prefix}_Exhaust", r * 0.35, l * 0.9, (ox + w * 0.42, yc, oz), (math.pi / 2, 0, 0), dark_mat, 24))
        out.append(add_beveled_box(f"{prefix}_ReductionDrive", (w * 0.55, l * 0.18, h * 0.55),
                                   (ox, oy - sy * l * 0.2, oz - h * 0.05), case_mat, h * 0.05, 3))
    return out


def spring_leg(name, hub, axle, mat, width=0.16, thick=0.055):
    """Flat spring-steel leg from the fuselage hub point to the axle: a rod flattened across its bending plane."""
    from phase12_contract import connect_between
    ob = connect_between(name, hub, axle, width / 2, mat, embed=0.05, verts=24)
    ob.scale = (1.0, thick / width, 1.0)
    return ob
