import os
import sys
import math
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (  # noqa: E402
    reset_scene, make_mat, add_pillowy_box,
    add_empty, add_collider_box, set_origin_to_point, parent_to, export_glb,
)

OUT = os.path.join(REPO_ROOT, "public", "models", "phase12_vehicles")
os.makedirs(OUT, exist_ok=True)


def mats():
    return {
        "paint": make_mat("Body_Paint_SlateBlue", (0.28, 0.40, 0.52, 1.0), roughness=0.34, metallic=0.18),
        "glass": make_mat("Glass_Tint_Auto", (0.28, 0.38, 0.46, 0.38), roughness=0.10, metallic=0.12, alpha=0.38),
        "liner": make_mat("Accent_BedLiner_Dark", (0.14, 0.15, 0.17, 1.0), roughness=0.78),
        "trim": make_mat("Accent_Trim_Black", (0.16, 0.17, 0.19, 1.0), roughness=0.60),
        "wood": make_mat("Body_Wood_Plank", (0.58, 0.40, 0.24, 1.0), roughness=0.62),
        "hw": make_mat("Hardware_Chrome_Trim", (0.78, 0.80, 0.84, 1.0), roughness=0.24, metallic=0.88),
        "canopy": make_mat("Body_Fiberglass_Cream", (0.88, 0.86, 0.80, 1.0), roughness=0.34),
    }


def finish(root, aid, size, center):
    parent_to(add_collider_box("Collider_Box_01", size, center), root)
    export_glb(os.path.join(OUT, f"{aid}.glb"))


