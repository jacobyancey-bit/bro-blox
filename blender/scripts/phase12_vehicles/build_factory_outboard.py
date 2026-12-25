"""
Hearth & Beam - outboard motor factory (industrial.marine line; golden rule G1, night backlog "marine").

Outboards by HP class from assets/standards/marine_standards.json "outboards": cowling size, dry weight and prop
diameter x pitch per class. The shaft length is NOT a per-motor guess: it is the transom class of the hull that carries
the motor (15/20/25 in), so any boat + its motor fit at Socket_Transom (interface fit, F4). A class no hull uses gets
the common long (20 in) shaft.
Anatomy: cowling, lower cowl, transom clamp bracket, streamlined driveshaft leg (foil section loft), anti-ventilation
plate, torpedo gearcase, skeg, 3-blade pitched propeller; tiller handle on small motors (<= 25 hp).
Game frame: feet, +Z up; origin = clamp on the transom top; the motor hangs aft (+Y), the tiller points forward (-Y).
"""

import math
import os
import sys
import bmesh
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to, add_beveled_box, add_cylinder  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
from lathe import lathe  # noqa: E402
import marine  # noqa: E402

FACTORY = "outboard"
PRODUCTS = {"mar_ob_9_9": "ob_9_9", "mar_ob_25": "ob_25", "mar_ob_90": "ob_90", "mar_ob_150": "ob_150"}
IN = 1 / 12.0


def shaft_in(oid):
    S = marine.spec()
    for h in S["hulls"].values():
        if h.get("motor") == oid and h.get("transom_shaft"):
            return S["shaft_in"][h["transom_shaft"]], h["name"]
    return S["shaft_in"]["long"], None


def _smooth(ob):
    ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
    try:
        ob.data.set_sharp_from_angle(angle=math.radians(40))
    except AttributeError:
        pass
    return ob


def _mesh(name, bm, mat):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(mat)
    return _smooth(ob)


