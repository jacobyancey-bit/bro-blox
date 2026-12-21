import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_beveled_box, add_cylinder,
    add_empty, add_collider_box, parent_to, export_glb,
)

ASSET_ID = "mod_guitar_pickup_single"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")

def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_cover = make_mat("Accent_Cover_Cream", (0.90, 0.87, 0.78, 1.0), roughness=0.46)
    mat_pole = make_mat("Hardware_Steel_Pole", (0.62, 0.64, 0.68, 1.0), roughness=0.30, metallic=0.86)

    body = add_beveled_box("Accent_SingleCover", (0.26, 0.045, 0.075), (0, -0.022, 0), bevel_width=0.012, segments=2, mat=mat_cover)
    poles = []
    for i in range(6):
        px = -0.09 + i * 0.036
        p = add_cylinder(f"Hardware_Pole_0{i+1}", 0.008, 0.014, (px, -0.048, 0), rot_euler=(math.radians(90), 0, 0), mat=mat_pole)
        poles.append(p)

    col = add_collider_box("Collider_Box_01", (0.28, 0.06, 0.09), (0, -0.028, 0))

    for obj in [body, col, *poles]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)

if __name__ == "__main__":
    build()