def _build_open_cab(aid, cab_len, door_len, rear_ext=0.0):
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    half_y = cab_len * 0.5

    floor = add_pillowy_box("Body_CabFloor", (5.92, cab_len, 0.24), (0, 0, 0.12), m["trim"], bevel_width=0.06, segments=3)
    firewall = add_pillowy_box("Body_CabFirewall", (5.95, 0.52, 1.98), (0, -half_y + 0.26, 1.02), m["paint"], bevel_width=0.18, segments=4)
    rear_wall = add_pillowy_box("Body_CabRearWall", (5.95, 0.42, 2.02), (0, half_y - 0.21, 1.04), m["paint"], bevel_width=0.18, segments=4)
    rocker_l = add_pillowy_box("Body_Rocker_L", (0.34, cab_len - 0.15, 0.36), (-2.84, 0, 0.20), m["paint"], bevel_width=0.09, segments=4)
    rocker_r = add_pillowy_box("Body_Rocker_R", (0.34, cab_len - 0.15, 0.36), (2.84, 0, 0.20), m["paint"], bevel_width=0.09, segments=4)

    roof = add_pillowy_box("Body_CabRoof", (5.58, cab_len - 0.55, 0.38), (0, 0.22, 3.74), m["paint"], bevel_width=0.16, segments=5)
    p_fl = add_pillowy_box("Body_Pillar_FL", (0.26, 0.28, 1.92), (-2.72, -half_y + 0.65, 2.86), m["paint"], bevel_width=0.08, segments=3)
    p_fl.rotation_euler = (math.radians(-16), 0, 0)
    p_fr = add_pillowy_box("Body_Pillar_FR", (0.26, 0.28, 1.92), (2.72, -half_y + 0.65, 2.86), m["paint"], bevel_width=0.08, segments=3)
    p_fr.rotation_euler = (math.radians(-16), 0, 0)
    p_rl = add_pillowy_box("Body_Pillar_RL", (0.30, 0.34, 1.82), (-2.74, half_y - 0.26, 2.86), m["paint"], bevel_width=0.08, segments=3)
    p_rr = add_pillowy_box("Body_Pillar_RR", (0.30, 0.34, 1.82), (2.74, half_y - 0.26, 2.86), m["paint"], bevel_width=0.08, segments=3)

    ws = add_pillowy_box("Glass_Windshield", (5.12, 0.10, 1.62), (0, -half_y + 0.58, 2.86), m["glass"], bevel_width=0.03, segments=3)
    ws.rotation_euler = (math.radians(-16), 0, 0)
    rw = add_pillowy_box("Glass_RearWindow", (4.92, 0.10, 1.42), (0, half_y - 0.18, 2.88), m["glass"], bevel_width=0.03, segments=3)

    objs = [floor, firewall, rear_wall, rocker_l, rocker_r, roof, p_fl, p_fr, p_rl, p_rr, ws, rw]

    if rear_ext > 0.2:
        rq_y = half_y - 0.35 - rear_ext * 0.5
        objs.append(add_pillowy_box("Body_RearQuarter_L", (0.26, rear_ext, 1.80), (-2.88, rq_y, 1.12), m["paint"], bevel_width=0.10, segments=4))
        objs.append(add_pillowy_box("Body_RearQuarter_R", (0.26, rear_ext, 1.80), (2.88, rq_y, 1.12), m["paint"], bevel_width=0.10, segments=4))
        objs.append(add_pillowy_box("Glass_RearSide_L", (0.08, rear_ext - 0.2, 1.28), (-2.76, rq_y, 2.88), m["glass"], bevel_width=0.02, segments=2))
        objs.append(add_pillowy_box("Glass_RearSide_R", (0.08, rear_ext - 0.2, 1.28), (2.76, rq_y, 2.88), m["glass"], bevel_width=0.02, segments=2))

    door_front_y = -half_y + 0.56
    door_center_y = door_front_y + door_len * 0.5

    door_l = add_pillowy_box("Door_Leaf_Driver", (0.22, door_len, 1.78), (2.94, door_center_y, 1.24), m["paint"], bevel_width=0.08, segments=4)
    handle_l = add_pillowy_box("Hardware_DoorHandle_L", (0.10, 0.36, 0.12), (3.08, door_center_y + door_len * 0.34, 1.72), m["hw"], bevel_width=0.03, segments=3)
    win_l = add_pillowy_box("Glass_DoorWindow_L", (0.07, door_len - 0.36, 1.26), (2.86, door_center_y + 0.04, 2.76), m["glass"], bevel_width=0.02, segments=2)
    mirror_l = add_pillowy_box("Accent_Mirror_L", (0.46, 0.28, 0.34), (3.22, door_front_y + 0.36, 2.16), m["trim"], bevel_width=0.09, segments=4)
    for c in (handle_l, win_l, mirror_l):
        parent_to(c, door_l)
    set_origin_to_point(door_l, (2.94, door_front_y, 1.24))

    door_r = add_pillowy_box("Door_Leaf_Passenger", (0.22, door_len, 1.78), (-2.94, door_center_y, 1.24), m["paint"], bevel_width=0.08, segments=4)
    handle_r = add_pillowy_box("Hardware_DoorHandle_R", (0.10, 0.36, 0.12), (-3.08, door_center_y + door_len * 0.34, 1.72), m["hw"], bevel_width=0.03, segments=3)
    win_r = add_pillowy_box("Glass_DoorWindow_R", (0.07, door_len - 0.36, 1.26), (-2.86, door_center_y + 0.04, 2.76), m["glass"], bevel_width=0.02, segments=2)
    mirror_r = add_pillowy_box("Accent_Mirror_R", (0.46, 0.28, 0.34), (-3.22, door_front_y + 0.36, 2.16), m["trim"], bevel_width=0.09, segments=4)
    for c in (handle_r, win_r, mirror_r):
        parent_to(c, door_r)
    set_origin_to_point(door_r, (-2.94, door_front_y, 1.24))

    s_interior = add_empty("Socket_Interior", (0.0, door_center_y + 0.25, 0.24))
    s_seat = add_empty("Socket_Seat_01", (1.30, door_center_y + 0.15, 0.85))
    objs.extend([door_l, door_r, s_interior, s_seat])
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (6.1, cab_len + 0.1, 4.0), (0, 0, 2.0))


def build_cab_regular():
    _build_open_cab("mod_truck_cab_regular", cab_len=4.25, door_len=2.65, rear_ext=0.0)


def build_cab_extended():
    _build_open_cab("mod_truck_cab_extended", cab_len=5.15, door_len=2.65, rear_ext=1.25)


