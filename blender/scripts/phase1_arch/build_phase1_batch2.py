import sys, os, math
sys.path.append(os.path.join(os.path.dirname(__file__), "..", "_shared"))
from window_kit import sash_cam_lock, interior_casing  # noqa: E402
from hb_helpers import *


def build_wall_corner_l():
    reset_scene()
    root = bpy.data.objects.new("arch_wall_corner_l", None)
    bpy.context.collection.objects.link(root)
    mp = make_mat("Mat_Plaster", (0.93, 0.90, 0.85, 1.0), 0.86)
    mw = make_mat("Mat_Oak", (0.55, 0.34, 0.20, 1.0), 0.68)
    parent_to(add_beveled_box("Wall_Corner_Post", (0.5, 0.5, 8.0), (-0.25, 0.25, 4.0), mp, 0.02, 1), root)
    parent_to(add_beveled_box("Wall_Leg_X", (0.5, 0.5, 8.0), (0.25, 0.25, 4.0), mp, 0.02, 1), root)
    parent_to(add_beveled_box("Wall_Leg_Y", (0.5, 0.5, 8.0), (-0.25, -0.25, 4.0), mp, 0.02, 1), root)
    parent_to(add_beveled_box("Trim_Base", (1.06, 1.06, 0.45), (0.0, 0.0, 0.225), mw, 0.02, 1), root)
    parent_to(add_collider_box("Collider_Box_01", (1.0, 0.5, 8.0), (0.0, 0.25, 4.0)), root)
    parent_to(add_collider_box("Collider_Box_02", (0.5, 0.5, 8.0), (-0.25, -0.25, 4.0)), root)
    export_glb("arch_wall_corner_l.glb", "arch")


def build_wall_tee():
    reset_scene()
    root = bpy.data.objects.new("arch_wall_tee", None)
    bpy.context.collection.objects.link(root)
    mp = make_mat("Mat_Plaster", (0.93, 0.90, 0.85, 1.0), 0.86)
    parent_to(add_beveled_box("Wall_Span", (4.0, 0.5, 8.0), (0.0, 0.25, 4.0), mp, 0.02, 1), root)
    parent_to(add_beveled_box("Wall_Stem", (0.5, 0.5, 8.0), (0.0, -0.25, 4.0), mp, 0.02, 1), root)
    parent_to(add_collider_box("Collider_Box_01", (4.0, 0.5, 8.0), (0.0, 0.25, 4.0)), root)
    parent_to(add_collider_box("Collider_Box_02", (0.5, 0.5, 8.0), (0.0, -0.25, 4.0)), root)
    export_glb("arch_wall_tee.glb", "arch")


def build_window_sash():
    reset_scene()
    root = bpy.data.objects.new("arch_window_sash", None)
    bpy.context.collection.objects.link(root)
    mp = make_mat("Mat_Plaster", (0.93, 0.90, 0.85, 1.0), 0.86)
    mw = make_mat("Mat_Oak", (0.55, 0.34, 0.20, 1.0), 0.68)
    mg = make_mat("Mat_Glass", (0.76, 0.88, 0.92, 1.0), 0.12, 0.05, 0.35)
    for n, sz, ctr in [
        ("Wall_Bot", (4.0, 0.5, 2.6), (0, 0, 1.3)),
        ("Wall_Top", (4.0, 0.5, 1.8), (0, 0, 7.1)),
        ("Wall_L", (0.6, 0.5, 3.6), (-1.7, 0, 4.4)),
        ("Wall_R", (0.6, 0.5, 3.6), (1.7, 0, 4.4)),
    ]:
        parent_to(add_beveled_box(n, sz, ctr, mp, 0.015, 1), root)
    parent_to(add_beveled_box("Trim_Sill", (3.2, 0.82, 0.16), (0, 0, 2.62), mw, 0.025, 2), root)
    parent_to(add_beveled_box("Window_Upper", (2.76, 0.08, 1.75), (0, 0.04, 5.28), mw, 0.02, 1), root)
    sliding = add_beveled_box("Window_Sliding", (2.76, 0.08, 1.75), (0, -0.05, 3.52), mw, 0.02, 1)
    set_origin_to_point(sliding, (0, -0.05, 2.65))
    parent_to(sliding, root)
    parent_to(add_beveled_box("Window_Glass_Slide", (2.46, 0.03, 1.45), (0, -0.05, 3.52), mg, 0.005, 1), sliding)
    upper = next(o for o in root.children if o.name == "Window_Upper")
    sash_cam_lock(upper, sliding, 0.0, 4.40, -0.09, make_mat("Mat_Hardware_Brass", (0.78, 0.62, 0.32, 1.0), 0.3, 0.9))
    interior_casing(root, -1.4, 1.4, 2.70, 6.2, -0.25, mw)
    parent_to(add_empty("Socket_ItemPlace_01", (0, 0.22, 2.70)), root)
    for idx, (sz, ctr) in enumerate([
        ((4.0, 0.5, 2.6), (0, 0, 1.3)),
        ((4.0, 0.5, 1.8), (0, 0, 7.1)),
        ((0.6, 0.5, 3.6), (-1.7, 0, 4.4)),
        ((0.6, 0.5, 3.6), (1.7, 0, 4.4)),
    ], 1):
        parent_to(add_collider_box(f"Collider_Box_0{idx}", sz, ctr), root)
    export_glb("arch_window_sash.glb", "arch")


