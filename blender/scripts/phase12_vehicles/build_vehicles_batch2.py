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
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
import platform_layout  # noqa: E402  (platform standard -> bed / rear body fit the chassis)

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


def _build_open_cab(aid, cab_len, door_len, rear_ext=0.0):
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    half_y = cab_len * 0.5

    # Drivetrain opening (cab-local): wide section (bellhousing) from the front to y=-0.78, narrow (gearbox) to y=0.90.
    TUN_W_F, TUN_W_R, TUN_SPLIT, TUN_END, TUN_TOP_F, TUN_TOP_R, FW_HOLE_TOP = 0.81, 0.55, -0.78, 0.90, 1.50, 1.15, 1.90
    fw_back = -half_y + 0.52
    floor_pieces = []
    side_w = 2.96 - TUN_W_F
    for tag, sx in (("L", -1), ("R", 1)):
        floor_pieces.append(add_pillowy_box(f"Body_CabFloor_{tag}", (side_w, cab_len, 0.24), (sx * (TUN_W_F + side_w / 2), 0, 0.12), m["trim"], bevel_width=0.06, segments=3))
        floor_pieces.append(add_pillowy_box(f"Body_CabFloor_Mid{tag}", (TUN_W_F - TUN_W_R, half_y - TUN_SPLIT, 0.24), (sx * (TUN_W_R + (TUN_W_F - TUN_W_R) / 2), (TUN_SPLIT + half_y) / 2, 0.12), m["trim"], bevel_width=0.03, segments=3))
    floor_pieces.append(add_pillowy_box("Body_CabFloor_Rear", (2 * TUN_W_R, half_y - TUN_END, 0.24), (0, (TUN_END + half_y) / 2, 0.12), m["trim"], bevel_width=0.03, segments=3))
    floor = floor_pieces[0]
    fw_side = 2.975 - TUN_W_F
    firewall = add_pillowy_box("Body_CabFirewall", (fw_side, 0.52, 1.98), (-(TUN_W_F + fw_side / 2), -half_y + 0.26, 1.02), m["paint"], bevel_width=0.18, segments=4)
    firewall_r = add_pillowy_box("Body_CabFirewall_R", (fw_side, 0.52, 1.98), (TUN_W_F + fw_side / 2, -half_y + 0.26, 1.02), m["paint"], bevel_width=0.18, segments=4)
    firewall_top = add_pillowy_box("Body_CabFirewall_Top", (2 * TUN_W_F, 0.52, 2.01 - FW_HOLE_TOP), (0, -half_y + 0.26, (2.01 + FW_HOLE_TOP) / 2), m["paint"], bevel_width=0.04, segments=3)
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

    # Transmission tunnel (cab-local; sized from the drivetrain on Socket_Engine/Socket_Transmission):
    # bellhousing hump (top z 1.38 + clearance) from the firewall back face, then the lower gearbox section.
    # Hollow U-shaped tunnel shell (open underneath) over the floor opening: walls + top, 0.06 ft sheet.
    tunnel = []
    sheet = 0.06
    for sec, (w, y0, y1, top) in {"Front": (TUN_W_F, fw_back, TUN_SPLIT, TUN_TOP_F), "Rear": (TUN_W_R, TUN_SPLIT, TUN_END, TUN_TOP_R)}.items():
        ln, cy = y1 - y0, (y0 + y1) / 2
        tunnel.append(add_pillowy_box(f"Body_TransTunnel_{sec}_Top", (2 * w, ln, sheet), (0, cy, top - sheet / 2), m["trim"], bevel_width=0.02, segments=2))
        for tag, sx in (("L", -1), ("R", 1)):
            tunnel.append(add_pillowy_box(f"Body_TransTunnel_{sec}_Wall{tag}", (sheet, ln, top), (sx * (w - sheet / 2), cy, top / 2), m["trim"], bevel_width=0.02, segments=2))
    # step plate closing the front section's taller top down to the rear section, and the rear end cap
    tunnel.append(add_pillowy_box("Body_TransTunnel_Step", (2 * TUN_W_F, sheet, TUN_TOP_F - TUN_TOP_R + sheet), (0, TUN_SPLIT, (TUN_TOP_F + TUN_TOP_R) / 2), m["trim"], bevel_width=0.02, segments=2))
    tunnel.append(add_pillowy_box("Body_TransTunnel_EndCap", (2 * TUN_W_R, sheet, TUN_TOP_R), (0, TUN_END - sheet / 2, TUN_TOP_R / 2), m["trim"], bevel_width=0.02, segments=2))
    shifter_boot = add_pillowy_box("Accent_ShifterBoot", (0.30, 0.30, 0.10), (0, 0.30, TUN_TOP_R + 0.05), m["trim"], bevel_width=0.04, segments=3)

    objs = [*floor_pieces, firewall, firewall_r, firewall_top, rear_wall, rocker_l, rocker_r, roof, p_fl, p_fr, p_rl, p_rr, ws, rw, *tunnel, shifter_boot]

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

    s_interior = add_empty("Socket_Interior", (0.0, fw_back + 1.96, 0.24))  # interior dash front lands on the firewall back face
    s_seat = add_empty("Socket_Seat_01", (1.30, door_center_y + 0.15, 0.85))
    objs.extend([door_l, door_r, s_interior, s_seat])
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (6.1, cab_len + 0.1, 4.0), (0, 0, 2.0))


