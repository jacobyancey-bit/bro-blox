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
        "binding": make_mat("Accent_Binding_Cream", (0.91, 0.88, 0.79, 1.0), roughness=0.48),
        "fhole": make_mat("Accent_Cavity_Dark", (0.06, 0.05, 0.04, 1.0), roughness=0.90),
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


def build_body_t():
    aid = "base_guitar_body_t"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    lower = add_cylinder("Body_LowerBout", 0.55, 0.17, (0, 0, 0.55), rot_euler=(math.radians(90), 0, 0), mat=m["body"])
    upper = add_beveled_box("Body_SlabUpper", (0.86, 0.17, 0.68), (-0.04, 0, 0.96), bevel_width=0.04, segments=2, mat=m["body"])
    pickguard = add_beveled_box("Accent_Pickguard", (0.44, 0.02, 0.66), (-0.10, -0.092, 0.92), bevel_width=0.012, segments=2, mat=m["binding"])
    ctrl = add_beveled_box("Hardware_ControlPlate", (0.12, 0.02, 0.42), (0.30, -0.092, 0.62), bevel_width=0.008, segments=2, mat=m["hw"])
    k1 = add_cylinder("Hardware_Knob_01", 0.04, 0.055, (0.30, -0.115, 0.72), rot_euler=(math.radians(90), 0, 0), mat=m["hw"])
    k2 = add_cylinder("Hardware_Knob_02", 0.04, 0.055, (0.30, -0.115, 0.52), rot_euler=(math.radians(90), 0, 0), mat=m["hw"])
    for o in (lower, upper, pickguard, ctrl, k1, k2):
        parent_to(o, root)
    add_guitar_sockets(root, y_face=-0.095)
    finish(root, aid, (1.16, 0.26, 1.44), (0, 0, 0.72))


def build_body_lp():
    aid = "base_guitar_body_lp"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    lower = add_cylinder("Body_LowerBout", 0.58, 0.22, (0, 0, 0.58), rot_euler=(math.radians(90), 0, 0), mat=m["body"])
    upper = add_cylinder("Body_UpperBout", 0.44, 0.22, (0, 0, 1.02), rot_euler=(math.radians(90), 0, 0), mat=m["body"])
    carve = add_beveled_box("Body_CarvedTop", (0.78, 0.06, 0.88), (0, -0.11, 0.78), bevel_width=0.04, segments=3, mat=m["body"])
    k1 = add_cylinder("Hardware_Knob_01", 0.038, 0.05, (0.28, -0.145, 0.48), rot_euler=(math.radians(90), 0, 0), mat=m["binding"])
    k2 = add_cylinder("Hardware_Knob_02", 0.038, 0.05, (0.38, -0.145, 0.58), rot_euler=(math.radians(90), 0, 0), mat=m["binding"])
    for o in (lower, upper, carve, k1, k2):
        parent_to(o, root)
    add_guitar_sockets(root, neck_z=1.30, y_face=-0.13)
    finish(root, aid, (1.20, 0.34, 1.48), (0, 0, 0.74))


def build_body_semi_hollow():
    aid = "base_guitar_body_semi_hollow"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    lower = add_cylinder("Body_LowerBout", 0.68, 0.18, (0, 0, 0.64), rot_euler=(math.radians(90), 0, 0), mat=m["body"])
    upper = add_cylinder("Body_UpperBout", 0.50, 0.18, (0, 0, 1.12), rot_euler=(math.radians(90), 0, 0), mat=m["body"])
    fh_l = add_beveled_box("Accent_FHole_L", (0.07, 0.02, 0.46), (-0.36, -0.095, 0.78), bevel_width=0.015, segments=2, mat=m["fhole"])
    fh_r = add_beveled_box("Accent_FHole_R", (0.07, 0.02, 0.46), (0.36, -0.095, 0.78), bevel_width=0.015, segments=2, mat=m["fhole"])
    pg = add_beveled_box("Accent_Pickguard", (0.28, 0.02, 0.52), (0.24, -0.105, 0.90), bevel_width=0.012, segments=2, mat=m["binding"])
    for o in (lower, upper, fh_l, fh_r, pg):
        parent_to(o, root)
    add_guitar_sockets(root, neck_z=1.36, p_neck_z=1.10, p_bridge_z=0.76, y_face=-0.10)
    finish(root, aid, (1.40, 0.28, 1.62), (0, 0, 0.81))


def build_body_hollow_archtop():
    aid = "base_guitar_body_hollow_archtop"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    lower = add_cylinder("Body_LowerBout", 0.74, 0.34, (0, 0, 0.68), rot_euler=(math.radians(90), 0, 0), mat=m["body"])
    upper = add_cylinder("Body_UpperBout", 0.52, 0.34, (0, 0, 1.18), rot_euler=(math.radians(90), 0, 0), mat=m["body"])
    fh_l = add_beveled_box("Accent_FHole_L", (0.08, 0.02, 0.52), (-0.40, -0.175, 0.82), bevel_width=0.015, segments=2, mat=m["fhole"])
    fh_r = add_beveled_box("Accent_FHole_R", (0.08, 0.02, 0.52), (0.40, -0.175, 0.82), bevel_width=0.015, segments=2, mat=m["fhole"])
    tail = add_beveled_box("Hardware_TrapezeTail", (0.24, 0.04, 0.38), (0, -0.185, 0.26), bevel_width=0.01, segments=2, mat=m["hw"])
    for o in (lower, upper, fh_l, fh_r, tail):
        parent_to(o, root)
    add_guitar_sockets(root, neck_z=1.40, p_neck_z=1.14, p_bridge_z=0.78, y_face=-0.18)
    finish(root, aid, (1.52, 0.44, 1.72), (0, 0, 0.86))


def main():
    builders = [
        build_body_t,
        build_body_lp,
        build_body_semi_hollow,
        build_body_hollow_archtop,
    ]
    for b in builders:
        b()
    print(f"[phase11_guitars] Built {len(builders)} guitar bodies.")


if __name__ == "__main__":
    main()
