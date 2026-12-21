import os, sys, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_rounded_tire,
    add_empty, add_collider_box, parent_to, export_glb,
)

ASSET_ID = "mod_wheel_offroad"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")


def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_tire = make_mat("Body_Rubber_Tire", (0.14, 0.14, 0.16, 1.0), roughness=0.80)
    mat_rim = make_mat("Hardware_Alloy_Rim", (0.68, 0.70, 0.74, 1.0), roughness=0.30, metallic=0.86)
    mat_hub = make_mat("Accent_Hub_Dark", (0.24, 0.25, 0.28, 1.0), roughness=0.44, metallic=0.72)

    parts = add_rounded_tire(
        outer_r=1.38, width=0.92, rim_r=0.80,
        mat_tire=mat_tire, mat_rim=mat_rim, mat_hub=mat_hub,
        spokes=5, tread_blocks=22, segs=36,
        tread_style="mud", rim_style="star5", caliper_color=(0.82, 0.14, 0.14, 1.0), beadlock=True,
    )
    col = add_collider_box("Collider_Box_01", (1.05, 2.76, 2.76), (0, 0, 0))

    for obj in [*parts, col]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)


if __name__ == "__main__":
    build()
