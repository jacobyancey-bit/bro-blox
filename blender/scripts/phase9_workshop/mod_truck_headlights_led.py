import os, sys, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_beveled_box,
    add_empty, add_collider_box, parent_to, export_glb,
)

ASSET_ID = "mod_truck_headlights_led"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")

def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_housing = make_mat("Body_Housing_Black", (0.14, 0.15, 0.17, 1.0), roughness=0.58)
    mat_led = make_mat("Accent_Lamp_Bulb_Emissive", (0.98, 0.96, 0.88, 1.0), roughness=0.18, emission=(1.0, 0.96, 0.85, 1.0), emission_strength=2.5)
    mat_lens = make_mat("Glass_Lens_Clear", (0.92, 0.95, 0.98, 0.45), roughness=0.12, metallic=0.1, alpha=0.45)

    bar_l = add_beveled_box("Body_Housing_L", (1.2, 0.35, 0.56), (-2.15, 0, 0), bevel_width=0.04, segments=2, mat=mat_housing)
    bar_r = add_beveled_box("Body_Housing_R", (1.2, 0.35, 0.56), (2.15, 0, 0), bevel_width=0.04, segments=2, mat=mat_housing)
    bulb_l = add_beveled_box("Lamp_Bulb_Emissive_L", (0.95, 0.12, 0.34), (-2.15, -0.14, 0), bevel_width=0.02, segments=2, mat=mat_led)
    bulb_r = add_beveled_box("Lamp_Bulb_Emissive_R", (0.95, 0.12, 0.34), (2.15, -0.14, 0), bevel_width=0.02, segments=2, mat=mat_led)
    lens_l = add_beveled_box("Glass_Lens_L", (1.06, 0.06, 0.42), (-2.15, -0.19, 0), bevel_width=0.02, segments=2, mat=mat_lens)
    lens_r = add_beveled_box("Glass_Lens_R", (1.06, 0.06, 0.42), (2.15, -0.19, 0), bevel_width=0.02, segments=2, mat=mat_lens)

    col = add_collider_box("Collider_Box_01", (5.6, 0.45, 0.65), (0, -0.05, 0))

    for obj in [bar_l, bar_r, bulb_l, bulb_r, lens_l, lens_r, col]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)

if __name__ == "__main__":
    build()
