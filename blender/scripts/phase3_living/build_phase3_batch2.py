import sys, os, math
sys.path.append(os.path.join(os.path.dirname(__file__), "..", "_shared"))
from table_kit import apron_frame  # noqa: E402
from hb_helpers import *


def build_armchair():
    reset_scene()
    root = bpy.data.objects.new("liv_armchair_cozy", None)
    bpy.context.collection.objects.link(root)
    mf = make_mat("Mat_Linen_Sage", (0.52, 0.64, 0.56, 1.0), 0.88)
    mw = make_mat("Mat_Oak", (0.55, 0.34, 0.20, 1.0), 0.68)
    for i, (lx, ly) in enumerate([(-1.05, -1.05), (1.05, -1.05), (-1.05, 1.05), (1.05, 1.05)], 1):
        parent_to(add_beveled_box(f"Leg_0{i}", (0.24, 0.24, 0.35), (lx, ly, 0.175), mw, 0.03, 2), root)
    parent_to(add_beveled_box("Armchair_Base", (2.8, 2.75, 0.65), (0, 0, 0.675), mf, 0.08, 3), root)
    parent_to(add_beveled_box("Armchair_L", (0.55, 2.75, 1.55), (-1.12, 0, 1.425), mf, 0.10, 3), root)
    parent_to(add_beveled_box("Armchair_R", (0.55, 2.75, 1.55), (1.12, 0, 1.425), mf, 0.10, 3), root)
    parent_to(add_beveled_box("Armchair_Back", (1.8, 0.65, 1.85), (0, 1.05, 1.875), mf, 0.12, 3), root)
    parent_to(add_beveled_box("Armchair_Cushion", (1.72, 2.05, 0.55), (0, -0.32, 1.275), mf, 0.12, 3), root)
    from lathe import welt_loop
    parent_to(welt_loop("Armchair_Cushion_Welt", (0, -0.32, 1.275 + 0.275 - 0.07), 1.64, 1.97, 0.02, mf, corner=0.16), root)
    parent_to(add_empty("Socket_Seat_01", (0, -0.32, 1.55)), root)
    parent_to(add_collider_box("Collider_Box_01", (2.8, 2.8, 2.9), (0, 0, 1.45)), root)
    export_glb("liv_armchair_cozy.glb", "living")


