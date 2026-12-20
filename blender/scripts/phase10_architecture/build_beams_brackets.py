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

OUT = os.path.join(REPO_ROOT, "public", "models", "arch")
os.makedirs(OUT, exist_ok=True)


def mats():
    return {
        "wood": make_mat("Body_Wood_Oak", (0.58, 0.39, 0.23, 1.0), roughness=0.64),
        "steel": make_mat("Body_Steel_Matte", (0.18, 0.19, 0.21, 1.0), roughness=0.44, metallic=0.82),
        "iron": make_mat("Hardware_Iron_Bracket", (0.14, 0.15, 0.17, 1.0), roughness=0.42, metallic=0.85),
    }


def finish(root, asset_id, colliders):
    for i, (size, center) in enumerate(colliders, 1):
        parent_to(add_collider_box(f"Collider_Box_{i:02d}", size, center), root)
    export_glb(os.path.join(OUT, f"{asset_id}.glb"))


def build_beam_box():
    aid = "base_beam_box"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    beam = add_beveled_box("Body_BeamBox", (8.0, 0.75, 0.92), (0, 0, 0.46), bevel_width=0.03, segments=2, mat=m["wood"])
    s_l = add_empty("Socket_Accessory_L", (-3.8, 0.0, 0.46))
    s_r = add_empty("Socket_Accessory_R", (3.8, 0.0, 0.46))
    s_c = add_empty("Socket_Accessory", (0.0, 0.0, 0.0))
    for o in (beam, s_l, s_r, s_c):
        parent_to(o, root)
    finish(root, aid, [((8.0, 0.78, 0.95), (0, 0, 0.46))])


def build_beam_i_steel():
    aid = "base_beam_i_steel"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    top_f = add_beveled_box("Body_Flange_Top", (8.0, 0.72, 0.10), (0, 0, 0.87), bevel_width=0.015, segments=2, mat=m["steel"])
    bot_f = add_beveled_box("Body_Flange_Bot", (8.0, 0.72, 0.10), (0, 0, 0.05), bevel_width=0.015, segments=2, mat=m["steel"])
    web = add_beveled_box("Body_Web", (8.0, 0.12, 0.76), (0, 0, 0.46), bevel_width=0.01, segments=2, mat=m["steel"])
    for o in (top_f, bot_f, web):
        parent_to(o, root)
    finish(root, aid, [((8.0, 0.74, 0.92), (0, 0, 0.46))])


def build_beam_truss_gable():
    aid = "base_beam_truss_gable"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    tie = add_beveled_box("Body_TieBeam", (10.0, 0.56, 0.62), (0, 0, 0.31), bevel_width=0.03, segments=2, mat=m["wood"])
    king = add_beveled_box("Body_KingPost", (0.48, 0.48, 2.35), (0, 0, 1.48), bevel_width=0.025, segments=2, mat=m["wood"])
    raf_l = add_beveled_box("Body_Rafter_L", (5.8, 0.52, 0.48), (-2.55, 0, 1.56), bevel_width=0.025, segments=2, mat=m["wood"])
    raf_l.rotation_euler = (0.0, math.radians(-26.5), 0.0)
    raf_r = add_beveled_box("Body_Rafter_R", (5.8, 0.52, 0.48), (2.55, 0, 1.56), bevel_width=0.025, segments=2, mat=m["wood"])
    raf_r.rotation_euler = (0.0, math.radians(26.5), 0.0)
    plate = add_beveled_box("Hardware_CenterPlate", (1.2, 0.58, 0.68), (0, 0, 0.48), bevel_width=0.015, segments=2, mat=m["iron"])
    for o in (tie, king, raf_l, raf_r, plate):
        parent_to(o, root)
    finish(root, aid, [((10.0, 0.60, 2.85), (0, 0, 1.42))])


def build_beam_round_log():
    aid = "base_beam_round_log"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    log = add_cylinder("Body_LogBeam", 0.44, 8.0, (0, 0, 0.44), rot_euler=(0, math.radians(90), 0), mat=m["wood"])
    parent_to(log, root)
    finish(root, aid, [((8.0, 0.88, 0.88), (0, 0, 0.44))])


