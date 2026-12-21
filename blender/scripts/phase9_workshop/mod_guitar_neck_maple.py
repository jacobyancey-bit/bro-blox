import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_beveled_box, add_cylinder,
    add_empty, add_collider_box, parent_to, export_glb,
)
from hb_guitar_shapes import add_fretboard_details, add_tuner_assembly

ASSET_ID = "mod_guitar_neck_maple"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")


def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_maple = make_mat("Body_Wood_Maple", (0.82, 0.68, 0.46, 1.0), roughness=0.46)
    mat_fretboard = make_mat("Accent_Fretboard_Rosewood", (0.28, 0.18, 0.12, 1.0), roughness=0.54)
    mat_chrome = make_mat("Hardware_Chrome_Tuners", (0.82, 0.84, 0.88, 1.0), roughness=0.20, metallic=0.90)
    mat_bone = make_mat("Hardware_Bone_Nut", (0.95, 0.92, 0.84, 1.0), roughness=0.35)
    mat_pearl = make_mat("Accent_Pearl_Inlay", (0.94, 0.94, 0.90, 1.0), roughness=0.22, metallic=0.15)

    # Slimmer, realistic C-profile neck seated flush with the 0.125-thick guitar body (fretboard front Y=-0.064)
    fb_len = 1.48
    neck = add_beveled_box("Body_Neck", (0.165, 0.068, fb_len), (0, -0.018, fb_len * 0.5), bevel_width=0.026, segments=3, mat=mat_maple)
    fretboard = add_beveled_box("Accent_Fretboard", (0.172, 0.018, fb_len), (0, -0.056, fb_len * 0.5), bevel_width=0.005, segments=2, mat=mat_fretboard)
    # Slightly angled back headstock so strings break cleanly over the Bone Nut to the 6 tuning posts!
    headstock = add_beveled_box("Body_Headstock", (0.22, 0.044, 0.48), (0.02, -0.014, fb_len + 0.22), bevel_width=0.016, segments=3, mat=mat_maple)
    headstock.rotation_euler = (math.radians(-8), 0, 0)

    add_fretboard_details(root, fb_len, 0.17, 0.14, y_face=-0.064, mat_fret=mat_chrome, mat_inlay=mat_pearl, mat_nut=mat_bone)
    for i in range(6):
        z_pos = fb_len + 0.06 + i * 0.068
        y_post = -0.036 + (z_pos - fb_len) * math.sin(math.radians(8))
        add_tuner_assembly(root, f"0{i+1}", (-0.062, y_post, z_pos), key_dir_x=-1, mat_hw=mat_chrome)

    col = add_collider_box("Collider_Box_01", (0.34, 0.16, 2.02), (0, -0.02, 1.01))
    for obj in [neck, fretboard, headstock, col]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)


if __name__ == "__main__":
    build()
