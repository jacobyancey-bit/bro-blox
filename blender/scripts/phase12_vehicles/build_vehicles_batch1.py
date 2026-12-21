import os
import sys
import math
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (  # noqa: E402
    reset_scene, make_mat, add_beveled_box, add_pillowy_box, add_cylinder, add_rounded_tire,
    add_empty, add_collider_box, set_origin_to_point, parent_to, export_glb,
)

OUT = os.path.join(REPO_ROOT, "public", "models", "phase12_vehicles")
os.makedirs(OUT, exist_ok=True)


def mats():
    return {
        "frame": make_mat("Body_Frame_Steel", (0.20, 0.22, 0.24, 1.0), roughness=0.54, metallic=0.68),
        "paint": make_mat("Roof_FrontClip_Paint", (0.34, 0.61, 0.77, 1.0), roughness=0.32, metallic=0.22),
        "grille": make_mat("Accent_Grille_Dark", (0.12, 0.13, 0.15, 1.0), roughness=0.55, metallic=0.45),
        "hw": make_mat("Hardware_Aluminum", (0.64, 0.66, 0.70, 1.0), roughness=0.38, metallic=0.82),
        "dark": make_mat("Accent_EvPack_Dark", (0.14, 0.16, 0.18, 1.0), roughness=0.62, metallic=0.45),
        "tire": make_mat("Body_Rubber_Tire", (0.14, 0.14, 0.16, 1.0), roughness=0.78),
        "chrome": make_mat("Hardware_Chrome", (0.78, 0.80, 0.84, 1.0), roughness=0.22, metallic=0.90),
        "accent": make_mat("Accent_Valve_Blue", (0.22, 0.44, 0.68, 1.0), roughness=0.40),
    }


def finish(root, aid, size, center):
    parent_to(add_collider_box("Collider_Box_01", size, center), root)
    export_glb(os.path.join(OUT, f"{aid}.glb"))


