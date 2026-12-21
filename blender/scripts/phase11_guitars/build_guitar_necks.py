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
from hb_guitar_shapes import add_fretboard_details, add_tuner_assembly  # noqa: E402

OUT = os.path.join(REPO_ROOT, "public", "models", "phase11_guitars")
os.makedirs(OUT, exist_ok=True)


def mats():
    return {
        "maple": make_mat("Body_Wood_Maple", (0.82, 0.68, 0.46, 1.0), roughness=0.46),
        "roasted": make_mat("Body_Wood_RoastedMaple", (0.64, 0.46, 0.28, 1.0), roughness=0.44),
        "mahogany": make_mat("Body_Wood_Mahogany", (0.48, 0.26, 0.16, 1.0), roughness=0.46),
        "rosewood": make_mat("Accent_Fretboard_Rosewood", (0.28, 0.18, 0.12, 1.0), roughness=0.54),
        "ebony": make_mat("Accent_Fretboard_Ebony", (0.14, 0.13, 0.12, 1.0), roughness=0.42),
        "chrome": make_mat("Hardware_Chrome", (0.82, 0.84, 0.88, 1.0), roughness=0.20, metallic=0.90),
        "gold": make_mat("Hardware_Gold", (0.84, 0.70, 0.30, 1.0), roughness=0.22, metallic=0.90),
        "black": make_mat("Hardware_Black", (0.14, 0.15, 0.17, 1.0), roughness=0.40, metallic=0.84),
        "bone": make_mat("Hardware_Bone_Nut", (0.95, 0.92, 0.84, 1.0), roughness=0.35),
        "pearl": make_mat("Accent_Pearl_Inlay", (0.94, 0.94, 0.90, 1.0), roughness=0.22, metallic=0.15),
    }


def finish(root, aid, size, center):
    parent_to(add_collider_box("Collider_Box_01", size, center), root)
    export_glb(os.path.join(OUT, f"{aid}.glb"))


def build_neck_3x3_rosewood():
    aid = "mod_guitar_neck_3x3_rosewood"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    fb_len = 1.46
    neck = add_beveled_box("Body_Neck", (0.17, 0.068, fb_len), (0, -0.018, fb_len * 0.5), bevel_width=0.026, segments=3, mat=m["mahogany"])
    fb = add_beveled_box("Accent_Fretboard", (0.176, 0.018, fb_len), (0, -0.056, fb_len * 0.5), bevel_width=0.005, segments=2, mat=m["rosewood"])
    head = add_beveled_box("Body_Headstock", (0.28, 0.046, 0.44), (0, 0.01, fb_len + 0.21), bevel_width=0.016, segments=3, mat=m["mahogany"])
    head.rotation_euler = (math.radians(-12), 0, 0)
    add_fretboard_details(root, fb_len, 0.174, 0.142, y_face=-0.064, mat_fret=m["chrome"], mat_inlay=m["pearl"], mat_nut=m["bone"], inlay_style="trapezoid")
    for i in range(3):
        zp = fb_len + 0.10 + i * 0.105
        yp = -0.024 + (zp - fb_len) * math.sin(math.radians(12))
        add_tuner_assembly(root, f"L{i+1}", (-0.085, yp, zp), key_dir_x=-1, mat_hw=m["chrome"])
        add_tuner_assembly(root, f"R{i+1}", (0.085, yp, zp), key_dir_x=1, mat_hw=m["chrome"])
    for o in (neck, fb, head):
        parent_to(o, root)
    finish(root, aid, (0.42, 0.18, 1.94), (0, -0.01, 0.97))


def build_neck_4x2_maple():
    aid = "mod_guitar_neck_4x2_maple"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    fb_len = 1.48
    neck = add_beveled_box("Body_Neck", (0.165, 0.066, fb_len), (0, -0.018, fb_len * 0.5), bevel_width=0.024, segments=3, mat=m["roasted"])
    fb = add_beveled_box("Accent_Fretboard", (0.172, 0.018, fb_len), (0, -0.056, fb_len * 0.5), bevel_width=0.005, segments=2, mat=m["roasted"])
    head = add_beveled_box("Body_Headstock", (0.26, 0.044, 0.38), (0, -0.01, fb_len + 0.18), bevel_width=0.016, segments=3, mat=m["roasted"])
    head.rotation_euler = (math.radians(-8), 0, 0)
    add_fretboard_details(root, fb_len, 0.17, 0.14, y_face=-0.064, mat_fret=m["chrome"], mat_inlay=m["ebony"], mat_nut=m["bone"])
    for i in range(4):
        zp = fb_len + 0.06 + i * 0.075
        add_tuner_assembly(root, f"L{i+1}", (-0.075, -0.026, zp), key_dir_x=-1, mat_hw=m["chrome"])
    for i in range(2):
        zp = fb_len + 0.09 + i * 0.105
        add_tuner_assembly(root, f"R{i+1}", (0.075, -0.026, zp), key_dir_x=1, mat_hw=m["chrome"])
    for o in (neck, fb, head):
        parent_to(o, root)
    finish(root, aid, (0.40, 0.16, 1.88), (0, -0.01, 0.94))


