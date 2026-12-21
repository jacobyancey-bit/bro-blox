import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_beveled_box, add_cylinder,
    add_empty, add_collider_box, parent_to, export_glb,
)

ASSET_ID = "mod_guitar_pickup_humbucker"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")

def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_cover = make_mat("Hardware_Chrome_Cover", (0.76, 0.78, 0.82, 1.0), roughness=0.26, metallic=0.88)
    mat_ring = make_mat("Accent_Ring_Black", (0.14, 0.14, 0.16, 1.0), roughness=0.58)
    mat_pole = make_mat("Hardware_Steel_Pole", (0.58, 0.60, 0.64, 1.0), roughness=0.32, metallic=0.86)

    ring = add_beveled_box("Accent_MountingRing", (0.30, 0.025, 0.15), (0, -0.012, 0), bevel_width=0.008, segments=2, mat=mat_ring)
    body = add_beveled_box("Hardware_Cover", (0.24, 0.055, 0.12), (0, -0.032, 0), bevel_width=0.01, segments=2, mat=mat_cover)

    poles = []
    for i in range(6):
        px = -0.085 + i * 0.034
        p = add_cylinder(f"Hardware_Pole_0{i+1}", 0.009, 0.015, (px, -0.062, 0.025), rot_euler=(math.radians(90), 0, 0), mat=mat_pole)
        poles.append(p)

    col = add_collider_box("Collider_Box_01", (0.32, 0.08, 0.16), (0, -0.035, 0))

    for obj in [ring, body, col, *poles]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)

if __name__ == "__main__":
    build()
