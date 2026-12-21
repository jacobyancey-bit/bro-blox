import os
import sys
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (  # noqa: E402
    reset_scene, make_mat, add_beveled_box,
    add_empty, add_collider_box, parent_to, export_glb,
)

OUT = os.path.join(REPO_ROOT, "public", "models", "arch")
os.makedirs(OUT, exist_ok=True)
LEN = 4.0  # standard 4 ft tileable span along X; origin on back-bottom mounting edge (Y=0, Z=0, front -Y)


def mat_trim():
    return make_mat("Body_Trim_Paint", (0.95, 0.93, 0.89, 1.0), roughness=0.48)


def finish(root, aid, size, center):
    parent_to(add_collider_box("Collider_Box_01", size, center), root)
    export_glb(os.path.join(OUT, f"{aid}.glb"))


def build_baseboard_colonial():
    aid = "mod_trim_baseboard_colonial"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mat_trim()
    p1 = add_beveled_box("Body_Base_Lower", (LEN, 0.08, 0.32), (0, -0.04, 0.16), bevel_width=0.01, segments=2, mat=m)
    p2 = add_beveled_box("Body_Base_Cap", (LEN, 0.10, 0.08), (0, -0.05, 0.36), bevel_width=0.02, segments=2, mat=m)
    for o in (p1, p2):
        parent_to(o, root)
    finish(root, aid, (LEN, 0.11, 0.40), (0, -0.05, 0.20))


def build_baseboard_modern():
    aid = "mod_trim_baseboard_modern"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mat_trim()
    p1 = add_beveled_box("Body_Base_Flat", (LEN, 0.06, 0.38), (0, -0.03, 0.19), bevel_width=0.008, segments=2, mat=m)
    parent_to(p1, root)
    finish(root, aid, (LEN, 0.07, 0.38), (0, -0.03, 0.19))


def build_baseboard_craftsman():
    aid = "mod_trim_baseboard_craftsman"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mat_trim()
    p1 = add_beveled_box("Body_Base_Main", (LEN, 0.08, 0.42), (0, -0.04, 0.21), bevel_width=0.01, segments=2, mat=m)
    p2 = add_beveled_box("Body_Base_Lip", (LEN, 0.11, 0.06), (0, -0.055, 0.45), bevel_width=0.008, segments=2, mat=m)
    for o in (p1, p2):
        parent_to(o, root)
    finish(root, aid, (LEN, 0.12, 0.48), (0, -0.06, 0.24))


def build_crown_cove():
    aid = "mod_trim_crown_cove"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mat_trim()
    p1 = add_beveled_box("Body_Crown_Lower", (LEN, 0.12, 0.18), (0, -0.06, 0.09), bevel_width=0.025, segments=3, mat=m)
    p2 = add_beveled_box("Body_Crown_Upper", (LEN, 0.28, 0.18), (0, -0.14, 0.27), bevel_width=0.02, segments=2, mat=m)
    for o in (p1, p2):
        parent_to(o, root)
    finish(root, aid, (LEN, 0.28, 0.36), (0, -0.14, 0.18))


def build_crown_stepped():
    aid = "mod_trim_crown_stepped"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mat_trim()
    p1 = add_beveled_box("Body_Step_01", (LEN, 0.10, 0.12), (0, -0.05, 0.06), bevel_width=0.008, segments=2, mat=m)
    p2 = add_beveled_box("Body_Step_02", (LEN, 0.20, 0.12), (0, -0.10, 0.18), bevel_width=0.008, segments=2, mat=m)
    p3 = add_beveled_box("Body_Step_03", (LEN, 0.30, 0.12), (0, -0.15, 0.30), bevel_width=0.008, segments=2, mat=m)
    for o in (p1, p2, p3):
        parent_to(o, root)
    finish(root, aid, (LEN, 0.30, 0.36), (0, -0.15, 0.18))


