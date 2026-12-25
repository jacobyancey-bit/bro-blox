"""
Hearth & Beam — Phase 12 Modular Vehicle Interior Batch B (22 Physical Parts):
- Front Seats (4): bench, cloth bucket, sport bolster, luxury leather
- Back Seats (4): rear bench, 60/40 split, twin captain chairs, fold-flat storage
- Seatbelts (2): 3-point standard retractor, 4-point racing harness
- Center Consoles (4): armrest storage (hinged lid), cupholder tray, sport tunnel, work desk
- Steering Wheels (3): classic wood, sport flat-bottom, rugged utility grip
- Shifters & Pedals (5): auto console, manual stick, 4WD twin-stick, rubber pedals, alloy sport pedals

All parts use hb_vehicle_profile.py smooth transitions & shared material channels so every
piece blends seamlessly with adjacent interior panels and responds to live swatches.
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
from hb_vehicle_profile import (  # noqa: E402
    add_contoured_console_waterfall, add_sculpted_seat_bolster,
)

OUT = os.path.join(REPO_ROOT, "public", "models", "phase12_vehicles")
os.makedirs(OUT, exist_ok=True)


def mats():
    return {
        "tan": make_mat("Interior_Leather_Tan", (0.68, 0.48, 0.30, 1.0), roughness=0.50),
        "cream": make_mat("Interior_Leather_Cream", (0.90, 0.86, 0.78, 1.0), roughness=0.46),
        "cloth": make_mat("Interior_Fabric_Slate", (0.28, 0.30, 0.34, 1.0), roughness=0.76),
        "charcoal": make_mat("Interior_Fabric_Charcoal", (0.18, 0.19, 0.22, 1.0), roughness=0.70),
        "dash": make_mat("Interior_Console_Dark", (0.15, 0.16, 0.18, 1.0), roughness=0.52),
        "walnut": make_mat("Interior_Wood_Walnut", (0.40, 0.23, 0.13, 1.0), roughness=0.34),
        "red": make_mat("Accent_Sport_Red", (0.78, 0.16, 0.15, 1.0), roughness=0.42),
        "chrome": make_mat("Hardware_Chrome", (0.82, 0.84, 0.88, 1.0), roughness=0.20, metallic=0.88),
        "belt": make_mat("Accent_Webbing_Black", (0.13, 0.14, 0.16, 1.0), roughness=0.82),
        "rubber": make_mat("Accent_Rubber_Pad", (0.12, 0.12, 0.13, 1.0), roughness=0.86),
    }


# =====================================================================
# 1. FRONT SEATS (4) — Origin (0,0,0) on cab floor directly under seat
# =====================================================================
def build_seat_front_bench():
    aid = "mod_seat_front_bench"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    rails = [
        add_pillowy_box(f"Hardware_Rail_{i}", (0.10, 1.32, 0.16), (sx, 0, 0.08), m["dash"], bevel_width=0.03, segments=3)
        for i, sx in enumerate((-1.95, 0.0, 1.95), 1)
    ]
    base = add_sculpted_seat_bolster("Interior_BenchBase", 4.66, 1.56, 0.48, (0, 0, 0.40), m["tan"], bevel_width=0.14)
    back = add_sculpted_seat_bolster("Interior_BenchBack", 4.66, 0.42, 1.54, (0, 0.64, 1.24), m["tan"], bevel_width=0.14)
    back.rotation_euler = (math.radians(-12), 0, 0)
    trim = add_pillowy_box("Hardware_BenchPiping", (4.58, 0.06, 0.06), (0, -0.76, 0.56), m["cream"], bevel_width=0.02, segments=3)
    for o in (*rails, base, back, trim):
        parent_to(o, root)
    finish(root, aid, (4.7, 1.8, 2.0), (0, 0.15, 1.0))


def build_seat_front_bucket_cloth():
    aid = "mod_seat_front_bucket_cloth"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    rail_l = add_pillowy_box("Hardware_Rail_L", (0.09, 1.36, 0.16), (-0.62, 0, 0.08), m["dash"], bevel_width=0.03, segments=3)
    rail_r = add_pillowy_box("Hardware_Rail_R", (0.09, 1.36, 0.16), (0.62, 0, 0.08), m["dash"], bevel_width=0.03, segments=3)
    base = add_sculpted_seat_bolster("Interior_BucketBase", 1.66, 1.54, 0.44, (0, 0, 0.38), m["cloth"], bevel_width=0.14)
    back = add_sculpted_seat_bolster("Interior_BucketBack", 1.56, 0.38, 1.56, (0, 0.62, 1.22), m["cloth"], bevel_width=0.13)
    back.rotation_euler = (math.radians(-12), 0, 0)
    head = add_sculpted_seat_bolster("Interior_Headrest", 0.72, 0.26, 0.42, (0, 0.84, 2.10), m["cloth"], bevel_width=0.10)
    head.rotation_euler = (math.radians(-12), 0, 0)
    post_l = add_cylinder("Hardware_HeadPost_L", 0.026, 0.34, (-0.18, 0.80, 1.90), rot_euler=(math.radians(-12), 0, 0), mat=m["chrome"])
    post_r = add_cylinder("Hardware_HeadPost_R", 0.026, 0.34, (0.18, 0.80, 1.90), rot_euler=(math.radians(-12), 0, 0), mat=m["chrome"])
    for o in (rail_l, rail_r, base, back, head, post_l, post_r):
        parent_to(o, root)
    finish(root, aid, (1.72, 1.75, 2.40), (0, 0.12, 1.20))


def build_seat_front_sport_bolster():
    aid = "mod_seat_front_sport_bolster"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    base = add_sculpted_seat_bolster("Interior_SportBase", 1.68, 1.58, 0.42, (0, 0, 0.36), m["charcoal"], bevel_width=0.13)
    thigh_l = add_sculpted_seat_bolster("Accent_ThighBolster_L", 0.24, 1.48, 0.22, (-0.76, -0.02, 0.50), m["red"], bevel_width=0.08)
    thigh_r = add_sculpted_seat_bolster("Accent_ThighBolster_R", 0.24, 1.48, 0.22, (0.76, -0.02, 0.50), m["red"], bevel_width=0.08)
    back = add_sculpted_seat_bolster("Interior_SportBack", 1.54, 0.36, 1.88, (0, 0.64, 1.34), m["charcoal"], bevel_width=0.13)
    back.rotation_euler = (math.radians(-12), 0, 0)
    wing_l = add_sculpted_seat_bolster("Accent_SideBolster_L", 0.24, 0.44, 1.38, (-0.72, 0.50, 1.20), m["red"], bevel_width=0.09)
    wing_r = add_sculpted_seat_bolster("Accent_SideBolster_R", 0.24, 0.44, 1.38, (0.72, 0.50, 1.20), m["red"], bevel_width=0.09)
    harness_slot = add_pillowy_box("Hardware_HarnessSlot", (0.48, 0.12, 0.14), (0, 0.74, 1.98), m["chrome"], bevel_width=0.03, segments=3)
    for o in (base, thigh_l, thigh_r, back, wing_l, wing_r, harness_slot):
        parent_to(o, root)
    finish(root, aid, (1.80, 1.80, 2.38), (0, 0.14, 1.19))


def build_seat_front_luxury_leather():
    aid = "mod_seat_front_luxury_leather"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    plinth = add_pillowy_box("Hardware_PowerBase", (1.42, 1.32, 0.22), (0, 0, 0.11), m["dash"], bevel_width=0.06, segments=4)
    base = add_sculpted_seat_bolster("Interior_LuxBase", 1.80, 1.66, 0.52, (0, 0, 0.44), m["cream"], bevel_width=0.17)
    back = add_sculpted_seat_bolster("Interior_LuxBack", 1.72, 0.46, 1.68, (0, 0.66, 1.32), m["cream"], bevel_width=0.17)
    back.rotation_euler = (math.radians(-12), 0, 0)
    head = add_sculpted_seat_bolster("Interior_LuxHeadrest", 0.84, 0.30, 0.46, (0, 0.82, 2.28), m["cream"], bevel_width=0.12)
    arm = add_sculpted_seat_bolster("Interior_SeatArmrest", 0.22, 0.96, 0.18, (-0.96, 0.18, 0.92), m["cream"], bevel_width=0.07)
    for o in (plinth, base, back, head, arm):
        parent_to(o, root)
    finish(root, aid, (2.05, 1.85, 2.52), (0, 0.14, 1.26))


# =====================================================================
# 2. BACK SEATS (4) — Origin (0,0,0) on rear cab floor
# =====================================================================
def build_seat_rear_bench():
    aid = "mod_seat_rear_bench"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    base = add_sculpted_seat_bolster("Interior_RearBenchBase", 4.78, 1.48, 0.50, (0, 0, 0.42), m["tan"], bevel_width=0.14)
    back = add_sculpted_seat_bolster("Interior_RearBenchBack", 4.78, 0.40, 1.56, (0, 0.64, 1.24), m["tan"], bevel_width=0.14)
    back.rotation_euler = (math.radians(-11), 0, 0)
    hr_l = add_sculpted_seat_bolster("Interior_RearHead_L", 0.70, 0.24, 0.38, (1.42, 0.82, 2.08), m["tan"], bevel_width=0.09)
    hr_r = add_sculpted_seat_bolster("Interior_RearHead_R", 0.70, 0.24, 0.38, (-1.42, 0.82, 2.08), m["tan"], bevel_width=0.09)
    hr_l.rotation_euler = (math.radians(-11), 0, 0)
    hr_r.rotation_euler = (math.radians(-11), 0, 0)
    posts = [
        add_cylinder(f"Hardware_RearPost_{side}_{i}", 0.025, 0.32, (side * 1.42 + dx, 0.78, 1.90), rot_euler=(math.radians(-11), 0, 0), mat=m["chrome"])
        for side in (-1, 1)
        for i, dx in enumerate((-0.16, 0.16), 1)
    ]
    for o in (base, back, hr_l, hr_r, *posts):
        parent_to(o, root)
    finish(root, aid, (4.82, 1.75, 2.34), (0, 0.12, 1.17))


def build_seat_rear_split_6040():
    aid = "mod_seat_rear_split_6040"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    base_60 = add_sculpted_seat_bolster("Interior_Rear60Base", 2.82, 1.48, 0.48, (0.94, 0, 0.40), m["cloth"], bevel_width=0.13)
    base_40 = add_sculpted_seat_bolster("Interior_Rear40Base", 1.86, 1.48, 0.48, (-1.42, 0, 0.40), m["cloth"], bevel_width=0.13)
    back_60 = add_sculpted_seat_bolster("Interior_Rear60Back", 2.82, 0.38, 1.54, (0.94, 0.60, 1.22), m["cloth"], bevel_width=0.13)
    back_40 = add_sculpted_seat_bolster("Interior_Rear40Back", 1.86, 0.38, 1.54, (-1.42, 0.60, 1.22), m["cloth"], bevel_width=0.13)
    back_60.rotation_euler = (math.radians(-11), 0, 0)
    back_40.rotation_euler = (math.radians(-11), 0, 0)
    arm = add_sculpted_seat_bolster("Interior_RearCenterArm", 0.62, 0.88, 0.20, (0.0, 0.16, 0.88), m["charcoal"], bevel_width=0.07)
    for o in (base_60, base_40, back_60, back_40, arm):
        parent_to(o, root)
    finish(root, aid, (4.78, 1.75, 2.05), (0, 0.12, 1.02))


def build_seat_rear_captain_pair():
    aid = "mod_seat_rear_captain_pair"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    objs = []
    for side in (-1, 1):
        sx = side * 1.42
        objs.append(add_sculpted_seat_bolster(f"Interior_RearCaptBase_{side}", 1.72, 1.52, 0.50, (sx, 0, 0.42), m["cream"], bevel_width=0.15))
        bk = add_sculpted_seat_bolster(f"Interior_RearCaptBack_{side}", 1.64, 0.42, 1.62, (sx, 0.68, 1.26), m["cream"], bevel_width=0.15)
        bk.rotation_euler = (math.radians(-12), 0, 0)
        objs.append(bk)
        objs.append(add_cylinder(f"Hardware_RearCaptPostL_{side}", 0.028, 0.34, (sx - 0.18, 0.84, 1.98), rot_euler=(math.radians(-12), 0, 0), mat=m["chrome"]))
        objs.append(add_cylinder(f"Hardware_RearCaptPostR_{side}", 0.028, 0.34, (sx + 0.18, 0.84, 1.98), rot_euler=(math.radians(-12), 0, 0), mat=m["chrome"]))
        hr = add_sculpted_seat_bolster(f"Interior_RearCaptHead_{side}", 0.76, 0.28, 0.42, (sx, 0.88, 2.16), m["cream"], bevel_width=0.10)
        hr.rotation_euler = (math.radians(-12), 0, 0)
        objs.append(hr)
    console_mid = add_pillowy_box("Interior_RearMiniConsole", (0.76, 1.32, 0.68), (0, 0.08, 0.34), m["walnut"], bevel_width=0.10, segments=4)
    objs.append(console_mid)
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (4.65, 1.80, 2.42), (0, 0.14, 1.21))


def build_seat_rear_fold_storage():
    aid = "mod_seat_rear_fold_storage"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    deck = add_pillowy_box("Interior_StorageDeck", (4.72, 1.52, 0.44), (0, 0, 0.22), m["dash"], bevel_width=0.08, segments=4)
    bin_l = add_pillowy_box("Accent_UnderBin_L", (2.10, 1.36, 0.30), (1.16, -0.02, 0.52), m["charcoal"], bevel_width=0.06, segments=3)
    bin_r = add_pillowy_box("Accent_UnderBin_R", (2.10, 1.36, 0.30), (-1.16, -0.02, 0.52), m["charcoal"], bevel_width=0.06, segments=3)
    latch = add_pillowy_box("Hardware_StorageLatch", (0.44, 0.08, 0.08), (0, -0.74, 0.42), m["chrome"], bevel_width=0.02, segments=3)
    for o in (deck, bin_l, bin_r, latch):
        parent_to(o, root)
    finish(root, aid, (4.76, 1.58, 0.72), (0, 0, 0.36))


# =====================================================================
# 3. SEATBELTS (2) — Origin (0,0,0) at B-pillar anchor
# =====================================================================
def build_seatbelt_3pt_standard():
    aid = "mod_seatbelt_3pt_standard"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    retractor = add_pillowy_box("Hardware_BeltRetractor", (0.16, 0.22, 0.32), (0.68, 0.42, 0.36), m["dash"], bevel_width=0.04, segments=3)
    d_ring = add_pillowy_box("Hardware_BeltDRing", (0.10, 0.16, 0.16), (0.66, 0.44, 2.08), m["chrome"], bevel_width=0.03, segments=3)
    pillar_strap = add_pillowy_box("Accent_BeltPillarStrap", (0.04, 0.11, 1.68), (0.66, 0.42, 1.22), m["belt"], bevel_width=0.01, segments=2)
    diag_strap = add_pillowy_box("Accent_BeltDiagonal", (0.11, 0.035, 1.65), (0.05, 0.22, 1.38), m["belt"], bevel_width=0.008, segments=2)
    diag_strap.rotation_euler = (0.10, math.radians(-38), 0)
    buckle = add_pillowy_box("Hardware_BeltBuckle", (0.15, 0.12, 0.18), (-0.54, 0.10, 0.72), m["chrome"], bevel_width=0.02, segments=3)
    btn = add_pillowy_box("Accent_BuckleRelease", (0.09, 0.07, 0.06), (-0.54, 0.08, 0.80), m["red"], bevel_width=0.015, segments=2)
    for o in (retractor, d_ring, pillar_strap, diag_strap, buckle, btn):
        parent_to(o, root)
    finish(root, aid, (1.42, 0.56, 2.22), (0.06, 0.26, 1.11))


def build_seatbelt_racing_harness():
    aid = "mod_seatbelt_racing_harness"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    strap_l = add_pillowy_box("Accent_Harness_L", (0.14, 0.04, 1.42), (0.28, 0.24, 1.36), m["red"], bevel_width=0.01, segments=2)
    strap_r = add_pillowy_box("Accent_Harness_R", (0.14, 0.04, 1.42), (-0.28, 0.24, 1.36), m["red"], bevel_width=0.01, segments=2)
    lap = add_pillowy_box("Accent_HarnessLap", (1.06, 0.04, 0.14), (0, 0.18, 0.76), m["red"], bevel_width=0.01, segments=2)
    camlock = add_cylinder("Hardware_Camlock", 0.11, 0.08, (0, 0.14, 0.76), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    for o in (strap_l, strap_r, lap, camlock):
        parent_to(o, root)
    finish(root, aid, (1.12, 0.34, 2.10), (0, 0.20, 1.10))


# =====================================================================
# 4. CENTER CONSOLES (4) — Deep recessed cupholders, HVAC vents, trays & bolsters!
# =====================================================================
def _add_recessed_cupholder(root, m, tag, cx, cy, z_top):
    """Deep hollowed cupholder well with chrome bezel ring & dark rubber grip liner."""
    well = add_cylinder(f"Accent_CupWell_{tag}", 0.132, 0.18, (cx, cy, z_top - 0.075), mat=m["rubber"])
    rim = add_cylinder(f"Hardware_CupRim_{tag}", 0.152, 0.032, (cx, cy, z_top + 0.014), mat=m["chrome"])
    inner = add_cylinder(f"Accent_CupInner_{tag}", 0.118, 0.036, (cx, cy, z_top + 0.018), mat=m["dash"])
    for o in (well, rim, inner):
        parent_to(o, root)


def build_console_armrest_storage():
    aid = "mod_console_armrest_storage"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    waterfall = add_contoured_console_waterfall("Interior_ConsoleWaterfall", 0.84, -0.35, -1.32, 0.66, 1.36, m["dash"])
    body = add_pillowy_box("Interior_ConsoleBox", (0.88, 1.68, 0.78), (0, 0.40, 0.42), m["dash"], bevel_width=0.11, segments=5)
    # Sculpted padded side knee bolsters + chrome accent rails along console flanks
    bolster_l = add_pillowy_box("Interior_ConsoleBolster_L", (0.10, 1.86, 0.34), (0.45, -0.08, 0.56), m["tan"], bevel_width=0.045, segments=4)
    bolster_r = add_pillowy_box("Interior_ConsoleBolster_R", (0.10, 1.86, 0.34), (-0.45, -0.08, 0.56), m["tan"], bevel_width=0.045, segments=4)
    rail_l = add_pillowy_box("Hardware_ConsoleRail_L", (0.045, 1.62, 0.045), (0.43, -0.05, 0.76), m["chrome"], bevel_width=0.015, segments=3)
    rail_r = add_pillowy_box("Hardware_ConsoleRail_R", (0.045, 1.62, 0.045), (-0.43, -0.05, 0.76), m["chrome"], bevel_width=0.015, segments=3)
    # Recessed top deck plate with forward rubber phone cubby + 12V/USB-C port strip
    top_bezel = add_pillowy_box("Interior_ConsoleTopPlate", (0.76, 0.86, 0.05), (0, -0.34, 0.78), m["charcoal"], bevel_width=0.02, segments=3)
    phone_tray = add_pillowy_box("Accent_PhoneCubby", (0.58, 0.36, 0.06), (0, -0.68, 0.79), m["rubber"], bevel_width=0.02, segments=3)
    usb_bezel = add_pillowy_box("Hardware_USBPortStrip", (0.34, 0.06, 0.07), (0, -0.88, 0.88), m["chrome"], bevel_width=0.015, segments=2)
    # Forward waterfall HVAC climate control panel (3 knurled rotary dials + chrome trim surround)
    hvac_panel = add_pillowy_box("Interior_HVACPanel", (0.70, 0.14, 0.32), (0, -1.04, 1.08), m["charcoal"], bevel_width=0.04, segments=3)
    hvac_panel.rotation_euler = (math.radians(-26), 0, 0)
    hvac_dials = [
        add_cylinder(f"Hardware_HVACDial_{i}", 0.062, 0.06, (dx, -0.97, 1.08), rot_euler=(math.radians(64), 0, 0), mat=m["chrome"])
        for i, dx in enumerate((-0.20, 0.0, 0.20), 1)
    ]
    # Dual rear-seat console HVAC air vents (back of console facing rear passengers, with horizontal louver slats!)
    rear_vent_box = add_pillowy_box("Interior_RearVentBezel", (0.58, 0.08, 0.28), (0, 1.24, 0.56), m["charcoal"], bevel_width=0.025, segments=3)
    rear_vent_trim = add_pillowy_box("Hardware_RearVentTrim", (0.62, 0.04, 0.32), (0, 1.22, 0.56), m["chrome"], bevel_width=0.015, segments=2)
    rear_louvers = [
        add_pillowy_box(f"Accent_RearVentSlat_{i}", (0.50, 0.05, 0.024), (0, 1.26, 0.48 + i * 0.052), m["dash"], bevel_width=0.006, segments=2)
        for i in range(4)
    ]
    # Hinged padded armrest lid (Lid_Hinge_Armrest) with chrome front release latch
    lid = add_pillowy_box("Lid_Hinge_Armrest", (0.84, 1.22, 0.17), (0, 0.58, 0.88), m["tan"], bevel_width=0.075, segments=4)
    lid_latch = add_pillowy_box("Hardware_ArmrestLatch", (0.20, 0.06, 0.05), (0, -0.02, 0.84), m["chrome"], bevel_width=0.015, segments=2)
    parent_to(lid_latch, lid)
    set_origin_to_point(lid, (0, 1.16, 0.84))
    # Deep recessed dual drink holders with chrome bezels
    _add_recessed_cupholder(root, m, "L", 0.20, -0.22, 0.80)
    _add_recessed_cupholder(root, m, "R", -0.20, -0.22, 0.80)
    for o in (
        waterfall, body, bolster_l, bolster_r, rail_l, rail_r,
        top_bezel, phone_tray, usb_bezel, hvac_panel, *hvac_dials,
        rear_vent_box, rear_vent_trim, *rear_louvers, lid,
    ):
        parent_to(o, root)
    finish(root, aid, (0.98, 2.70, 1.38), (0, -0.05, 0.69))


def build_console_cupholder_tray():
    aid = "mod_console_cupholder_tray"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    tray = add_pillowy_box("Interior_LowTray", (0.84, 1.88, 0.36), (0, 0.05, 0.18), m["dash"], bevel_width=0.09, segments=4)
    trim = add_pillowy_box("Hardware_TrayTrim", (0.78, 1.74, 0.04), (0, 0.05, 0.36), m["chrome"], bevel_width=0.015, segments=3)
    coin_cubby = add_pillowy_box("Accent_CoinCubby", (0.60, 0.44, 0.06), (0, 0.56, 0.36), m["rubber"], bevel_width=0.02, segments=3)
    for i, (cx, cy) in enumerate(((0.20, -0.45), (-0.20, -0.45), (0.20, 0.05), (-0.20, 0.05)), 1):
        _add_recessed_cupholder(root, m, f"Tray_{i}", cx, cy, 0.37)
    for o in (tray, trim, coin_cubby):
        parent_to(o, root)
    finish(root, aid, (0.90, 1.94, 0.46), (0, 0.05, 0.23))


def build_console_sport_tunnel():
    aid = "mod_console_sport_tunnel"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    waterfall = add_contoured_console_waterfall("Interior_SportTunnel", 0.80, 0.95, -1.35, 0.68, 1.40, m["charcoal"])
    rail_l = add_pillowy_box("Accent_TunnelStitch_L", (0.06, 2.10, 0.08), (0.38, -0.15, 0.72), m["red"], bevel_width=0.025, segments=3)
    rail_r = add_pillowy_box("Accent_TunnelStitch_R", (0.06, 2.10, 0.08), (-0.38, -0.15, 0.72), m["red"], bevel_width=0.025, segments=3)
    pad = add_pillowy_box("Interior_SportElbowPad", (0.74, 0.95, 0.14), (0, 0.56, 0.76), m["dash"], bevel_width=0.06, segments=4)
    _add_recessed_cupholder(root, m, "Sport_L", 0.19, -0.18, 0.70)
    _add_recessed_cupholder(root, m, "Sport_R", -0.19, -0.18, 0.70)
    for o in (waterfall, rail_l, rail_r, pad):
        parent_to(o, root)
    finish(root, aid, (0.86, 2.45, 1.42), (0, -0.15, 0.71))


def build_console_work_desk():
    aid = "mod_console_work_desk"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    base = add_pillowy_box("Interior_WorkBase", (0.94, 1.88, 0.82), (0, 0.20, 0.41), m["dash"], bevel_width=0.09, segments=4)
    desk = add_pillowy_box("Interior_WorkSurface", (0.98, 1.46, 0.09), (0, 0.22, 0.86), m["walnut"], bevel_width=0.04, segments=4)
    clip = add_pillowy_box("Hardware_DeskClip", (0.34, 0.10, 0.05), (0, -0.36, 0.92), m["chrome"], bevel_width=0.015, segments=2)
    for o in (base, desk, clip):
        parent_to(o, root)
    finish(root, aid, (1.02, 1.94, 0.98), (0, 0.20, 0.49))


# =====================================================================
# 5. STEERING WHEELS (3) — Origin (0,0,0) at Steering_Wheel_Pivot
# =====================================================================
def _build_steer_wheel(aid, rim_key, spoke_key, top_mark_key=None, flat_bottom=False, radius=0.43, minor=0.048):
    reset_scene()
    m = mats()
    rim_mat = m[rim_key]
    spoke_mat = m[spoke_key]
    top_mark_mat = m[top_mark_key] if top_mark_key else None
    root = add_empty(aid, (0, 0, 0))
    hub = add_cylinder("Hardware_SteerHub", 0.135, 0.12, (0, 0, 0), mat=spoke_mat)
    spoke_h = add_pillowy_box("Hardware_SteerSpoke_H", (radius * 1.80, 0.07, 0.05), (0, 0, 0), spoke_mat, bevel_width=0.02, segments=3)
    spoke_v = add_pillowy_box("Hardware_SteerSpoke_V", (0.08, radius * 0.88, 0.05), (0, -radius * 0.44, 0), spoke_mat, bevel_width=0.02, segments=3)
    bpy.ops.mesh.primitive_torus_add(
        major_radius=radius, minor_radius=minor, major_segments=32, minor_segments=14, location=(0, 0, 0)
    )
    rim = bpy.context.active_object
    rim.name = "Hardware_SteeringWheel"
    if flat_bottom:
        rim.scale = (1.02, 0.92, 1.0)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    rim.data.polygons.foreach_set("use_smooth", [True] * len(rim.data.polygons))
    rim.data.materials.append(rim_mat)
    parts = [hub, spoke_h, spoke_v, rim]
    if top_mark_mat:
        parts.append(add_pillowy_box("Accent_SteerTopMark", (0.085, 0.095, 0.10), (0, radius * (0.92 if flat_bottom else 1.0), 0), top_mark_mat, bevel_width=0.03, segments=3))
    for o in parts:
        parent_to(o, root)
    finish(root, aid, (radius * 2.1, radius * 2.1, 0.18), (0, 0, 0))


def build_wheel_steer_classic_wood():
    _build_steer_wheel("mod_wheel_steer_classic_wood", "walnut", "chrome", None, False, 0.44, 0.044)


def build_wheel_steer_sport_flat():
    _build_steer_wheel("mod_wheel_steer_sport_flat", "charcoal", "dash", "red", True, 0.41, 0.052)


def build_wheel_steer_utility_grip():
    _build_steer_wheel("mod_wheel_steer_utility_grip", "rubber", "dash", None, False, 0.45, 0.056)


# =====================================================================
# 6. SHIFTERS & PEDALS (5) — Exact tip-aligned knobs + chrome locknut collars!
# =====================================================================
def _shaft_tip(cx, cy, cz, length, tilt_rad, extra=0.0):
    """Return exact world tip of a Z-cylinder rotated by (tilt_rad, 0, 0) in Blender."""
    d = length * 0.5 + extra
    return (cx, cy - d * math.sin(tilt_rad), cz + d * math.cos(tilt_rad))


def build_shifter_auto_console():
    aid = "mod_shifter_auto_console"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    gate = add_pillowy_box("Hardware_ShiftBezel", (0.36, 0.58, 0.06), (0, 0, 0.03), m["chrome"], bevel_width=0.02, segments=3)
    slot = add_pillowy_box("Accent_ShiftGateSlot", (0.08, 0.42, 0.04), (0, 0, 0.055), m["dash"], bevel_width=0.01, segments=2)
    tilt = math.radians(-10)
    stalk_len = 0.42
    stalk_c = (0, 0, 0.24)
    stalk = add_cylinder("Hardware_ShiftStalk", 0.032, stalk_len, stalk_c, rot_euler=(tilt, 0, 0), mat=m["chrome"])
    collar = add_cylinder("Hardware_ShiftCollar", 0.046, 0.04, _shaft_tip(*stalk_c, stalk_len, tilt, -0.02), rot_euler=(tilt, 0, 0), mat=m["chrome"])
    handle = add_pillowy_box("Interior_AutoTBar", (0.26, 0.12, 0.11), _shaft_tip(*stalk_c, stalk_len, tilt, 0.035), m["dash"], bevel_width=0.04, segments=4)
    handle.rotation_euler = (tilt, 0, 0)
    thumb_btn = add_pillowy_box("Hardware_ShiftThumbBtn", (0.04, 0.06, 0.05), (0.135, _shaft_tip(*stalk_c, stalk_len, tilt, 0.035)[1], _shaft_tip(*stalk_c, stalk_len, tilt, 0.035)[2]), m["chrome"], bevel_width=0.015, segments=2)
    for o in (gate, slot, stalk, collar, handle, thumb_btn):
        parent_to(o, root)
    finish(root, aid, (0.38, 0.62, 0.56), (0, 0.02, 0.28))


def build_shifter_manual_stick():
    aid = "mod_shifter_manual_stick"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    trim_ring = add_cylinder("Hardware_BootTrimRing", 0.21, 0.035, (0, 0, 0.02), mat=m["chrome"])
    boot = add_cylinder("Interior_ShiftBoot", 0.175, 0.18, (0, 0, 0.10), mat=m["charcoal"])
    tilt = math.radians(-8)
    rod_len = 0.56
    rod_c = (0, 0, 0.36)
    rod = add_cylinder("Hardware_ManualRod", 0.026, rod_len, rod_c, rot_euler=(tilt, 0, 0), mat=m["chrome"])
    collar = add_cylinder("Hardware_ManualCollar", 0.040, 0.04, _shaft_tip(*rod_c, rod_len, tilt, -0.015), rot_euler=(tilt, 0, 0), mat=m["chrome"])
    knob = add_pillowy_box("Accent_ManualKnob", (0.145, 0.145, 0.145), _shaft_tip(*rod_c, rod_len, tilt, 0.055), m["red"], bevel_width=0.068, segments=5)
    knob.rotation_euler = (tilt, 0, 0)
    cap = add_cylinder("Hardware_ShiftPatternCap", 0.046, 0.015, _shaft_tip(*rod_c, rod_len, tilt, 0.125), rot_euler=(tilt, 0, 0), mat=m["chrome"])
    for o in (trim_ring, boot, rod, collar, knob, cap):
        parent_to(o, root)
    finish(root, aid, (0.42, 0.42, 0.78), (0, 0.02, 0.39))


def build_shifter_4wd_twin():
    aid = "mod_shifter_4wd_twin"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    base = add_pillowy_box("Interior_TwinBoot", (0.48, 0.46, 0.14), (0, 0, 0.07), m["rubber"], bevel_width=0.04, segments=3)
    t1, t2 = math.radians(-8), math.radians(-6)
    r1_c, r1_l = (0.10, 0, 0.38), 0.58
    r2_c, r2_l = (-0.12, 0.04, 0.30), 0.44
    rod1 = add_cylinder("Hardware_MainRod", 0.026, r1_l, r1_c, rot_euler=(t1, 0, 0), mat=m["chrome"])
    rod2 = add_cylinder("Hardware_TransferRod", 0.024, r2_l, r2_c, rot_euler=(t2, 0, 0), mat=m["chrome"])
    c1 = add_cylinder("Hardware_MainCollar", 0.038, 0.035, _shaft_tip(*r1_c, r1_l, t1, -0.015), rot_euler=(t1, 0, 0), mat=m["chrome"])
    c2 = add_cylinder("Hardware_TransferCollar", 0.034, 0.035, _shaft_tip(*r2_c, r2_l, t2, -0.015), rot_euler=(t2, 0, 0), mat=m["chrome"])
    k1 = add_pillowy_box("Interior_MainKnob", (0.135, 0.135, 0.135), _shaft_tip(*r1_c, r1_l, t1, 0.05), m["dash"], bevel_width=0.062, segments=5)
    k1.rotation_euler = (t1, 0, 0)
    k2 = add_pillowy_box("Accent_TransferKnob", (0.115, 0.115, 0.115), _shaft_tip(*r2_c, r2_l, t2, 0.045), m["red"], bevel_width=0.052, segments=5)
    k2.rotation_euler = (t2, 0, 0)
    for o in (base, rod1, rod2, c1, c2, k1, k2):
        parent_to(o, root)
    finish(root, aid, (0.50, 0.48, 0.78), (0, 0.02, 0.39))


def build_pedals_rubber():
    aid = "mod_pedals_rubber"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    gas = add_pillowy_box("Accent_PedalGas", (0.14, 0.05, 0.34), (-0.24, 0, 0.24), m["rubber"], bevel_width=0.02, segments=3)
    brk = add_pillowy_box("Accent_PedalBrake", (0.24, 0.05, 0.22), (0.06, 0, 0.30), m["rubber"], bevel_width=0.02, segments=3)
    arm_g = add_cylinder("Hardware_GasArm", 0.02, 0.38, (-0.24, -0.08, 0.42), rot_euler=(math.radians(-22), 0, 0), mat=m["dash"])
    arm_b = add_cylinder("Hardware_BrakeArm", 0.024, 0.38, (0.06, -0.08, 0.48), rot_euler=(math.radians(-22), 0, 0), mat=m["dash"])
    # Common pivot shaft across both arm tops (arm tops at z ~0.60 / ~0.66, y ~-0.01): real hanging-pedal box
    shaft = connect_between("Hardware_PedalPivotShaft", (-0.30, -0.009, 0.625), (0.12, -0.009, 0.625), 0.035, mat=m["dash"])
    for o in (gas, brk, arm_g, arm_b, shaft):
        parent_to(o, root)
    finish(root, aid, (0.56, 0.24, 0.66), (-0.08, -0.04, 0.33))


def build_pedals_alloy_sport():
    aid = "mod_pedals_alloy_sport"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    gas = add_pillowy_box("Hardware_AlloyGas", (0.14, 0.045, 0.36), (-0.28, 0, 0.24), m["chrome"], bevel_width=0.018, segments=3)
    brk = add_pillowy_box("Hardware_AlloyBrake", (0.18, 0.045, 0.22), (0.0, 0, 0.30), m["chrome"], bevel_width=0.018, segments=3)
    clt = add_pillowy_box("Hardware_AlloyClutch", (0.18, 0.045, 0.22), (0.26, 0, 0.30), m["chrome"], bevel_width=0.018, segments=3)
    for o in (gas, brk, clt):
        parent_to(o, root)
    finish(root, aid, (0.76, 0.16, 0.48), (0, 0, 0.26))


def main():
    builders = [
        build_seat_front_bench,
        build_seat_front_bucket_cloth,
        build_seat_front_sport_bolster,
        build_seat_front_luxury_leather,
        build_seat_rear_bench,
        build_seat_rear_split_6040,
        build_seat_rear_captain_pair,
        build_seat_rear_fold_storage,
        build_seatbelt_3pt_standard,
        build_seatbelt_racing_harness,
        build_console_armrest_storage,
        build_console_cupholder_tray,
        build_console_sport_tunnel,
        build_console_work_desk,
        build_wheel_steer_classic_wood,
        build_wheel_steer_sport_flat,
        build_wheel_steer_utility_grip,
        build_shifter_auto_console,
        build_shifter_manual_stick,
        build_shifter_4wd_twin,
        build_pedals_rubber,
        build_pedals_alloy_sport,
    ]
    run_builders(builders)
    print(f"[phase12_vehicles] Built {len(builders)} Batch B modular interior parts.")


if __name__ == "__main__":
    main()
