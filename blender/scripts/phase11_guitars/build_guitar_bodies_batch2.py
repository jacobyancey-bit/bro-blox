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
    PROFILE_OFFSET,
    PROFILE_SUPERSTRAT,
    PROFILE_DREADNOUGHT,
    PROFILE_PARLOR,
)

OUT = os.path.join(REPO_ROOT, "public", "models", "phase11_guitars")
os.makedirs(OUT, exist_ok=True)


def mats():
    return {
        "body": make_mat("Body_Guitar_Finish", (0.58, 0.28, 0.14, 1.0), roughness=0.34, metallic=0.05),
        "spruce": make_mat("Body_Wood_Spruce", (0.84, 0.72, 0.52, 1.0), roughness=0.46),
        "rosewood": make_mat("Accent_Bridge_Rosewood", (0.26, 0.16, 0.10, 1.0), roughness=0.52),
        "accent": make_mat("Accent_Pickguard_Tortoise", (0.38, 0.16, 0.10, 1.0), roughness=0.38),
        "bone": make_mat("Hardware_Bone_Saddle", (0.95, 0.92, 0.84, 1.0), roughness=0.35),
        "hole": make_mat("Accent_Soundhole_Dark", (0.04, 0.03, 0.025, 1.0), roughness=0.94),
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


def build_body_offset():
    aid = "base_guitar_body_offset"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    body = add_extruded_guitar_body("Body_OffsetContour", PROFILE_OFFSET, thickness=0.125, bevel_w=0.024, bevel_segs=3, mat=m["body"])
    pg = add_beveled_box("Accent_Pickguard", (0.50, 0.014, 0.68), (0.05, -0.066, 0.86), bevel_width=0.006, segments=2, mat=m["accent"])
    k1 = add_cylinder("Hardware_Knob_01", 0.036, 0.046, (0.28, -0.086, 0.44), rot_euler=(math.radians(90), 0, 0), mat=m["hw"], verts=16)
    k2 = add_cylinder("Hardware_Knob_02", 0.036, 0.046, (0.36, -0.086, 0.56), rot_euler=(math.radians(90), 0, 0), mat=m["hw"], verts=16)
    for o in (body, pg, k1, k2):
        parent_to(o, root)
    add_guitar_sockets(root, neck_z=1.24, y_face=-0.066)
    finish(root, aid, (1.16, 0.20, 1.44), (0, 0, 0.72))


def build_body_superstrat():
    aid = "base_guitar_body_superstrat"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    body = add_extruded_guitar_body("Body_ErgonomicContour", PROFILE_SUPERSTRAT, thickness=0.118, bevel_w=0.024, bevel_segs=4, mat=m["body"])
    # Slanted selector blade slot + recessed dual knobs matching the mahogany ergonomic reference photo
    slot = add_beveled_box("Accent_SwitchSlot", (0.016, 0.018, 0.16), (0.28, -0.062, 0.60), bevel_width=0.004, segments=1, mat=m["hole"])
    slot.rotation_euler = (0, math.radians(-16), 0)
    k1 = add_cylinder("Hardware_Knob_01", 0.034, 0.046, (0.21, -0.082, 0.42), rot_euler=(math.radians(90), 0, 0), mat=m["hw"], verts=16)
    k2 = add_cylinder("Hardware_Knob_02", 0.034, 0.046, (0.35, -0.082, 0.36), rot_euler=(math.radians(90), 0, 0), mat=m["hw"], verts=16)
    for o in (body, slot, k1, k2):
        parent_to(o, root)
    add_guitar_sockets(root, neck_z=1.24, y_face=-0.062)
    finish(root, aid, (1.14, 0.18, 1.52), (0, 0, 0.76))


def _add_acoustic_top_details(root, m, hole_r, hole_z, y_top):
    """Rosette ring, soundhole cavity, teardrop pickguard, rosewood bridge w/ bone saddle & 6 bridge pins."""
    rosette = add_cylinder("Accent_RosetteRing", hole_r + 0.035, 0.008, (0, y_top - 0.003, hole_z), rot_euler=(math.radians(90), 0, 0), mat=m["accent"], verts=32)
    hole = add_cylinder("Accent_Soundhole", hole_r, 0.014, (0, y_top - 0.005, hole_z), rot_euler=(math.radians(90), 0, 0), mat=m["hole"], verts=32)
    pg = add_beveled_box("Accent_Pickguard", (0.24, 0.010, 0.38), (hole_r + 0.12, y_top - 0.005, hole_z - 0.14), bevel_width=0.005, segments=2, mat=m["accent"])
    bridge = add_beveled_box("Accent_AcousticBridge", (0.36, 0.024, 0.10), (0, y_top - 0.012, 0.56), bevel_width=0.006, segments=2, mat=m["rosewood"])
    saddle = add_beveled_box("Hardware_BoneSaddle", (0.20, 0.018, 0.014), (0, y_top - 0.025, 0.575), bevel_width=0.003, segments=1, mat=m["bone"])
    pins = [
        add_cylinder(f"Hardware_BridgePin_0{i+1}", 0.008, 0.018, (-0.075 + i * 0.03, y_top - 0.025, 0.545), rot_euler=(math.radians(90), 0, 0), mat=m["bone"], verts=10)
        for i in range(6)
    ]
    for o in (rosette, hole, pg, bridge, saddle, *pins):
        parent_to(o, root)


def build_body_acoustic_dread():
    aid = "base_guitar_body_acoustic_dread"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    body = add_extruded_guitar_body("Body_DreadnoughtContour", PROFILE_DREADNOUGHT, thickness=0.26, bevel_w=0.024, bevel_segs=3, mat=m["spruce"])
    parent_to(body, root)
    _add_acoustic_top_details(root, m, hole_r=0.19, hole_z=1.02, y_top=-0.13)
    add_guitar_sockets(root, neck_z=1.48, p_neck_z=1.02, p_bridge_z=0.72, y_face=-0.135)
    finish(root, aid, (1.46, 0.32, 1.56), (0, 0, 0.78))


def build_body_acoustic_parlor():
    aid = "base_guitar_body_acoustic_parlor"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    body = add_extruded_guitar_body("Body_ParlorContour", PROFILE_PARLOR, thickness=0.23, bevel_w=0.022, bevel_segs=3, mat=m["spruce"])
    parent_to(body, root)
    _add_acoustic_top_details(root, m, hole_r=0.16, hole_z=0.92, y_top=-0.115)
    add_guitar_sockets(root, neck_z=1.32, p_neck_z=0.92, p_bridge_z=0.64, y_face=-0.12)
    finish(root, aid, (1.20, 0.28, 1.40), (0, 0, 0.70))


def main():
    builders = [
        build_body_offset,
        build_body_superstrat,
        build_body_acoustic_dread,
        build_body_acoustic_parlor,
    ]
    for b in builders:
        b()
    print(f"[phase11_guitars] Built {len(builders)} sculpted batch-2 guitar bodies.")


if __name__ == "__main__":
    main()