# --- Chassis (2) ---
def build_chassis_car_sedan():
    aid = "base_chassis_car_sedan"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    pan = add_pillowy_box("Body_Floorpan", (5.35, 13.6, 0.44), (0, 0, 1.30), m["frame"], bevel_width=0.14, segments=4)
    axle_f = add_cylinder("Hardware_Axle_Front", 0.14, 6.10, (0, -4.4, 1.00), rot_euler=(0, math.radians(90), 0), mat=m["hw"])
    axle_r = add_cylinder("Hardware_Axle_Rear", 0.14, 6.10, (0, 4.2, 1.00), rot_euler=(0, math.radians(90), 0), mat=m["hw"])
    susp = []
    for tag, sx, sy in [("FL", -2.15, -4.4), ("FR", 2.15, -4.4), ("BL", -2.15, 4.2), ("BR", 2.15, 4.2)]:
        susp.append(add_cylinder(f"Hardware_Shock_{tag}", 0.11, 0.85, (sx, sy, 1.42), mat=m["chrome"]))
        susp.append(add_cylinder(f"Hardware_HubSpacer_{tag}", 0.28, 0.24, (math.copysign(2.94, sx), sy, 1.00), rot_euler=(0, math.radians(90), 0), mat=m["chrome"]))
    bumper_f = add_pillowy_box("Hardware_Bumper_Front", (5.6, 0.64, 0.56), (0, -6.95, 1.42), m["chrome"], bevel_width=0.20, segments=5)
    bumper_r = add_pillowy_box("Hardware_Bumper_Rear", (5.6, 0.58, 0.54), (0, 6.92, 1.42), m["chrome"], bevel_width=0.18, segments=5)
    m_brk = make_mat("Lamp_Brake_Red", (0.78, 0.08, 0.08, 1.0), roughness=0.22)
    m_rev = make_mat("Lamp_Reverse_White", (0.92, 0.94, 0.98, 1.0), roughness=0.20)
    m_trn = make_mat("Lamp_Turn_Amber", (0.95, 0.58, 0.08, 1.0), roughness=0.22)
    susp.extend([
        add_pillowy_box("Lamp_Brake_L", (0.62, 0.14, 0.34), (2.25, 6.84, 2.08), m_brk, bevel_width=0.04, segments=2),
        add_pillowy_box("Lamp_Brake_R", (0.62, 0.14, 0.34), (-2.25, 6.84, 2.08), m_brk, bevel_width=0.04, segments=2),
        add_pillowy_box("Lamp_Reverse_L", (0.36, 0.14, 0.22), (1.72, 6.86, 2.08), m_rev, bevel_width=0.03, segments=2),
        add_pillowy_box("Lamp_Reverse_R", (0.36, 0.14, 0.22), (-1.72, 6.86, 2.08), m_rev, bevel_width=0.03, segments=2),
        add_pillowy_box("Lamp_Turn_L", (0.32, 0.14, 0.28), (2.68, 6.86, 2.08), m_trn, bevel_width=0.03, segments=2),
        add_pillowy_box("Lamp_Turn_R", (0.32, 0.14, 0.28), (-2.68, 6.86, 2.08), m_trn, bevel_width=0.03, segments=2),
    ])

    # Closed rounded sedan front clip + hinged Lid_Hinge_Hood with generous wheel-well clearance
    fender_l = add_pillowy_box("Fender_Front_L", (1.10, 3.85, 1.32), (-2.18, -4.85, 2.34), m["paint"], bevel_width=0.28, segments=5)
    fender_r = add_pillowy_box("Fender_Front_R", (1.10, 3.85, 1.32), (2.18, -4.85, 2.34), m["paint"], bevel_width=0.28, segments=5)
    nose = add_pillowy_box("Fender_Front_Fascia", (5.45, 0.58, 1.32), (0, -6.58, 2.26), m["paint"], bevel_width=0.22, segments=5)
    grille = add_pillowy_box("Accent_Grille", (3.2, 0.20, 0.72), (0, -6.82, 2.16), m["grille"], bevel_width=0.08, segments=4)
    hood = add_pillowy_box("Lid_Hinge_Hood", (4.0, 3.72, 0.30), (0, -4.80, 3.00), m["paint"], bevel_width=0.12, segments=5)
    set_origin_to_point(hood, (0.0, -2.96, 3.00))

    sockets = [
        add_empty("Socket_Cab", (0.0, 0.0, 1.52)),
        add_empty("Socket_Engine", (0.0, -4.8, 1.52)),
        add_empty("Socket_Transmission", (0.0, -2.6, 1.24)),
        add_empty("Socket_Headlights", (0.0, -6.82, 2.02)),
        add_empty("Socket_Wheel_FL", (-3.12, -4.4, 1.00)),
        add_empty("Socket_Wheel_FR", (3.12, -4.4, 1.00)),
        add_empty("Socket_Wheel_BL", (-3.12, 4.2, 1.00)),
        add_empty("Socket_Wheel_BR", (3.12, 4.2, 1.00)),
        add_empty("Socket_StandUse_01", (4.0, -4.8, 0.0)),
    ]
    for o in (pan, axle_f, axle_r, bumper_f, bumper_r, fender_l, fender_r, nose, grille, hood, *susp, *sockets):
        parent_to(o, root)
    finish(root, aid, (6.3, 14.2, 3.15), (0, 0, 1.58))