def foil_leg(name, chord_top, chord_bot, z_top, z_bot, y_lead, mat, n=16, rows=10):
    """Streamlined vertical leg: NACA 0014 symmetric section (closed trailing edge) lofted from z_top to z_bot (inches)."""
    bm = bmesh.new()
    rings = []
    for r in range(rows + 1):
        f = r / rows
        c = chord_top + (chord_bot - chord_top) * f
        z = z_top + (z_bot - z_top) * f
        ring = []
        for i in range(2 * n):
            t = math.pi * i / n                                    # 0..2pi around the section
            x = (1 - math.cos(t)) / 2                              # 0 leading .. 1 trailing .. back
            th = 5 * 0.14 * (0.2969 * math.sqrt(x) - 0.126 * x - 0.3516 * x ** 2 + 0.2843 * x ** 3 - 0.1036 * x ** 4)  # NACA 0014
            side = 1 if i < n else -1
            ring.append(bm.verts.new((side * th * c * IN, (y_lead + x * c) * IN, z * IN)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(2 * n):
            bm.faces.new([a[i], a[(i + 1) % (2 * n)], b[(i + 1) % (2 * n)], b[i]])
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _mesh(name, bm, mat)


def blade(name, dia, pitch, hub_r, angle, y0, z0, mat, nr=10, nc=8):
    """One propeller blade: elliptical planform, pitch twist (angle = atan(pitch / (2 pi r))), slight camber."""
    bm = bmesh.new()
    R = dia / 2
    grid = []
    for i in range(nr + 1):
        r = hub_r + (R - hub_r) * i / nr
        c = 0.55 * R * math.sqrt(max(0.0, 1 - ((r - hub_r) / (R - hub_r)) ** 2)) + 0.15
        beta = math.atan2(pitch, 2 * math.pi * r)
        row = []
        for k in range(nc + 1):
            u = (k / nc - 0.5) * c
            cam = 0.04 * c * (1 - (2 * k / nc - 1) ** 2)
            # local blade frame: radial along X, chord across the rotation plane, twisted by beta
            lx, ly, lz = r, u * math.cos(beta) + cam * math.sin(beta), u * math.sin(beta) - cam * math.cos(beta)
            ca, sa = math.cos(angle), math.sin(angle)
            row.append(bm.verts.new(((lx * ca - lz * sa) * IN, (y0 + ly) * IN, (z0 + lx * sa + lz * ca) * IN)))
        grid.append(row)
    for a, b in zip(grid, grid[1:]):
        for k in range(nc):
            bm.faces.new([a[k], a[k + 1], b[k + 1], b[k]])
    ob = _mesh(name, bm, mat)
    mod = ob.modifiers.new("Skin", "SOLIDIFY")
    mod.thickness, mod.offset = 0.012, 0.0
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return _smooth(ob)


def build_motor(aid):
    oid = PRODUCTS[aid]
    o = marine.spec()["outboards"][oid]
    shaft, hull_name = shaft_in(oid)
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    paint = make_mat("Paint_Outboard_Graphite", (0.16, 0.17, 0.19, 1), roughness=0.35, metallic=0.2)
    alloy = make_mat("Alloy_Gearcase", (0.22, 0.23, 0.25, 1), roughness=0.4, metallic=0.5)
    steel = make_mat("Steel_Prop", (0.72, 0.73, 0.75, 1), roughness=0.25, metallic=0.9)
    rubber = make_mat("Grip_Rubber", (0.06, 0.06, 0.06, 1), roughness=0.8)
    w, l, hh = o["cowl_in"]
    dia, pitch = o["prop_in"]
    ft = lambda *v: tuple(x * IN for x in v)  # noqa: E731
    y_body = 3.0 + l / 2                                         # motor body centre, aft of the transom
    objs = [
        add_beveled_box("Body_Cowling", ft(w, l, hh), ft(0, y_body, 4.0 + hh / 2), paint, min(w, l, hh) * 0.3 * IN, 5),
        add_beveled_box("Body_LowerCowl", ft(w * 0.78, l * 0.82, 6.0), ft(0, y_body, 2.0), paint, 1.2 * IN, 4),
        add_beveled_box("Hardware_Clamp", ft(w * 0.55, 3.0 + l * 0.14, 7.0), ft(0, (3.0 + l * 0.14) / 2, -1.5), alloy, 0.5 * IN, 3),  # reaches the lower cowl
        foil_leg("Body_Leg", l * 0.62, l * 0.45, -1.0, -shaft, y_body - l * 0.31, paint),
        add_beveled_box("Body_AVPlate", ft(w * 0.75, l * 0.85, 0.45), ft(0, y_body + 1.0, -shaft), alloy, 0.2 * IN, 3),
    ]
    gc_len, gc_r = l * 0.95, max(2.0, w * 0.17)
    prof = [(0.0, 0.0), (gc_r * 0.55, gc_len * 0.04), (gc_r * 0.92, gc_len * 0.16), (gc_r, gc_len * 0.35),
            (gc_r * 0.95, gc_len * 0.7), (gc_r * 0.7, gc_len * 0.92), (gc_r * 0.45, gc_len)]
    z_gc = -shaft - gc_r * 1.6
    gear = lathe("Body_Gearcase", [(r * IN, z * IN) for r, z in prof], alloy, segs=40)
    gear.rotation_euler = (-math.pi / 2, 0, 0)
    gear.location = (0, (y_body - l * 0.45) * IN, z_gc * IN)
    objs.append(gear)
    objs.append(add_beveled_box("Body_Skeg", ft(0.5, l * 0.35, gc_r * 2.2), ft(0, y_body + l * 0.05, z_gc - gc_r * 1.6), alloy, 0.2 * IN, 3))
    y_prop = y_body - l * 0.45 + gc_len + 0.8
    hub_r = gc_r * 0.55
    hub = add_cylinder("Hardware_PropHub", hub_r * IN, 2.6 * IN, ft(0, y_prop, z_gc), (math.pi / 2, 0, 0), steel, 32)
    objs.append(hub)
    for b in range(3):
        objs.append(blade(f"Hardware_PropBlade_{b}", dia, pitch, hub_r, b * 2 * math.pi / 3, y_prop, z_gc, steel))
    if o["hp"] <= 25:                                            # tiller steering on small motors
        tl = 14 + o["hp"] * 0.4
        objs += [add_cylinder("Hardware_Tiller", 0.75 * IN, tl * IN, ft(0, 3.0 - tl / 2, 5.0), (math.pi / 2 - 0.15, 0, 0), paint, 24),
                 add_cylinder("Hardware_TillerGrip", 0.95 * IN, 4.5 * IN, ft(0, 3.0 - tl + 2.0, 5.0 + tl * 0.07),
                              (math.pi / 2 - 0.15, 0, 0), rubber, 24)]
    sockets = [("Socket_Transom", (0, 0, 0)), ("Socket_Prop", ft(0, y_prop, z_gc))]
    for name, loc in sockets:
        objs.append(add_empty(name, loc))
    for ob in objs:
        parent_to(ob, root)
    zmin = z_gc - gc_r * 2.8
    zmax = 4.0 + hh
    ymin = 3.0 - (14 + o["hp"] * 0.4) if o["hp"] <= 25 else 0.0
    ymax = y_prop + 1.5
    size = ft(max(w, dia), ymax - ymin, zmax - zmin)
    center = ft(0, (ymax + ymin) / 2, (zmax + zmin) / 2)
    finish(root, aid, size, center)
    write_product_sheet(aid, {
        "factory": FACTORY, "class": oid, "hp": o["hp"], "mass_lb": o["dry_lb"],
        "interfaces": {"shaft_in": shaft, "fits_hull": hull_name, "prop_in": {"dia": dia, "pitch": pitch}},
        "standards": ["outboard shaft classes 15/20/25 in = hull transom class", "prop diameter / pitch by HP class"]})


def _builder(aid):
    fn = lambda: build_motor(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} outboards.")


if __name__ == "__main__":
    main()
