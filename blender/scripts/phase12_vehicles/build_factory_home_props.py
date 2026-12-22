"""
Hearth & Beam - home props factory (onboarded commercial.props_decor line, X2; joins the `prop` factory).

Twelve kitchen / home / shop props, moved from blender/scripts/phase7_props/build_phase7_props.py and wired to the
plant contract (single-asset export, run_builders, QA gates). Ids and /models/props/ URLs are unchanged.
Geometry is still the legacy hand-built set: converting each piece to SSOT parameters is the next kaizen step.
"""
import math  # noqa: F401
import os
import sys
import bpy

sys.path.append(os.path.join(os.path.dirname(__file__), "..", "_shared"))

from hb_helpers import (  # noqa: E402
    reset_scene,
    make_mat,
    add_beveled_box,
    add_cylinder,
    add_empty,
    set_origin_to_point,
    parent_to,
    export_glb,
)
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---


def build_frying_pan():
    reset_scene()
    root = bpy.data.objects.new("prop_frying_pan", None)
    bpy.context.collection.objects.link(root)
    mi = make_mat("Mat_Cast_Iron", (0.20, 0.21, 0.23, 1.0), 0.62, 0.40)
    mw = make_mat("Mat_Oak_Handle", (0.55, 0.34, 0.20, 1.0), 0.70)
    parent_to(add_cylinder("Pan_Base", 0.42, 0.14, (0, 0, 0.07), (0, 0, 0), mi, 24), root)
    parent_to(add_beveled_box("Pan_Handle", (0.12, 0.56, 0.08), (0, -0.62, 0.12), mw, 0.02, 2), root)
    parent_to(add_empty("Socket_ItemPlace_01", (0, 0, 0.14)), root)
    export_glb("prop_frying_pan.glb", "props")


def build_soup_pot():
    reset_scene()
    root = bpy.data.objects.new("prop_soup_pot", None)
    bpy.context.collection.objects.link(root)
    me = make_mat("Mat_Enamel_Red", (0.76, 0.28, 0.22, 1.0), 0.45, 0.10)
    mb = make_mat("Mat_Brass", (0.78, 0.64, 0.36, 1.0), 0.35, 0.45)
    parent_to(add_cylinder("Pot_Body", 0.40, 0.52, (0, 0, 0.26), (0, 0, 0), me, 24), root)
    parent_to(add_beveled_box("Pot_Handle_L", (0.14, 0.18, 0.07), (-0.44, 0, 0.38), mb, 0.015, 1), root)
    parent_to(add_beveled_box("Pot_Handle_R", (0.14, 0.18, 0.07), (0.44, 0, 0.38), mb, 0.015, 1), root)
    lid = add_empty("Pot_Lid_Toggle", (0, 0, 0.54))
    parent_to(lid, root)
    parent_to(add_cylinder("Lid_Disc", 0.42, 0.07, (0, 0, 0.0), (0, 0, 0), me, 24), lid)
    parent_to(add_cylinder("Lid_Knob", 0.08, 0.10, (0, 0, 0.07), (0, 0, 0), mb, 16), lid)
    export_glb("prop_soup_pot.glb", "props")


def build_teapot():
    reset_scene()
    root = bpy.data.objects.new("prop_teapot_ceramic", None)
    bpy.context.collection.objects.link(root)
    mc = make_mat("Mat_Teapot_Sage", (0.50, 0.66, 0.56, 1.0), 0.42)
    mw = make_mat("Mat_Oak", (0.55, 0.34, 0.20, 1.0), 0.68)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=14, radius=0.28, location=(0, 0, 0.26))
    body = bpy.context.active_object; body.name = "Teapot_Body"; body.scale = (1.0, 1.0, 0.85)
    bpy.ops.object.transform_apply(scale=True); body.data.materials.append(mc); parent_to(body, root)
    body.data.polygons.foreach_set("use_smooth", [True] * len(body.data.polygons))   # glazed ceramic is smooth
    spout = add_cylinder("Teapot_Spout", 0.06, 0.30, (0.28, 0, 0.30), (0, 0.78, 0), mc, 14)
    parent_to(spout, root)
    parent_to(add_beveled_box("Teapot_Handle", (0.14, 0.06, 0.28), (-0.30, 0, 0.28), mw, 0.02, 2), root)
    parent_to(add_cylinder("Teapot_Lid", 0.13, 0.06, (0, 0, 0.50), (0, 0, 0), mc, 16), root)
    export_glb("prop_teapot_ceramic.glb", "props")


