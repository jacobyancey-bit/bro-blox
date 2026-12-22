"""
Hearth & Beam — Phase 12 Batches D & E (29 Exterior Armor, Bed Add-Ons, Light Packages & Cabin Accessories):
Batch D — Exterior Armor, Trim, Wipers & Bed Add-Ons (17):
- Front & Rear Bumpers (4): chrome stock, off-road bullbar, steel winch bumper, rear step w/ tow hitch
- Grilles & Mirrors (4): chrome slat grille, black honeycomb grille, painted aero mirror, extended tow mirror
- Wipers & Mud Flaps (2): front wiper blades pair, heavy mud flaps set
- Truck Bed Add-Ons (4): roll-up tonneau cover, chrome bed toolbox, headache rack, spare tire carrier
- Roof & Side Trim (3): roof rack basket, tubular side steps, pocket fender flares

Batch E — Complete Light Packages & Cabin Accessories (12):
- Exterior Light Packages (6): amber 3-marker grille kit, 5-marker roof clearance kit, bed LED strip,
  underbody rock glow kit, A-pillar ditch pods, rear chase light bar
- Cabin Accessories (6): pine air freshener, fuzzy dice, dash phone mount, dash bobblehead,
  rear floor subwoofer box, whip CB antenna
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
        "steel": make_mat("Body_Armor_Steel", (0.16, 0.17, 0.19, 1.0), roughness=0.48, metallic=0.74),
        "chrome": make_mat("Hardware_Chrome", (0.84, 0.86, 0.90, 1.0), roughness=0.18, metallic=0.92),
        "paint": make_mat("Body_Paint_Match", (0.20, 0.36, 0.28, 1.0), roughness=0.34, metallic=0.22),
        "rubber": make_mat("Accent_Rubber_Black", (0.12, 0.12, 0.13, 1.0), roughness=0.84),
        "red": make_mat("Accent_Hook_Red", (0.82, 0.14, 0.14, 1.0), roughness=0.38),
        "green": make_mat("Accent_Pine_Green", (0.18, 0.56, 0.26, 1.0), roughness=0.55),
        "amber": make_mat("Lamp_Bulb_Emissive_Amber", (1.0, 0.64, 0.12, 1.0), roughness=0.18, emission=(1.0, 0.62, 0.10, 1.0), emission_strength=2.6),
        "white": make_mat("Lamp_Bulb_Emissive_White", (1.0, 0.98, 0.92, 1.0), roughness=0.16, emission=(1.0, 0.97, 0.90, 1.0), emission_strength=2.8),
        "cyan": make_mat("Lamp_Bulb_Emissive_Cyan", (0.22, 0.88, 1.0, 1.0), roughness=0.16, emission=(0.20, 0.86, 1.0, 1.0), emission_strength=2.6),
        "cream": make_mat("Accent_Dice_Cream", (0.94, 0.92, 0.86, 1.0), roughness=0.50),
    }


# ==================== BATCH D: HIGH-DEFINITION MULTI-PART BUMPERS, TRIM & BED ADD-ONS ====================
def _add_hd_front_bumper_core(root, m, beam_key, has_skid=True, fog_key="white"):
    """Sculpted multi-part HD front bumper: curved center beam, wrapped corner end-caps, lower valence,
    ribbed skid plate, recessed fog-light bezel buckets w/ lenses, lower cooling intake & license plate."""
    # Main sculpted center beam + wrapped corner end-caps curving smoothly into front fenders
    center = add_pillowy_box("Hardware_BumperCenter", (4.55, 0.56, 0.56), (0, -0.04, 0.04), m[beam_key], bevel_width=0.14, segments=5)
    cap_l = add_pillowy_box("Hardware_BumperEndCap_L", (1.05, 0.72, 0.54), (2.68, 0.14, 0.04), m[beam_key], bevel_width=0.14, segments=5)
    cap_l.rotation_euler = (0, 0, math.radians(-16))
    cap_r = add_pillowy_box("Hardware_BumperEndCap_R", (1.05, 0.72, 0.54), (-2.68, 0.14, 0.04), m[beam_key], bevel_width=0.14, segments=5)
    cap_r.rotation_euler = (0, 0, math.radians(16))
    # Lower aerodynamic valence lip + lower center cooling intake w/ dark backing
    valence = add_pillowy_box("Accent_LowerValence", (5.55, 0.42, 0.24), (0, 0.02, -0.34), m["rubber"], bevel_width=0.07, segments=4)
    intake = add_pillowy_box("Accent_LowerIntake", (2.10, 0.18, 0.26), (0, -0.26, -0.02), m["rubber"], bevel_width=0.04, segments=3)
    # Recessed license plate backing + bolts
    plate = add_pillowy_box("Accent_LicensePlate_F", (0.98, 0.05, 0.48), (0, -0.33, 0.04), m["cream"], bevel_width=0.015, segments=2)
    b1 = add_cylinder("Hardware_PlateBolt_L", 0.022, 0.04, (-0.34, -0.36, 0.18), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    b2 = add_cylinder("Hardware_PlateBolt_R", 0.022, 0.04, (0.34, -0.36, 0.18), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    parts = [center, cap_l, cap_r, valence, intake, plate, b1, b2]

    # Recessed fog-light bezel buckets + glowing fog bulbs on left & right wings
    for side in (-1, 1):
        fx = side * 1.92
        parts.append(add_pillowy_box(f"Accent_FogBucket_{side}", (0.64, 0.22, 0.34), (fx, -0.24, 0.02), m["rubber"], bevel_width=0.06, segments=4))
        parts.append(add_pillowy_box(f"Lamp_Bulb_Emissive_Fog_{side}", (0.48, 0.10, 0.22), (fx, -0.32, 0.02), m[fog_key], bevel_width=0.04, segments=3))

    if has_skid:
        skid = add_pillowy_box("Hardware_SkidPlate", (3.15, 0.86, 0.14), (0, 0.24, -0.44), m["chrome"], bevel_width=0.04, segments=3)
        skid.rotation_euler = (math.radians(24), 0, 0)
        parts.append(skid)
        for i in range(4):
            parts.append(add_pillowy_box(f"Hardware_SkidRib_{i}", (0.10, 0.72, 0.06), (-0.90 + i * 0.60, 0.22, -0.48), m["steel"], bevel_width=0.015, segments=2))

    for o in parts:
        parent_to(o, root)


def build_bumper_chrome_stock():
    aid = "mod_bumper_chrome_stock"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    _add_hd_front_bumper_core(root, m, "chrome", has_skid=False, fog_key="white")
    top_pad = add_pillowy_box("Accent_BumperTopPad", (5.45, 0.26, 0.10), (0, -0.10, 0.32), m["rubber"], bevel_width=0.04, segments=3)
    parent_to(top_pad, root)
    finish(root, aid, (6.30, 0.96, 0.86), (0, -0.02, -0.04))


def build_bumper_offroad_bullbar():
    aid = "mod_bumper_offroad_bullbar"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    _add_hd_front_bumper_core(root, m, "steel", has_skid=True, fog_key="amber")
    # Heavy tubular bullbar hoop + angled side light-guard wings + red recovery shackles
    hoop = add_cylinder("Hardware_BullHoop", 0.095, 2.85, (0, -0.26, 0.96), rot_euler=(0, math.radians(90), 0), mat=m["steel"])
    cross = add_cylinder("Hardware_BullCross", 0.06, 2.65, (0, -0.26, 0.56), rot_euler=(0, math.radians(90), 0), mat=m["steel"])
    post_l = add_cylinder("Hardware_BullPost_L", 0.095, 0.96, (-1.28, -0.26, 0.52), mat=m["steel"])
    post_r = add_cylinder("Hardware_BullPost_R", 0.095, 0.96, (1.28, -0.26, 0.52), mat=m["steel"])
    shackle_l = add_pillowy_box("Accent_TowHook_L", (0.20, 0.36, 0.22), (-1.12, -0.44, -0.14), m["red"], bevel_width=0.06, segments=3)
    shackle_r = add_pillowy_box("Accent_TowHook_R", (0.20, 0.36, 0.22), (1.12, -0.44, -0.14), m["red"], bevel_width=0.06, segments=3)
    for o in (hoop, cross, post_l, post_r, shackle_l, shackle_r):
        parent_to(o, root)
    finish(root, aid, (6.34, 1.15, 1.56), (0, -0.10, 0.28))


def build_bumper_winch_steel():
    aid = "mod_bumper_winch_steel"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    _add_hd_front_bumper_core(root, m, "steel", has_skid=True, fog_key="amber")
    cradle = add_pillowy_box("Body_WinchCradle", (1.68, 0.54, 0.42), (0, -0.28, 0.24), m["steel"], bevel_width=0.07, segments=3)
    drum = add_cylinder("Hardware_WinchDrum", 0.22, 1.24, (0, -0.34, 0.32), rot_euler=(0, math.radians(90), 0), mat=m["chrome"])
    fairlead = add_pillowy_box("Hardware_Fairlead", (0.94, 0.14, 0.24), (0, -0.54, 0.14), m["chrome"], bevel_width=0.03, segments=3)
    hook = add_pillowy_box("Accent_WinchHook", (0.20, 0.28, 0.22), (0, -0.66, 0.12), m["red"], bevel_width=0.05, segments=3)
    for o in (cradle, drum, fairlead, hook):
        parent_to(o, root)
    finish(root, aid, (6.36, 1.28, 1.12), (0, -0.14, 0.04))


def build_bumper_rear_step_hitch():
    aid = "mod_bumper_rear_step_hitch"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    # Multi-part HD Rear Step Bumper: sculpted center beam, wrapped corner boot-step pockets,
    # non-slip rubber center step pad, recessed license plate bay w/ twin plate lights,
    # 4 flush backup sensors, Class-IV hitch receiver, safety-chain loops & 7-pin trailer plug!
    center = add_pillowy_box("Hardware_RearStepCenter", (4.40, 0.62, 0.56), (0, 0.04, 0.02), m["steel"], bevel_width=0.14, segments=5)
    cap_l = add_pillowy_box("Hardware_RearCornerStep_L", (1.06, 0.72, 0.56), (2.64, -0.12, 0.02), m["steel"], bevel_width=0.14, segments=5)
    cap_l.rotation_euler = (0, 0, math.radians(14))
    cap_r = add_pillowy_box("Hardware_RearCornerStep_R", (1.06, 0.72, 0.56), (-2.64, -0.12, 0.02), m["steel"], bevel_width=0.14, segments=5)
    cap_r.rotation_euler = (0, 0, math.radians(-14))
    step_l = add_pillowy_box("Accent_CornerStepPad_L", (0.68, 0.42, 0.10), (2.56, -0.06, 0.26), m["rubber"], bevel_width=0.03, segments=3)
    step_r = add_pillowy_box("Accent_CornerStepPad_R", (0.68, 0.42, 0.10), (-2.56, -0.06, 0.26), m["rubber"], bevel_width=0.03, segments=3)
    step_mid = add_pillowy_box("Accent_StepPadCenter", (2.60, 0.46, 0.08), (0, 0.12, 0.30), m["rubber"], bevel_width=0.025, segments=3)
    # Recessed license plate + twin mini plate-light pods
    plate_bay = add_pillowy_box("Accent_RearPlateBay", (1.28, 0.10, 0.44), (0, 0.31, -0.02), m["rubber"], bevel_width=0.03, segments=3)
    plate = add_pillowy_box("Accent_LicensePlate_R", (0.98, 0.04, 0.38), (0, 0.35, -0.02), m["cream"], bevel_width=0.01, segments=2)
    pl_l = add_pillowy_box("Lamp_Bulb_Emissive_PlateL", (0.12, 0.08, 0.08), (-0.56, 0.35, 0.08), m["white"], bevel_width=0.02, segments=2)
    pl_r = add_pillowy_box("Lamp_Bulb_Emissive_PlateR", (0.12, 0.08, 0.08), (0.56, 0.35, 0.08), m["white"], bevel_width=0.02, segments=2)
    # 4 flush ultrasonic backup sensor dots
    sensors = [
        add_cylinder(f"Accent_ParkSensor_{i}", 0.045, 0.04, (sx, 0.35, 0.02), rot_euler=(math.radians(90), 0, 0), mat=m["rubber"])
        for i, sx in enumerate((-1.95, -0.92, 0.92, 1.95), 1)
    ]
    # Heavy Class-IV hitch receiver, safety-chain D-loops, 7-pin plug & chrome tow ball
    hitch_bar = add_pillowy_box("Hardware_HitchCrossbar", (3.60, 0.24, 0.22), (0, 0.14, -0.34), m["steel"], bevel_width=0.04, segments=3)
    hitch = add_pillowy_box("Hardware_TowReceiver", (0.34, 0.52, 0.34), (0, 0.34, -0.34), m["steel"], bevel_width=0.04, segments=3)
    loop_l = add_pillowy_box("Hardware_ChainLoop_L", (0.14, 0.20, 0.16), (-0.34, 0.38, -0.38), m["steel"], bevel_width=0.03, segments=2)
    loop_r = add_pillowy_box("Hardware_ChainLoop_R", (0.14, 0.20, 0.16), (0.34, 0.38, -0.38), m["steel"], bevel_width=0.03, segments=2)
    plug = add_cylinder("Accent_TrailerPlug7Pin", 0.075, 0.12, (-0.72, 0.32, -0.26), rot_euler=(math.radians(90), 0, 0), mat=m["rubber"])
    ball = add_cylinder("Hardware_TowBall", 0.12, 0.26, (0, 0.58, -0.20), mat=m["chrome"])
    for o in (center, cap_l, cap_r, step_l, step_r, step_mid, plate_bay, plate, pl_l, pl_r, *sensors, hitch_bar, hitch, loop_l, loop_r, plug, ball):
        parent_to(o, root)
    finish(root, aid, (6.28, 1.12, 0.94), (0, 0.12, -0.06))


def build_grille_chrome_slat():
    aid = "mod_grille_chrome_slat"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    frame = add_pillowy_box("Hardware_GrilleFrame", (3.32, 0.22, 1.14), (0, 0, 0), m["chrome"], bevel_width=0.08, segments=4)
    bars = [add_pillowy_box(f"Hardware_Slat_{i}", (3.08, 0.14, 0.10), (0, -0.08, -0.34 + i * 0.22), m["chrome"], bevel_width=0.03, segments=3) for i in range(4)]
    for o in (frame, *bars):
        parent_to(o, root)
    finish(root, aid, (3.36, 0.28, 1.18), (0, -0.02, 0))


def build_grille_honeycomb_black():
    aid = "mod_grille_honeycomb_black"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    frame = add_pillowy_box("Body_MeshGrille", (3.32, 0.22, 1.14), (0, 0, 0), m["steel"], bevel_width=0.08, segments=4)
    badge = add_pillowy_box("Accent_GrilleEmblem", (0.58, 0.12, 0.20), (0, -0.12, 0), m["red"], bevel_width=0.04, segments=3)
    for o in (frame, badge):
        parent_to(o, root)
    finish(root, aid, (3.36, 0.30, 1.18), (0, -0.02, 0))


def build_mirror_aero_paint():
    aid = "mod_mirror_aero_paint"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    arm = add_pillowy_box("Accent_AeroArm", (0.44, 0.12, 0.10), (0.22, 0, 0), m["rubber"], bevel_width=0.04, segments=3)
    shell = add_pillowy_box("Body_AeroShell", (0.64, 0.14, 0.38), (0.54, 0, 0.04), m["paint"], bevel_width=0.06, segments=4)
    glass = add_pillowy_box("Hardware_AeroGlass", (0.54, 0.03, 0.30), (0.54, 0.07, 0.04), m["chrome"], bevel_width=0.01, segments=2)
    for o in (arm, shell, glass):
        parent_to(o, root)
    finish(root, aid, (0.90, 0.22, 0.42), (0.42, 0, 0.04))


def build_mirror_tow_extended():
    aid = "mod_mirror_tow_extended"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    arm_t = add_cylinder("Hardware_TowArmTop", 0.04, 0.82, (0.42, 0, 0.18), rot_euler=(0, math.radians(90), 0), mat=m["steel"])
    arm_b = add_cylinder("Hardware_TowArmBot", 0.04, 0.82, (0.42, 0, -0.18), rot_euler=(0, math.radians(90), 0), mat=m["steel"])
    head = add_pillowy_box("Body_TowMirrorHead", (0.52, 0.16, 0.78), (0.86, 0, 0), m["steel"], bevel_width=0.06, segments=4)
    glass = add_pillowy_box("Hardware_TowGlass", (0.44, 0.03, 0.68), (0.86, 0.08, 0), m["chrome"], bevel_width=0.01, segments=2)
    for o in (arm_t, arm_b, head, glass):
        parent_to(o, root)
    finish(root, aid, (1.16, 0.24, 0.82), (0.56, 0, 0))


def build_wipers_front_pair():
    aid = "mod_wipers_front_pair"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    objs = []
    for side in (-1, 1):
        sx = side * 1.15
        arm = add_pillowy_box(f"Hardware_WiperArm_{side}", (1.55, 0.05, 0.05), (sx, 0, 0.08), m["steel"], bevel_width=0.015, segments=2)
        arm.rotation_euler = (0, math.radians(-8), 0)
        blade = add_pillowy_box(f"Accent_WiperBlade_{side}", (1.35, 0.04, 0.06), (sx + 0.12, 0.02, 0.12), m["rubber"], bevel_width=0.01, segments=2)
        objs.extend([arm, blade])
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (4.2, 0.14, 0.24), (0, 0, 0.10))


def build_mudflaps_heavy_set():
    aid = "mod_mudflaps_heavy_set"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    objs = []
    for side in (-1, 1):
        sx = side * 3.10
        objs.append(add_pillowy_box(f"Accent_MudFlap_{side}", (1.15, 0.07, 1.32), (sx, 0, -0.66), m["rubber"], bevel_width=0.02, segments=2))
        objs.append(add_pillowy_box(f"Hardware_FlapWeight_{side}", (1.06, 0.09, 0.18), (sx, 0.01, -1.20), m["chrome"], bevel_width=0.02, segments=3))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (7.4, 0.18, 1.38), (0, 0, -0.66))


def build_bed_tonneau_roll():
    aid = "mod_bed_tonneau_roll"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    cover = add_pillowy_box("Accent_TonneauCover", (5.56, 6.10, 0.12), (0, 0, 0.06), m["rubber"], bevel_width=0.04, segments=4)
    rail_l = add_pillowy_box("Hardware_TonneauRail_L", (0.14, 6.12, 0.10), (2.74, 0, 0.05), m["steel"], bevel_width=0.03, segments=3)
    rail_r = add_pillowy_box("Hardware_TonneauRail_R", (0.14, 6.12, 0.10), (-2.74, 0, 0.05), m["steel"], bevel_width=0.03, segments=3)
    for o in (cover, rail_l, rail_r):
        parent_to(o, root)
    finish(root, aid, (5.70, 6.16, 0.18), (0, 0, 0.07))


def build_bed_toolbox_chrome():
    aid = "mod_bed_toolbox_chrome"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    box = add_pillowy_box("Hardware_BedToolbox", (5.65, 1.65, 1.25), (0, -2.0, -0.45), m["chrome"], bevel_width=0.08, segments=4)
    lid = add_pillowy_box("Lid_Hinge_Toolbox", (5.72, 1.72, 0.22), (0, -2.0, 0.24), m["chrome"], bevel_width=0.06, segments=4)
    set_origin_to_point(lid, (0, -2.84, 0.18))
    for o in (box, lid):
        parent_to(o, root)
    finish(root, aid, (5.76, 1.78, 1.52), (0, -2.0, -0.25))


def build_bed_headache_rack():
    aid = "mod_bed_headache_rack"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    frame = add_pillowy_box("Hardware_HeadacheFrame", (5.75, 0.22, 2.05), (0, -2.92, 1.02), m["steel"], bevel_width=0.05, segments=3)
    bars = [add_pillowy_box(f"Hardware_RackBar_{i}", (5.35, 0.10, 0.08), (0, -2.92, 0.42 + i * 0.34), m["steel"], bevel_width=0.02, segments=2) for i in range(5)]
    for o in (frame, *bars):
        parent_to(o, root)
    finish(root, aid, (5.80, 0.32, 2.10), (0, -2.92, 1.02))


def build_bed_spare_carrier():
    aid = "mod_bed_spare_carrier"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    cradle = add_pillowy_box("Hardware_SpareCradle", (2.4, 2.4, 0.16), (0, 0, -0.85), m["steel"], bevel_width=0.04, segments=3)
    tire = add_cylinder("Accent_SpareTire", 1.24, 0.88, (0, 0, -0.32), rot_euler=(math.radians(18), 0, 0), mat=m["rubber"])
    rim = add_cylinder("Hardware_SpareRim", 0.68, 0.92, (0, 0, -0.32), rot_euler=(math.radians(18), 0, 0), mat=m["chrome"])
    for o in (cradle, tire, rim):
        parent_to(o, root)
    finish(root, aid, (2.6, 2.6, 1.45), (0, 0, -0.32))


def build_roof_rack_basket():
    aid = "mod_roof_rack_basket"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    rail_l = add_pillowy_box("Hardware_RackRail_L", (0.14, 4.45, 0.38), (2.25, 0, 0.22), m["steel"], bevel_width=0.04, segments=3)
    rail_r = add_pillowy_box("Hardware_RackRail_R", (0.14, 4.45, 0.38), (-2.25, 0, 0.22), m["steel"], bevel_width=0.04, segments=3)
    fairing = add_pillowy_box("Accent_WindFairing", (4.55, 0.14, 0.42), (0, -2.20, 0.22), m["steel"], bevel_width=0.05, segments=3)
    fairing.rotation_euler = (math.radians(-28), 0, 0)
    slats = [add_pillowy_box(f"Hardware_RoofSlat_{i}", (4.40, 0.12, 0.08), (0, -1.65 + i * 0.82, 0.08), m["steel"], bevel_width=0.02, segments=2) for i in range(5)]
    for o in (rail_l, rail_r, fairing, *slats):
        parent_to(o, root)
    finish(root, aid, (4.65, 4.60, 0.48), (0, 0, 0.24))


def build_sidesteps_tubular():
    aid = "mod_sidesteps_tubular"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    objs = []
    for side in (-1, 1):
        sx = side * 3.22
        objs.append(add_cylinder(f"Hardware_StepTube_{side}", 0.14, 5.45, (sx, 0, 0), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"]))
        objs.append(add_pillowy_box(f"Accent_StepGripF_{side}", (0.28, 1.35, 0.06), (sx, -1.15, 0.14), m["rubber"], bevel_width=0.02, segments=2))
        objs.append(add_pillowy_box(f"Accent_StepGripR_{side}", (0.28, 1.35, 0.06), (sx, 1.15, 0.14), m["rubber"], bevel_width=0.02, segments=2))
        # 3 steel mounting bracket arms connecting the tubular side step solidly to the chassis ladder frame
        for bi, by in enumerate((-1.95, 0.0, 1.95), 1):
            objs.append(add_pillowy_box(f"Hardware_TubeBracket_{side}_{bi}", (1.62, 0.16, 0.10), (side * 2.42, by, -0.06), m["steel"], bevel_width=0.02, segments=2))
            objs.append(add_pillowy_box(f"Hardware_TubeMountPlate_{side}_{bi}", (0.10, 0.28, 0.30), (side * 1.64, by, 0.06), m["steel"], bevel_width=0.015, segments=2))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (6.75, 5.50, 0.34), (0, 0, 0.02))


def build_fender_flares_pocket():
    aid = "mod_fender_flares_pocket"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    objs = []
    for side in (-1, 1):
        for sy in (-5.32, 4.5):
            objs.append(add_pillowy_box(f"Accent_PocketFlare_{side}_{int(sy)}", (0.66, 2.95, 0.34), (side * 3.16, sy, 0), m["rubber"], bevel_width=0.11, segments=4))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (6.95, 12.5, 0.40), (0, -0.2, 0))


# ==================== BATCH E: LIGHT PACKAGES & CABIN ACCESSORIES ====================
def build_lightpkg_grille_amber3():
    aid = "mod_lightpkg_grille_amber3"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    for i, sx in enumerate((-0.78, 0.0, 0.78), 1):
        parent_to(add_pillowy_box(f"Lamp_Bulb_Emissive_Amber_{i}", (0.26, 0.10, 0.10), (sx, 0, 0), m["amber"], bevel_width=0.03, segments=3), root)
    finish(root, aid, (1.88, 0.14, 0.14), (0, 0, 0))


def build_lightpkg_roof_clearance5():
    aid = "mod_lightpkg_roof_clearance5"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    for i, sx in enumerate((-2.15, -0.82, 0.0, 0.82, 2.15), 1):
        parent_to(add_pillowy_box(f"Lamp_Bulb_Emissive_Roof_{i}", (0.28, 0.38, 0.14), (sx, 0, 0.07), m["amber"], bevel_width=0.05, segments=3), root)
    finish(root, aid, (4.65, 0.42, 0.18), (0, 0, 0.08))


def build_lightpkg_bed_led_strip():
    aid = "mod_lightpkg_bed_led_strip"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    for side in (-1, 1):
        parent_to(add_pillowy_box(f"Lamp_Bulb_Emissive_BedStrip_{side}", (0.08, 5.65, 0.08), (side * 2.58, 0, -0.10), m["white"], bevel_width=0.02, segments=2), root)
    finish(root, aid, (5.30, 5.70, 0.16), (0, 0, -0.10))


def build_lightpkg_rock_underbody():
    aid = "mod_lightpkg_rock_underbody"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    for side in (-1, 1):
        parent_to(add_pillowy_box(f"Lamp_Bulb_Emissive_Under_{side}", (0.12, 8.80, 0.08), (side * 2.35, 0, 0), m["cyan"], bevel_width=0.02, segments=2), root)
    finish(root, aid, (4.85, 8.90, 0.14), (0, 0, 0))


def build_lightpkg_ditch_apillar():
    aid = "mod_lightpkg_ditch_apillar"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    for side in (-1, 1):
        sx = side * 2.65
        parent_to(add_pillowy_box(f"Body_DitchPod_{side}", (0.38, 0.34, 0.32), (sx, 0, 0.16), m["steel"], bevel_width=0.06, segments=3), root)
        parent_to(add_pillowy_box(f"Lamp_Bulb_Emissive_Ditch_{side}", (0.30, 0.08, 0.24), (sx, -0.16, 0.16), m["white"], bevel_width=0.03, segments=3), root)
    finish(root, aid, (5.75, 0.42, 0.38), (0, 0, 0.16))


def build_lightpkg_chase_bar():
    aid = "mod_lightpkg_chase_bar"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    bar = add_pillowy_box("Body_ChaseBar", (3.85, 0.22, 0.20), (0, 0, 0.10), m["steel"], bevel_width=0.04, segments=3)
    l_red = add_pillowy_box("Lamp_Bulb_Emissive_ChaseR", (1.15, 0.08, 0.12), (-1.15, 0.10, 0.10), m["red"], bevel_width=0.02, segments=2)
    l_amb = add_pillowy_box("Lamp_Bulb_Emissive_ChaseA", (1.25, 0.08, 0.12), (0.0, 0.10, 0.10), m["amber"], bevel_width=0.02, segments=2)
    l_wht = add_pillowy_box("Lamp_Bulb_Emissive_ChaseW", (1.15, 0.08, 0.12), (1.15, 0.10, 0.10), m["white"], bevel_width=0.02, segments=2)
    for o in (bar, l_red, l_amb, l_wht):
        parent_to(o, root)
    finish(root, aid, (3.90, 0.28, 0.24), (0, 0, 0.10))


def build_acc_mirror_pine_freshener():
    aid = "mod_acc_mirror_pine_freshener"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    string = add_cylinder("Accent_CharmString", 0.008, 0.28, (0, 0, -0.14), mat=m["cream"])
    t1 = add_pillowy_box("Accent_PineTop", (0.14, 0.02, 0.14), (0, 0, -0.32), m["green"], bevel_width=0.008, segments=2)
    t2 = add_pillowy_box("Accent_PineMid", (0.22, 0.02, 0.14), (0, 0, -0.42), m["green"], bevel_width=0.008, segments=2)
    t3 = add_pillowy_box("Accent_PineBot", (0.28, 0.02, 0.14), (0, 0, -0.52), m["green"], bevel_width=0.008, segments=2)
    for o in (string, t1, t2, t3):
        parent_to(o, root)
    finish(root, aid, (0.30, 0.06, 0.62), (0, 0, -0.31))


def build_acc_mirror_fuzzy_dice():
    aid = "mod_acc_mirror_fuzzy_dice"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    # Both strings loop over the mirror stem at one knot; each runs from the knot into the top of its die.
    knot_pt = (0.01, 0.0, 0.0)
    d1 = add_pillowy_box("Accent_FuzzyDie_L", (0.18, 0.18, 0.18), (-0.12, 0, -0.34), m["cream"], bevel_width=0.04, segments=3)
    d2 = add_pillowy_box("Accent_FuzzyDie_R", (0.18, 0.18, 0.18), (0.14, 0.04, -0.42), m["red"], bevel_width=0.04, segments=3)
    s1 = connect_between("Accent_DiceString_L", knot_pt, (-0.12, 0.0, -0.25), 0.008, mat=m["cream"], embed=0.012)
    s2 = connect_between("Accent_DiceString_R", knot_pt, (0.14, 0.04, -0.33), 0.008, mat=m["cream"], embed=0.012)
    knot = add_cylinder("Accent_DiceKnot", 0.022, 0.05, (0.01, 0.0, 0.004), rot_euler=(math.radians(90), 0, 0), mat=m["cream"])
    for o in (s1, s2, knot, d1, d2):
        parent_to(o, root)
    finish(root, aid, (0.46, 0.26, 0.56), (0.01, 0, -0.28))


def build_acc_dash_phone_mount():
    aid = "mod_acc_dash_phone_mount"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    base = add_cylinder("Hardware_MountSuction", 0.10, 0.06, (0, 0, 0.03), mat=m["rubber"])
    arm = add_cylinder("Hardware_MountArm", 0.025, 0.24, (0, 0.04, 0.16), rot_euler=(math.radians(22), 0, 0), mat=m["steel"])
    phone = add_pillowy_box("Accent_PhoneBody", (0.24, 0.03, 0.46), (0, 0.08, 0.34), m["steel"], bevel_width=0.015, segments=3)
    scr = add_pillowy_box("Lamp_Bulb_Emissive_Phone", (0.21, 0.02, 0.40), (0, 0.095, 0.34), m["cyan"], bevel_width=0.008, segments=2)
    for o in (base, arm, phone, scr):
        parent_to(o, root)
    finish(root, aid, (0.28, 0.22, 0.58), (0, 0.05, 0.29))


def build_acc_dash_bobblehead():
    aid = "mod_acc_dash_bobblehead"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    base = add_cylinder("Hardware_BobbleBase", 0.12, 0.05, (0, 0, 0.025), mat=m["steel"])
    body = add_cylinder("Accent_BobbleBody", 0.075, 0.18, (0, 0, 0.14), mat=m["red"])
    head = add_pillowy_box("Accent_BobbleHead", (0.18, 0.18, 0.18), (0, 0, 0.32), m["cream"], bevel_width=0.07, segments=4)
    for o in (base, body, head):
        parent_to(o, root)
    finish(root, aid, (0.24, 0.24, 0.44), (0, 0, 0.22))


def build_acc_subwoofer_box():
    aid = "mod_acc_subwoofer_box"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    box = add_pillowy_box("Interior_SubBox", (2.65, 1.05, 1.18), (0, 0, 0.59), m["rubber"], bevel_width=0.07, segments=4)
    s1 = add_cylinder("Hardware_SubCone_L", 0.42, 0.10, (-0.64, -0.52, 0.59), rot_euler=(math.radians(90), 0, 0), mat=m["steel"])
    s2 = add_cylinder("Hardware_SubCone_R", 0.42, 0.10, (0.64, -0.52, 0.59), rot_euler=(math.radians(90), 0, 0), mat=m["steel"])
    amp = add_pillowy_box("Hardware_SubAmp", (1.28, 0.72, 0.14), (0, 0, 1.24), m["chrome"], bevel_width=0.03, segments=3)
    for o in (box, s1, s2, amp):
        parent_to(o, root)
    finish(root, aid, (2.70, 1.18, 1.34), (0, 0, 0.67))


def build_acc_cb_antenna():
    """Medium-thickness steel CB coil antenna — balanced spring whip physics."""
    aid = "mod_acc_cb_antenna"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    base = add_cylinder("Hardware_AntBase", 0.075, 0.08, (0, 0, 0.04), mat=m["steel"])
    spring = add_cylinder("Hardware_AntSpring", 0.055, 0.24, (0, 0, 0.18), mat=m["chrome"])
    coil = add_cylinder("Accent_AntCoil", 0.068, 0.28, (0, 0, 1.15), mat=m["rubber"])
    whip = add_cylinder("Hardware_AntWhip", 0.022, 3.60, (0, 0, 2.08), mat=m["chrome"])
    tip = add_cylinder("Accent_AntTip", 0.036, 0.10, (0, 0, 3.90), mat=m["red"])
    for o in (base, spring, coil, whip, tip):
        parent_to(o, root)
    finish(root, aid, (0.16, 0.16, 4.00), (0, 0, 2.00))


def build_antenna_whip_thin():
    """Ultra-thin tall 8 ft fiberglass whip antenna — dramatic, wide spring flex physics."""
    aid = "mod_antenna_whip_thin"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    base = add_cylinder("Hardware_AntBase", 0.065, 0.08, (0, 0, 0.04), mat=m["steel"])
    spring = add_cylinder("Hardware_AntSpring", 0.045, 0.22, (0, 0, 0.17), mat=m["chrome"])
    whip = add_cylinder("Hardware_AntWhipThin", 0.012, 4.75, (0, 0, 2.64), mat=m["chrome"])
    tip = add_pillowy_box("Accent_AntTipBall", (0.06, 0.06, 0.06), (0, 0, 5.02), m["red"], bevel_width=0.028, segments=4)
    for o in (base, spring, whip, tip):
        parent_to(o, root)
    finish(root, aid, (0.14, 0.14, 5.10), (0, 0, 2.55))


def build_antenna_stubby_thick():
    """Thick machined billet off-road stubby antenna — stiff, high-frequency micro-flex physics."""
    aid = "mod_antenna_stubby_thick"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    base = add_cylinder("Hardware_AntBase", 0.085, 0.10, (0, 0, 0.05), mat=m["steel"])
    mast = add_cylinder("Hardware_AntStubbyMast", 0.048, 1.18, (0, 0, 0.68), mat=m["rubber"])
    ring1 = add_cylinder("Hardware_AntRing_01", 0.056, 0.05, (0, 0, 0.32), mat=m["chrome"])
    ring2 = add_cylinder("Hardware_AntRing_02", 0.056, 0.05, (0, 0, 0.96), mat=m["chrome"])
    cap = add_cylinder("Hardware_AntStubbyCap", 0.046, 0.08, (0, 0, 1.30), mat=m["chrome"])
    for o in (base, mast, ring1, ring2, cap):
        parent_to(o, root)
    finish(root, aid, (0.18, 0.18, 1.38), (0, 0, 0.69))


def main():
    builders = [
        build_bumper_chrome_stock,
        build_bumper_offroad_bullbar,
        build_bumper_winch_steel,
        build_bumper_rear_step_hitch,
        build_grille_chrome_slat,
        build_grille_honeycomb_black,
        build_mirror_aero_paint,
        build_mirror_tow_extended,
        build_wipers_front_pair,
        build_mudflaps_heavy_set,
        build_bed_tonneau_roll,
        build_bed_toolbox_chrome,
        build_bed_headache_rack,
        build_bed_spare_carrier,
        build_roof_rack_basket,
        build_sidesteps_tubular,
        build_fender_flares_pocket,
        build_lightpkg_grille_amber3,
        build_lightpkg_roof_clearance5,
        build_lightpkg_bed_led_strip,
        build_lightpkg_rock_underbody,
        build_lightpkg_ditch_apillar,
        build_lightpkg_chase_bar,
        build_acc_mirror_pine_freshener,
        build_acc_mirror_fuzzy_dice,
        build_acc_dash_phone_mount,
        build_acc_dash_bobblehead,
        build_acc_subwoofer_box,
        build_acc_cb_antenna,
        build_antenna_whip_thin,
        build_antenna_stubby_thick,
    ]
    run_builders(builders)
    print(f"[phase12_vehicles] Built {len(builders)} Batches D & E exterior, lighting & cabin accessory parts.")


if __name__ == "__main__":
    main()