def build_cab_regular():
    _build_open_cab("mod_truck_cab_regular", cab_len=4.25, door_len=2.65, rear_ext=0.0)


def build_cab_extended():
    _build_open_cab("mod_truck_cab_extended", cab_len=5.15, door_len=2.65, rear_ext=1.25)


def _bx(name, x0, x1, y0, y1, z0, z1, mat, bevel=0.10, segments=4):
    w, l, h = x1 - x0, y1 - y0, z1 - z0
    return add_pillowy_box(name, (w, l, h), ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), mat,
                           bevel_width=min(bevel, w * 0.4, l * 0.4, h * 0.4), segments=segments)


def build_bed_long():
    """Pickup bed sized by the platform standard (inner length/width, between-wheelwell width, depth) with wheelhouses
    over the chassis rear axle, both read from platform_layout (base_chassis_van). Origin = bed centre on the deck."""
    aid = "mod_truck_bed_long"
    B = platform_layout.layout("base_chassis_van")["bed"]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    hl, ih, wh, oh = B["length"] / 2, B["inner_half"], B["wheelwell_half"], B["outer_half"]
    ft_ = 0.28                                    # floor thickness (BED_FLOOR_T)
    top = ft_ + B["depth"]                        # side/front wall top
    fw0, fw1 = -hl, -hl + 0.34                    # front wall
    tg0 = hl - 0.28                               # tailgate front face
    ay0, ay1, atop = B["arch_y"] - B["arch_half"], B["arch_y"] + B["arch_half"], B["arch_top"]
    objs = [_bx("Accent_BedFloor", -wh, wh, fw1, tg0, 0.0, ft_, m["liner"], bevel=0.06)]
    for tag, sx in (("L", -1), ("R", 1)):
        xi = sorted((sx * wh, sx * ih))           # floor strip between the wheelwell line and the inner side
        xs = sorted((sx * ih, sx * oh))           # side wall
        objs.append(_bx(f"Accent_BedFloor_{tag}F", *xi, fw1, ay0, 0.0, ft_, m["liner"], bevel=0.04))
        objs.append(_bx(f"Accent_BedFloor_{tag}R", *xi, ay1, tg0, 0.0, ft_, m["liner"], bevel=0.04))
        objs.append(_bx(f"Body_BedSide_{tag}", *xs, fw0, ay0, 0.0, top, m["paint"], bevel=0.14, segments=5))
        objs.append(_bx(f"Body_BedSide_{tag}_Arch", *xs, ay0, ay1, atop, top, m["paint"], bevel=0.10))
        objs.append(_bx(f"Body_BedSide_{tag}_Rear", *xs, ay1, hl, 0.0, top, m["paint"], bevel=0.12))
        # wheelhouse: inner wall on the between-wheelwell line + top plate, open underneath over the tyre
        objs.append(_bx(f"Body_Wheelhouse_{tag}_Wall", *sorted((sx * wh, sx * (wh + 0.06))), ay0, ay1, 0.0, atop, m["liner"], bevel=0.02, segments=2))
        objs.append(_bx(f"Body_Wheelhouse_{tag}_Top", *sorted((sx * wh, sx * ih)), ay0, ay1, atop - 0.06, atop, m["liner"], bevel=0.02, segments=2))
    objs.append(_bx("Body_BedFront", -ih, ih, fw0, fw1, 0.0, top, m["paint"], bevel=0.12))
    tailgate = _bx("Door_Leaf_Tailgate", -ih + 0.02, ih - 0.02, tg0, hl, ft_, top - 0.08, m["paint"], bevel=0.10)
    latch = add_pillowy_box("Hardware_TailgateLatch", (0.64, 0.10, 0.14), (0, hl + 0.05, top - 0.40), m["hw"], bevel_width=0.03, segments=3)
    parent_to(latch, tailgate)
    set_origin_to_point(tailgate, (0, (tg0 + hl) / 2, ft_))
    objs += [tailgate, add_empty("Socket_ItemPlace_01", (0.0, 0.0, ft_)),
             add_empty("Socket_Taillights", (0.0, hl + 0.13, 0.30))]   # truck taillights on the tailgate rear corners
    for o in objs:
        parent_to(o, root)
    finish(root, aid)


