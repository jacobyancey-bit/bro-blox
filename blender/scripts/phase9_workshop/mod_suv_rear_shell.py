import os, sys, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_beveled_box,
    add_empty, add_collider_box, set_origin_to_point, parent_to, export_glb,
)

ASSET_ID = "mod_suv_rear_shell"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")

def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_paint = make_mat("Body_Paint_SlateBlue", (0.28, 0.40, 0.52, 1.0), roughness=0.40)
    mat_glass = make_mat("Glass_Tint_Auto", (0.18, 0.24, 0.28, 0.72), roughness=0.14, metallic=0.15, alpha=0.72)
    mat_hw = make_mat("Hardware_RoofRack", (0.24, 0.25, 0.28, 1.0), roughness=0.48, metallic=0.78)

    lower = add_beveled_box("Body_CargoLower", (6.0, 6.2, 2.2), (0, 0, 1.1), bevel_width=0.08, segments=2, mat=mat_paint)
    upper = add_beveled_box("Body_CargoRoof", (5.55, 6.1, 1.95), (0, 0, 3.1), bevel_width=0.08, segments=2, mat=mat_paint)
    win_l = add_beveled_box("Glass_SideWindow_L", (0.10, 4.8, 1.28), (-2.76, -0.1, 3.12), bevel_width=0.02, segments=2, mat=mat_glass)
    win_r = add_beveled_box("Glass_SideWindow_R", (0.10, 4.8, 1.28), (2.76, -0.1, 3.12), bevel_width=0.02, segments=2, mat=mat_glass)

    hatch = add_beveled_box("Lid_Hinge_Liftgate", (5.3, 0.24, 3.6), (0, 3.05, 2.15), bevel_width=0.05, segments=2, mat=mat_paint)
    hatch_win = add_beveled_box("Glass_Liftgate", (4.4, 0.08, 1.3), (0, 3.18, 3.15), bevel_width=0.02, segments=2, mat=mat_glass)
    parent_to(hatch_win, hatch)
    set_origin_to_point(hatch, (0, 3.05, 3.95))

    rail_l = add_beveled_box("Hardware_RoofRail_L", (0.14, 5.4, 0.16), (-2.2, 0, 4.15), bevel_width=0.02, segments=2, mat=mat_hw)
    rail_r = add_beveled_box("Hardware_RoofRail_R", (0.14, 5.4, 0.16), (2.2, 0, 4.15), bevel_width=0.02, segments=2, mat=mat_hw)

    s_cargo = add_empty("Socket_ItemPlace_01", (0.0, 0.0, 4.10))
    col = add_collider_box("Collider_Box_01", (6.1, 6.3, 4.25), (0, 0, 2.12))

    for obj in [lower, upper, win_l, win_r, hatch, rail_l, rail_r, s_cargo, col]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)

if __name__ == "__main__":
    build()