def build_coffee_table():
    reset_scene()
    root = bpy.data.objects.new("liv_table_coffee", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Oak", (0.55, 0.34, 0.20, 1.0), 0.68)
    parent_to(add_beveled_box("Coffee_Top", (3.5, 2.0, 0.18), (0, 0, 1.31), mw, 0.04, 2), root)
    for i, (lx, ly) in enumerate([(-1.45, -0.75), (1.45, -0.75), (-1.45, 0.75), (1.45, 0.75)], 1):
        parent_to(add_beveled_box(f"Leg_0{i}", (0.20, 0.20, 1.22), (lx, ly, 0.61), mw, 0.03, 2), root)
    # 3 in aprons; the front one opens for the drawer (shared table kit)
    apron_frame(root, [(-1.45, -0.75), (1.45, -0.75), (-1.45, 0.75), (1.45, 0.75)], 0.20, 1.22, h=3 / 12, t=0.75 / 12, mat=mw, drawer_gap=1.46)
    drw = add_beveled_box("Drawer_01", (1.4, 1.2, 0.26), (0, -0.25, 1.05), mw, 0.02, 2)
    set_origin_to_point(drw, (0, -0.85, 1.05)); parent_to(drw, root)
    parent_to(add_empty("Socket_ItemPlace_01", (-0.8, 0, 1.40)), root)
    parent_to(add_empty("Socket_ItemPlace_02", (0.8, 0, 1.40)), root)
    parent_to(add_collider_box("Collider_Box_01", (3.5, 2.0, 1.4), (0, 0, 0.7)), root)
    export_glb("liv_table_coffee.glb", "living")


def build_bookshelf():
    reset_scene()
    root = bpy.data.objects.new("liv_bookshelf_tall", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Oak", (0.52, 0.32, 0.19, 1.0), 0.72)
    parent_to(add_beveled_box("Side_L", (0.16, 1.1, 6.5), (-1.42, 0, 3.25), mw, 0.02, 1), root)
    parent_to(add_beveled_box("Side_R", (0.16, 1.1, 6.5), (1.42, 0, 3.25), mw, 0.02, 1), root)
    parent_to(add_beveled_box("Back", (2.84, 0.10, 6.5), (0, 0.50, 3.25), mw, 0.01, 1), root)
    for i, sz in enumerate([0.25, 1.65, 3.05, 4.45, 5.85, 6.42], 1):
        parent_to(add_beveled_box(f"Shelf_0{i}", (2.84, 1.05, 0.14), (0, 0, sz), mw, 0.02, 1), root)
        if i <= 4:
            parent_to(add_empty(f"Socket_ItemPlace_0{i}", (0, 0, sz + 0.07)), root)
    parent_to(add_collider_box("Collider_Box_01", (3.0, 1.1, 6.5), (0, 0, 3.25)), root)
    export_glb("liv_bookshelf_tall.glb", "living")


def build_desk():
    reset_scene()
    root = bpy.data.objects.new("liv_desk_study", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Oak", (0.56, 0.36, 0.22, 1.0), 0.68)
    mb = make_mat("Mat_Brass", (0.78, 0.64, 0.36, 1.0), 0.38, 0.45)
    parent_to(add_beveled_box("Desk_Top", (4.0, 2.0, 0.16), (0, 0, 2.42), mw, 0.03, 2), root)
    for i, (lx, ly) in enumerate([(-1.82, -0.82), (1.82, -0.82), (-1.82, 0.82), (1.82, 0.82)], 1):
        parent_to(add_beveled_box(f"Leg_0{i}", (0.18, 0.18, 2.34), (lx, ly, 1.17), mw, 0.02, 2), root)
    for idx, dx in enumerate([-0.9, 0.9], 1):
        d = add_beveled_box(f"Drawer_0{idx}", (1.6, 1.5, 0.36), (dx, -0.18, 2.16), mw, 0.02, 2)
        set_origin_to_point(d, (dx, -0.92, 2.16)); parent_to(d, root)
        parent_to(add_beveled_box(f"Pull_0{idx}", (0.28, 0.08, 0.06), (dx, -0.98, 2.16), mb, 0.01, 1), d)
    parent_to(add_empty("Socket_ItemPlace_01", (-1.0, 0, 2.50)), root)
    parent_to(add_empty("Socket_ItemPlace_02", (1.0, 0, 2.50)), root)
    parent_to(add_collider_box("Collider_Box_01", (4.0, 2.0, 2.5), (0, 0, 1.25)), root)
    export_glb("liv_desk_study.glb", "living")


def build_floor_lamp():
    reset_scene()
    root = bpy.data.objects.new("liv_lamp_floor", None)
    bpy.context.collection.objects.link(root)
    mb = make_mat("Mat_Brass", (0.78, 0.64, 0.36, 1.0), 0.38, 0.45)
    ms = make_mat("Mat_Shade", (0.96, 0.92, 0.84, 1.0), 0.88)
    ml = make_mat("Mat_Bulb", (1.0, 0.92, 0.70, 1.0), 0.25, emission=(1.0, 0.88, 0.60, 1.0), emission_strength=2.2)
    parent_to(add_cylinder("Lamp_Base", 0.55, 0.14, (0, 0, 0.07), (0, 0, 0), mb), root)
    parent_to(add_cylinder("Lamp_Pole", 0.06, 4.4, (0, 0, 2.27), (0, 0, 0), mb), root)
    # Depth (floor_lamp card): socket shell + harp + finial, rolled-hem lathe shade with seam, shared cord kit
    from lathe import lathe, sweep
    import cords as K
    mc = make_mat("Mat_Cord_Cream", (0.88, 0.85, 0.78, 1.0), 0.6)
    mm = make_mat("Mat_Blade_Nickel", (0.75, 0.75, 0.73, 1.0), 0.3, 0.9)
    parent_to(lathe("Socket_Shell", [(0.0, 4.45), (0.05, 4.45), (0.07, 4.47), (0.072, 4.6), (0.058, 4.62), (0.0, 4.62)],
                    mb, segs=32), root)
    for sx in (-1, 1):
        parent_to(sweep(f"Harp_Wire_{'L' if sx < 0 else 'R'}",
                        [(sx * 0.07, 0, 4.48), (sx * 0.2, 0, 4.58), (sx * 0.23, 0, 4.85), (sx * 0.16, 0, 5.1),
                         (sx * 0.04, 0, 5.2), (0, 0, 5.21)], 0.01, mb, segs=8), root)
    parent_to(lathe("Finial_Knob", [(0.0, 5.2), (0.025, 5.2), (0.035, 5.24), (0.055, 5.29), (0.035, 5.34), (0.0, 5.35)],
                    mb, segs=32), root)
    shade = lathe("Lamp_Shade", [(0.602, 4.292), (0.614, 4.302), (0.606, 4.32), (0.39, 5.18), (0.395, 5.192),
                                 (0.383, 5.2), (0.377, 5.188), (0.59, 4.315), (0.592, 4.298)], ms, segs=64, closed=True)
    parent_to(shade, root)
    seam = add_cylinder("Shade_Seam", 0.005, 0.89, (0, 0.497, 4.75), (-0.24, 0, 0), ms)
    parent_to(seam, root)
    for o in K.corded((0.0, 0.55 * 12 - 0.1, 0.8), "y", "nema_1_15p", {"cord": mc, "metal": mm, "plug": mc}, floor_z=0.0):
        parent_to(o, root)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.14, location=(0, 0, 4.55))
    bulb = bpy.context.active_object; bulb.name = "Lamp_Bulb_Emissive"; bulb.data.materials.append(ml); parent_to(bulb, root)
    parent_to(add_cylinder("Switch_Toggle", 0.035, 0.18, (0.14, -0.02, 4.20), (0, 0, 0), mb), root)
    parent_to(add_collider_box("Collider_Box_01", (1.2, 1.2, 5.2), (0, 0, 2.6)), root)
    export_glb("liv_lamp_floor.glb", "living")


def build_wall_switch():
    reset_scene()
    root = bpy.data.objects.new("liv_switch_wall", None)
    bpy.context.collection.objects.link(root)
    mp = make_mat("Mat_Plate", (0.95, 0.93, 0.89, 1.0), 0.65)
    parent_to(add_beveled_box("Switch_Plate", (0.25, 0.05, 0.40), (0, -0.025, 0), mp, 0.01, 1), root)
    tog = add_beveled_box("Switch_Toggle", (0.06, 0.08, 0.14), (0, -0.06, 0), mp, 0.01, 1)
    set_origin_to_point(tog, (0, -0.04, 0)); parent_to(tog, root)
    # two #6-32 oval-head plate screws on the 3-9/32 in strap centres (depth card wall_switch)
    for i, z in enumerate((-0.137, 0.137)):
        parent_to(add_cylinder(f"Plate_Screw_{i}", 0.012, 0.01, (0, -0.053, z), (math.pi / 2, 0, 0), mp, 32), root)
    export_glb("liv_switch_wall.glb", "living")


def build_frame_art():
    reset_scene()
    root = bpy.data.objects.new("liv_frame_art", None)
    bpy.context.collection.objects.link(root)
    mw = make_mat("Mat_Oak", (0.52, 0.32, 0.18, 1.0), 0.68)
    mc = make_mat("Mat_Canvas", (0.82, 0.78, 0.68, 1.0), 0.90)
    parent_to(add_beveled_box("Frame_Outer", (2.0, 0.12, 1.5), (0, -0.06, 0), mw, 0.02, 2), root)
    parent_to(add_beveled_box("Frame_Canvas", (1.68, 0.04, 1.18), (0, -0.11, 0), mc, 0.005, 1), root)
    export_glb("liv_frame_art.glb", "living")


def build_rug():
    reset_scene()
    root = bpy.data.objects.new("liv_rug_woven_6x4", None)
    bpy.context.collection.objects.link(root)
    mr = make_mat("Mat_Rug_Woven", (0.84, 0.74, 0.62, 1.0), 0.92)
    parent_to(add_beveled_box("Rug_Body", (6.0, 4.0, 0.04), (0, 0, 0.02), mr, 0.015, 1), root)
    export_glb("liv_rug_woven_6x4.glb", "living")


if __name__ == "__main__":
    build_armchair()
    build_coffee_table()
    build_bookshelf()
    build_desk()
    build_floor_lamp()
    build_wall_switch()
    build_frame_art()
    build_rug()
