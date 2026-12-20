import os, sys, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_pillowy_box,
    add_empty, add_collider_box, set_origin_to_point, parent_to, export_glb,
)

ASSET_ID = "mod_truck_bed_short"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")


def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_paint = make_mat("Body_Paint_SlateBlue", (0.28, 0.40, 0.52, 1.0), roughness=0.34, metallic=0.18)
    mat_liner = make_mat("Accent_BedLiner_Dark", (0.14, 0.15, 0.17, 1.0), roughness=0.78)
    mat_hw = make_mat("Hardware_Chrome_Trim", (0.78, 0.80, 0.84, 1.0), roughness=0.24, metallic=0.88)

    floor = add_pillowy_box("Accent_BedFloor", (5.6, 6.2, 0.28), (0, 0, 0.14), mat_liner, bevel_width=0.08, segments=4)
    wall_f = add_pillowy_box("Body_BedFront", (5.95, 0.34, 1.85), (0, -2.98, 1.05), mat_paint, bevel_width=0.14, segments=4)
    wall_l = add_pillowy_box("Body_BedSide_L", (0.42, 6.25, 1.85), (-2.80, 0, 1.05), mat_paint, bevel_width=0.16, segments=5)
    wall_r = add_pillowy_box("Body_BedSide_R", (0.42, 6.25, 1.85), (2.80, 0, 1.05), mat_paint, bevel_width=0.16, segments=5)
    flare_l = add_pillowy_box("Fender_Flare_BL", (0.26, 2.45, 0.32), (-3.02, 0.30, 0.72), mat_liner, bevel_width=0.10, segments=4)
    flare_r = add_pillowy_box("Fender_Flare_BR", (0.26, 2.45, 0.32), (3.02, 0.30, 0.72), mat_liner, bevel_width=0.10, segments=4)

    tailgate = add_pillowy_box("Door_Leaf_Tailgate", (5.34, 0.28, 1.72), (0, 3.02, 1.02), mat_paint, bevel_width=0.12, segments=4)
    latch = add_pillowy_box("Hardware_TailgateLatch", (0.64, 0.10, 0.14), (0, 3.16, 1.66), mat_hw, bevel_width=0.03, segments=3)
    parent_to(latch, tailgate)
    set_origin_to_point(tailgate, (0, 3.02, 0.16))

    s_cargo = add_empty("Socket_ItemPlace_01", (0.0, 0.0, 0.28))
    col = add_collider_box("Collider_Box_01", (6.05, 6.3, 1.98), (0, 0, 0.99))

    for obj in [floor, wall_f, wall_l, wall_r, flare_l, flare_r, tailgate, s_cargo, col]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)


if __name__ == "__main__":
    build()
