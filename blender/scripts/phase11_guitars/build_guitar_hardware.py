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
from hb_guitar_shapes import add_guitar_segment_string  # noqa: E402

OUT = os.path.join(REPO_ROOT, "public", "models", "phase11_guitars")
os.makedirs(OUT, exist_ok=True)


def mats():
    return {
        "chrome": make_mat("Hardware_Chrome", (0.76, 0.78, 0.82, 1.0), roughness=0.26, metallic=0.88),
        "black": make_mat("Hardware_Black", (0.14, 0.15, 0.17, 1.0), roughness=0.44, metallic=0.82),
        "cream": make_mat("Accent_Cover_Cream", (0.90, 0.87, 0.78, 1.0), roughness=0.46),
        "brass": make_mat("Hardware_Brass", (0.80, 0.64, 0.30, 1.0), roughness=0.30, metallic=0.86),
        "nickel": make_mat("Accent_String_Nickel", (0.78, 0.80, 0.84, 1.0), roughness=0.24, metallic=0.90),
        "flat": make_mat("Accent_String_Flatwound", (0.68, 0.70, 0.72, 1.0), roughness=0.16, metallic=0.92),
        "bronze": make_mat("Accent_String_Bronze", (0.78, 0.56, 0.32, 1.0), roughness=0.28, metallic=0.88),
        "nylon": make_mat("Accent_String_Nylon", (0.92, 0.90, 0.84, 1.0), roughness=0.35, metallic=0.05),
    }


def finish(root, aid, size, center):
    parent_to(add_collider_box("Collider_Box_01", size, center), root)
    export_glb(os.path.join(OUT, f"{aid}.glb"))