def build_floor_tile():
    reset_scene()
    root = bpy.data.objects.new("arch_floor_tile_4x4", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Floor_Oak", (0.64, 0.44, 0.28, 1.0), 0.72)
    parent_to(add_beveled_box("Floor_Plate", (4.0, 4.0, 0.065), (0, 0, 0.0325), mw, 0.008, 1), root)
    export_glb("arch_floor_tile_4x4.glb", "arch")


def build_staircase():
    reset_scene()
    root = bpy.data.objects.new("arch_staircase_straight", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Oak", (0.55, 0.34, 0.20, 1.0), 0.68)
    steps = 12
    rise = 8.0 / steps
    run = 9.0 / steps
    for i in range(steps):
        y = -4.5 + run * (i + 0.5)
        z = rise * (i + 1)
        parent_to(add_beveled_box(f"Step_{i+1:02d}", (3.2, run + 0.08, rise), (0, y, z - rise * 0.5), mw, 0.02, 1), root)
    for side, rx in (("L", -1.65), ("R", 1.65)):
        rail = add_beveled_box(f"Handrail_{side}", (0.16, 12.1, 0.16), (rx, 0.0, 6.2), mw, 0.02, 1)
        rail.rotation_euler = (math.atan2(8.0, 9.0), 0, 0)
        parent_to(rail, root)
    export_glb("arch_staircase_straight.glb", "arch")


def build_roof_gable():
    reset_scene()
    root = bpy.data.objects.new("arch_roof_gable_cutaway", None)
    bpy.context.collection.objects.link(root)
    mr = make_mat("Mat_Shingle_Terra", (0.68, 0.34, 0.26, 1.0), 0.84)
    grp = add_empty("Roof_Cutaway_Group", (0, 0, 0))
    parent_to(grp, root)
    slope_l = add_beveled_box("Roof_Slope_L", (8.2, 4.8, 0.28), (0, 1.75, 2.2), mr, 0.04, 1)
    slope_l.rotation_euler = (-0.64, 0, 0)
    slope_r = add_beveled_box("Roof_Slope_R", (8.2, 4.8, 0.28), (0, -1.75, 2.2), mr, 0.04, 1)
    slope_r.rotation_euler = (0.64, 0, 0)
    parent_to(slope_l, grp)
    parent_to(slope_r, grp)
    export_glb("arch_roof_gable_cutaway.glb", "arch")


def build_porch_deck():
    reset_scene()
    root = bpy.data.objects.new("arch_porch_deck_4x4", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Cedar", (0.58, 0.38, 0.22, 1.0), 0.78)
    parent_to(add_beveled_box("Porch_Deck", (4.0, 4.0, 0.5), (0, 0, 0.25), mw, 0.02, 1), root)
    parent_to(add_beveled_box("Porch_Rail", (4.0, 0.18, 0.14), (0, -1.9, 2.8), mw, 0.02, 1), root)
    export_glb("arch_porch_deck_4x4.glb", "arch")


def build_trim_foundation():
    reset_scene()
    root = bpy.data.objects.new("arch_trim_foundation_4", None)
    bpy.context.collection.objects.link(root)
    ms = make_mat("Mat_Stone", (0.60, 0.58, 0.55, 1.0), 0.90)
    parent_to(add_beveled_box("Foundation_Trim", (4.0, 0.6, 0.5), (0, 0, 0.25), ms, 0.02, 1), root)
    parent_to(add_collider_box("Collider_Box_01", (4.0, 0.6, 0.5), (0, 0, 0.25)), root)
    export_glb("arch_trim_foundation_4.glb", "arch")


if __name__ == "__main__":
    build_wall_corner_l()
    build_wall_tee()
    build_window_sash()
    build_floor_tile()
    build_staircase()
    build_roof_gable()
    build_porch_deck()
    build_trim_foundation()
