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
from hb_guitar_shapes import (  # noqa: E402
    add_extruded_guitar_body,
    PROFILE_TELE,
    PROFILE_LP,
    PROFILE_SEMI_HOLLOW,
    PROFILE_ARCHTOP,
)

OUT = os.path.join(REPO_ROOT, "public", "models", "phase11_guitars")
os.makedirs(OUT, exist_ok=True)


def mats():
    return {
        "body": make_mat("Body_Guitar_Finish", (0.58, 0.28, 0.14, 1.0), roughness=0.34, metallic=0.05),
        "binding": make_mat("Accent_Binding_Cream", (0.92, 0.89, 0.80, 1.0), roughness=0.44),
        "fhole": make_mat("Accent_Cavity_Dark", (0.05, 0.04, 0.03, 1.0), roughness=0.92),
        "hw": make_mat("Hardware_Chrome", (0.80, 0.82, 0.86, 1.0), roughness=0.22, metallic=0.90),
    }


def add_guitar_sockets(root, neck_z=1.24, p_neck_z=1.06, p_bridge_z=0.74, y_face=-0.066):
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
    body = add_extruded_guitar_body("Body_TeleContour", PROFILE_TELE, thickness=0.125, bevel_w=0.022, bevel_segs=3, mat=m["body"])
    pickguard = add_beveled_box("Accent_Pickguard", (0.42, 0.014, 0.64), (-0.10, -0.066, 0.90), bevel_width=0.005, segments=2, mat=m["binding"])
    ctrl = add_beveled_box("Hardware_ControlPlate", (0.11, 0.016, 0.42), (0.28, -0.068, 0.62), bevel_width=0.006, segments=2, mat=m["hw"])
    k1 = add_cylinder("Hardware_Knob_01", 0.036, 0.048, (0.28, -0.088, 0.72), rot_euler=(math.radians(90), 0, 0), mat=m["hw"], verts=16)
    k2 = add_cylinder("Hardware_Knob_02", 0.036, 0.048, (0.28, -0.088, 0.52), rot_euler=(math.radians(90), 0, 0), mat=m["hw"], verts=16)
    strap = add_cylinder("Hardware_StrapPin", 0.022, 0.035, (0.0, 0.0, 0.02), mat=m["hw"], verts=12)
    for o in (body, pickguard, ctrl, k1, k2, strap):
        parent_to(o, root)
    add_guitar_sockets(root, neck_z=1.24, y_face=-0.066)
    finish(root, aid, (1.14, 0.20, 1.38), (0, 0, 0.69))


def build_body_lp():
    aid = "base_guitar_body_lp"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    body = add_extruded_guitar_body("Body_LPContour", PROFILE_LP, thickness=0.148, bevel_w=0.036, bevel_segs=4, mat=m["body"])
    binding = add_extruded_guitar_body("Accent_LPBinding", [(x * 1.015, z) for (x, z) in PROFILE_LP], thickness=0.016, bevel_w=0.004, bevel_segs=2, mat=m["binding"])
    binding.location.y = -0.062
    # Cream pickguard + toggle switch washer ring + 4 speed knobs + strap pins (matches kit reference!)
    pg = add_beveled_box("Accent_Pickguard", (0.20, 0.012, 0.42), (0.24, -0.078, 0.80), bevel_width=0.005, segments=2, mat=m["binding"])
    pg.rotation_euler = (0, math.radians(-10), 0)
    washer = add_cylinder("Accent_ToggleWasher", 0.048, 0.008, (-0.28, -0.078, 1.04), rot_euler=(math.radians(90), 0, 0), mat=m["binding"], verts=18)
    toggle = add_cylinder("Hardware_ToggleSwitch", 0.016, 0.052, (-0.28, -0.095, 1.04), rot_euler=(math.radians(90), 0, 0), mat=m["binding"], verts=12)
    knobs = [
        add_cylinder(f"Hardware_Knob_0{i+1}", 0.032, 0.042, (kx, -0.090, kz), rot_euler=(math.radians(90), 0, 0), mat=m["binding"], verts=16)
        for i, (kx, kz) in enumerate(((0.22, 0.42), (0.35, 0.50), (0.22, 0.25), (0.36, 0.33)))
    ]
    strap_b = add_cylinder("Hardware_StrapPin_Bot", 0.022, 0.035, (0.0, 0.0, 0.01), mat=m["hw"], verts=12)
    strap_t = add_cylinder("Hardware_StrapPin_Top", 0.020, 0.035, (-0.34, 0.0, 1.28), mat=m["hw"], verts=12)
    for o in (body, binding, pg, washer, toggle, strap_b, strap_t, *knobs):
        parent_to(o, root)
    add_guitar_sockets(root, neck_z=1.24, y_face=-0.078)
    finish(root, aid, (1.20, 0.22, 1.38), (0, 0, 0.69))


