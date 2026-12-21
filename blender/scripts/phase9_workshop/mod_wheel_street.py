import os, sys, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_rounded_tire,
    add_empty, add_collider_box, parent_to, export_glb,
)

ASSET_ID = "mod_wheel_street"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")


def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_tire = make_mat("Body_Rubber_Tire", (0.15, 0.15, 0.17, 1.0), roughness=0.74)
    mat_rim = make_mat("Hardware_Chrome_Rim", (0.78, 0.80, 0.84, 1.0), roughness=0.22, metallic=0.90)
    mat_hub = make_mat("Accent_CenterCap", (0.24, 0.25, 0.28, 1.0), roughness=0.38, metallic=0.75)

    parts = add_rounded_tire(
        outer_r=1.24, width=0.78, rim_r=0.84,
        mat_tire=mat_tire, mat_rim=mat_rim, mat_hub=mat_hub,
        spokes=5, tread_blocks=0, segs=36,
        tread_style="street", rim_style="split_y", caliper_color=(0.84, 0.12, 0.12, 1.0),
    )
    col = add_collider_box("Collider_Box_01", (0.90, 2.48, 2.48), (0, 0, 0))

    for obj in [*parts, col]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)


if __name__ == "__main__":
    build()