def build_chassis_van():
    aid = "base_chassis_van"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    rail_l = add_beveled_box("Body_FrameRail_L", (0.40, 17.6, 0.52), (-1.55, 0, 1.56), bevel_width=0.04, segments=3, mat=m["frame"])
    rail_r = add_beveled_box("Body_FrameRail_R", (0.40, 17.6, 0.52), (1.55, 0, 1.56), bevel_width=0.04, segments=3, mat=m["frame"])
    deck = add_pillowy_box("Body_CargoDeck", (6.0, 17.2, 0.28), (0, 0, 1.86), m["frame"], bevel_width=0.08, segments=4)
    axle_f = add_cylinder("Hardware_Axle_Front", 0.16, 6.65, (0, -5.8, 1.12), rot_euler=(0, math.radians(90), 0), mat=m["hw"])
    axle_r = add_cylinder("Hardware_Axle_Rear", 0.18, 6.65, (0, 5.4, 1.12), rot_euler=(0, math.radians(90), 0), mat=m["hw"])
    susp = []
    for tag, sx, sy in [("FL", -2.35, -5.8), ("FR", 2.35, -5.8), ("BL", -2.35, 5.4), ("BR", 2.35, 5.4)]:
        susp.append(add_cylinder(f"Hardware_Shock_{tag}", 0.14, 1.0, (sx, sy, 1.56), mat=m["chrome"]))
        susp.append(add_cylinder(f"Hardware_HubSpacer_{tag}", 0.32, 0.28, (math.copysign(3.22, sx), sy, 1.12), rot_euler=(0, math.radians(90), 0), mat=m["chrome"]))
    bumper_f = add_pillowy_box("Hardware_Bumper_Front", (6.25, 0.68, 0.66), (0, -8.92, 1.86), m["chrome"], bevel_width=0.22, segments=5)
    bumper_r = add_pillowy_box("Hardware_Bumper_Rear", (6.25, 0.60, 0.62), (0, 8.82, 1.86), m["chrome"], bevel_width=0.20, segments=5)
    m_brk = make_mat("Lamp_Brake_Red", (0.78, 0.08, 0.08, 1.0), roughness=0.22)
    m_rev = make_mat("Lamp_Reverse_White", (0.92, 0.94, 0.98, 1.0), roughness=0.20)
    m_trn = make_mat("Lamp_Turn_Amber", (0.95, 0.58, 0.08, 1.0), roughness=0.22)
    susp.extend([
        add_pillowy_box("Lamp_Brake_L", (0.48, 0.16, 0.62), (2.72, 8.70, 2.78), m_brk, bevel_width=0.04, segments=2),
        add_pillowy_box("Lamp_Brake_R", (0.48, 0.16, 0.62), (-2.72, 8.70, 2.78), m_brk, bevel_width=0.04, segments=2),
        add_pillowy_box("Lamp_Reverse_L", (0.42, 0.14, 0.24), (2.72, 8.72, 2.30), m_rev, bevel_width=0.03, segments=2),
        add_pillowy_box("Lamp_Reverse_R", (0.42, 0.14, 0.24), (-2.72, 8.72, 2.30), m_rev, bevel_width=0.03, segments=2),
        add_pillowy_box("Lamp_Turn_L", (0.42, 0.14, 0.24), (2.72, 8.72, 3.24), m_trn, bevel_width=0.03, segments=2),
        add_pillowy_box("Lamp_Turn_R", (0.42, 0.14, 0.24), (-2.72, 8.72, 3.24), m_trn, bevel_width=0.03, segments=2),
    ])

    # Closed rounded van front nose + high-clearance fenders + hinged Lid_Hinge_Hood
    fender_l = add_pillowy_box("Fender_Front_L", (1.20, 3.2, 1.56), (-2.38, -7.25, 3.04), m["paint"], bevel_width=0.28, segments=5)
    fender_r = add_pillowy_box("Fender_Front_R", (1.20, 3.2, 1.56), (2.38, -7.25, 3.04), m["paint"], bevel_width=0.28, segments=5)
    nose = add_pillowy_box("Fender_Front_Fascia", (6.0, 0.66, 1.66), (0, -8.56, 2.96), m["paint"], bevel_width=0.24, segments=5)
    grille = add_pillowy_box("Accent_Grille", (3.8, 0.22, 1.05), (0, -8.84, 2.88), m["grille"], bevel_width=0.10, segments=4)
    hood = add_pillowy_box("Lid_Hinge_Hood", (4.5, 3.05, 0.34), (0, -7.20, 3.80), m["paint"], bevel_width=0.14, segments=5)
    set_origin_to_point(hood, (0.0, -5.70, 3.80))

    sockets = [
        add_empty("Socket_Cab", (0.0, -3.5, 1.98)),
        add_empty("Socket_Bed", (0.0, 2.5, 1.98)),
        add_empty("Socket_Engine", (0.0, -6.2, 1.98)),
        add_empty("Socket_Headlights", (0.0, -8.82, 2.48)),
        add_empty("Socket_Wheel_FL", (-3.38, -5.8, 1.12)),
        add_empty("Socket_Wheel_FR", (3.38, -5.8, 1.12)),
        add_empty("Socket_Wheel_BL", (-3.38, 5.4, 1.12)),
        add_empty("Socket_Wheel_BR", (3.38, 5.4, 1.12)),
        add_empty("Socket_StandUse_01", (4.4, -6.5, 0.0)),
    ]
    for o in (rail_l, rail_r, deck, axle_f, axle_r, bumper_f, bumper_r, fender_l, fender_r, nose, grille, hood, *susp, *sockets):
        parent_to(o, root)
    finish(root, aid, (6.9, 18.2, 3.95), (0, 0, 1.98))