def build_beam_glulam_arched():
    aid = "base_beam_glulam_arched"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    segs = []
    span, rise = 10.0, 1.35
    count = 5
    for i in range(count):
        t = (i + 0.5) / count - 0.5
        x = t * span
        z = 0.55 + rise * (1.0 - 4.0 * t * t)
        slope = -8.0 * rise * t / span
        seg = add_beveled_box(f"Body_ArchSeg_0{i+1}", (2.25, 0.62, 0.72), (x, 0, z), bevel_width=0.03, segments=2, mat=m["wood"])
        seg.rotation_euler = (0.0, -math.atan(slope), 0.0)
        parent_to(seg, root)
        segs.append(seg)
    finish(root, aid, [((10.2, 0.65, 2.25), (0, 0, 1.12))])


def build_bracket_iron_t():
    aid = "mod_beam_bracket_iron_t"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    horiz = add_beveled_box("Hardware_Plate_H", (1.35, 0.08, 0.42), (0, -0.04, 0.21), bevel_width=0.012, segments=2, mat=m["iron"])
    vert = add_beveled_box("Hardware_Plate_V", (0.42, 0.08, 1.10), (0, -0.04, 0.55), bevel_width=0.012, segments=2, mat=m["iron"])
    bolts = [
        add_cylinder(f"Hardware_Bolt_0{i+1}", 0.04, 0.05, (bx, -0.09, bz), rot_euler=(math.radians(90), 0, 0), mat=m["iron"])
        for i, (bx, bz) in enumerate([(-0.48, 0.21), (0.48, 0.21), (0.0, 0.88), (0.0, 0.55)])
    ]
    for o in (horiz, vert, *bolts):
        parent_to(o, root)
    finish(root, aid, [((1.38, 0.14, 1.12), (0, -0.05, 0.56))])


def build_bracket_u_strap():
    aid = "mod_beam_bracket_u_strap"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    bot = add_beveled_box("Hardware_Strap_Bot", (0.45, 0.86, 0.08), (0, 0, 0.04), bevel_width=0.012, segments=2, mat=m["iron"])
    side_f = add_beveled_box("Hardware_Strap_F", (0.45, 0.08, 0.92), (0, -0.41, 0.46), bevel_width=0.012, segments=2, mat=m["iron"])
    side_b = add_beveled_box("Hardware_Strap_B", (0.45, 0.08, 0.92), (0, 0.41, 0.46), bevel_width=0.012, segments=2, mat=m["iron"])
    for o in (bot, side_f, side_b):
        parent_to(o, root)
    finish(root, aid, [((0.48, 0.92, 0.94), (0, 0, 0.47))])


def build_bracket_l_corner():
    aid = "mod_beam_bracket_l_corner"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    arm_h = add_beveled_box("Hardware_Arm_H", (1.25, 0.38, 0.08), (0.625, 0, 0.04), bevel_width=0.012, segments=2, mat=m["iron"])
    arm_v = add_beveled_box("Hardware_Arm_V", (0.08, 0.38, 1.25), (0.04, 0, 0.625), bevel_width=0.012, segments=2, mat=m["iron"])
    gusset = add_beveled_box("Hardware_Gusset", (0.88, 0.14, 0.14), (0.42, 0, 0.42), bevel_width=0.012, segments=2, mat=m["iron"])
    gusset.rotation_euler = (0.0, math.radians(-45.0), 0.0)
    for o in (arm_h, arm_v, gusset):
        parent_to(o, root)
    finish(root, aid, [((1.28, 0.40, 1.28), (0.64, 0, 0.64))])


def main():
    builders = [
        build_beam_box,
        build_beam_i_steel,
        build_beam_truss_gable,
        build_beam_round_log,
        build_beam_glulam_arched,
        build_bracket_iron_t,
        build_bracket_u_strap,
        build_bracket_l_corner,
    ]
    for b in builders:
        b()
    print(f"[phase10_beams] Built {len(builders)} overhead beam & bracket modules.")


if __name__ == "__main__":
    main()