def build_coffee_mug():
    reset_scene()
    root = bpy.data.objects.new("prop_coffee_mug", None)
    bpy.context.collection.objects.link(root)
    mc = make_mat("Mat_Mug_Cream", (0.94, 0.90, 0.82, 1.0), 0.45)
    mf = make_mat("Mat_Coffee", (0.22, 0.13, 0.08, 1.0), 0.25)
    parent_to(add_cylinder("Mug_Body", 0.15, 0.32, (0, 0, 0.16), (0, 0, 0), mc, 18), root)
    parent_to(add_cylinder("Mug_Coffee", 0.125, 0.03, (0, 0, 0.29), (0, 0, 0), mf, 16), root)
    parent_to(add_beveled_box("Mug_Handle", (0.10, 0.05, 0.18), (0.18, 0, 0.16), mc, 0.015, 2), root)
    export_glb("prop_coffee_mug.glb", "props")


def build_cutting_board_bread():
    reset_scene()
    root = bpy.data.objects.new("prop_cutting_board_bread", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Oak", (0.62, 0.42, 0.26, 1.0), 0.72)
    mb = make_mat("Mat_Bread_Crust", (0.76, 0.52, 0.28, 1.0), 0.86)
    parent_to(add_beveled_box("Board", (0.95, 0.65, 0.07), (0, 0, 0.035), mw, 0.02, 2), root)
    parent_to(add_beveled_box("Bread_Loaf", (0.58, 0.34, 0.26), (-0.08, 0, 0.20), mb, 0.09, 3), root)
    export_glb("prop_cutting_board_bread.glb", "props")


def build_plate_stack():
    reset_scene()
    root = bpy.data.objects.new("prop_plate_stack", None)
    bpy.context.collection.objects.link(root)
    mc = make_mat("Mat_Plate_White", (0.96, 0.95, 0.92, 1.0), 0.38)
    for i in range(4):
        parent_to(add_cylinder(f"Plate_0{i+1}", 0.36, 0.045, (0, 0, 0.025 + i * 0.05), (0, 0, 0), mc, 22), root)
    export_glb("prop_plate_stack.glb", "props")


def build_potted_fern():
    reset_scene()
    root = bpy.data.objects.new("prop_potted_fern", None)
    bpy.context.collection.objects.link(root)
    mt = make_mat("Mat_Terracotta", (0.74, 0.40, 0.28, 1.0), 0.84)
    mg = make_mat("Mat_Leaf_Green", (0.34, 0.58, 0.32, 1.0), 0.72)
    parent_to(add_cylinder("Pot", 0.28, 0.48, (0, 0, 0.24), (0, 0, 0), mt, 18), root)
    for i in range(6):
        ang = i * (math.pi / 3.0)
        leaf = add_beveled_box(
            f"Leaf_0{i+1}", (0.18, 0.44, 0.06), (math.cos(ang) * 0.18, math.sin(ang) * 0.18, 0.62), mg, 0.02, 2
        )
        leaf.rotation_euler = (0.42, 0.0, ang + math.pi / 2)
        parent_to(leaf, root)
    export_glb("prop_potted_fern.glb", "props")


def build_book_stack():
    reset_scene()
    root = bpy.data.objects.new("prop_book_stack", None)
    bpy.context.collection.objects.link(root)
    colors = [(0.68, 0.28, 0.24, 1.0), (0.28, 0.44, 0.58, 1.0), (0.42, 0.56, 0.40, 1.0)]
    z = 0.0
    for i, (w, d, h, col) in enumerate(
        [(0.72, 0.52, 0.14, colors[0]), (0.64, 0.48, 0.13, colors[1]), (0.58, 0.44, 0.11, colors[2])], 1
    ):
        m = make_mat(f"Mat_Book_0{i}", col, 0.82)
        b = add_beveled_box(f"Book_0{i}", (w, d, h), (0, 0, z + h * 0.5), m, 0.015, 2)
        b.rotation_euler = (0, 0, (i - 2) * 0.12)
        parent_to(b, root)
        z += h
    export_glb("prop_book_stack.glb", "props")


def build_retro_radio():
    reset_scene()
    root = bpy.data.objects.new("prop_retro_radio", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Walnut", (0.42, 0.26, 0.16, 1.0), 0.68)
    mb = make_mat("Mat_Brass", (0.78, 0.64, 0.36, 1.0), 0.38, 0.45)
    md = make_mat("Mat_Dial_Glow", (1.0, 0.88, 0.55, 1.0), 0.30, emission=(1.0, 0.85, 0.48, 1.0), emission_strength=0.0)
    parent_to(add_beveled_box("Radio_Body", (0.95, 0.48, 0.58), (0, 0, 0.29), mw, 0.04, 2), root)
    parent_to(add_beveled_box("Radio_Dial_Emissive", (0.42, 0.04, 0.16), (-0.18, -0.24, 0.38), md, 0.01, 1), root)
    parent_to(add_cylinder("Knob_Vol", 0.07, 0.08, (0.28, -0.25, 0.36), (math.pi / 2, 0, 0), mb, 16), root)
    parent_to(add_cylinder("Knob_Tune", 0.07, 0.08, (0.28, -0.25, 0.18), (math.pi / 2, 0, 0), mb, 16), root)
    export_glb("prop_retro_radio.glb", "props")


def build_laptop():
    reset_scene()
    root = bpy.data.objects.new("prop_laptop_desk", None)
    bpy.context.collection.objects.link(root)
    ma = make_mat("Mat_Alum_Soft", (0.76, 0.78, 0.80, 1.0), 0.38, 0.45)
    ms = make_mat("Mat_Screen_Glow", (0.52, 0.78, 0.94, 1.0), 0.25, emission=(0.45, 0.74, 0.95, 1.0), emission_strength=0.0)
    parent_to(add_beveled_box("Laptop_Base", (1.10, 0.78, 0.06), (0, 0, 0.03), ma, 0.015, 2), root)
    lid = add_beveled_box("Laptop_Lid", (1.10, 0.05, 0.74), (0, 0.37, 0.42), ma, 0.015, 2)
    set_origin_to_point(lid, (0, 0.37, 0.06)); parent_to(lid, root)
    parent_to(add_beveled_box("Laptop_Screen_Emissive", (0.98, 0.02, 0.62), (0, 0.34, 0.42), ms, 0.005, 1), lid)
    export_glb("prop_laptop_desk.glb", "props")


def build_cash_register():
    reset_scene()
    root = bpy.data.objects.new("prop_cash_register", None)
    bpy.context.collection.objects.link(root)
    mb = make_mat("Mat_Brass", (0.78, 0.64, 0.36, 1.0), 0.36, 0.45)
    mi = make_mat("Mat_Iron", (0.24, 0.26, 0.28, 1.0), 0.55, 0.40)
    parent_to(add_beveled_box("Register_Base", (1.05, 0.95, 0.30), (0, 0, 0.15), mi, 0.025, 2), root)
    parent_to(add_beveled_box("Register_Top", (0.95, 0.65, 0.58), (0, 0.12, 0.58), mb, 0.04, 2), root)
    drw = add_beveled_box("Drawer_01", (0.88, 0.76, 0.20), (0, -0.10, 0.15), mb, 0.02, 2)
    set_origin_to_point(drw, (0, -0.48, 0.15)); parent_to(drw, root)
    export_glb("prop_cash_register.glb", "props")


def build_espresso():
    reset_scene()
    root = bpy.data.objects.new("prop_cafe_espresso", None)
    bpy.context.collection.objects.link(root)
    mc = make_mat("Mat_Chrome", (0.84, 0.85, 0.86, 1.0), 0.28, 0.50)
    ms = make_mat("Mat_Sage", (0.44, 0.58, 0.48, 1.0), 0.55)
    parent_to(add_beveled_box("Espresso_Body", (1.15, 0.95, 0.95), (0, 0, 0.475), ms, 0.05, 2), root)
    parent_to(add_beveled_box("Espresso_DripTray", (1.15, 0.36, 0.12), (0, -0.42, 0.06), mc, 0.02, 1), root)
    parent_to(add_cylinder("Espresso_Head", 0.16, 0.18, (0, -0.34, 0.62), (0, 0, 0), mc, 16), root)
    parent_to(add_empty("Socket_Steam_01", (0, -0.34, 0.52)), root)
    export_glb("prop_cafe_espresso.glb", "props")


def main():
    builders = [build_frying_pan, build_soup_pot, build_teapot, build_coffee_mug, build_cutting_board_bread,
                build_plate_stack, build_potted_fern, build_book_stack, build_retro_radio, build_laptop,
                build_cash_register, build_espresso]
    run_builders(builders)
    print(f"[plant] home props: built {len(builders)} products.")


if __name__ == "__main__":
    main()