def build_neck_headless():
    aid = "mod_guitar_neck_headless"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    fb_len = 1.48
    neck = add_beveled_box("Body_Neck", (0.165, 0.066, fb_len), (0, -0.018, fb_len * 0.5), bevel_width=0.022, segments=3, mat=m["roasted"])
    fb = add_beveled_box("Accent_Fretboard", (0.172, 0.018, fb_len), (0, -0.056, fb_len * 0.5), bevel_width=0.005, segments=2, mat=m["ebony"])
    lock_nut = add_beveled_box("Hardware_HeadpieceLock", (0.182, 0.078, 0.09), (0, -0.028, fb_len + 0.04), bevel_width=0.01, segments=2, mat=m["black"])
    add_fretboard_details(root, fb_len, 0.17, 0.14, y_face=-0.064, mat_fret=m["chrome"], mat_inlay=m["pearl"], mat_nut=m["black"])
    for o in (neck, fb, lock_nut):
        parent_to(o, root)
    finish(root, aid, (0.24, 0.14, 1.60), (0, -0.02, 0.80))


def build_neck_7string():
    aid = "mod_guitar_neck_7string"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    fb_len = 1.52
    neck = add_beveled_box("Body_Neck", (0.20, 0.064, fb_len), (0, -0.018, fb_len * 0.5), bevel_width=0.022, segments=3, mat=m["maple"])
    fb = add_beveled_box("Accent_Fretboard", (0.208, 0.018, fb_len), (0, -0.056, fb_len * 0.5), bevel_width=0.005, segments=2, mat=m["ebony"])
    head = add_beveled_box("Body_Headstock_7", (0.26, 0.044, 0.56), (-0.02, -0.01, fb_len + 0.26), bevel_width=0.016, segments=3, mat=m["maple"])
    head.rotation_euler = (math.radians(-10), 0, 0)
    add_fretboard_details(root, fb_len, 0.205, 0.17, y_face=-0.064, mat_fret=m["chrome"], mat_inlay=m["pearl"], mat_nut=m["black"])
    for i in range(7):
        zp = fb_len + 0.05 + i * 0.066
        add_tuner_assembly(root, f"{i+1:02d}", (0.065, -0.026, zp), key_dir_x=1, mat_hw=m["black"])
    for o in (neck, fb, head):
        parent_to(o, root)
    finish(root, aid, (0.40, 0.16, 2.10), (0, -0.02, 1.05))


def build_neck_baritone():
    aid = "mod_guitar_neck_baritone"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    fb_len = 1.72
    neck = add_beveled_box("Body_Neck", (0.175, 0.070, fb_len), (0, -0.018, fb_len * 0.5), bevel_width=0.024, segments=3, mat=m["mahogany"])
    fb = add_beveled_box("Accent_Fretboard", (0.182, 0.018, fb_len), (0, -0.056, fb_len * 0.5), bevel_width=0.005, segments=2, mat=m["rosewood"])
    head = add_beveled_box("Body_Headstock", (0.24, 0.046, 0.50), (0.02, -0.01, fb_len + 0.24), bevel_width=0.016, segments=3, mat=m["mahogany"])
    head.rotation_euler = (math.radians(-10), 0, 0)
    add_fretboard_details(root, fb_len, 0.18, 0.148, y_face=-0.064, mat_fret=m["chrome"], mat_inlay=m["pearl"], mat_nut=m["bone"], n_frets=20)
    for i in range(6):
        zp = fb_len + 0.06 + i * 0.068
        add_tuner_assembly(root, f"{i+1:02d}", (-0.065, -0.026, zp), key_dir_x=-1, mat_hw=m["chrome"])
    for o in (neck, fb, head):
        parent_to(o, root)
    finish(root, aid, (0.38, 0.16, 2.26), (0, -0.02, 1.13))


def build_neck_classical():
    aid = "mod_guitar_neck_classical"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    fb_len = 1.40
    neck = add_beveled_box("Body_Neck", (0.215, 0.072, fb_len), (0, -0.018, fb_len * 0.5), bevel_width=0.022, segments=3, mat=m["mahogany"])
    fb = add_beveled_box("Accent_Fretboard", (0.22, 0.018, fb_len), (0, -0.056, fb_len * 0.5), bevel_width=0.005, segments=2, mat=m["rosewood"])
    head_l = add_beveled_box("Body_Head_L", (0.08, 0.044, 0.44), (-0.085, 0.015, fb_len + 0.20), bevel_width=0.01, segments=2, mat=m["mahogany"])
    head_r = add_beveled_box("Body_Head_R", (0.08, 0.044, 0.44), (0.085, 0.015, fb_len + 0.20), bevel_width=0.01, segments=2, mat=m["mahogany"])
    head_t = add_beveled_box("Body_Head_Top", (0.25, 0.044, 0.08), (0, 0.035, fb_len + 0.40), bevel_width=0.01, segments=2, mat=m["mahogany"])
    for h in (head_l, head_r, head_t):
        h.rotation_euler = (math.radians(-12), 0, 0)
    add_fretboard_details(root, fb_len, 0.215, 0.185, y_face=-0.064, mat_fret=m["gold"], mat_inlay=m["pearl"], mat_nut=m["bone"], n_frets=16)
    rollers = [
        add_cylinder(f"Hardware_Roller_{i+1}", 0.016, 0.14, (0, 0.01 + i * 0.02, fb_len + 0.09 + i * 0.105), rot_euler=(0, math.radians(90), 0), mat=m["gold"], verts=12)
        for i in range(3)
    ]
    for o in (neck, fb, head_l, head_r, head_t, *rollers):
        parent_to(o, root)
    finish(root, aid, (0.34, 0.16, 1.88), (0, -0.01, 0.94))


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
    print(f"[phase11_guitars] Built {len(builders)} luthier guitar necks with nuts, frets & tuners.")


if __name__ == "__main__":
    main()
