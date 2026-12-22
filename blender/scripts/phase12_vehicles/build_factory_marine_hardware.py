"""
Hearth & Beam - marine hardware factory (industrial.marine line; golden rule G1, night backlog "marine").

Deck and paddle hardware from assets/standards/marine_standards.json "hardware":
  horn cleats by the cleat rule (4.5 / 6 / 8 in), fluke anchors by weight class (8 / 13 lb; size scales with the cube
  root of the weight), canoe paddle (57 in) and kayak paddle (90 in, feathered double blade).
Mass = volume x material density (cast aluminum 0.0975 lb/in^3, galvanized steel 0.284 lb/in^3, polymer blade
0.038 lb/in^3) except anchors, which are sold BY weight class (the class is the mass).
Built in inches -> feet. Origins: cleat/anchor base centre; paddles at the grip end, lying along -Y.
"""

import math
import os
import sys
import bmesh
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to, add_beveled_box, add_cylinder, _apply_smooth_weighted_normals  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
from lathe import sweep, path_length  # noqa: E402
import marine  # noqa: E402

FACTORY = "marine_hardware"
PRODUCTS = {
    "mar_hw_cleat_4_5": ("cleat", "small"), "mar_hw_cleat_6": ("cleat", "medium"), "mar_hw_cleat_8": ("cleat", "large"),
    "mar_hw_anchor_8lb": ("anchor", "to_16ft"), "mar_hw_anchor_13lb": ("anchor", "to_22ft"),
    "mar_hw_paddle_canoe": ("paddle", "canoe"), "mar_hw_paddle_kayak": ("paddle", "kayak"),
}
IN = 1 / 12.0
LB_IN3 = {"aluminum": 0.0975, "steel": 0.284, "polymer": 0.038}


def _v(x, y, z):
    return (x * IN, y * IN, z * IN)


def _smooth(ob, sharp=40):
    ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
    try:
        ob.data.set_sharp_from_angle(angle=math.radians(sharp))
    except AttributeError:
        pass
    return ob


def blade_mesh(name, length, width, t, mat, y0, dihedral=0.08, nl=16, nw=10, roll=0.0, direction=-1):
    """Paddle blade (inches): elliptical-tip planform, spine ridge (dihedral) and power-face camber, solidified."""
    bm = bmesh.new()
    grid = []
    for i in range(nl + 1):
        u = i / nl                                           # 0 at the throat .. 1 at the tip
        half = width / 2 * (0.35 + 0.65 * math.sin(min(1.0, u * 1.6) * math.pi / 2)) * math.sqrt(max(0.0, 1 - max(0.0, (u - 0.8) / 0.2) ** 2) * 0.9 + 0.1)
        row = []
        for k in range(nw + 1):
            w = -1 + 2 * k / nw
            x = half * w
            z = dihedral * width * (1 - abs(w)) - 0.05 * width * (1 - w * w)
            cr, sr = math.cos(roll), math.sin(roll)
            row.append(bm.verts.new(_v(x * cr - z * sr, y0 + direction * u * length, x * sr + z * cr)))
        grid.append(row)
    for a, b in zip(grid, grid[1:]):
        for k in range(nw):
            bm.faces.new([a[k], a[k + 1], b[k + 1], b[k]])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(mat)
    mod = ob.modifiers.new("Skin", "SOLIDIFY")
    mod.thickness, mod.offset, mod.use_rim = t * IN, 0.0, True
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return _smooth(ob, 60)


