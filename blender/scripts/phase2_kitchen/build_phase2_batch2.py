import sys, os
sys.path.append(os.path.join(os.path.dirname(__file__), "..", "_shared"))
from table_kit import apron_frame  # noqa: E402
from hb_helpers import *


def build_cabinet_upper():
    reset_scene()
    root = bpy.data.objects.new("kit_cabinet_upper_2", None)
    bpy.context.collection.objects.link(root)
    mc = make_mat("Mat_Cab_Sage", (0.49, 0.61, 0.52, 1.0), 0.72)
    mb = make_mat("Mat_Brass", (0.78, 0.64, 0.36, 1.0), 0.38, 0.45)
    parent_to(add_beveled_box("Upper_Body", (2.0, 1.05, 2.5), (0, 0.02, 1.25), mc, 0.02, 2), root)
    dl = add_beveled_box("Cabinet_Door_L", (0.92, 0.08, 2.34), (-0.48, -0.52, 1.25), mc, 0.02, 2)
    set_origin_to_point(dl, (-0.94, -0.52, 1.25)); parent_to(dl, root)
    dr = add_beveled_box("Cabinet_Door_R", (0.92, 0.08, 2.34), (0.48, -0.52, 1.25), mc, 0.02, 2)
    set_origin_to_point(dr, (0.94, -0.52, 1.25)); parent_to(dr, root)
    parent_to(add_beveled_box("Pull_L", (0.06, 0.08, 0.32), (-0.10, -0.58, 0.55), mb, 0.01, 1), dl)
    parent_to(add_beveled_box("Pull_R", (0.06, 0.08, 0.32), (0.10, -0.58, 0.55), mb, 0.01, 1), dr)
    parent_to(add_empty("Socket_ItemPlace_01", (-0.45, 0.0, 1.25)), root)
    parent_to(add_empty("Socket_ItemPlace_02", (0.45, 0.0, 1.25)), root)
    export_glb("kit_cabinet_upper_2.glb", "kitchen")


def build_counter_sink():
    reset_scene()
    root = bpy.data.objects.new("kit_counter_sink_3", None)
    bpy.context.collection.objects.link(root)
    mc = make_mat("Mat_Cab_Sage", (0.49, 0.61, 0.52, 1.0), 0.72)
    mw = make_mat("Mat_Counter_Oak", (0.62, 0.42, 0.26, 1.0), 0.62)
    mb = make_mat("Mat_Brass", (0.78, 0.64, 0.36, 1.0), 0.35, 0.45)
    parent_to(add_beveled_box("Sink_Body", (2.94, 1.90, 2.82), (0, 0.04, 1.41), mc, 0.025, 2), root)
    parent_to(add_beveled_box("Sink_Top", (3.04, 2.02, 0.18), (0, 0, 2.91), mw, 0.03, 2), root)
    dl = add_beveled_box("Cabinet_Door_L", (1.36, 0.09, 2.25), (-0.70, -0.92, 1.48), mc, 0.02, 2)
    set_origin_to_point(dl, (-1.38, -0.92, 1.48)); parent_to(dl, root)
    dr = add_beveled_box("Cabinet_Door_R", (1.36, 0.09, 2.25), (0.70, -0.92, 1.48), mc, 0.02, 2)
    set_origin_to_point(dr, (1.38, -0.92, 1.48)); parent_to(dr, root)
    parent_to(add_cylinder("Faucet_Post", 0.07, 0.55, (0, 0.68, 3.25), (0, 0, 0), mb), root)
    parent_to(add_beveled_box("Faucet_Spout", (0.09, 0.55, 0.09), (0, 0.42, 3.48), mb, 0.02, 2), root)
    fh = add_beveled_box("Faucet_Handle", (0.18, 0.06, 0.06), (0.18, 0.68, 3.30), mb, 0.01, 1)
    set_origin_to_point(fh, (0.09, 0.68, 3.30)); parent_to(fh, root)
    parent_to(add_empty("Faucet_Water_Socket", (0, 0.16, 3.42)), root)
    parent_to(add_empty("Socket_StandUse", (0, -2.0, 0)), root)
    parent_to(add_empty("Socket_ItemPlace_01", (1.1, 0.0, 3.0)), root)
    parent_to(add_collider_box("Collider_Box_01", (3.0, 2.0, 3.0), (0, 0, 1.5)), root)
    export_glb("kit_counter_sink_3.glb", "kitchen")


def build_table_dining():
    reset_scene()
    root = bpy.data.objects.new("kit_table_dining_4", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Oak", (0.58, 0.37, 0.22, 1.0), 0.68)
    parent_to(add_beveled_box("Table_Top", (5.0, 3.0, 0.22), (0, 0, 2.39), mw, 0.04, 2), root)
    for i, (lx, ly) in enumerate([(-2.15, -1.15), (2.15, -1.15), (-2.15, 1.15), (2.15, 1.15)], 1):
        parent_to(add_beveled_box(f"Table_Leg_0{i}", (0.28, 0.28, 2.28), (lx, ly, 1.14), mw, 0.04, 2), root)
    # 4 in x 7/8 in aprons join the legs under the 2.28 ft top underside (shared table kit)
    apron_frame(root, [(-2.15, -1.15), (2.15, -1.15), (-2.15, 1.15), (2.15, 1.15)], 0.28, 2.28, h=4 / 12, t=0.875 / 12, mat=mw)
    for idx, (sx, sy) in enumerate([(-1.2, -0.6), (1.2, -0.6), (-1.2, 0.6), (1.2, 0.6)], 1):
        parent_to(add_empty(f"Socket_ItemPlace_0{idx}", (sx, sy, 2.50)), root)
    parent_to(add_collider_box("Collider_Box_01", (5.0, 3.0, 2.5), (0, 0, 1.25)), root)
    export_glb("kit_table_dining_4.glb", "kitchen")


def build_chair_dining():
    reset_scene()
    root = bpy.data.objects.new("kit_chair_dining", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Oak", (0.58, 0.37, 0.22, 1.0), 0.68)
    mc = make_mat("Mat_Cushion_Cream", (0.93, 0.89, 0.82, 1.0), 0.86)
    for i, (lx, ly) in enumerate([(-0.62, -0.62), (0.62, -0.62), (-0.62, 0.62), (0.62, 0.62)], 1):
        h = 2.9 if ly > 0 else 1.42
        parent_to(add_beveled_box(f"Chair_Leg_0{i}", (0.16, 0.16, h), (lx, ly, h * 0.5), mw, 0.025, 2), root)
    parent_to(add_beveled_box("Chair_Seat", (1.48, 1.48, 0.18), (0, 0, 1.41), mc, 0.04, 2), root)
    parent_to(add_beveled_box("Chair_Back", (1.42, 0.14, 0.65), (0, 0.62, 2.48), mw, 0.03, 2), root)
    parent_to(add_empty("Socket_Seat_01", (0, 0, 1.50)), root)
    parent_to(add_collider_box("Collider_Box_01", (1.5, 1.6, 2.9), (0, 0, 1.45)), root)
    export_glb("kit_chair_dining.glb", "kitchen")


if __name__ == "__main__":
    build_cabinet_upper()
    build_counter_sink()
    build_table_dining()
    build_chair_dining()