# --- Powertrain (4) ---
def build_engine_inline4():
    aid = "mod_engine_inline4"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    block = add_beveled_box("Body_I4Block", (1.15, 2.15, 1.25), (0, 0, 0.625), bevel_width=0.05, segments=2, mat=m["hw"])
    valve = add_beveled_box("Accent_ValveCover", (0.85, 1.95, 0.34), (0, 0, 1.42), bevel_width=0.04, segments=2, mat=m["accent"])
    turbo = add_cylinder("Hardware_Turbo", 0.24, 0.32, (0.72, -0.35, 0.95), rot_euler=(0, math.radians(90), 0), mat=m["hw"])
    for o in (block, valve, turbo):
        parent_to(o, root)
    finish(root, aid, (1.75, 2.25, 1.62), (0.1, 0, 0.81))


def build_engine_ev_dual():
    aid = "mod_engine_ev_dual"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    tray = add_beveled_box("Accent_BatteryTray", (4.4, 6.8, 0.42), (0, 0, 0.21), bevel_width=0.04, segments=2, mat=m["dark"])
    motor_f = add_cylinder("Hardware_Motor_Front", 0.42, 1.65, (0, -3.1, 0.48), rot_euler=(0, math.radians(90), 0), mat=m["hw"])
    motor_r = add_cylinder("Hardware_Motor_Rear", 0.42, 1.65, (0, 3.1, 0.48), rot_euler=(0, math.radians(90), 0), mat=m["hw"])
    for o in (tray, motor_f, motor_r):
        parent_to(o, root)
    finish(root, aid, (4.5, 7.2, 0.92), (0, 0, 0.46))


def build_trans_manual_6spd():
    aid = "mod_trans_manual_6spd"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    bell = add_cylinder("Hardware_Bellhousing", 0.68, 0.85, (0, -0.95, 0.14), rot_euler=(math.radians(90), 0, 0), mat=m["hw"])
    case = add_beveled_box("Hardware_Gearbox", (0.86, 1.65, 0.78), (0, 0.22, 0.10), bevel_width=0.05, segments=2, mat=m["hw"])
    shifter = add_cylinder("Accent_ShifterTower", 0.06, 0.82, (0, 0.55, 0.88), mat=m["dark"])
    for o in (bell, case, shifter):
        parent_to(o, root)
    finish(root, aid, (1.38, 2.55, 1.48), (0, -0.1, 0.48))