def build_bed_long():
    aid = "mod_truck_bed_long"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    floor = add_pillowy_box("Accent_BedFloor", (5.6, 8.0, 0.28), (0, 0, 0.14), m["liner"], bevel_width=0.08, segments=4)
    wall_f = add_pillowy_box("Body_BedFront", (5.95, 0.34, 1.85), (0, -3.88, 1.05), m["paint"], bevel_width=0.14, segments=4)
    wall_l = add_pillowy_box("Body_BedSide_L", (0.42, 8.0, 1.85), (-2.80, 0, 1.05), m["paint"], bevel_width=0.16, segments=5)
    wall_r = add_pillowy_box("Body_BedSide_R", (0.42, 8.0, 1.85), (2.80, 0, 1.05), m["paint"], bevel_width=0.16, segments=5)
    tailgate = add_pillowy_box("Door_Leaf_Tailgate", (5.34, 0.28, 1.72), (0, 3.92, 1.02), m["paint"], bevel_width=0.12, segments=4)
    latch = add_pillowy_box("Hardware_TailgateLatch", (0.64, 0.10, 0.14), (0, 4.06, 1.66), m["hw"], bevel_width=0.03, segments=3)
    parent_to(latch, tailgate)
    set_origin_to_point(tailgate, (0, 3.92, 0.16))
    s_cargo = add_empty("Socket_ItemPlace_01", (0.0, 0.0, 0.28))
    for o in (floor, wall_f, wall_l, wall_r, tailgate, s_cargo):
        parent_to(o, root)
    finish(root, aid, (6.05, 8.1, 1.98), (0, 0, 0.99))


def build_bed_flatbed():
    aid = "mod_truck_bed_flatbed"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    deck = add_pillowy_box("Body_FlatDeck", (6.4, 8.0, 0.34), (0, 0, 0.17), m["wood"], bevel_width=0.10, segments=4)
    headache = add_pillowy_box("Hardware_HeadacheRack", (6.3, 0.26, 2.8), (0, -3.86, 1.72), m["liner"], bevel_width=0.08, segments=4)
    rail_l = add_pillowy_box("Body_StakeRail_L", (0.18, 7.6, 0.85), (-3.12, 0.1, 0.74), m["wood"], bevel_width=0.06, segments=4)
    rail_r = add_pillowy_box("Body_StakeRail_R", (0.18, 7.6, 0.85), (3.12, 0.1, 0.74), m["wood"], bevel_width=0.06, segments=4)
    s_cargo = add_empty("Socket_ItemPlace_01", (0.0, 0.0, 0.34))
    for o in (deck, headache, rail_l, rail_r, s_cargo):
        parent_to(o, root)
    finish(root, aid, (6.5, 8.1, 3.12), (0, 0, 1.56))


def build_suv_rear_canopy():
    aid = "mod_suv_rear_canopy"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    lower = add_pillowy_box("Body_CamperLower", (6.0, 6.8, 1.95), (0, 0.3, 1.00), m["canopy"], bevel_width=0.28, segments=5)
    shell = add_pillowy_box("Body_CamperShell", (5.55, 6.4, 1.95), (0, 0.3, 2.86), m["canopy"], bevel_width=0.34, segments=5)
    win_l = add_pillowy_box("Glass_SideWindow_L", (0.14, 4.8, 1.18), (-2.76, 0.3, 2.90), m["glass"], bevel_width=0.05, segments=3)
    win_r = add_pillowy_box("Glass_SideWindow_R", (0.14, 4.8, 1.18), (2.76, 0.3, 2.90), m["glass"], bevel_width=0.05, segments=3)
    hatch = add_pillowy_box("Lid_Hinge_Liftgate", (5.1, 0.16, 1.65), (0, 3.46, 2.86), m["glass"], bevel_width=0.06, segments=4)
    set_origin_to_point(hatch, (0, 3.46, 3.68))
    s_top = add_empty("Socket_ItemPlace_01", (0.0, 0.3, 3.88))
    for o in (lower, shell, win_l, win_r, hatch, s_top):
        parent_to(o, root)
    finish(root, aid, (6.0, 6.9, 3.88), (0, 0.3, 1.94))


def main():
    builders = [
        build_cab_regular,
        build_cab_extended,
        build_bed_long,
        build_bed_flatbed,
        build_suv_rear_canopy,
    ]
    for b in builders:
        b()
    print(f"[phase12_vehicles] Built {len(builders)} batch-2 cab/bed/canopy modules.")


if __name__ == "__main__":
    main()
