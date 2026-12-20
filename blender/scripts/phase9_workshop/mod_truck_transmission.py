import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_beveled_box, add_cylinder,
    add_empty, add_collider_box, parent_to, export_glb,
)

ASSET_ID = "mod_truck_transmission"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")

def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_case = make_mat("Hardware_Aluminum_Cast", (0.64, 0.66, 0.70, 1.0), roughness=0.44, metallic=0.82)
    mat_pan = make_mat("Body_Pan_Steel", (0.20, 0.22, 0.24, 1.0), roughness=0.52, metallic=0.72)

    bell = add_cylinder("Hardware_Bellhousing", 0.72, 0.95, (0, -1.05, 0.15), rot_euler=(math.radians(90), 0, 0), mat=mat_case)
    body = add_beveled_box("Hardware_Gearbox", (0.98, 1.85, 0.88), (0, 0.28, 0.10), bevel_width=0.06, segments=2, mat=mat_case)
    pan = add_beveled_box("Body_FluidPan", (0.86, 1.55, 0.22), (0, 0.28, -0.42), bevel_width=0.03, segments=2, mat=mat_pan)
    tail = add_cylinder("Hardware_Tailshaft", 0.34, 0.92, (0, 1.58, 0.12), rot_euler=(math.radians(90), 0, 0), mat=mat_case)

    col = add_collider_box("Collider_Box_01", (1.45, 3.65, 1.38), (0, 0.22, 0.14))

    for obj in [bell, body, pan, tail, col]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)

if __name__ == "__main__":
    build()
