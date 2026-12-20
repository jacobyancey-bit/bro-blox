import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_beveled_box, add_cylinder,
    add_empty, add_collider_box, set_origin_to_point, parent_to, export_glb,
)

ASSET_ID = "mod_tool_drill"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")

def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_body = make_mat("Body_Drill_Teal", (0.16, 0.48, 0.52, 1.0), roughness=0.45)
    mat_accent = make_mat("Accent_Rubber_Black", (0.15, 0.15, 0.17, 1.0), roughness=0.80)
    mat_chuck = make_mat("Hardware_Steel_Chuck", (0.58, 0.60, 0.64, 1.0), roughness=0.30, metallic=0.88)

    grip = add_beveled_box("Accent_Grip", (0.12, 0.16, 0.42), (0, 0, 0.0), bevel_width=0.025, segments=2, mat=mat_accent)
    battery = add_beveled_box("Body_BatteryPack", (0.24, 0.34, 0.16), (0, 0.04, -0.26), bevel_width=0.02, segments=2, mat=mat_accent)
    motor = add_beveled_box("Body_MotorHousing", (0.20, 0.58, 0.22), (0, -0.06, 0.30), bevel_width=0.035, segments=2, mat=mat_body)
    chuck = add_cylinder("Hardware_Chuck", 0.075, 0.18, (0, -0.44, 0.30), rot_euler=(math.radians(90), 0, 0), mat=mat_chuck)
    bit = add_cylinder("Drill_Bit", 0.014, 0.28, (0, -0.66, 0.30), rot_euler=(math.radians(90), 0, 0), mat=mat_chuck)
    set_origin_to_point(bit, (0, -0.52, 0.30))

    col = add_collider_box("Collider_Box_01", (0.28, 0.96, 0.78), (0, -0.18, 0.08))

    for obj in [grip, battery, motor, chuck, bit, col]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)

if __name__ == "__main__":
    build()
