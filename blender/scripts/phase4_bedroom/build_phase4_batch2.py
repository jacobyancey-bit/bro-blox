import sys, os
sys.path.append(os.path.join(os.path.dirname(__file__), "..", "_shared"))
from hb_helpers import *


def build_single_bed():
    reset_scene()
    root = bpy.data.objects.new("bed_single_cozy", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Oak", (0.55, 0.34, 0.20, 1.0), 0.68)
    ms = make_mat("Mat_Sheet", (0.95, 0.92, 0.87, 1.0), 0.88)
    mq = make_mat("Mat_Quilt_Blue", (0.48, 0.62, 0.74, 1.0), 0.86)
    parent_to(add_beveled_box("Bed_Frame", (3.5, 6.5, 0.50), (0, 0, 0.80), mw, 0.04, 2), root)
    for t, sx in (("L", -1), ("R", 1)):                       # side rails + legs: the frame stands on the floor
        parent_to(add_beveled_box(f"Bed_Side_Rail_{t}", (0.12, 5.9, 0.56), (sx * 1.75, 0, 0.80), mw, 0.03, 3), root)
    for i, (lx, ly) in enumerate([(-1.55, -3.05), (1.55, -3.05), (-1.55, 3.05), (1.55, 3.05)]):
        parent_to(add_beveled_box(f"Bed_Leg_{i}", (0.28, 0.28, 0.56), (lx, ly, 0.28), mw, 0.03, 3), root)
    parent_to(add_beveled_box("Bed_Headboard", (3.5, 0.30, 2.65), (0, 3.10, 1.875), mw, 0.05, 2), root)
    parent_to(add_beveled_box("Bed_Mattress", (3.2, 5.95, 0.60), (0, 0, 1.35), ms, 0.08, 3), root)
    parent_to(add_beveled_box("Blanket_Fold_Toggle", (3.32, 4.25, 0.22), (0, -0.85, 1.72), mq, 0.08, 3), root)
    parent_to(add_beveled_box("Bed_Pillow", (2.1, 1.1, 0.36), (0, 2.25, 1.83), ms, 0.10, 2), root)
    parent_to(add_empty("Socket_Lie_01", (0, -0.25, 1.65)), root)
    parent_to(add_collider_box("Collider_Box_01", (3.5, 6.5, 2.0), (0, 0, 1.0)), root)
    export_glb("bed_single_cozy.glb", "bedroom")


def build_wardrobe():
    reset_scene()
    root = bpy.data.objects.new("bed_wardrobe_double", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Oak", (0.54, 0.34, 0.20, 1.0), 0.70)
    mb = make_mat("Mat_Brass", (0.78, 0.64, 0.36, 1.0), 0.38, 0.45)
    parent_to(add_beveled_box("Wardrobe_Body", (3.8, 1.9, 6.5), (0, 0.05, 3.25), mw, 0.03, 2), root)
    dl = add_beveled_box("Cabinet_Door_L", (1.76, 0.10, 6.0), (-0.90, -0.92, 3.25), mw, 0.025, 2)
    set_origin_to_point(dl, (-1.78, -0.92, 3.25)); parent_to(dl, root)
    dr = add_beveled_box("Cabinet_Door_R", (1.76, 0.10, 6.0), (0.90, -0.92, 3.25), mw, 0.025, 2)
    set_origin_to_point(dr, (1.78, -0.92, 3.25)); parent_to(dr, root)
    parent_to(add_beveled_box("Pull_L", (0.08, 0.10, 0.55), (-0.14, -1.00, 3.2), mb, 0.015, 2), dl)
    parent_to(add_beveled_box("Pull_R", (0.08, 0.10, 0.55), (0.14, -1.00, 3.2), mb, 0.015, 2), dr)
    parent_to(add_empty("Socket_StandUse", (0, -2.1, 0)), root)
    parent_to(add_empty("Socket_ItemPlace_01", (0, 0, 1.4)), root)
    parent_to(add_collider_box("Collider_Box_01", (3.8, 2.0, 6.5), (0, 0, 3.25)), root)
    export_glb("bed_wardrobe_double.glb", "bedroom")


if __name__ == "__main__":
    build_single_bed()
    build_wardrobe()
