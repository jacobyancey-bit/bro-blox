import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_pillowy_box,
    add_empty, add_collider_box, set_origin_to_point, parent_to, export_glb,
)

ASSET_ID = "mod_truck_cab_crew"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")


def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_paint = make_mat("Body_Paint_SlateBlue", (0.28, 0.40, 0.52, 1.0), roughness=0.34, metallic=0.18)
    mat_glass = make_mat("Glass_Tint_Auto", (0.28, 0.38, 0.46, 0.38), roughness=0.10, metallic=0.12, alpha=0.38)
    mat_trim = make_mat("Accent_Trim_Black", (0.16, 0.17, 0.19, 1.0), roughness=0.60)
    mat_hw = make_mat("Hardware_Chrome_Handle", (0.78, 0.80, 0.84, 1.0), roughness=0.24, metallic=0.88)

    # Open-cavity Nintendo-smooth crew cab so swappable interiors & seated avatar are visible
    floor = add_pillowy_box("Body_CabFloor", (5.92, 5.70, 0.24), (0, 0.05, 0.12), mat_trim, bevel_width=0.06, segments=3)
    firewall = add_pillowy_box("Body_CabFirewall", (5.95, 0.55, 1.98), (0, -2.52, 1.02), mat_paint, bevel_width=0.18, segments=4)
    rear_wall = add_pillowy_box("Body_CabRearWall", (5.95, 0.44, 2.02), (0, 2.70, 1.04), mat_paint, bevel_width=0.18, segments=4)
    rocker_l = add_pillowy_box("Body_Rocker_L", (0.34, 5.55, 0.36), (-2.84, 0.05, 0.20), mat_paint, bevel_width=0.09, segments=4)
    rocker_r = add_pillowy_box("Body_Rocker_R", (0.34, 5.55, 0.36), (2.84, 0.05, 0.20), mat_paint, bevel_width=0.09, segments=4)
    # Rear quarter panels behind the front doors
    rear_q_l = add_pillowy_box("Body_RearQuarter_L", (0.26, 2.40, 1.80), (-2.88, 1.68, 1.12), mat_paint, bevel_width=0.10, segments=4)
    rear_q_r = add_pillowy_box("Body_RearQuarter_R", (0.26, 2.40, 1.80), (2.88, 1.68, 1.12), mat_paint, bevel_width=0.10, segments=4)

    # Rounded roof cap & slim A/B/C pillars
    roof = add_pillowy_box("Body_CabRoof", (5.58, 4.95, 0.38), (0, 0.42, 3.74), mat_paint, bevel_width=0.16, segments=5)
    p_fl = add_pillowy_box("Body_Pillar_FL", (0.26, 0.28, 1.92), (-2.72, -1.96, 2.86), mat_paint, bevel_width=0.08, segments=3)
    p_fl.rotation_euler = (math.radians(-16), 0, 0)
    p_fr = add_pillowy_box("Body_Pillar_FR", (0.26, 0.28, 1.92), (2.72, -1.96, 2.86), mat_paint, bevel_width=0.08, segments=3)
    p_fr.rotation_euler = (math.radians(-16), 0, 0)
    p_bl = add_pillowy_box("Body_Pillar_BL", (0.26, 0.32, 1.82), (-2.74, 0.56, 2.86), mat_paint, bevel_width=0.08, segments=3)
    p_br = add_pillowy_box("Body_Pillar_BR", (0.26, 0.32, 1.82), (2.74, 0.56, 2.86), mat_paint, bevel_width=0.08, segments=3)
    p_rl = add_pillowy_box("Body_Pillar_RL", (0.30, 0.36, 1.82), (-2.74, 2.66, 2.86), mat_paint, bevel_width=0.08, segments=3)
    p_rr = add_pillowy_box("Body_Pillar_RR", (0.30, 0.36, 1.82), (2.74, 2.66, 2.86), mat_paint, bevel_width=0.08, segments=3)

    # Sloped cozy windshield + rear window + rear quarter windows
    windshield = add_pillowy_box("Glass_Windshield", (5.12, 0.10, 1.62), (0, -2.02, 2.86), mat_glass, bevel_width=0.03, segments=3)
    windshield.rotation_euler = (math.radians(-16), 0, 0)
    rear_win = add_pillowy_box("Glass_RearWindow", (4.92, 0.10, 1.42), (0, 2.74, 2.88), mat_glass, bevel_width=0.03, segments=3)
    rear_side_l = add_pillowy_box("Glass_RearSide_L", (0.08, 1.85, 1.32), (-2.76, 1.62, 2.88), mat_glass, bevel_width=0.02, segments=2)
    rear_side_r = add_pillowy_box("Glass_RearSide_R", (0.08, 1.85, 1.32), (2.76, 1.62, 2.88), mat_glass, bevel_width=0.02, segments=2)

    # Functional hinged Driver Door (+X = left side when facing forward, hinged at front edge Y=-2.18)
    door_l = add_pillowy_box("Door_Leaf_Driver", (0.22, 2.60, 1.78), (2.94, -0.88, 1.24), mat_paint, bevel_width=0.08, segments=4)
    handle_l = add_pillowy_box("Hardware_DoorHandle_L", (0.10, 0.38, 0.12), (3.08, 0.08, 1.72), mat_hw, bevel_width=0.03, segments=3)
    win_l = add_pillowy_box("Glass_DoorWindow_L", (0.07, 2.15, 1.26), (2.86, -0.82, 2.76), mat_glass, bevel_width=0.02, segments=2)
    mirror_l = add_pillowy_box("Accent_Mirror_L", (0.48, 0.28, 0.34), (3.22, -1.78, 2.16), mat_trim, bevel_width=0.09, segments=4)
    for child in (handle_l, win_l, mirror_l):
        parent_to(child, door_l)
    set_origin_to_point(door_l, (2.94, -2.18, 1.24))

    # Functional hinged Passenger Door (-X = right side when facing forward, hinged at front edge Y=-2.18)
    door_r = add_pillowy_box("Door_Leaf_Passenger", (0.22, 2.60, 1.78), (-2.94, -0.88, 1.24), mat_paint, bevel_width=0.08, segments=4)
    handle_r = add_pillowy_box("Hardware_DoorHandle_R", (0.10, 0.38, 0.12), (-3.08, 0.08, 1.72), mat_hw, bevel_width=0.03, segments=3)
    win_r = add_pillowy_box("Glass_DoorWindow_R", (0.07, 2.15, 1.26), (-2.86, -0.82, 2.76), mat_glass, bevel_width=0.02, segments=2)
    mirror_r = add_pillowy_box("Accent_Mirror_R", (0.48, 0.28, 0.34), (-3.22, -1.78, 2.16), mat_trim, bevel_width=0.09, segments=4)
    for child in (handle_r, win_r, mirror_r):
        parent_to(child, door_r)
    set_origin_to_point(door_r, (-2.94, -2.18, 1.24))

    s_interior = add_empty("Socket_Interior", (0.0, -0.45, 0.24))
    s_seat = add_empty("Socket_Seat_01", (1.30, -0.55, 0.85))
    col = add_collider_box("Collider_Box_01", (6.1, 5.9, 4.0), (0, 0, 2.0))

    for obj in [
        floor, firewall, rear_wall, rocker_l, rocker_r, rear_q_l, rear_q_r,
        roof, p_fl, p_fr, p_bl, p_br, p_rl, p_rr,
        windshield, rear_win, rear_side_l, rear_side_r,
        door_l, door_r, s_interior, s_seat, col,
    ]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)


if __name__ == "__main__":
    build()
