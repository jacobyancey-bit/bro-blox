import math, sys, os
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
    # 4x4 line posts (3.5 in actual) at both bay ends, rails fastened to their faces
    for i, px in enumerate((-1.855, 1.855)):
        parent_to(add_beveled_box(f"Post_0{i+1}", (0.29, 0.29, 3.25), (px, 0.205, 1.625), mw, 0.02, 1), root)
        # flat post cap keeps the end grain dry
        parent_to(add_beveled_box(f"Post_Cap_0{i+1}", (0.36, 0.36, 0.08), (px, 0.205, 3.29), mw, 0.02, 1), root)
    parent_to(add_collider_box("Collider_Box_01", (4.0, 0.5, 3.33), (0, 0.1, 1.665)), root)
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
    """4 ft shop counter: customer face, top with overhang, staff side has a drawer, two cabinet doors on butt
    hinges and an adjustable shelf behind them; recessed toe kick (36 in work height)."""
    reset_scene()
    root = bpy.data.objects.new("town_counter_shop_4", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Oak", (0.55, 0.34, 0.20, 1.0), 0.70)
    mb = make_mat("Mat_Brass", (0.78, 0.64, 0.36, 1.0), 0.38, 0.45)
    dk = make_mat("Mat_Shadow", (0.06, 0.05, 0.04, 1.0), 0.9)
    parent_to(add_beveled_box("Counter_Body", (3.94, 1.90, 2.55), (0, 0, 1.55), mw, 0.03, 2), root)
    parent_to(add_beveled_box("Toe_Kick", (3.80, 1.70, 0.28), (0, 0.06, 0.14), dk, 0.01, 1), root)
    parent_to(add_beveled_box("Counter_Top", (4.06, 2.04, 0.18), (0, 0, 2.91), mw, 0.03, 2), root)
    drw = add_beveled_box("Drawer_01", (1.35, 0.06, 0.42), (0.85, -0.98, 2.48), mw, 0.02, 2)
    set_origin_to_point(drw, (0.85, -0.98, 2.48)); parent_to(drw, root)
    parent_to(add_beveled_box("Drawer_Pull", (0.28, 0.08, 0.06), (0.85, -1.04, 2.48), mb, 0.01, 1), drw)
    for i, x in enumerate((-1.25, -0.35)):                       # pair of doors under the till side
        door = add_beveled_box(f"Door_0{i + 1}", (0.86, 0.06, 1.85), (x, -0.98, 1.27), mw, 0.02, 2)
        hx = x - 0.41 if i == 0 else x + 0.41
        set_origin_to_point(door, (hx, -0.98, 1.27)); parent_to(door, root)
        for hz in (0.55, 2.0):
            parent_to(add_beveled_box(f"Hinge_0{i + 1}_{'T' if hz > 1 else 'B'}", (0.05, 0.05, 0.25), (hx, -1.0, hz), mb, 0.005, 1), root)
        parent_to(add_beveled_box(f"Door_Pull_0{i + 1}", (0.06, 0.08, 0.3), (x + (0.3 if i == 0 else -0.3), -1.05, 1.7), mb, 0.01, 1), door)
    parent_to(add_beveled_box("Shelf_01", (1.75, 1.6, 0.06), (-0.8, 0.0, 1.25), mw, 0.01, 1), root)
    for idx, sx in enumerate([-1.2, 0.0, 1.2], 1):
        parent_to(add_empty(f"Socket_ItemPlace_0{idx}", (sx, 0, 3.0)), root)
    parent_to(add_empty("Socket_StandUse", (0, -2.0, 0)), root)
    parent_to(add_collider_box("Collider_Box_01", (4.0, 2.0, 3.0), (0, 0, 1.5)), root)
    export_glb("town_counter_shop_4.glb", "outdoor")


def build_town_awning():
    """4 ft storefront awning: a ledger board lag-bolted to the wall on two brackets, two projection arms, a front
    rail, striped canopy fabric over the frame and a scalloped-edge valance. Origin = wall face at the ledger top."""
    reset_scene()
    root = bpy.data.objects.new("town_awning_stripe_4", None)
    bpy.context.collection.objects.link(root)
    sage = make_mat("Mat_Awning_Sage", (0.42, 0.58, 0.48, 1.0), 0.88)
    cream = make_mat("Mat_Awning_Cream", (0.93, 0.9, 0.8, 1.0), 0.88)
    iron = make_mat("Mat_Awning_Frame", (0.16, 0.17, 0.18, 1.0), 0.45, 0.6)
    W, P, drop = 4.0, 2.6, 1.0                                  # width, projection, fall over the projection (ft)
    parent_to(add_beveled_box("Ledger_Rail", (W, 0.12, 0.2), (0, -0.06, -0.1), iron, 0.02, 1), root)
    for s in (-1, 1):
        x = s * (W / 2 - 0.15)
        parent_to(add_beveled_box(f"Wall_Bracket_{'L' if s < 0 else 'R'}", (0.3, 0.06, 0.5), (x, -0.03, -0.2), iron, 0.015, 1), root)
        for bz in (-0.05, -0.35):
            parent_to(add_beveled_box(f"Mount_Bolt_{'L' if s < 0 else 'R'}{int(-bz * 100)}", (0.06, 0.05, 0.06), (x, -0.08, bz), iron, 0.01, 1), root)
        arm = add_beveled_box(f"Frame_Arm_{'L' if s < 0 else 'R'}", (0.07, math.hypot(P, drop), 0.07), (x, -P / 2, -drop / 2 - 0.1), iron, 0.015, 1)
        arm.rotation_euler = (math.atan2(drop, P), 0, 0)
        parent_to(arm, root)
        brace = add_beveled_box(f"Frame_Brace_{'L' if s < 0 else 'R'}", (0.05, 1.3, 0.05), (x, -0.55, -0.85), iron, 0.01, 1)
        brace.rotation_euler = (-0.75, 0, 0)
        parent_to(brace, root)
    parent_to(add_beveled_box("Front_Rail", (W, 0.08, 0.08), (0, -P, -drop - 0.1), iron, 0.015, 1), root)
    n = 8                                                       # stripes run front-to-back across the canopy
    for i in range(n):
        sw = W / n
        st = add_beveled_box(f"Awning_Fabric_Stripe_{i:02d}", (sw, math.hypot(P, drop) + 0.05, 0.03), (-W / 2 + sw * (i + 0.5), -P / 2, -drop / 2 + 0.0), sage if i % 2 == 0 else cream, 0.005, 1)
        st.rotation_euler = (math.atan2(drop, P), 0, 0)
        parent_to(st, root)
    for i in range(n):                                          # valance hangs 8 in off the front rail, scallop tabs
        sw = W / n
        parent_to(add_beveled_box(f"Valance_Fabric_{i:02d}", (sw, 0.03, 0.55), (-W / 2 + sw * (i + 0.5), -P - 0.05, -drop - 0.4), sage if i % 2 == 0 else cream, 0.005, 1), root)
        tab = add_beveled_box(f"Valance_Tab_{i:02d}", (sw * 0.7, 0.03, 0.18), (-W / 2 + sw * (i + 0.5), -P - 0.05, -drop - 0.74), sage if i % 2 == 0 else cream, 0.08, 3)
        parent_to(tab, root)
    parent_to(add_empty("Mount_Wall", (0, 0, 0)), root)
    export_glb("town_awning_stripe_4.glb", "outdoor")


def build_town_sign():
    """Hanging blade sign: a wall plate held by four lag bolts, a scrolled iron arm, two eye bolts under the arm,
    S-hooks and short chains to two eye screws in the board top; the board has a routed border. Origin = wall face."""
    reset_scene()
    root = bpy.data.objects.new("town_sign_hanging", None)
    bpy.context.collection.objects.link(root)
    mi = make_mat("Mat_Iron", (0.20, 0.22, 0.24, 1.0), 0.58, 0.45)
    mw = make_mat("Mat_Sign_Oak", (0.58, 0.38, 0.22, 1.0), 0.72)
    mc = make_mat("Mat_Sign_Cream", (0.92, 0.86, 0.7, 1.0), 0.7)
    parent_to(add_beveled_box("Wall_Plate", (0.5, 0.05, 0.7), (0, -0.025, 1.5), mi, 0.015, 1), root)
    for bx in (-0.16, 0.16):
        for bz in (1.27, 1.73):
            parent_to(add_beveled_box(f"Lag_Bolt_{'L' if bx < 0 else 'R'}{'T' if bz > 1.5 else 'B'}", (0.06, 0.05, 0.06), (bx, -0.07, bz), mi, 0.01, 1), root)
    parent_to(add_beveled_box("Bracket_Arm", (0.1, 2.4, 0.1), (0, -1.25, 1.62), mi, 0.02, 1), root)
    sc = add_beveled_box("Bracket_Scroll", (0.06, 1.1, 0.06), (0, -0.55, 1.35), mi, 0.01, 1)
    sc.rotation_euler = (0.55, 0, 0)
    parent_to(sc, root)
    for j, y in enumerate((-0.45, -2.25)):
        parent_to(add_beveled_box(f"Eye_Bolt_{j}", (0.08, 0.08, 0.1), (0, y, 1.53), mi, 0.03, 2), root)
        for k in range(3):                                       # chain links
            parent_to(add_beveled_box(f"Chain_{j}_{k}", (0.04, 0.07, 0.1), (0, y, 1.43 - k * 0.09), mi, 0.02, 2), root)
        parent_to(add_beveled_box(f"S_Hook_{j}", (0.04, 0.06, 0.08), (0, y, 1.17), mi, 0.02, 2), root)
        parent_to(add_beveled_box(f"Eye_Screw_{j}", (0.05, 0.05, 0.06), (0, y, 1.1), mi, 0.02, 2), root)
    board = add_beveled_box("Sign_Board", (0.14, 2.1, 1.15), (0, -1.35, 0.5), mw, 0.03, 2)
    parent_to(board, root)
    for s in (-1, 1):
        parent_to(add_beveled_box(f"Sign_Face_Panel_{'F' if s < 0 else 'B'}", (0.02, 1.8, 0.85), (s * 0.075, -1.35, 0.5), mc, 0.01, 1), root)
    parent_to(add_empty("Mount_Wall", (0, 0, 1.5)), root)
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
