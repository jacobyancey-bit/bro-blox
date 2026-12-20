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
        "maple": make_mat("Body_Wood_Maple", (0.82, 0.68, 0.46, 1.0), roughness=0.50),
        "roasted": make_mat("Body_Wood_RoastedMaple", (0.64, 0.46, 0.28, 1.0), roughness=0.48),
        "mahogany": make_mat("Body_Wood_Mahogany", (0.48, 0.26, 0.16, 1.0), roughness=0.50),
        "rosewood": make_mat("Accent_Fretboard_Rosewood", (0.28, 0.18, 0.12, 1.0), roughness=0.58),
        "ebony": make_mat("Accent_Fretboard_Ebony", (0.14, 0.13, 0.12, 1.0), roughness=0.46),
        "chrome": make_mat("Hardware_Chrome", (0.76, 0.78, 0.82, 1.0), roughness=0.26, metallic=0.88),
        "gold": make_mat("Hardware_Gold", (0.82, 0.68, 0.30, 1.0), roughness=0.28, metallic=0.88),
        "black": make_mat("Hardware_Black", (0.14, 0.15, 0.17, 1.0), roughness=0.42, metallic=0.82),
    }


def finish(root, aid, size, center):
    parent_to(add_collider_box("Collider_Box_01", size, center), root)
    export_glb(os.path.join(OUT, f"{aid}.glb"))


def build_neck_3x3_rosewood():
    aid = "mod_guitar_neck_3x3_rosewood"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    neck = add_beveled_box("Body_Neck", (0.19, 0.085, 1.44), (0, 0, 0.72), bevel_width=0.02, segments=2, mat=m["mahogany"])
    fb = add_beveled_box("Accent_Fretboard", (0.195, 0.025, 1.44), (0, -0.05, 0.72), bevel_width=0.008, segments=2, mat=m["rosewood"])
    head = add_beveled_box("Body_Headstock", (0.30, 0.06, 0.44), (0, 0.03, 1.64), bevel_width=0.02, segments=2, mat=m["mahogany"])
    head.rotation_euler = (math.radians(-12), 0, 0)
    pegs = []
    for i in range(3):
        zp = 1.54 + i * 0.11
        pegs.append(add_cylinder(f"Hardware_Tuner_L{i+1}", 0.022, 0.09, (-0.17, 0.02, zp), rot_euler=(0, math.radians(90), 0), mat=m["chrome"]))
        pegs.append(add_cylinder(f"Hardware_Tuner_R{i+1}", 0.022, 0.09, (0.17, 0.02, zp), rot_euler=(0, math.radians(90), 0), mat=m["chrome"]))
    for o in (neck, fb, head, *pegs):
        parent_to(o, root)
    finish(root, aid, (0.42, 0.18, 1.92), (0, 0, 0.96))


def build_neck_4x2_maple():
    aid = "mod_guitar_neck_4x2_maple"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    neck = add_beveled_box("Body_Neck", (0.18, 0.08, 1.46), (0, 0, 0.73), bevel_width=0.02, segments=2, mat=m["roasted"])
    fb = add_beveled_box("Accent_Fretboard", (0.185, 0.022, 1.46), (0, -0.048, 0.73), bevel_width=0.008, segments=2, mat=m["roasted"])
    head = add_beveled_box("Body_Headstock", (0.28, 0.06, 0.36), (0, 0, 1.62), bevel_width=0.02, segments=2, mat=m["roasted"])
    pegs = []
    for i in range(4):
        pegs.append(add_cylinder(f"Hardware_Tuner_L{i+1}", 0.021, 0.085, (-0.16, -0.01, 1.50 + i * 0.075), rot_euler=(0, math.radians(90), 0), mat=m["chrome"]))
    for i in range(2):
        pegs.append(add_cylinder(f"Hardware_Tuner_R{i+1}", 0.021, 0.085, (0.16, -0.01, 1.54 + i * 0.10), rot_euler=(0, math.radians(90), 0), mat=m["chrome"]))
    for o in (neck, fb, head, *pegs):
        parent_to(o, root)
    finish(root, aid, (0.40, 0.16, 1.84), (0, 0, 0.92))


