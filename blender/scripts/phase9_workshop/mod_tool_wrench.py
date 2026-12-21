import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_beveled_box, add_cylinder,
    add_empty, add_collider_box, parent_to, export_glb,
)

ASSET_ID = "mod_tool_wrench"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")

def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_chrome = make_mat("Hardware_Chrome_Steel", (0.74, 0.76, 0.80, 1.0), roughness=0.28, metallic=0.88)
    mat_grip = make_mat("Accent_Grip_Navy", (0.20, 0.28, 0.42, 1.0), roughness=0.78)

    shaft = add_beveled_box("Hardware_Shaft", (0.09, 0.032, 0.92), (0, 0, 0.24), bevel_width=0.008, segments=2, mat=mat_chrome)
    grip = add_beveled_box("Accent_Grip", (0.11, 0.05, 0.36), (0, 0, 0.0), bevel_width=0.012, segments=2, mat=mat_grip)
    jaw_l = add_beveled_box("Hardware_Jaw_L", (0.05, 0.038, 0.16), (-0.065, 0, 0.74), bevel_width=0.008, segments=2, mat=mat_chrome)
    jaw_r = add_beveled_box("Hardware_Jaw_R", (0.05, 0.038, 0.16), (0.065, 0, 0.74), bevel_width=0.008, segments=2, mat=mat_chrome)
    ring = add_cylinder("Hardware_BoxEnd", 0.095, 0.038, (0, 0, -0.26), rot_euler=(math.radians(90), 0, 0), mat=mat_chrome)

    col = add_collider_box("Collider_Box_01", (0.22, 0.08, 1.18), (0, 0, 0.26))

    for obj in [shaft, grip, jaw_l, jaw_r, ring, col]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)

if __name__ == "__main__":
    build()