def build_rear_deck_sedan():
    """Sedan rear body for base_chassis_car_sedan Socket_RearBody, from platform_layout: cab rear wall -> rear bumper,
    quarter panels at the body width with arches over the rear tyres + inner wheelhouses, trunk lid, taillight socket."""
    aid = "mod_body_rear_deck_sedan"
    R = platform_layout.layout("base_chassis_car_sedan")["rear_body"]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    L, W2, H, T = R["length"], R["half"], 1.55, 0.22
    xi = R["wheelhouse_x"]
    ay0, ay1, atop = R["arch_y"] - R["arch_half"], R["arch_y"] + R["arch_half"], R["arch_top"]
    parts = [_bx("Body_TrunkBulkhead", -W2, W2, 0.0, T, 0.0, H, m["paint"], bevel=0.06),
             _bx("Body_RearPanel", -W2, W2, L - T, L, 0.0, H, m["paint"], bevel=0.08),
             _bx("Accent_TrunkFloor", -(xi - 0.06), xi - 0.06, T, L - T, 0.0, 0.12, m["liner"], bevel=0.03)]
    for tag, sx in (("L", -1), ("R", 1)):
        xs = sorted((sx * (W2 - T), sx * W2))
        parts.append(_bx(f"Body_QuarterPanel_{tag}", *xs, T, ay0, 0.0, H, m["paint"], bevel=0.08))
        parts.append(_bx(f"Body_QuarterPanel_{tag}_Arch", *xs, ay0, ay1, atop, H, m["paint"], bevel=0.08))
        parts.append(_bx(f"Body_QuarterPanel_{tag}_Rear", *xs, ay1, L - T, 0.0, H, m["paint"], bevel=0.08))
        parts.append(_bx(f"Body_Wheelhouse_{tag}_Wall", *sorted((sx * (xi - 0.06), sx * xi)), ay0, ay1, 0.0, atop, m["liner"], bevel=0.02, segments=2))
        parts.append(_bx(f"Body_Wheelhouse_{tag}_Top", *sorted((sx * xi, sx * (W2 - T))), ay0, ay1, atop - 0.06, atop, m["liner"], bevel=0.02, segments=2))
    lid = _bx("Lid_Hinge_Trunk", -W2, W2, 0.0, L, H, H + 0.18, m["paint"], bevel=0.08)
    set_origin_to_point(lid, (0, 0.0, H + 0.09))
    parts += [lid, add_empty("Socket_Taillights", (0.0, L + 0.11, 1.05)), add_empty("Socket_ItemPlace_01", (0.0, L / 2, 0.12))]
    for o in parts:
        parent_to(o, root)
    finish(root, aid)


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
        build_rear_deck_sedan,
        build_bed_flatbed,
        build_suv_rear_canopy,
    ]
    run_builders(builders)
    print(f"[phase12_vehicles] Built {len(builders)} batch-2 cab/bed/canopy modules.")


if __name__ == "__main__":
    main()
