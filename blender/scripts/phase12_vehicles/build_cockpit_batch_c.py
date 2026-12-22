"""
Hearth & Beam — Phase 12 Modular Vehicle Cockpit Batch C (17 Physical Parts):
- Dash Shells (3): classic wood, modern soft-touch, utility rugged (wrap-around edges)
- Gauge Clusters (3): analog triple, digital HUD, retro chrome
- Radios / Head Units (4): retro AM/FM, modern DIN, touchscreen nav, CB trucker radio
- Door Interior Panels (3): classic vinyl, luxury wood, sport stitched
- Floor Mats & Overhead (4): carpet mat, all-weather mat, overhead dome console, hinged sun visors
"""

import os
import sys
import math
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (  # noqa: E402
    reset_scene, make_mat, add_pillowy_box, add_cylinder,
    add_empty, add_collider_box, set_origin_to_point, parent_to, export_glb,
)
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---

OUT = os.path.join(REPO_ROOT, "public", "models", "phase12_vehicles")
os.makedirs(OUT, exist_ok=True)


def mats():
    return {
        "dash": make_mat("Interior_Dash_Dark", (0.15, 0.16, 0.18, 1.0), roughness=0.52),
        "cream": make_mat("Interior_Vinyl_Cream", (0.89, 0.85, 0.77, 1.0), roughness=0.48),
        "tan": make_mat("Interior_Leather_Tan", (0.66, 0.46, 0.28, 1.0), roughness=0.48),
        "walnut": make_mat("Interior_Wood_Walnut", (0.38, 0.22, 0.12, 1.0), roughness=0.34),
        "charcoal": make_mat("Interior_Fabric_Charcoal", (0.18, 0.19, 0.22, 1.0), roughness=0.74),
        "rubber": make_mat("Accent_Rubber_Mat", (0.12, 0.12, 0.13, 1.0), roughness=0.88),
        "chrome": make_mat("Hardware_Chrome", (0.82, 0.84, 0.88, 1.0), roughness=0.20, metallic=0.88),
        "screen": make_mat("Accent_Screen_Glow", (0.12, 0.44, 0.62, 1.0), roughness=0.18),
        "red": make_mat("Accent_Stitch_Red", (0.78, 0.18, 0.16, 1.0), roughness=0.45),
        "dome": make_mat("Lamp_Dome_Lens", (0.98, 0.94, 0.84, 1.0), roughness=0.22),
    }