def build_neck_headless():
    aid = "mod_guitar_neck_headless"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    neck = add_beveled_box("Body_Neck", (0.18, 0.078, 1.48), (0, 0, 0.74), bevel_width=0.018, segments=2, mat=m["roasted"])
    fb = add_beveled_box("Accent_Fretboard", (0.185, 0.022, 1.48), (0, -0.046, 0.74), bevel_width=0.006, segments=2, mat=m["ebony"])
    lock_nut = add_beveled_box("Hardware_HeadpieceLock", (0.195, 0.09, 0.10), (0, -0.015, 1.52), bevel_width=0.01, segments=2, mat=m["black"])
    for o in (neck, fb, lock_nut):
        parent_to(o, root)
    finish(root, aid, (0.24, 0.14, 1.60), (0, 0, 0.80))


def build_neck_7string():
    aid = "mod_guitar_neck_7string"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    neck = add_beveled_box("Body_Neck", (0.22, 0.076, 1.52), (0, 0, 0.76), bevel_width=0.018, segments=2, mat=m["maple"])
    fb = add_beveled_box("Accent_Fretboard", (0.225, 0.024, 1.52), (0, -0.046, 0.76), bevel_width=0.006, segments=2, mat=m["ebony"])
    head = add_beveled_box("Body_Headstock_7", (0.28, 0.06, 0.56), (-0.02, 0, 1.76), bevel_width=0.02, segments=2, mat=m["maple"])
    pegs = [
        add_cylinder(f"Hardware_Tuner_{i+1:02d}", 0.021, 0.09, (0.13, -0.02, 1.54 + i * 0.068), rot_euler=(0, math.radians(90), 0), mat=m["black"])
        for i in range(7)
    ]
    for o in (neck, fb, head, *pegs):
        parent_to(o, root)
    finish(root, aid, (0.40, 0.16, 2.08), (0, 0, 1.04))


def build_neck_baritone():
    aid = "mod_guitar_neck_baritone"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    neck = add_beveled_box("Body_Neck", (0.19, 0.084, 1.74), (0, 0, 0.87), bevel_width=0.02, segments=2, mat=m["mahogany"])
    fb = add_beveled_box("Accent_Fretboard", (0.195, 0.024, 1.74), (0, -0.05, 0.87), bevel_width=0.008, segments=2, mat=m["rosewood"])
    head = add_beveled_box("Body_Headstock", (0.26, 0.06, 0.50), (0.02, 0, 1.96), bevel_width=0.02, segments=2, mat=m["mahogany"])
    pegs = [
        add_cylinder(f"Hardware_Tuner_{i+1:02d}", 0.022, 0.09, (-0.12, -0.02, 1.78 + i * 0.068), rot_euler=(0, math.radians(90), 0), mat=m["chrome"])
        for i in range(6)
    ]
    for o in (neck, fb, head, *pegs):
        parent_to(o, root)
    finish(root, aid, (0.38, 0.16, 2.26), (0, 0, 1.13))


def build_neck_classical():
    aid = "mod_guitar_neck_classical"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    neck = add_beveled_box("Body_Neck", (0.24, 0.086, 1.38), (0, 0, 0.69), bevel_width=0.018, segments=2, mat=m["mahogany"])
    fb = add_beveled_box("Accent_Fretboard", (0.245, 0.026, 1.38), (0, -0.052, 0.69), bevel_width=0.006, segments=2, mat=m["rosewood"])
    head_l = add_beveled_box("Body_Head_L", (0.09, 0.055, 0.44), (-0.095, 0.02, 1.58), bevel_width=0.012, segments=2, mat=m["mahogany"])
    head_r = add_beveled_box("Body_Head_R", (0.09, 0.055, 0.44), (0.095, 0.02, 1.58), bevel_width=0.012, segments=2, mat=m["mahogany"])
    head_t = add_beveled_box("Body_Head_Top", (0.28, 0.055, 0.09), (0, 0.02, 1.78), bevel_width=0.012, segments=2, mat=m["mahogany"])
    rollers = [
        add_cylinder(f"Hardware_Roller_{i+1}", 0.018, 0.14, (0, 0.02, 1.48 + i * 0.11), rot_euler=(0, math.radians(90), 0), mat=m["gold"])
        for i in range(3)
    ]
    for o in (neck, fb, head_l, head_r, head_t, *rollers):
        parent_to(o, root)
    finish(root, aid, (0.34, 0.16, 1.88), (0, 0, 0.94))


def main():
    builders = [
        build_neck_3x3_rosewood,
        build_neck_4x2_maple,
        build_neck_headless,
        build_neck_7string,
        build_neck_baritone,
        build_neck_classical,
    ]
    for b in builders:
        b()
    print(f"[phase11_guitars] Built {len(builders)} guitar necks.")


if __name__ == "__main__":
    main()