def build_crown_dentil():
    aid = "mod_trim_crown_dentil"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mat_trim()
    top = add_beveled_box("Body_Crown_Top", (LEN, 0.28, 0.16), (0, -0.14, 0.28), bevel_width=0.015, segments=2, mat=m)
    back = add_beveled_box("Body_Crown_Back", (LEN, 0.10, 0.20), (0, -0.05, 0.10), bevel_width=0.008, segments=2, mat=m)
    parent_to(top, root)
    parent_to(back, root)
    for i in range(12):
        bx = -1.83 + i * (3.66 / 11)
        blk = add_beveled_box(f"Body_Dentil_{i+1:02d}", (0.14, 0.16, 0.12), (bx, -0.10, 0.14), bevel_width=0.008, segments=1, mat=m)
        parent_to(blk, root)
    finish(root, aid, (LEN, 0.28, 0.36), (0, -0.14, 0.18))


def build_chair_rail_bevel():
    aid = "mod_trim_chair_rail_bevel"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mat_trim()
    p1 = add_beveled_box("Body_Rail_Bevel", (LEN, 0.10, 0.24), (0, -0.05, 0.12), bevel_width=0.03, segments=2, mat=m)
    parent_to(p1, root)
    finish(root, aid, (LEN, 0.10, 0.24), (0, -0.05, 0.12))


def build_chair_rail_bullnose():
    aid = "mod_trim_chair_rail_bullnose"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mat_trim()
    p1 = add_beveled_box("Body_Rail_Bullnose", (LEN, 0.11, 0.20), (0, -0.055, 0.10), bevel_width=0.05, segments=3, mat=m)
    parent_to(p1, root)
    finish(root, aid, (LEN, 0.11, 0.20), (0, -0.055, 0.10))


def build_chair_rail_flat():
    aid = "mod_trim_chair_rail_flat"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mat_trim()
    p1 = add_beveled_box("Body_Rail_Flat", (LEN, 0.08, 0.26), (0, -0.04, 0.13), bevel_width=0.008, segments=2, mat=m)
    parent_to(p1, root)
    finish(root, aid, (LEN, 0.08, 0.26), (0, -0.04, 0.13))


def build_casing_colonial():
    aid = "mod_trim_casing_colonial"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mat_trim()
    p1 = add_beveled_box("Body_Casing_Main", (LEN, 0.08, 0.26), (0, -0.04, 0.13), bevel_width=0.015, segments=2, mat=m)
    p2 = add_beveled_box("Body_Casing_Edge", (LEN, 0.10, 0.07), (0, -0.05, 0.22), bevel_width=0.012, segments=2, mat=m)
    for o in (p1, p2):
        parent_to(o, root)
    finish(root, aid, (LEN, 0.10, 0.26), (0, -0.05, 0.13))


def build_casing_craftsman():
    aid = "mod_trim_casing_craftsman"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mat_trim()
    p1 = add_beveled_box("Body_Casing_Board", (LEN, 0.08, 0.30), (0, -0.04, 0.15), bevel_width=0.008, segments=2, mat=m)
    p2 = add_beveled_box("Body_Casing_Crown", (LEN, 0.13, 0.08), (0, -0.065, 0.32), bevel_width=0.008, segments=2, mat=m)
    for o in (p1, p2):
        parent_to(o, root)
    finish(root, aid, (LEN, 0.13, 0.36), (0, -0.065, 0.18))


def build_casing_minimal():
    aid = "mod_trim_casing_minimal"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mat_trim()
    p1 = add_beveled_box("Body_Casing_Slim", (LEN, 0.05, 0.18), (0, -0.025, 0.09), bevel_width=0.006, segments=2, mat=m)
    parent_to(p1, root)
    finish(root, aid, (LEN, 0.05, 0.18), (0, -0.025, 0.09))


def main():
    builders = [
        build_baseboard_colonial,
        build_baseboard_modern,
        build_baseboard_craftsman,
        build_crown_cove,
        build_crown_stepped,
        build_crown_dentil,
        build_chair_rail_bevel,
        build_chair_rail_bullnose,
        build_chair_rail_flat,
        build_casing_colonial,
        build_casing_craftsman,
        build_casing_minimal,
    ]
    for b in builders:
        b()
    print(f"[phase10_trim] Built {len(builders)} trim modules.")


if __name__ == "__main__":
    main()
