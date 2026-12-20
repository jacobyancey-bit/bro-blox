import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_beveled_box, add_cylinder,
    add_empty, add_collider_box, parent_to, export_glb,
)

ASSET_ID = "mod_guitar_neck_rosewood"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")

def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_neck = make_mat("Body_Wood_Mahogany", (0.48, 0.28, 0.18, 1.0), roughness=0.50)
    mat_fretboard = make_mat("Accent_Fretboard_Ebony", (0.14, 0.13, 0.12, 1.0), roughness=0.46)
    mat_gold = make_mat("Hardware_Gold_Tuners", (0.82, 0.68, 0.30, 1.0), roughness=0.28, metallic=0.88)

    neck = add_beveled_box("Body_Neck", (0.18, 0.075, 1.52), (0, 0, 0.76), bevel_width=0.02, segments=2, mat=mat_neck)
    fretboard = add_beveled_box("Accent_Fretboard", (0.185, 0.025, 1.52), (0, -0.046, 0.76), bevel_width=0.008, segments=2, mat=mat_fretboard)
    headstock = add_beveled_box("Body_Headstock_Reverse", (0.25, 0.06, 0.50), (-0.02, 0.0, 1.72), bevel_width=0.02, segments=2, mat=mat_neck)

    pegs = []
    for i in range(6):
        z_pos = 1.56 + i * 0.065
        peg = add_cylinder(f"Hardware_Tuner_0{i+1}", 0.022, 0.09, (0.11, -0.02, z_pos), rot_euler=(0, math.radians(90), 0), mat=mat_gold)
        pegs.append(peg)

    col = add_collider_box("Collider_Box_01", (0.34, 0.16, 2.04), (0, 0, 1.02))

    for obj in [neck, fretboard, headstock, col, *pegs]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)

if __name__ == "__main__":
    build()
