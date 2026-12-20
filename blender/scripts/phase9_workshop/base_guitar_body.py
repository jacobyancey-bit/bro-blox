import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_beveled_box, add_cylinder,
    add_empty, add_collider_box, parent_to, export_glb,
)

ASSET_ID = "base_guitar_body"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")

def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_body = make_mat("Body_Guitar_Sunburst", (0.52, 0.24, 0.14, 1.0), roughness=0.40)
    mat_accent = make_mat("Accent_Pickguard_Cream", (0.90, 0.87, 0.78, 1.0), roughness=0.52)
    mat_hw = make_mat("Hardware_Chrome", (0.76, 0.78, 0.82, 1.0), roughness=0.28, metallic=0.88)

    lower_bout = add_cylinder("Body_LowerBout", 0.56, 0.18, (0, 0, 0.56), rot_euler=(math.radians(90), 0, 0), mat=mat_body)
    waist = add_beveled_box("Body_Waist", (0.72, 0.18, 0.58), (0, 0, 0.96), bevel_width=0.05, segments=3, mat=mat_body)
    horn_l = add_beveled_box("Body_Horn_L", (0.28, 0.17, 0.44), (-0.34, 0, 1.24), bevel_width=0.05, segments=2, mat=mat_body)
    horn_r = add_beveled_box("Body_Horn_R", (0.26, 0.17, 0.34), (0.34, 0, 1.18), bevel_width=0.05, segments=2, mat=mat_body)

    pickguard = add_beveled_box("Accent_Pickguard", (0.48, 0.02, 0.72), (0.04, -0.095, 0.92), bevel_width=0.015, segments=2, mat=mat_accent)
    bridge = add_beveled_box("Hardware_Bridge", (0.34, 0.05, 0.14), (0, -0.11, 0.56), bevel_width=0.01, segments=2, mat=mat_hw)
    knob1 = add_cylinder("Hardware_Knob_01", 0.045, 0.06, (0.26, -0.12, 0.48), rot_euler=(math.radians(90), 0, 0), mat=mat_hw)
    knob2 = add_cylinder("Hardware_Knob_02", 0.045, 0.06, (0.36, -0.12, 0.62), rot_euler=(math.radians(90), 0, 0), mat=mat_hw)

    s_neck = add_empty("Socket_Neck", (0.0, 0.0, 1.28))
    s_pickup_n = add_empty("Socket_Pickup_Neck", (0.0, -0.10, 1.06))
    s_pickup_b = add_empty("Socket_Pickup_Bridge", (0.0, -0.10, 0.76))
    s_stand = add_empty("Socket_StandUse_01", (0.0, -1.2, 0.0))

    col = add_collider_box("Collider_Box_01", (1.2, 0.30, 1.48), (0, 0, 0.74))

    for obj in [lower_bout, waist, horn_l, horn_r, pickguard, bridge, knob1, knob2, s_neck, s_pickup_n, s_pickup_b, s_stand, col]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)

if __name__ == "__main__":
    build()