# --- 1. Dash Shells (3) — Wrap-around ends blend smoothly into door interior panels ---
def _build_dash(aid, main_key, trim_key, pad_key, has_grab_bar=False):
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    body = add_pillowy_box("Interior_DashShell", (4.96, 0.82, 0.68), (0, 0, 0.36), m[main_key], bevel_width=0.16, segments=5)
    top_pad = add_pillowy_box("Interior_DashPad", (4.94, 0.84, 0.12), (0, 0.02, 0.68), m[pad_key], bevel_width=0.05, segments=4)
    # Curved wrap-around end caps that meet the front door cards smoothly
    cap_l = add_pillowy_box("Interior_DashWrap_L", (0.24, 0.64, 0.56), (2.42, 0.22, 0.38), m[main_key], bevel_width=0.09, segments=4)
    cap_r = add_pillowy_box("Interior_DashWrap_R", (0.24, 0.64, 0.56), (-2.42, 0.22, 0.38), m[main_key], bevel_width=0.09, segments=4)
    trim = add_pillowy_box("Interior_DashAccent", (4.74, 0.10, 0.20), (0, 0.40, 0.40), m[trim_key], bevel_width=0.04, segments=4)
    glove = add_pillowy_box("Lid_Hinge_Glovebox", (1.36, 0.08, 0.36), (-1.42, 0.41, 0.24), m[main_key], bevel_width=0.04, segments=4)
    glove_handle = add_pillowy_box("Hardware_GloveHandle", (0.28, 0.05, 0.06), (-1.42, 0.46, 0.34), m["chrome"], bevel_width=0.015, segments=2)
    parent_to(glove_handle, glove)
    set_origin_to_point(glove, (-1.42, 0.41, 0.06))
    # Smoothly blended thin-grate dash air vents (outer ends + twin center vents cleanly below radio) + pull-out drink holder
    parts = [body, top_pad, cap_l, cap_r, trim, glove]
    for vtag, vx, vz in (("L", 2.18, 0.40), ("R", -2.18, 0.40), ("CL", 0.34, 0.38), ("CR", -0.34, 0.38)):
        parts.append(add_pillowy_box(f"Hardware_DashVentBezel_{vtag}", (0.38, 0.05, 0.23), (vx, 0.41, vz), m["dash"], bevel_width=0.025, segments=4))
        parts.append(add_pillowy_box(f"Hardware_DashVentTrim_{vtag}", (0.35, 0.04, 0.20), (vx, 0.425, vz), m["chrome"], bevel_width=0.012, segments=3))
        parts.append(add_pillowy_box(f"Accent_DashVentBox_{vtag}", (0.32, 0.05, 0.17), (vx, 0.425, vz), m["dash"], bevel_width=0.008, segments=2))
        for si in range(5):
            parts.append(add_pillowy_box(f"Accent_DashVentSlat_{vtag}_{si+1}", (0.30, 0.04, 0.008), (vx, 0.45, vz - 0.06 + si * 0.03), m["charcoal"], bevel_width=0.002, segments=2))
        parts.append(add_pillowy_box(f"Hardware_DashVentFlipper_{vtag}", (0.024, 0.04, 0.044), (vx, 0.465, vz), m["chrome"], bevel_width=0.006, segments=2))
    parts.append(add_pillowy_box("Interior_DashCupPod", (0.76, 0.14, 0.10), (0.0, 0.43, 0.14), m["dash"], bevel_width=0.025, segments=3))
    parts.append(add_pillowy_box("Hardware_DashCupPull", (0.36, 0.04, 0.032), (0.0, 0.50, 0.14), m["chrome"], bevel_width=0.01, segments=2))
    if has_grab_bar:
        parts.append(add_pillowy_box("Hardware_PassGrabBar", (1.18, 0.14, 0.09), (-1.42, 0.46, 0.56), m["chrome"], bevel_width=0.04, segments=3))
    for o in parts:
        parent_to(o, root)
    finish(root, aid, (5.05, 1.05, 0.78), (0, 0.08, 0.39))


def build_dash_classic_wood():
    _build_dash("mod_dash_classic_wood", "cream", "walnut", "dash", False)


def build_dash_modern_soft():
    _build_dash("mod_dash_modern_soft", "dash", "chrome", "charcoal", False)


def build_dash_utility_rugged():
    _build_dash("mod_dash_utility_rugged", "charcoal", "rubber", "dash", True)


