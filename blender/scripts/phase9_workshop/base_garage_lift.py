import os, sys, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_beveled_box,
    add_empty, add_collider_box, set_origin_to_point, parent_to, export_glb,
)

ASSET_ID = "base_garage_lift"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")

def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_post = make_mat("Body_Lift_SteelBlue", (0.22, 0.38, 0.56, 1.0), roughness=0.46, metallic=0.55)
    mat_arm = make_mat("Hardware_LiftArms_Dark", (0.20, 0.21, 0.23, 1.0), roughness=0.48, metallic=0.80)
    mat_accent = make_mat("Accent_SafetyYellow", (0.88, 0.68, 0.16, 1.0), roughness=0.45)

    post_l = add_beveled_box("Body_Post_L", (0.75, 0.85, 11.4), (-5.7, 0, 5.7), bevel_width=0.04, segments=2, mat=mat_post)
    post_r = add_beveled_box("Body_Post_R", (0.75, 0.85, 11.4), (5.7, 0, 5.7), bevel_width=0.04, segments=2, mat=mat_post)
    beam_top = add_beveled_box("Hardware_OverheadBeam", (12.1, 0.55, 0.45), (0, 0, 11.4), bevel_width=0.04, segments=2, mat=mat_arm)

    carriage = add_empty("Lift_Carriage", (0, 0, 0.45))
    arm_fl = add_beveled_box("Hardware_Arm_FL", (3.2, 0.28, 0.22), (-3.9, -2.4, 0.45), bevel_width=0.025, segments=2, mat=mat_arm)
    arm_fr = add_beveled_box("Hardware_Arm_FR", (3.2, 0.28, 0.22), (3.9, -2.4, 0.45), bevel_width=0.025, segments=2, mat=mat_arm)
    arm_bl = add_beveled_box("Hardware_Arm_BL", (3.2, 0.28, 0.22), (-3.9, 2.4, 0.45), bevel_width=0.025, segments=2, mat=mat_arm)
    arm_br = add_beveled_box("Hardware_Arm_BR", (3.2, 0.28, 0.22), (3.9, 2.4, 0.45), bevel_width=0.025, segments=2, mat=mat_arm)
    for arm in [arm_fl, arm_fr, arm_bl, arm_br]:
        parent_to(arm, carriage)

    switch = add_beveled_box("Switch_Toggle", (0.38, 0.34, 0.72), (6.18, -0.35, 4.4), bevel_width=0.03, segments=2, mat=mat_accent)
    set_origin_to_point(switch, (6.18, -0.35, 4.4))

    s_work = add_empty("Socket_WorkItem_01", (0.0, 0.0, 0.56))
    s_stand = add_empty("Socket_StandUse_01", (6.9, -0.35, 0.0))

    col_l = add_collider_box("Collider_Box_01", (0.9, 1.0, 11.4), (-5.7, 0, 5.7))
    col_r = add_collider_box("Collider_Box_02", (0.9, 1.0, 11.4), (5.7, 0, 5.7))

    for obj in [post_l, post_r, beam_top, carriage, switch, s_work, s_stand, col_l, col_r]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)

if __name__ == "__main__":
    build()