def build_body_semi_hollow():
    aid = "base_guitar_body_semi_hollow"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    body = add_extruded_guitar_body("Body_SemiHollowContour", PROFILE_SEMI_HOLLOW, thickness=0.14, bevel_w=0.026, bevel_segs=3, mat=m["body"])
    fh_l = add_beveled_box("Accent_FHole_L", (0.055, 0.016, 0.44), (-0.34, -0.072, 0.72), bevel_width=0.012, segments=2, mat=m["fhole"])
    fh_l.rotation_euler = (0, math.radians(-8), 0)
    fh_r = add_beveled_box("Accent_FHole_R", (0.055, 0.016, 0.44), (0.34, -0.072, 0.72), bevel_width=0.012, segments=2, mat=m["fhole"])
    fh_r.rotation_euler = (0, math.radians(8), 0)
    pg = add_beveled_box("Accent_Pickguard", (0.24, 0.014, 0.48), (0.24, -0.078, 0.88), bevel_width=0.006, segments=2, mat=m["binding"])
    for o in (body, fh_l, fh_r, pg):
        parent_to(o, root)
    add_guitar_sockets(root, neck_z=1.30, p_neck_z=1.08, p_bridge_z=0.74, y_face=-0.074)
    finish(root, aid, (1.32, 0.22, 1.44), (0, 0, 0.72))


def build_body_hollow_archtop():
    aid = "base_guitar_body_hollow_archtop"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    body = add_extruded_guitar_body("Body_ArchtopContour", PROFILE_ARCHTOP, thickness=0.22, bevel_w=0.038, bevel_segs=4, mat=m["body"])
    fh_l = add_beveled_box("Accent_FHole_L", (0.06, 0.016, 0.48), (-0.38, -0.112, 0.76), bevel_width=0.014, segments=2, mat=m["fhole"])
    fh_l.rotation_euler = (0, math.radians(-8), 0)
    fh_r = add_beveled_box("Accent_FHole_R", (0.06, 0.016, 0.48), (0.38, -0.112, 0.76), bevel_width=0.014, segments=2, mat=m["fhole"])
    fh_r.rotation_euler = (0, math.radians(8), 0)
    tail = add_beveled_box("Hardware_TrapezeTail", (0.22, 0.026, 0.36), (0, -0.118, 0.26), bevel_width=0.008, segments=2, mat=m["hw"])
    for o in (body, fh_l, fh_r, tail):
        parent_to(o, root)
    add_guitar_sockets(root, neck_z=1.34, p_neck_z=1.10, p_bridge_z=0.76, y_face=-0.114)
    finish(root, aid, (1.40, 0.30, 1.48), (0, 0, 0.74))


def main():
    builders = [
        build_body_t,
        build_body_lp,
        build_body_semi_hollow,
        build_body_hollow_archtop,
    ]
    for b in builders:
        b()
    print(f"[phase11_guitars] Built {len(builders)} sculpted luthier guitar bodies.")


if __name__ == "__main__":
    main()
