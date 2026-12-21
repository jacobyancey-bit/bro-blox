import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_beveled_box, add_cylinder,
    add_empty, add_collider_box, set_origin_to_point, parent_to, export_glb,
)

ASSET_ID = "mod_floor_jack"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")

def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_body = make_mat("Body_Jack_Red", (0.76, 0.20, 0.16, 1.0), roughness=0.42)
    mat_hw = make_mat("Hardware_Steel", (0.58, 0.60, 0.64, 1.0), roughness=0.34, metallic=0.86)
    mat_wheel = make_mat("Accent_Wheel_Black", (0.15, 0.15, 0.16, 1.0), roughness=0.72)

    chassis = add_beveled_box("Body_JackFrame", (1.15, 2.55, 0.36), (0, 0, 0.28), bevel_width=0.03, segments=2, mat=mat_body)
    arm = add_beveled_box("Lid_Hinge_LiftArm", (0.48, 1.55, 0.18), (0, -0.35, 0.56), bevel_width=0.025, segments=2, mat=mat_hw)
    saddle = add_cylinder("Hardware_Saddle", 0.24, 0.08, (0, -1.05, 0.68), mat=mat_hw)
    parent_to(saddle, arm)
    set_origin_to_point(arm, (0, 0.35, 0.44))

    handle = add_cylinder("Hardware_PumpHandle", 0.045, 3.6, (0, 1.55, 1.95), rot_euler=(math.radians(-18), 0, 0), mat=mat_hw)
    wheels = [
        add_cylinder("Accent_Wheel_FL", 0.16, 0.14, (-0.64, -1.05, 0.16), rot_euler=(0, math.radians(90), 0), mat=mat_wheel),
        add_cylinder("Accent_Wheel_FR", 0.16, 0.14, (0.64, -1.05, 0.16), rot_euler=(0, math.radians(90), 0), mat=mat_wheel),
        add_cylinder("Accent_Wheel_BL", 0.12, 0.12, (-0.54, 1.05, 0.12), rot_euler=(0, math.radians(90), 0), mat=mat_wheel),
        add_cylinder("Accent_Wheel_BR", 0.12, 0.12, (0.54, 1.05, 0.12), rot_euler=(0, math.radians(90), 0), mat=mat_wheel),
    ]

    s_stand = add_empty("Socket_StandUse_01", (0.0, 2.2, 0.0))
    col = add_collider_box("Collider_Box_01", (1.42, 2.9, 0.8), (0, 0, 0.4))

    for obj in [chassis, arm, handle, s_stand, col, *wheels]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)

if __name__ == "__main__":
    build()