# --- 2. Gauge Clusters (3) ---
def build_gauges_analog_triple():
    aid = "mod_gauges_analog_triple"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    piv = add_empty("Gauge_Lean_Pivot", (0, 0, 0.24), rot_euler=(math.radians(22), 0, 0))
    parent_to(piv, root)
    hood = add_pillowy_box("Interior_ClusterHood", (1.52, 0.46, 0.48), (0, 0, 0), m["dash"], bevel_width=0.13, segments=5)
    d1 = add_cylinder("Hardware_Dial_Speed", 0.18, 0.05, (0.34, 0.22, 0), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    d2 = add_cylinder("Hardware_Dial_Tach", 0.15, 0.05, (-0.04, 0.22, 0), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    d3 = add_cylinder("Hardware_Dial_Fuel", 0.11, 0.05, (-0.38, 0.22, 0), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    for o in (hood, d1, d2, d3):
        o.parent = piv
    finish(root, aid, (1.56, 0.56, 0.52), (0, 0.02, 0.25))


def build_gauges_digital_hud():
    aid = "mod_gauges_digital_hud"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    piv = add_empty("Gauge_Lean_Pivot", (0, 0, 0.22), rot_euler=(math.radians(22), 0, 0))
    parent_to(piv, root)
    hood = add_pillowy_box("Interior_DigitalHood", (1.56, 0.36, 0.44), (0, 0, 0), m["dash"], bevel_width=0.11, segments=5)
    scr = add_pillowy_box("Accent_DigitalCluster", (1.34, 0.05, 0.30), (0, 0.17, 0), m["screen"], bevel_width=0.02, segments=3)
    trim = add_pillowy_box("Hardware_DigitalFrame", (1.40, 0.04, 0.34), (0, 0.15, 0), m["chrome"], bevel_width=0.02, segments=3)
    for o in (hood, scr, trim):
        o.parent = piv
    finish(root, aid, (1.60, 0.46, 0.48), (0, 0.02, 0.23))


def build_gauges_retro_chrome():
    aid = "mod_gauges_retro_chrome"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    piv = add_empty("Gauge_Lean_Pivot", (0, 0, 0.22), rot_euler=(math.radians(22), 0, 0))
    parent_to(piv, root)
    plate = add_pillowy_box("Hardware_RetroPlate", (1.48, 0.18, 0.44), (0, 0, 0), m["chrome"], bevel_width=0.07, segments=4)
    c1 = add_cylinder("Hardware_RetroPod_L", 0.17, 0.22, (0.36, 0.08, 0), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    c2 = add_cylinder("Hardware_RetroPod_C", 0.17, 0.22, (0.0, 0.08, 0), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    c3 = add_cylinder("Hardware_RetroPod_R", 0.14, 0.22, (-0.38, 0.08, 0), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    for o in (plate, c1, c2, c3):
        o.parent = piv
    finish(root, aid, (1.52, 0.36, 0.48), (0, 0.04, 0.23))


# --- 3. Radios / Head Units (4) ---
def build_radio_retro_amfm():
    aid = "mod_radio_retro_amfm"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    face = add_pillowy_box("Hardware_RetroRadioFace", (0.98, 0.14, 0.32), (0, 0, 0.16), m["chrome"], bevel_width=0.03, segments=4)
    dial = add_pillowy_box("Accent_RetroDialBar", (0.58, 0.04, 0.10), (0, 0.07, 0.21), m["screen"], bevel_width=0.01, segments=2)
    k1 = add_cylinder("Hardware_Knob_L", 0.045, 0.08, (0.40, 0.08, 0.16), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    k2 = add_cylinder("Hardware_Knob_R", 0.045, 0.08, (-0.40, 0.08, 0.16), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    btns = [add_pillowy_box(f"Hardware_Preset_{i}", (0.09, 0.04, 0.05), (-0.22 + i * 0.11, 0.08, 0.10), m["dash"], bevel_width=0.01, segments=2) for i in range(5)]
    for o in (face, dial, k1, k2, *btns):
        parent_to(o, root)
    finish(root, aid, (1.02, 0.24, 0.34), (0, 0.02, 0.17))


def build_radio_modern_din():
    aid = "mod_radio_modern_din"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    pod = add_pillowy_box("Interior_DinPod", (1.16, 0.22, 0.44), (0, 0, 0.22), m["dash"], bevel_width=0.07, segments=4)
    scr = add_pillowy_box("Accent_DinLcd", (0.78, 0.04, 0.26), (0, 0.11, 0.24), m["screen"], bevel_width=0.015, segments=3)
    k1 = add_cylinder("Hardware_DinKnob_L", 0.045, 0.06, (0.48, 0.12, 0.20), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    k2 = add_cylinder("Hardware_DinKnob_R", 0.045, 0.06, (-0.48, 0.12, 0.20), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    for o in (pod, scr, k1, k2):
        parent_to(o, root)
    finish(root, aid, (1.20, 0.28, 0.46), (0, 0.02, 0.23))


def build_radio_touchscreen_nav():
    aid = "mod_radio_touchscreen_nav"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    bezel = add_pillowy_box("Interior_NavTablet", (1.38, 0.10, 0.68), (0, 0, 0.34), m["dash"], bevel_width=0.04, segments=4)
    trim = add_pillowy_box("Hardware_NavTrim", (1.32, 0.06, 0.62), (0, 0.03, 0.34), m["chrome"], bevel_width=0.02, segments=3)
    scr = add_pillowy_box("Accent_NavScreen", (1.24, 0.04, 0.54), (0, 0.055, 0.34), m["screen"], bevel_width=0.015, segments=2)
    for o in (bezel, trim, scr):
        parent_to(o, root)
    finish(root, aid, (1.42, 0.16, 0.72), (0, 0.02, 0.36))


def build_radio_cb_trucker():
    aid = "mod_radio_cb_trucker"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    box = add_pillowy_box("Interior_CBUnit", (0.96, 0.64, 0.26), (0, 0, 0.13), m["dash"], bevel_width=0.04, segments=3)
    meter = add_pillowy_box("Accent_SWRMeter", (0.28, 0.04, 0.12), (0.24, 0.32, 0.14), m["screen"], bevel_width=0.01, segments=2)
    knobs = [add_cylinder(f"Hardware_CBKnob_{i}", 0.036, 0.06, (-0.34 + i * 0.14, 0.33, 0.12), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"]) for i in range(4)]
    mic = add_pillowy_box("Accent_CBMic", (0.16, 0.14, 0.32), (0.58, 0.22, 0.16), m["rubber"], bevel_width=0.04, segments=3)
    for o in (box, meter, mic, *knobs):
        parent_to(o, root)
    finish(root, aid, (1.32, 0.72, 0.36), (0.10, 0.02, 0.18))


# --- 4. Door Interior Panels (3) — Armrest, pull handle, window switch & speaker grille ---
def _build_doorpanel(aid, card_key, accent_key):
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    card = add_pillowy_box("Interior_DoorCard", (0.12, 2.38, 1.62), (0, 0, 0.82), m[card_key], bevel_width=0.045, segments=4)
    inlay = add_pillowy_box("Interior_DoorInlay", (0.04, 2.12, 0.36), (-0.06, 0, 1.32), m[accent_key], bevel_width=0.02, segments=3)
    armrest = add_pillowy_box("Interior_DoorArmrest", (0.22, 1.38, 0.18), (-0.12, 0.10, 0.92), m[card_key], bevel_width=0.07, segments=4)
    pull = add_pillowy_box("Hardware_DoorPull", (0.12, 0.34, 0.08), (-0.12, -0.58, 1.24), m["chrome"], bevel_width=0.02, segments=3)
    switch_pod = add_pillowy_box("Hardware_WindowSwitches", (0.08, 0.36, 0.06), (-0.14, -0.34, 1.02), m["dash"], bevel_width=0.015, segments=2)
    speaker = add_cylinder("Hardware_DoorSpeaker", 0.24, 0.04, (-0.06, -0.72, 0.42), rot_euler=(0, math.radians(90), 0), mat=m["dash"])
    for o in (card, inlay, armrest, pull, switch_pod, speaker):
        parent_to(o, root)
    finish(root, aid, (0.30, 2.42, 1.66), (-0.06, 0, 0.83))


def build_doorpanel_classic():
    _build_doorpanel("mod_doorpanel_classic", "tan", "cream")


def build_doorpanel_luxury_wood():
    _build_doorpanel("mod_doorpanel_luxury_wood", "cream", "walnut")


def build_doorpanel_sport_stitch():
    _build_doorpanel("mod_doorpanel_sport_stitch", "charcoal", "red")


# --- 5. Floor Mats & Overhead (4) ---
def build_floormat_carpet():
    aid = "mod_floormat_carpet"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    mat_l = add_pillowy_box("Interior_Carpet_FL", (1.68, 1.92, 0.05), (1.32, -0.45, 0.03), m["charcoal"], bevel_width=0.02, segments=3)
    mat_r = add_pillowy_box("Interior_Carpet_FR", (1.68, 1.92, 0.05), (-1.32, -0.45, 0.03), m["charcoal"], bevel_width=0.02, segments=3)
    mat_rear = add_pillowy_box("Interior_Carpet_Rear", (4.58, 1.38, 0.05), (0, 1.45, 0.03), m["charcoal"], bevel_width=0.02, segments=3)
    for o in (mat_l, mat_r, mat_rear):
        parent_to(o, root)
    finish(root, aid, (4.65, 3.60, 0.08), (0, 0.35, 0.04))


def build_floormat_allweather():
    aid = "mod_floormat_allweather"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    objs = []
    for side in (-1, 1):
        sx = side * 1.32
        objs.append(add_pillowy_box(f"Accent_RubberMat_{side}", (1.72, 1.96, 0.07), (sx, -0.45, 0.04), m["rubber"], bevel_width=0.025, segments=3))
        for r in range(4):
            objs.append(add_pillowy_box(f"Accent_Rib_{side}_{r}", (1.38, 0.08, 0.03), (sx, -1.05 + r * 0.36, 0.08), m["dash"], bevel_width=0.01, segments=2))
    objs.append(add_pillowy_box("Accent_RubberMat_Rear", (4.62, 1.42, 0.07), (0, 1.45, 0.04), m["rubber"], bevel_width=0.025, segments=3))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (4.68, 3.65, 0.12), (0, 0.35, 0.06))


def build_overhead_dome_console():
    aid = "mod_overhead_dome_console"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    pod = add_pillowy_box("Interior_OverheadPod", (1.06, 1.56, 0.16), (0, 0, -0.08), m["dash"], bevel_width=0.06, segments=4)
    lens = add_pillowy_box("Lamp_Dome_Center", (0.64, 0.42, 0.06), (0, 0.20, -0.17), m["dome"], bevel_width=0.02, segments=3)
    sunglass = add_pillowy_box("Interior_SunglassBin", (0.72, 0.46, 0.08), (0, -0.38, -0.16), m["charcoal"], bevel_width=0.03, segments=3)
    for o in (pod, lens, sunglass):
        parent_to(o, root)
    finish(root, aid, (1.10, 1.60, 0.24), (0, 0, -0.10))


def build_sunvisors_pair():
    aid = "mod_sunvisors_pair"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    v_l = add_pillowy_box("Lid_Hinge_Visor_L", (1.52, 0.54, 0.07), (1.32, 0, 0), m["cream"], bevel_width=0.03, segments=4)
    v_r = add_pillowy_box("Lid_Hinge_Visor_R", (1.52, 0.54, 0.07), (-1.32, 0, 0), m["cream"], bevel_width=0.03, segments=4)
    set_origin_to_point(v_l, (1.32, -0.26, 0))
    set_origin_to_point(v_r, (-1.32, -0.26, 0))
    for o in (v_l, v_r):
        parent_to(o, root)
    finish(root, aid, (4.20, 0.58, 0.10), (0, 0, 0))


def main():
    builders = [
        build_dash_classic_wood,
        build_dash_modern_soft,
        build_dash_utility_rugged,
        build_gauges_analog_triple,
        build_gauges_digital_hud,
        build_gauges_retro_chrome,
        build_radio_retro_amfm,
        build_radio_modern_din,
        build_radio_touchscreen_nav,
        build_radio_cb_trucker,
        build_doorpanel_classic,
        build_doorpanel_luxury_wood,
        build_doorpanel_sport_stitch,
        build_floormat_carpet,
        build_floormat_allweather,
        build_overhead_dome_console,
        build_sunvisors_pair,
    ]
    run_builders(builders)
    print(f"[phase12_vehicles] Built {len(builders)} Batch C cockpit parts.")


if __name__ == "__main__":
    main()
