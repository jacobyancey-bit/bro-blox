import sys, os
sys.path.append(os.path.join(os.path.dirname(__file__), "..", "_shared"))
from hb_helpers import *


def build_fence_picket():
    reset_scene()
    root = bpy.data.objects.new("ext_fence_picket_4", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Whitewash", (0.93, 0.90, 0.84, 1.0), 0.80)
    parent_to(add_beveled_box("Rail_Bot", (4.0, 0.12, 0.18), (0, 0, 0.70), mw, 0.02, 1), root)
    parent_to(add_beveled_box("Rail_Top", (4.0, 0.12, 0.18), (0, 0, 2.15), mw, 0.02, 1), root)
    for i in range(8):
        px = -1.75 + i * 0.50
        parent_to(add_beveled_box(f"Picket_0{i+1}", (0.28, 0.10, 2.95), (px, -0.06, 1.475), mw, 0.02, 1), root)
    parent_to(add_collider_box("Collider_Box_01", (4.0, 0.25, 3.0), (0, 0, 1.5)), root)
    export_glb("ext_fence_picket_4.glb", "outdoor")


def build_garden_wall():
    reset_scene()
    root = bpy.data.objects.new("ext_wall_garden_stone_4", None)
    bpy.context.collection.objects.link(root)
    ms = make_mat("Mat_Stone", (0.62, 0.60, 0.56, 1.0), 0.90)
    parent_to(add_beveled_box("Wall_Body", (4.0, 0.8, 2.2), (0, 0, 1.1), ms, 0.04, 2), root)
    parent_to(add_beveled_box("Wall_Cap", (4.1, 0.94, 0.3), (0, 0, 2.35), ms, 0.04, 2), root)
    parent_to(add_collider_box("Collider_Box_01", (4.0, 0.8, 2.5), (0, 0, 1.25)), root)
    export_glb("ext_wall_garden_stone_4.glb", "outdoor")


def build_picnic_table():
    reset_scene()
    root = bpy.data.objects.new("ext_table_picnic", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Cedar", (0.58, 0.38, 0.22, 1.0), 0.76)
    parent_to(add_beveled_box("Picnic_Top", (6.0, 2.6, 0.20), (0, 0, 2.40), mw, 0.03, 2), root)
    parent_to(add_beveled_box("Bench_F", (6.0, 0.95, 0.16), (0, -2.02, 1.42), mw, 0.03, 2), root)
    parent_to(add_beveled_box("Bench_B", (6.0, 0.95, 0.16), (0, 2.02, 1.42), mw, 0.03, 2), root)
    for i, lx in enumerate([-2.2, 2.2], 1):
        parent_to(add_beveled_box(f"Support_0{i}", (0.28, 4.6, 2.32), (lx, 0, 1.16), mw, 0.03, 1), root)
    for idx, (sx, sy) in enumerate([(-1.5, -2.02), (1.5, -2.02), (-1.5, 2.02), (1.5, 2.02)], 1):
        parent_to(add_empty(f"Socket_Seat_0{idx}", (sx, sy, 1.50)), root)
    for idx, sx in enumerate([-1.8, 0.0, 1.8], 1):
        parent_to(add_empty(f"Socket_ItemPlace_0{idx}", (sx, 0, 2.50)), root)
    parent_to(add_collider_box("Collider_Box_01", (6.0, 5.0, 2.5), (0, 0, 1.25)), root)
    export_glb("ext_table_picnic.glb", "outdoor")


def build_planter():
    reset_scene()
    root = bpy.data.objects.new("ext_planter_box", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Cedar", (0.58, 0.36, 0.22, 1.0), 0.78)
    md = make_mat("Mat_Soil", (0.28, 0.20, 0.14, 1.0), 0.95)
    parent_to(add_beveled_box("Planter_Box", (2.5, 1.2, 1.5), (0, 0, 0.75), mw, 0.04, 2), root)
    parent_to(add_beveled_box("Planter_Soil", (2.25, 0.95, 0.18), (0, 0, 1.42), md, 0.02, 1), root)
    parent_to(add_empty("Socket_ItemPlace_01", (-0.6, 0, 1.51)), root)
    parent_to(add_empty("Socket_ItemPlace_02", (0.6, 0, 1.51)), root)
    parent_to(add_collider_box("Collider_Box_01", (2.5, 1.2, 1.5), (0, 0, 0.75)), root)
    export_glb("ext_planter_box.glb", "outdoor")


def build_lantern_post():
    reset_scene()
    root = bpy.data.objects.new("ext_lantern_post", None)
    bpy.context.collection.objects.link(root)
    mi = make_mat("Mat_Iron", (0.20, 0.22, 0.24, 1.0), 0.58, 0.45)
    ml = make_mat("Mat_Bulb", (1.0, 0.88, 0.58, 1.0), 0.25, emission=(1.0, 0.82, 0.48, 1.0), emission_strength=2.5)
    parent_to(add_cylinder("Post_Base", 0.36, 0.6, (0, 0, 0.3), (0, 0, 0), mi), root)
    parent_to(add_cylinder("Post_Pole", 0.12, 6.2, (0, 0, 3.4), (0, 0, 0), mi), root)
    # Lantern: cap + pan + 4 corner posts framing 4 seeded-glass panes around the bulb
    mg = make_mat("Mat_Lantern_Glass", (0.95, 0.92, 0.82, 1.0), 0.08, emission=(1.0, 0.85, 0.55, 1.0), emission_strength=0.6)
    parent_to(add_beveled_box("Lantern_Cage_Cap", (0.86, 0.86, 0.14), (0, 0, 7.26), mi, 0.03, 3), root)
    parent_to(add_cylinder("Lantern_Cage_Finial", 0.05, 0.22, (0, 0, 7.44), (0, 0, 0), mi), root)
    parent_to(add_beveled_box("Lantern_Cage_Pan", (0.78, 0.78, 0.1), (0, 0, 6.43), mi, 0.03, 3), root)
    for i, (px, py) in enumerate([(-0.36, -0.36), (0.36, -0.36), (-0.36, 0.36), (0.36, 0.36)]):
        parent_to(add_beveled_box(f"Lantern_Cage_Post_{i}", (0.06, 0.06, 0.76), (px, py, 6.85), mi, 0.015, 3), root)
    for i, (cx, cy, sx, sy) in enumerate([(0, -0.355, 0.66, 0.02), (0, 0.355, 0.66, 0.02), (-0.355, 0, 0.02, 0.66), (0.355, 0, 0.02, 0.66)]):
        parent_to(add_beveled_box(f"Lantern_Glass_Pane_{i}", (sx, sy, 0.72), (cx, cy, 6.85), mg, 0.005, 3), root)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.24, location=(0, 0, 6.85))
    b = bpy.context.active_object; b.name = "Lamp_Bulb_Emissive"; b.data.materials.append(ml); parent_to(b, root)
    parent_to(add_beveled_box("Switch_Toggle", (0.10, 0.10, 0.20), (0, -0.18, 4.0), mi, 0.01, 1), root)
    parent_to(add_collider_box("Collider_Box_01", (1.0, 1.0, 7.5), (0, 0, 3.75)), root)
    export_glb("ext_lantern_post.glb", "outdoor")


def build_town_counter():
    reset_scene()
    root = bpy.data.objects.new("town_counter_shop_4", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Oak", (0.55, 0.34, 0.20, 1.0), 0.70)
    mb = make_mat("Mat_Brass", (0.78, 0.64, 0.36, 1.0), 0.38, 0.45)
    parent_to(add_beveled_box("Counter_Body", (3.94, 1.90, 2.82), (0, 0, 1.41), mw, 0.03, 2), root)
    parent_to(add_beveled_box("Counter_Top", (4.06, 2.04, 0.18), (0, 0, 2.91), mw, 0.03, 2), root)
    drw = add_beveled_box("Drawer_01", (1.35, 1.35, 0.42), (0.85, -0.32, 2.48), mw, 0.02, 2)
    set_origin_to_point(drw, (0.85, -0.98, 2.48)); parent_to(drw, root)
    parent_to(add_beveled_box("Pull", (0.28, 0.08, 0.06), (0.85, -1.04, 2.48), mb, 0.01, 1), drw)
    for idx, sx in enumerate([-1.2, 0.0, 1.2], 1):
        parent_to(add_empty(f"Socket_ItemPlace_0{idx}", (sx, 0, 3.0)), root)
    parent_to(add_empty("Socket_StandUse", (0, -2.0, 0)), root)
    parent_to(add_collider_box("Collider_Box_01", (4.0, 2.0, 3.0), (0, 0, 1.5)), root)
    export_glb("town_counter_shop_4.glb", "outdoor")


def build_town_awning():
    reset_scene()
    root = bpy.data.objects.new("town_awning_stripe_4", None)
    bpy.context.collection.objects.link(root)
    ma = make_mat("Mat_Awning_Sage", (0.42, 0.58, 0.48, 1.0), 0.88)
    awn = add_beveled_box("Awning_Body", (4.0, 2.8, 0.18), (0, -1.35, 0.55), ma, 0.04, 2)
    awn.rotation_euler = (-0.42, 0, 0)
    parent_to(awn, root)
    export_glb("town_awning_stripe_4.glb", "outdoor")


def build_town_sign():
    reset_scene()
    root = bpy.data.objects.new("town_sign_hanging", None)
    bpy.context.collection.objects.link(root)
    mi = make_mat("Mat_Iron", (0.20, 0.22, 0.24, 1.0), 0.58, 0.45)
    mw = make_mat("Mat_Sign_Oak", (0.58, 0.38, 0.22, 1.0), 0.72)
    parent_to(add_beveled_box("Bracket", (0.14, 2.4, 0.14), (0, -1.2, 1.5), mi, 0.02, 1), root)
    board = add_beveled_box("Sign_Board", (0.14, 2.1, 1.15), (0, -1.35, 0.65), mw, 0.03, 2)
    set_origin_to_point(board, (0, -1.35, 1.42)); parent_to(board, root)
    export_glb("town_sign_hanging.glb", "outdoor")


if __name__ == "__main__":
    build_fence_picket()
    build_garden_wall()
    build_picnic_table()
    build_planter()
    build_lantern_post()
    build_town_counter()
    build_town_awning()
    build_town_sign()
