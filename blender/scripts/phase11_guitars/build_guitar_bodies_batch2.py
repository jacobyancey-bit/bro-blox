import os
import sys
import math
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (  # noqa: E402
    reset_scene, make_mat, add_beveled_box, add_cylinder,
    add_empty, add_collider_box, parent_to, export_glb,
)

OUT = os.path.join(REPO_ROOT, "public", "models", "phase11_guitars")
os.makedirs(OUT, exist_ok=True)


def mats():
    return {
        "body": make_mat("Body_Guitar_Finish", (0.58, 0.28, 0.14, 1.0), roughness=0.38),
        "spruce": make_mat("Body_Wood_Spruce", (0.84, 0.72, 0.52, 1.0), roughness=0.50),
        "accent": make_mat("Accent_Pickguard_Tortoise", (0.38, 0.16, 0.10, 1.0), roughness=0.42),
        "hole": make_mat("Accent_Soundhole_Dark", (0.05, 0.04, 0.03, 1.0), roughness=0.92),
        "hw": make_mat("Hardware_Chrome", (0.76, 0.78, 0.82, 1.0), roughness=0.26, metallic=0.88),
    }


def add_guitar_sockets(root, neck_z=1.28, p_neck_z=1.06, p_bridge_z=0.74, y_face=-0.10):
    sockets = [
        add_empty("Socket_Neck", (0.0, 0.0, neck_z)),
        add_empty("Socket_Pickup_Neck", (0.0, y_face, p_neck_z)),
        add_empty("Socket_Pickup_Bridge", (0.0, y_face, p_bridge_z)),
        add_empty("Socket_Bridge", (0.0, y_face, 0.56)),
        add_empty("Socket_StandUse_01", (0.0, -1.2, 0.0)),
    ]
    for s in sockets:
        parent_to(s, root)


def finish(root, aid, size, center):
    parent_to(add_collider_box("Collider_Box_01", size, center), root)
    export_glb(os.path.join(OUT, f"{aid}.glb"))


def build_body_offset():
    aid = "base_guitar_body_offset"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    lower = add_cylinder("Body_LowerBout", 0.56, 0.17, (-0.04, 0, 0.56), rot_euler=(math.radians(90), 0, 0), mat=m["body"])
    waist = add_beveled_box("Body_OffsetWaist", (0.82, 0.17, 0.62), (0.04, 0, 0.94), bevel_width=0.05, segments=3, mat=m["body"])
    horn_l = add_beveled_box("Body_Horn_L", (0.28, 0.17, 0.42), (-0.36, 0, 1.24), bevel_width=0.04, segments=2, mat=m["body"])
    horn_r = add_beveled_box("Body_Horn_R", (0.24, 0.17, 0.30), (0.38, 0, 1.14), bevel_width=0.04, segments=2, mat=m["body"])
    pg = add_beveled_box("Accent_Pickguard", (0.56, 0.02, 0.72), (0.06, -0.092, 0.88), bevel_width=0.015, segments=2, mat=m["accent"])
    k1 = add_cylinder("Hardware_Knob_01", 0.04, 0.05, (0.30, -0.11, 0.46), rot_euler=(math.radians(90), 0, 0), mat=m["hw"])
    k2 = add_cylinder("Hardware_Knob_02", 0.04, 0.05, (0.38, -0.11, 0.58), rot_euler=(math.radians(90), 0, 0), mat=m["hw"])
    for o in (lower, waist, horn_l, horn_r, pg, k1, k2):
        parent_to(o, root)
    add_guitar_sockets(root, y_face=-0.095)
    finish(root, aid, (1.22, 0.28, 1.48), (0, 0, 0.74))


def build_body_superstrat():
    aid = "base_guitar_body_superstrat"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    lower = add_beveled_box("Body_LowerSleek", (0.98, 0.15, 0.58), (0, 0, 0.56), bevel_width=0.06, segments=2, mat=m["body"])
    waist = add_beveled_box("Body_Waist", (0.76, 0.15, 0.48), (0, 0, 0.94), bevel_width=0.04, segments=2, mat=m["body"])
    horn_l = add_beveled_box("Body_HornPoint_L", (0.24, 0.15, 0.52), (-0.36, 0, 1.26), bevel_width=0.025, segments=2, mat=m["body"])
    horn_r = add_beveled_box("Body_HornPoint_R", (0.22, 0.15, 0.44), (0.36, 0, 1.20), bevel_width=0.025, segments=2, mat=m["body"])
    k1 = add_cylinder("Hardware_Knob_01", 0.036, 0.05, (0.28, -0.095, 0.50), rot_euler=(math.radians(90), 0, 0), mat=m["hw"])
    k2 = add_cylinder("Hardware_Knob_02", 0.036, 0.05, (0.36, -0.095, 0.60), rot_euler=(math.radians(90), 0, 0), mat=m["hw"])
    for o in (lower, waist, horn_l, horn_r, k1, k2):
        parent_to(o, root)
    add_guitar_sockets(root, neck_z=1.26, y_face=-0.085)
    finish(root, aid, (1.10, 0.24, 1.54), (0, 0, 0.77))


def build_body_acoustic_dread():
    aid = "base_guitar_body_acoustic_dread"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    lower = add_cylinder("Body_LowerBout", 0.74, 0.40, (0, 0, 0.72), rot_euler=(math.radians(90), 0, 0), mat=m["spruce"])
    upper = add_cylinder("Body_UpperBout", 0.56, 0.40, (0, 0, 1.24), rot_euler=(math.radians(90), 0, 0), mat=m["spruce"])
    hole = add_cylinder("Accent_Soundhole", 0.20, 0.04, (0, -0.205, 1.04), rot_euler=(math.radians(90), 0, 0), mat=m["hole"])
    pg = add_beveled_box("Accent_Pickguard", (0.28, 0.015, 0.42), (0.24, -0.208, 0.88), bevel_width=0.012, segments=2, mat=m["accent"])
    for o in (lower, upper, hole, pg):
        parent_to(o, root)
    add_guitar_sockets(root, neck_z=1.48, p_neck_z=1.04, p_bridge_z=0.72, y_face=-0.21)
    finish(root, aid, (1.52, 0.46, 1.82), (0, 0, 0.91))


def build_body_acoustic_parlor():
    aid = "base_guitar_body_acoustic_parlor"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    lower = add_cylinder("Body_LowerBout", 0.62, 0.34, (0, 0, 0.62), rot_euler=(math.radians(90), 0, 0), mat=m["spruce"])
    upper = add_cylinder("Body_UpperBout", 0.46, 0.34, (0, 0, 1.08), rot_euler=(math.radians(90), 0, 0), mat=m["spruce"])
    hole = add_cylinder("Accent_Soundhole", 0.17, 0.04, (0, -0.175, 0.92), rot_euler=(math.radians(90), 0, 0), mat=m["hole"])
    for o in (lower, upper, hole):
        parent_to(o, root)
    add_guitar_sockets(root, neck_z=1.32, p_neck_z=0.92, p_bridge_z=0.64, y_face=-0.18)
    finish(root, aid, (1.28, 0.40, 1.56), (0, 0, 0.78))


def main():
    builders = [
        build_body_offset,
        build_body_superstrat,
        build_body_acoustic_dread,
        build_body_acoustic_parlor,
    ]
    for b in builders:
        b()
    print(f"[phase11_guitars] Built {len(builders)} batch-2 guitar bodies.")


if __name__ == "__main__":
    main()