def build_trans_transfer_4wd():
    aid = "mod_trans_transfer_4wd"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    core = add_beveled_box("Hardware_TransferCase", (1.28, 1.15, 0.92), (0, 0, 0.12), bevel_width=0.06, segments=2, mat=m["hw"])
    out_f = add_cylinder("Hardware_FrontOutput", 0.20, 0.65, (-0.42, -0.78, -0.05), rot_euler=(math.radians(90), 0, 0), mat=m["frame"])
    out_r = add_cylinder("Hardware_RearOutput", 0.22, 0.65, (0.12, 0.78, 0.10), rot_euler=(math.radians(90), 0, 0), mat=m["frame"])
    for o in (core, out_f, out_r):
        parent_to(o, root)
    finish(root, aid, (1.35, 2.25, 0.96), (0, 0, 0.12))


# --- Wheels (4: Steelie A/T, Classic Mesh, Mud Beadlock Crawler, Sport Split-Y) ---
def build_wheel_steelie_work():
    aid = "mod_wheel_steelie_work"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    parts = add_rounded_tire(
        outer_r=1.32, width=0.84, rim_r=0.76,
        mat_tire=m["tire"], mat_rim=m["frame"], mat_hub=m["hw"],
        spokes=0, tread_blocks=24, segs=36,
        tread_style="all_terrain", rim_style="steelie", caliper_color=(0.56, 0.58, 0.62, 1.0),
    )
    for o in parts:
        parent_to(o, root)
    finish(root, aid, (0.98, 2.64, 2.64), (0, 0, 0))


def build_wheel_classic_mesh():
    aid = "mod_wheel_classic_mesh"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    parts = add_rounded_tire(
        outer_r=1.24, width=0.78, rim_r=0.84,
        mat_tire=m["tire"], mat_rim=m["chrome"], mat_hub=m["accent"],
        spokes=10, tread_blocks=0, segs=36,
        tread_style="classic", rim_style="mesh", caliper_color=(0.68, 0.70, 0.74, 1.0),
    )
    for o in parts:
        parent_to(o, root)
    finish(root, aid, (0.90, 2.48, 2.48), (0, 0, 0))


def build_wheel_mud_beadlock():
    aid = "mod_wheel_mud_beadlock"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    parts = add_rounded_tire(
        outer_r=1.44, width=1.02, rim_r=0.78,
        mat_tire=m["tire"], mat_rim=m["frame"], mat_hub=m["chrome"],
        spokes=5, tread_blocks=24, segs=36,
        tread_style="mud", rim_style="star5", caliper_color=(0.94, 0.68, 0.14, 1.0), beadlock=True,
    )
    for o in parts:
        parent_to(o, root)
    finish(root, aid, (1.14, 2.88, 2.88), (0, 0, 0))


def build_wheel_sport_split_y():
    aid = "mod_wheel_sport_split_y"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    parts = add_rounded_tire(
        outer_r=1.24, width=0.88, rim_r=0.90,
        mat_tire=m["tire"], mat_rim=m["dark"], mat_hub=m["chrome"],
        spokes=10, tread_blocks=0, segs=36,
        tread_style="street", rim_style="split_y", caliper_color=(0.86, 0.12, 0.12, 1.0),
    )
    for o in parts:
        parent_to(o, root)
    finish(root, aid, (0.98, 2.48, 2.48), (0, 0, 0))


def main():
    builders = [
        build_chassis_car_sedan,
        build_chassis_van,
        build_engine_inline4,
        build_engine_ev_dual,
        build_trans_manual_6spd,
        build_trans_transfer_4wd,
        build_wheel_steelie_work,
        build_wheel_classic_mesh,
        build_wheel_mud_beadlock,
        build_wheel_sport_split_y,
    ]
    for b in builders:
        b()
    print(f"[phase12_vehicles] Built {len(builders)} batch-1 vehicle modules.")


if __name__ == "__main__":
    main()