# --- Pickups (3) ---
def build_pickup_p90():
    aid = "mod_guitar_pickup_p90"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    body = add_beveled_box("Accent_P90Cover", (0.30, 0.05, 0.11), (0, -0.025, 0), bevel_width=0.014, segments=2, mat=m["cream"])
    poles = [add_cylinder(f"Hardware_Pole_0{i+1}", 0.008, 0.014, (-0.09 + i * 0.036, -0.054, 0), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"]) for i in range(6)]
    for o in (body, *poles):
        parent_to(o, root)
    finish(root, aid, (0.32, 0.07, 0.12), (0, -0.03, 0))


def build_pickup_active():
    aid = "mod_guitar_pickup_active"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    body = add_beveled_box("Hardware_ActiveCover", (0.28, 0.055, 0.13), (0, -0.028, 0), bevel_width=0.01, segments=2, mat=m["black"])
    parent_to(body, root)
    finish(root, aid, (0.30, 0.07, 0.14), (0, -0.03, 0))


def build_pickup_piezo():
    aid = "mod_guitar_pickup_piezo"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    bar = add_beveled_box("Hardware_PiezoBar", (0.32, 0.04, 0.06), (0, -0.02, 0), bevel_width=0.008, segments=2, mat=m["black"])
    tab_l = add_beveled_box("Hardware_Tab_L", (0.04, 0.03, 0.08), (-0.17, -0.015, 0), bevel_width=0.005, segments=1, mat=m["brass"])
    tab_r = add_beveled_box("Hardware_Tab_R", (0.04, 0.03, 0.08), (0.17, -0.015, 0), bevel_width=0.005, segments=1, mat=m["brass"])
    for o in (bar, tab_l, tab_r):
        parent_to(o, root)
    finish(root, aid, (0.40, 0.05, 0.09), (0, -0.02, 0))


# --- Bridges (4) ---
def build_bridge_hardtail():
    aid = "mod_guitar_bridge_hardtail"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    plate = add_beveled_box("Hardware_Baseplate", (0.32, 0.035, 0.16), (0, -0.018, 0), bevel_width=0.008, segments=2, mat=m["chrome"])
    saddles = [add_beveled_box(f"Hardware_Saddle_0{i+1}", (0.036, 0.03, 0.04), (-0.095 + i * 0.038, -0.04, 0.02), bevel_width=0.005, segments=1, mat=m["chrome"]) for i in range(6)]
    for o in (plate, *saddles):
        parent_to(o, root)
    finish(root, aid, (0.34, 0.07, 0.18), (0, -0.03, 0))


def build_bridge_trem_2pt():
    aid = "mod_guitar_bridge_trem_2pt"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    plate = add_beveled_box("Hardware_TremPlate", (0.34, 0.04, 0.18), (0, -0.02, 0), bevel_width=0.008, segments=2, mat=m["chrome"])
    arm = add_cylinder("Hardware_WhammyBar", 0.012, 0.48, (0.14, -0.10, -0.18), rot_euler=(math.radians(18), 0, math.radians(-12)), mat=m["chrome"])
    for o in (plate, arm):
        parent_to(o, root)
    finish(root, aid, (0.38, 0.18, 0.56), (0.04, -0.06, -0.12))


def build_bridge_floyd():
    aid = "mod_guitar_bridge_floyd"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    plate = add_beveled_box("Hardware_FloydPlate", (0.38, 0.055, 0.24), (0, -0.028, 0), bevel_width=0.008, segments=2, mat=m["black"])
    tuners = [add_cylinder(f"Hardware_FineTuner_0{i+1}", 0.014, 0.035, (-0.10 + i * 0.04, -0.06, -0.08), rot_euler=(math.radians(90), 0, 0), mat=m["black"]) for i in range(6)]
    arm = add_cylinder("Hardware_WhammyBar", 0.012, 0.50, (0.17, -0.10, -0.18), rot_euler=(math.radians(18), 0, math.radians(-10)), mat=m["black"])
    for o in (plate, arm, *tuners):
        parent_to(o, root)
    finish(root, aid, (0.42, 0.18, 0.58), (0.04, -0.06, -0.10))


def build_bridge_tuneomatic():
    aid = "mod_guitar_bridge_tuneomatic"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    tom = add_beveled_box("Hardware_TOMBar", (0.32, 0.05, 0.045), (0, -0.03, 0.08), bevel_width=0.008, segments=2, mat=m["chrome"])
    stop = add_beveled_box("Hardware_Stopbar", (0.34, 0.045, 0.06), (0, -0.025, -0.08), bevel_width=0.01, segments=2, mat=m["chrome"])
    for o in (tom, stop):
        parent_to(o, root)
    finish(root, aid, (0.36, 0.07, 0.24), (0, -0.03, 0))


# --- String Sets (4): Taper from Bridge Saddles -> Bone Nut -> Headstock Tuning Posts! ---
def build_strings(aid, mat_key, nut_z=2.16, bridge_spread=0.165, nut_spread=0.115):
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    mat = mats()[mat_key]
    for i in range(6):
        frac = i / 5.0
        bx = -bridge_spread * 0.5 + frac * bridge_spread
        nx = -nut_spread * 0.5 + frac * nut_spread
        r = 0.0042 + (5 - i) * 0.00085
        # Segment 1: Bridge saddle (Z=0, Y=-0.022) converging smoothly to Bone Nut slot (Z=nut_z, Y=-0.014)
        p_bridge = (bx, -0.022, 0.0)
        p_nut = (nx, -0.014, nut_z)
        s_main = add_guitar_segment_string(f"Accent_String_0{i+1}", p_bridge, p_nut, r, mat)
        if s_main:
            parent_to(s_main, root)
        # Segment 2: Bone Nut slot angling back into the angled headstock to each tuning post!
        # 6-in-line / 3+3 compatible fanning along the headstock so every string joins a tuning post cleanly
        tuner_x = -0.062 if i < 3 else 0.062
        tuner_z = nut_z + 0.08 + (i % 3) * 0.105
        tuner_y = 0.012 + (tuner_z - nut_z) * 0.14
        s_head = add_guitar_segment_string(f"Accent_StringHead_0{i+1}", p_nut, (tuner_x, tuner_y, tuner_z), r * 0.95, mat)
        if s_head:
            parent_to(s_head, root)
    finish(root, aid, (bridge_spread + 0.06, 0.09, nut_z + 0.42), (0, -0.01, (nut_z + 0.42) * 0.5))


def main():
    builders = [
        build_pickup_p90,
        build_pickup_active,
        build_pickup_piezo,
        build_bridge_hardtail,
        build_bridge_trem_2pt,
        build_bridge_floyd,
        build_bridge_tuneomatic,
        lambda: build_strings("mod_strings_nickel_light", "nickel"),
        lambda: build_strings("mod_strings_flatwound", "flat"),
        lambda: build_strings("mod_strings_bronze", "bronze"),
        lambda: build_strings("mod_strings_nylon", "nylon"),
    ]
    for b in builders:
        b()
    print(f"[phase11_guitars] Built {len(builders)} hardware & string modules.")


if __name__ == "__main__":
    main()