def fluke_plate(name, w_root, length, t, mat, side):
    """Fluke (inches): full width at the crown tapering to a sharp digging point; eased edges."""
    bm = bmesh.new()
    pts = [(0, 0), (side * w_root, 0), (side * w_root * 0.55, -length * 0.8), (side * w_root * 0.12, -length)]
    top = [bm.verts.new(_v(x, y, t / 2)) for x, y in pts]
    bot = [bm.verts.new(_v(x, y, -t / 2)) for x, y in pts]
    bm.faces.new(top)
    bm.faces.new(bot[::-1])
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new([top[i], bot[i], bot[j], top[j]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=t * 0.45 * IN, segments=3, affect="EDGES", clamp_overlap=True)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(mat)
    _apply_smooth_weighted_normals(ob)            # same finish as the kit's beveled plates
    return ob


def build_cleat(aid, size):
    L = marine.spec()["hardware"]["cleat_in"][size]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    alu = make_mat("Cast_Aluminum_Cleat", (0.8, 0.81, 0.82, 1), roughness=0.3, metallic=0.9)
    r = L * 0.075
    base = add_beveled_box("Body_Base", _v(L * 0.45, L * 0.22, r * 1.2), _v(0, 0, r * 0.6), alu, r * 0.5 * IN, 4)
    horn = [(-L / 2, 0, r * 2.6), (-L * 0.36, 0, r * 3.0), (-L * 0.18, 0, r * 2.9), (0, 0, r * 2.75),
            (L * 0.18, 0, r * 2.9), (L * 0.36, 0, r * 3.0), (L / 2, 0, r * 2.6)]
    radii = [r * 0.55, r * 0.85, r, r * 1.05, r, r * 0.85, r * 0.55]
    horns = sweep("Body_Horns", [_v(*p) for p in horn], r * IN, alu, segs=24, radii=[x * IN for x in radii])
    posts = [add_cylinder(f"Body_Post_{i}", r * 0.9 * IN, r * 1.8 * IN, _v(x, 0, r * 1.8), (0, 0, 0), alu, 32)
             for i, x in enumerate((-L * 0.16, L * 0.16))]
    objs = [base, horns] + posts + [add_empty("Socket_Deck", (0, 0, 0)), add_empty("Socket_Line", _v(0, 0, r * 3))]
    vol = path_length(horn) * math.pi * r * r * 0.8 + L * 0.45 * L * 0.22 * r * 1.2 + 2 * math.pi * (r * 0.9) ** 2 * r * 1.8
    size_ = (L, L * 0.22, r * 4.0)
    return root, objs, size_, (0, 0, size_[2] / 2), vol * LB_IN3["aluminum"], {"length_in": L}


def build_anchor(aid, cls):
    lb = marine.spec()["hardware"]["anchor_lb"][cls]
    k = (lb / 8.0) ** (1 / 3)
    shank, fl_w, fl_l = 17 * k, 13 * k, 10 * k
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    steel = make_mat("Galvanized_Steel", (0.62, 0.64, 0.66, 1), roughness=0.55, metallic=0.75)
    objs = [add_beveled_box("Body_Shank", _v(0.9 * k, shank, 0.35 * k), _v(0, -shank / 2, 1.2 * k), steel, 0.1 * k * IN, 3),
            add_cylinder("Body_Stock", 0.32 * k * IN, (fl_w + 5 * k) * IN, _v(0, 0, 0.6 * k), (0, math.pi / 2, 0), steel, 32),
            add_cylinder("Body_Shackle", 0.75 * k * IN, 0.28 * k * IN, _v(0, -shank - 0.4 * k, 1.2 * k), (0, math.pi / 2, 0), steel, 32)]
    for side in (-1, 1):                                    # flukes: pointed plates pivoting ~32 deg about the stock
        fl = fluke_plate(f"Body_Fluke_{'P' if side < 0 else 'S'}", fl_w / 2, fl_l, 0.3 * k, steel, side)
        fl.location = _v(side * 0.6 * k, 0, 0.9 * k)
        fl.rotation_euler = (math.radians(32), 0, side * math.radians(4))
        objs.append(fl)
    objs += [add_empty("Socket_Rode", _v(0, -shank - 0.4 * k, 1.2 * k))]
    size_ = (fl_w + 5 * k, shank + 1.2 * k, fl_l * 0.6 + 1.6 * k)
    return root, objs, size_, (0, -size_[1] / 2, size_[2] / 2), float(lb), {"weight_class_lb": lb, "for_boats": cls}


def build_paddle(aid, kind):
    L = marine.spec()["hardware"]["paddle_in"][kind]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    alu = make_mat("Shaft_Aluminum_Anodized", (0.15, 0.16, 0.18, 1), roughness=0.35, metallic=0.7)
    poly = make_mat("Blade_Polymer", (0.92, 0.62, 0.12, 1), roughness=0.45)
    d = 1.15
    if kind == "canoe":
        bl, bw = 20.0, 8.0
        shaft_len = L - bl - 4.0
        objs = [add_beveled_box("Body_Grip", _v(4.2, 1.4, 1.2), _v(0, -0.7, 0), poly, 0.4 * IN, 4),
                add_cylinder("Body_Shaft", d / 2 * IN, shaft_len * IN, _v(0, -1.4 - shaft_len / 2, 0), (math.pi / 2, 0, 0), alu, 32),
                blade_mesh("Body_Blade", bl, bw, 0.22, poly, -1.4 - shaft_len + 1.0)]
        vol_shaft, vol_blade = math.pi * (d / 2) ** 2 * shaft_len * 0.25, bl * bw * 0.22 * 0.75
        size_ = (bw, L, 1.6)
        sockets = [("Socket_Grip_Top", (0, -0.7, 0)), ("Socket_Grip_Throat", _v(0, -1.4 - shaft_len + 3, 0))]
    else:
        bl, bw = 18.0, 7.0
        shaft_len = L - 2 * bl + 4.0
        objs = [add_cylinder("Body_Shaft", d / 2 * IN, shaft_len * IN, _v(0, -L / 2, 0), (math.pi / 2, 0, 0), alu, 32),
                blade_mesh("Body_Blade_A", bl, bw, 0.2, poly, -bl, direction=+1),                   # tip at y = 0
                blade_mesh("Body_Blade_B", bl, bw, 0.2, poly, -(L - bl), roll=math.radians(60))]   # feathered 60 deg
        vol_shaft, vol_blade = math.pi * (d / 2) ** 2 * shaft_len * 0.25, 2 * bl * bw * 0.2 * 0.75
        size_ = (bw, L, bw)
        sockets = [("Socket_Grip_L", _v(0, -(bl + 6), 0)), ("Socket_Grip_R", _v(0, -(L - bl - 6), 0))]
    objs += [add_empty(n, loc) for n, loc in sockets]
    mass = vol_shaft * LB_IN3["aluminum"] + vol_blade * LB_IN3["polymer"]
    return root, objs, size_, (0, -L / 2, 0), mass, {"length_in": L, "blade_in": [bl, bw], "feather_deg": 60 if kind == "kayak" else 0}


def build_item(aid):
    kind, key = PRODUCTS[aid]
    root, objs, size_, center, mass, iface = {"cleat": build_cleat, "anchor": build_anchor, "paddle": build_paddle}[kind](aid, key)
    for o in objs:
        parent_to(o, root)
    finish(root, aid, tuple(v * IN for v in size_), tuple(v * IN for v in center))
    write_product_sheet(aid, {"factory": FACTORY, "kind": kind, "class": key, "mass_lb": round(mass, 3), "interfaces": iface,
                              "standards": ["cleat length rule (~1 in per 16 ft... class table)", "fluke anchor weight classes",
                                            "paddle length classes (canoe 57 in, kayak 230 cm)"]})


def _builder(aid):
    fn = lambda: build_item(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} marine hardware items.")


if __name__ == "__main__":
    main()
