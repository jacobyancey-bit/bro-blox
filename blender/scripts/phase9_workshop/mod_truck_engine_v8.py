import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_beveled_box, add_cylinder,
    add_empty, add_collider_box, parent_to, export_glb,
)

ASSET_ID = "mod_truck_engine_v8"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")

def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_block = make_mat("Body_EngineBlock_Iron", (0.24, 0.25, 0.28, 1.0), roughness=0.52, metallic=0.78)
    mat_valve = make_mat("Accent_ValveCover_Red", (0.68, 0.20, 0.16, 1.0), roughness=0.42)
    mat_hw = make_mat("Hardware_Aluminum", (0.72, 0.74, 0.78, 1.0), roughness=0.30, metallic=0.86)

    block = add_beveled_box("Body_Block", (1.85, 2.55, 1.35), (0, 0, 0.68), bevel_width=0.06, segments=2, mat=mat_block)
    intake = add_beveled_box("Hardware_Intake", (1.05, 2.15, 0.42), (0, 0, 1.52), bevel_width=0.04, segments=2, mat=mat_hw)

    head_l = add_beveled_box("Accent_ValveCover_L", (0.48, 2.2, 0.36), (-0.82, 0, 1.38), bevel_width=0.04, segments=2, mat=mat_valve)
    head_l.rotation_euler = (0, math.radians(-28), 0)
    head_r = add_beveled_box("Accent_ValveCover_R", (0.48, 2.2, 0.36), (0.82, 0, 1.38), bevel_width=0.04, segments=2, mat=mat_valve)
    head_r.rotation_euler = (0, math.radians(28), 0)

    pulley = add_cylinder("Hardware_CrankPulley", 0.32, 0.18, (0, -1.36, 0.52), rot_euler=(math.radians(90), 0, 0), mat=mat_hw)
    col = add_collider_box("Collider_Box_01", (2.3, 2.9, 1.8), (0, 0, 0.9))

    for obj in [block, intake, head_l, head_r, pulley, col]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)

if __name__ == "__main__":
    build()
