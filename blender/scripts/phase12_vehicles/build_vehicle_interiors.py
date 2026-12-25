import os
import sys
import math
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (  # noqa: E402
    reset_scene, make_mat, add_pillowy_box, add_cylinder,
    add_empty, add_collider_box, parent_to, export_glb,
)
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---

OUT = os.path.join(REPO_ROOT, "public", "models", "phase12_vehicles")
os.makedirs(OUT, exist_ok=True)


# Dash underside must clear the cab transmission tunnel top (cab-local 1.50 - Socket_Interior z 0.24 = 1.26).
# Checked by assets/assembly/*_reference.json (assemble.py); keep dash tops fixed and size down to this.
DASH_UNDERSIDE_Z = 1.28


def dash_box(top_z):
    """(height, center_z) for a dash whose top is top_z and underside clears the tunnel."""
    h = top_z - DASH_UNDERSIDE_Z
    return h, DASH_UNDERSIDE_Z + h / 2


def mats():
    return {
        "tan": make_mat("Interior_Leather_Tan", (0.68, 0.48, 0.30, 1.0), roughness=0.52),
        "cream": make_mat("Interior_Vinyl_Cream", (0.88, 0.84, 0.75, 1.0), roughness=0.50),
        "charcoal": make_mat("Interior_Fabric_Charcoal", (0.20, 0.21, 0.24, 1.0), roughness=0.72),
        "red": make_mat("Accent_Sport_Red", (0.76, 0.18, 0.16, 1.0), roughness=0.45),
        "walnut": make_mat("Interior_Wood_Walnut", (0.38, 0.22, 0.13, 1.0), roughness=0.38),
        "dash": make_mat("Interior_Dash_Dark", (0.15, 0.16, 0.18, 1.0), roughness=0.56),
        "chrome": make_mat("Hardware_Chrome", (0.80, 0.82, 0.86, 1.0), roughness=0.22, metallic=0.88),
        "screen": make_mat("Accent_Screen_Glow", (0.14, 0.42, 0.56, 1.0), roughness=0.18),
    }


def _add_louvered_vent(root, m, tag, vx, vy, vz, w=0.34, h=0.20):
    """Smoothly-blended automotive air vent with recessed duct cavity, 5 thin horizontal grates,
    and a pivotable inner vertical-vane + chrome thumb-flipper assembly (Vent_Flipper_{tag})
    that turns left/right to aim airflow!"""
    # Smoothly blended outer bezel + recessed dark duct housing
    bezel = add_pillowy_box(f"Hardware_VentBezel_{tag}", (w + 0.055, 0.06, h + 0.05), (vx, vy - 0.015, vz), m["dash"], bevel_width=0.028, segments=5)
    chrome_lip = add_pillowy_box(f"Hardware_VentTrim_{tag}", (w + 0.025, 0.04, h + 0.022), (vx, vy + 0.005, vz), m["chrome"], bevel_width=0.014, segments=4)
    cavity = add_pillowy_box(f"Accent_VentCavity_{tag}", (w - 0.015, 0.06, h - 0.015), (vx, vy + 0.002, vz), m["dash"], bevel_width=0.01, segments=3)
    parts = [bezel, chrome_lip, cavity]
    # 5 razor-thin horizontal front grate slats
    for i in range(5):
        frac = (i - 2) / 2.45
        sz = vz + frac * (h * 0.44)
        parts.append(
            add_pillowy_box(f"Accent_VentGrate_{tag}_{i+1}", (w - 0.03, 0.045, 0.008), (vx, vy + 0.024, sz), m["charcoal"], bevel_width=0.0025, segments=2)
        )
    for o in parts:
        parent_to(o, root)

    # Interactive pivotable flipper + thin vertical directional vanes (rotates around local Z in Blender -> Y in Three.js)
    flipper_piv = add_empty(f"Vent_Flipper_{tag}", (vx, vy + 0.026, vz))
    parent_to(flipper_piv, root)
    for j in range(4):
        fx = (j - 1.5) * ((w - 0.08) / 3.0)
        vane = add_pillowy_box(f"Accent_VentVane_{tag}_{j+1}", (0.007, 0.045, h - 0.04), (fx, -0.006, 0.0), m["charcoal"], bevel_width=0.002, segments=2)
        vane.parent = flipper_piv
    # Sleek center directional thumb flipper tab with chrome accent grip
    tab_body = add_pillowy_box(f"Accent_VentFlipper_{tag}", (0.036, 0.045, 0.052), (0.0, 0.016, 0.0), m["dash"], bevel_width=0.008, segments=3)
    tab_chrome = add_pillowy_box(f"Hardware_VentFlipperGrip_{tag}", (0.016, 0.028, 0.040), (0.0, 0.032, 0.0), m["chrome"], bevel_width=0.005, segments=2)
    tab_body.parent = flipper_piv
    tab_chrome.parent = flipper_piv


def add_steering_wheel(root, m, x=1.30, y=-1.02, z=1.78, rim_mat=None):
    # Steering column pulls back away from the dash toward the driver (+Y) and sits slightly lower
    # so the full Speedometer, Tachometer, and Fuel Gauge cluster reads cleanly above/through the rim!
    col = add_cylinder("Hardware_SteerCol", 0.095, 1.15, (x, y - 0.02, z - 0.24), rot_euler=(math.radians(112), 0, 0), mat=m["dash"])
    col_shroud = add_pillowy_box("Interior_ColShroud", (0.36, 0.58, 0.32), (x, y + 0.06, z - 0.20), m["dash"], bevel_width=0.10, segments=4)
    # Physical Ignition Key Cylinder + Recessed Key Slot + Mount_IgnitionKey on right side of steering column (-X side from driver)
    ign_bezel = add_cylinder("Hardware_IgnitionBezel", 0.072, 0.08, (x - 0.20, y + 0.14, z - 0.18), rot_euler=(0, math.radians(90), 0), mat=m["chrome"])
    ign_face = add_cylinder("Accent_IgnitionFace", 0.052, 0.085, (x - 0.205, y + 0.14, z - 0.18), rot_euler=(0, math.radians(90), 0), mat=m["dash"])
    ign_slot = add_pillowy_box("Accent_IgnitionSlot", (0.02, 0.014, 0.055), (x - 0.248, y + 0.14, z - 0.18), m["charcoal"], bevel_width=0.003, segments=1)
    m_ign_key = add_empty("Mount_IgnitionKey", (x - 0.245, y + 0.14, z - 0.18))
    # Column collar: short chrome sleeve on the column axis bridging the shroud's rear face and the hub
    col_c = Vector((x, y - 0.02, z - 0.24))
    col_d = Vector((0.0, -math.sin(math.radians(112)), math.cos(math.radians(112))))
    collar = connect_between("Hardware_SteerColCollar", col_c + col_d * -0.3668, col_c + col_d * -0.4746, 0.125, mat=m["chrome"])
    for o in (col, col_shroud, ign_bezel, ign_face, ign_slot, m_ign_key, collar):
        parent_to(o, root)

    # Outer mount holds the 112° rake pulled comfortably back toward the driver (+0.48 ft from dash)
    mount = add_empty("Steering_Column_Mount", (x, y + 0.48, z - 0.10), rot_euler=(math.radians(112), 0, 0))
    parent_to(mount, root)

    # Inner pivot sits at (0,0,0) inside mount with zero rest rotation so spinning it rotates strictly in place
    pivot = add_empty("Steering_Wheel_Pivot", (0, 0, 0))
    pivot.parent = mount

    hub = add_cylinder("Hardware_SteerHub", 0.135, 0.12, (0, 0, 0), mat=m["chrome"])
    spoke_h = add_pillowy_box("Hardware_SteerSpoke_H", (0.78, 0.07, 0.052), (0, 0, 0), m["chrome"], bevel_width=0.02, segments=3)
    spoke_v = add_pillowy_box("Hardware_SteerSpoke_V", (0.08, 0.38, 0.052), (0, -0.19, 0), m["chrome"], bevel_width=0.02, segments=3)
    top_mark = add_pillowy_box("Accent_SteerTopMark", (0.085, 0.095, 0.10), (0, 0.43, 0), m["red"], bevel_width=0.03, segments=3)
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.43,
        minor_radius=0.048,
        major_segments=32,
        minor_segments=14,
        location=(0, 0, 0),
    )
    rim = bpy.context.active_object
    rim.name = "Hardware_SteeringWheel"
    rim.data.polygons.foreach_set("use_smooth", [True] * len(rim.data.polygons))
    rim.data.materials.append(rim_mat or m["dash"])
    for o in (hub, spoke_h, spoke_v, top_mark, rim):
        o.parent = pivot

    # === LOWERED, 22° LEAN-BACK GAUGE CLUSTER BINNACLE (matches steering wheel's exact 22° rake!) ===
    gz = 1.82
    gy = y - 0.18
    gauge_pivot = add_empty("Gauge_Cluster_Pivot", (x - 0.04, gy, gz), rot_euler=(math.radians(22), 0, 0))
    parent_to(gauge_pivot, root)
    hood = add_pillowy_box("Interior_GaugeHood", (1.52, 0.48, 0.44), (0.0, -0.18, 0.01), m["dash"], bevel_width=0.16, segments=5)
    hood_trim = add_pillowy_box("Hardware_GaugeHoodTrim", (1.44, 0.07, 0.40), (0.0, 0.04, 0.0), m["chrome"], bevel_width=0.03, segments=4)
    hood_back = add_pillowy_box("Interior_GaugePanel", (1.36, 0.06, 0.36), (0.0, 0.06, 0.0), m["dash"], bevel_width=0.02, segments=3)

    # 3 recessed chrome-ringed gauge bezels + exact flush mount empties (all inherit 22° lean-back from Gauge_Cluster_Pivot!)
    speedo_ring = add_cylinder("Hardware_SpeedoRing", 0.18, 0.05, (0.34, 0.08, 0.0), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    tach_ring = add_cylinder("Hardware_TachRing", 0.15, 0.05, (-0.05, 0.08, 0.0), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    fuel_ring = add_cylinder("Hardware_FuelRing", 0.115, 0.05, (-0.38, 0.08, 0.0), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    m_speedo = add_empty("Mount_SpeedoFace", (0.34, 0.108, 0.0))
    m_tach = add_empty("Mount_TachFace", (-0.05, 0.108, 0.0))
    m_fuel = add_empty("Mount_FuelFace", (-0.38, 0.108, 0.0))
    for go in (hood, hood_trim, hood_back, speedo_ring, tach_ring, fuel_ring, m_speedo, m_tach, m_fuel):
        go.parent = gauge_pivot

    # === LOWERED CENTER-DASH RADIO CONSOLE WITH ROUNDED DOWNWARD SLOPE ===
    rz = 1.76
    ry = y - 0.10
    radio_pod = add_pillowy_box("Interior_RadioBezel", (1.24, 0.30, 0.46), (0.0, ry - 0.12, rz), m["dash"], bevel_width=0.12, segments=5)
    radio_trim = add_pillowy_box("Hardware_RadioTrimFrame", (0.92, 0.06, 0.38), (0.0, ry + 0.03, rz), m["chrome"], bevel_width=0.025, segments=4)
    radio_screen = add_pillowy_box("Accent_RadioDisplay", (0.84, 0.04, 0.32), (0.0, ry + 0.05, rz), m["screen"], bevel_width=0.012, segments=3)
    m_radio = add_empty("Mount_RadioFace", (0.0, ry + 0.074, rz))
    radio_knob_l = add_cylinder("Hardware_RadioKnob_L", 0.044, 0.06, (0.50, ry + 0.06, rz - 0.04), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    radio_knob_r = add_cylinder("Hardware_RadioKnob_R", 0.044, 0.06, (-0.50, ry + 0.06, rz - 0.04), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    # Smoothly integrated dash HVAC air vents — seated proud & flush on the front face of the walnut dash trim (Y=-1.045, ZERO burial!):
    # Outer driver (X=2.20), twin center vents neatly below radio (X=±0.34, Z=1.38), and outer passenger (X=-2.20)
    _add_louvered_vent(root, m, "Outer_L", 2.20, -1.045, 1.38, 0.36, 0.20)
    _add_louvered_vent(root, m, "Outer_R", -2.20, -1.045, 1.38, 0.36, 0.20)
    _add_louvered_vent(root, m, "Center_L", 0.34, -1.045, 1.38, 0.36, 0.19)
    _add_louvered_vent(root, m, "Center_R", -0.34, -1.045, 1.38, 0.36, 0.19)
    # Pull-out dash dual drink-holder tray neatly beneath the twin center vents
    dash_cup_tray = add_pillowy_box("Interior_DashCupTray", (0.86, 0.16, 0.11), (0.0, -1.05, 1.15), m["dash"], bevel_width=0.03, segments=3)
    dash_cup_trim = add_pillowy_box("Hardware_DashCupPull", (0.42, 0.04, 0.035), (0.0, -0.97, 1.15), m["chrome"], bevel_width=0.012, segments=2)
    # Decorative passenger-side glovebox seam, lock cylinder & chrome handle + A-pillar grab handles
    # glovebox inner edge (x -0.84) stays outboard of the cab's transmission-tunnel wall (x -0.81 .. -0.75)
    glovebox = add_pillowy_box("Interior_Glovebox", (1.30, 0.08, 0.36), (-1.49, ry - 0.02, 1.38), m["dash"], bevel_width=0.04, segments=4)
    glove_latch = add_pillowy_box("Hardware_GloveLatch", (0.28, 0.06, 0.06), (-1.42, ry + 0.03, 1.48), m["chrome"], bevel_width=0.02, segments=3)
    glove_lock = add_cylinder("Hardware_GloveLock", 0.028, 0.04, (-1.18, ry + 0.03, 1.48), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    grab_l = add_pillowy_box("Interior_APillarGrab_L", (0.08, 0.12, 0.72), (2.28, ry - 0.22, 2.38), m["dash"], bevel_width=0.03, segments=3)
    grab_l.rotation_euler = (math.radians(-16), 0, 0)
    grab_r = add_pillowy_box("Interior_APillarGrab_R", (0.08, 0.12, 0.72), (-2.28, ry - 0.22, 2.38), m["dash"], bevel_width=0.03, segments=3)
    grab_r.rotation_euler = (math.radians(-16), 0, 0)

    # Turn-signal stalk (left) + Windshield wiper stalk (right) with sculpted grip tips
    stalk = add_cylinder("Hardware_TurnStalk", 0.022, 0.36, (x + 0.24, y + 0.10, z - 0.14), rot_euler=(0, math.radians(78), 0), mat=m["dash"])
    stalk_tip = add_cylinder("Hardware_TurnStalkTip", 0.032, 0.09, (x + 0.41, y + 0.10, z - 0.10), rot_euler=(0, math.radians(78), 0), mat=m["charcoal"])
    wiper_stalk = add_cylinder("Hardware_WiperStalk", 0.020, 0.32, (x - 0.24, y + 0.10, z - 0.14), rot_euler=(0, math.radians(-78), 0), mat=m["dash"])
    wiper_tip = add_cylinder("Hardware_WiperStalkTip", 0.030, 0.08, (x - 0.39, y + 0.10, z - 0.10), rot_euler=(0, math.radians(-78), 0), mat=m["charcoal"])
    pedal_gas = add_pillowy_box("Hardware_Pedal_Gas", (0.14, 0.06, 0.32), (x - 0.26, y - 0.42, 0.34), m["chrome"], bevel_width=0.02, segments=3)
    pedal_brk = add_pillowy_box("Hardware_Pedal_Brake", (0.24, 0.06, 0.22), (x + 0.06, y - 0.42, 0.40), m["chrome"], bevel_width=0.02, segments=3)
    # Hanging pedal arms: from each pedal's back face up into the underside of the dash (all dashes bottom out <= z 1.17)
    arm_gas = connect_between("Hardware_PedalArm_Gas", (x - 0.26, y - 0.47, 0.44), (x - 0.26, y - 0.47, 1.25), 0.02, mat=m["dash"], embed=0.02)
    arm_brk = connect_between("Hardware_PedalArm_Brake", (x + 0.06, y - 0.47, 0.46), (x + 0.06, y - 0.47, 1.25), 0.024, mat=m["dash"], embed=0.02)

    # Overhead sleek rounded rearview mirror & sun visors with vanity mirror bezels
    mirror_arm = add_cylinder("Hardware_MirrorArm", 0.028, 0.32, (0.0, y - 0.22, 3.12), rot_euler=(math.radians(25), 0, 0), mat=m["dash"])
    mirror_box = add_pillowy_box("Hardware_RearviewMirror", (0.88, 0.10, 0.24), (0.0, y - 0.13, 2.94), m["dash"], bevel_width=0.04, segments=4)
    mirror_glass = add_pillowy_box("Mirror_Surface_Rearview", (0.78, 0.03, 0.18), (0.0, y - 0.082, 2.94), m["chrome"], bevel_width=0.008, segments=2)
    visor_l = add_pillowy_box("Interior_Visor_L", (1.45, 0.48, 0.07), (x, y - 0.16, 3.24), m["dash"], bevel_width=0.03, segments=3)
    visor_r = add_pillowy_box("Interior_Visor_R", (1.45, 0.48, 0.07), (-x, y - 0.16, 3.24), m["dash"], bevel_width=0.03, segments=3)
    # Windshield header trim: mirror arm and both visor pivots hang from it
    header = add_pillowy_box("Interior_HeaderTrim", (4.84, 0.30, 0.10), (0.0, -1.18, 3.255), m["dash"], bevel_width=0.04, segments=3)
    # A-pillar trims raked 16 deg (same as the grab handles): dash top pad -> header; grab handles mount on them
    pillar_l = add_pillowy_box("Interior_APillarTrim_L", (0.10, 0.16, 1.71), (2.37, -1.372, 2.48), m["dash"], bevel_width=0.04, segments=3)
    pillar_l.rotation_euler = (math.radians(-16), 0, 0)
    pillar_r = add_pillowy_box("Interior_APillarTrim_R", (0.10, 0.16, 1.71), (-2.37, -1.372, 2.48), m["dash"], bevel_width=0.04, segments=3)
    pillar_r.rotation_euler = (math.radians(-16), 0, 0)
    for o in (
        radio_pod, radio_trim, radio_screen, m_radio, radio_knob_l, radio_knob_r,
        dash_cup_tray, dash_cup_trim, glovebox, glove_latch, glove_lock, grab_l, grab_r,
        stalk, stalk_tip, wiper_stalk, wiper_tip, pedal_gas, pedal_brk, arm_gas, arm_brk,
        mirror_arm, mirror_box, mirror_glass, visor_l, visor_r, header, pillar_l, pillar_r,
    ):
        parent_to(o, root)


def finish(root, aid):
    parent_to(add_collider_box("Collider_Box_01", (4.9, 3.2, 2.3), (0, -0.1, 1.15)), root)
    export_glb(os.path.join(OUT, f"{aid}.glb"))


def build_interior_classic_bench():
    aid = "mod_interior_classic_bench"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    # Full-width cozy bench seat (reclined backward -12° with connected headrests!)
    base = add_sculpted_seat_bolster_local = add_pillowy_box("Interior_BenchBase", (4.70, 1.55, 0.54), (0, 0.25, 0.35), m["tan"], bevel_width=0.14, segments=4)
    back = add_pillowy_box("Interior_BenchBack", (4.70, 0.44, 1.52), (0, 0.96, 1.14), m["tan"], bevel_width=0.14, segments=4)
    back.rotation_euler = (math.radians(-12), 0, 0)
    # Lowered, rounded downward-sloping cream + walnut dash so driver sees the road clearly
    dash = add_pillowy_box("Interior_Dash", (4.94, 0.80, dash_box(1.63)[0]), (0, -1.52, dash_box(1.63)[1]), m["cream"], bevel_width=0.18, segments=5)
    dash_lip = add_pillowy_box("Interior_DashTopPad", (4.92, 0.86, 0.14), (0, -1.52, 1.60), m["dash"], bevel_width=0.06, segments=5)
    dash_lip.rotation_euler = (math.radians(7), 0, 0)
    # trim bottom (interior z 1.31 -> cab z 1.55) clears the cab's transmission-tunnel step (top cab z 1.53)
    wood_strip = add_pillowy_box("Interior_DashTrim", (4.76, 0.12, 0.20), (0, -1.12, 1.41), m["walnut"], bevel_width=0.05, segments=4)
    chrome_strip = add_pillowy_box("Hardware_DashChromeStrip", (4.72, 0.06, 0.05), (0, -1.09, 1.53), m["chrome"], bevel_width=0.02, segments=3)
    shifter = add_cylinder("Hardware_ColumnShift", 0.026, 0.52, (0.98, -1.04, 1.66), rot_euler=(0, math.radians(-52), 0), mat=m["chrome"])
    col_knob = add_pillowy_box("Accent_ColumnShiftKnob", (0.09, 0.09, 0.09), (0.77, -1.04, 1.82), m["dash"], bevel_width=0.04, segments=4)
    parent_to(col_knob, shifter)
    for o in (base, back, dash, dash_lip, wood_strip, chrome_strip, shifter):
        parent_to(o, root)
    add_steering_wheel(root, m, rim_mat=m["walnut"])
    finish(root, aid)


def build_interior_sport_bucket():
    aid = "mod_interior_sport_bucket"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    objs = []
    for side in (-1, 1):
        sx = side * 1.32
        objs.append(add_pillowy_box(f"Interior_BucketBase_{side}", (1.65, 1.58, 0.48), (sx, 0.24, 0.34), m["charcoal"], bevel_width=0.12, segments=4))
        bk = add_pillowy_box(f"Interior_BucketBack_{side}", (1.58, 0.38, 1.72), (sx, 0.90, 1.24), m["charcoal"], bevel_width=0.12, segments=4)
        bk.rotation_euler = (math.radians(-12), 0, 0)
        objs.append(bk)
        objs.append(add_pillowy_box(f"Accent_Bolster_L_{side}", (0.24, 0.44, 1.35), (sx - 0.72, 0.76, 1.14), m["red"], bevel_width=0.08, segments=3))
        objs.append(add_pillowy_box(f"Accent_Bolster_R_{side}", (0.24, 0.44, 1.35), (sx + 0.72, 0.76, 1.14), m["red"], bevel_width=0.08, segments=3))
    console = add_pillowy_box("Interior_CenterConsole", (0.76, 2.35, 0.76), (0, -0.15, 0.42), m["dash"], bevel_width=0.10, segments=4)
    s_tilt = math.radians(-12)
    s_len = 0.56
    s_c = (0, -0.68, 0.96)
    shifter = add_cylinder("Hardware_SportShifter", 0.032, s_len, s_c, rot_euler=(s_tilt, 0, 0), mat=m["chrome"])
    # Exact tip alignment on tilted shaft: y_tip = cy - (L/2)*sin(tilt), z_tip = cz + (L/2)*cos(tilt)
    knob = add_pillowy_box(
        "Accent_ShiftKnob",
        (0.14, 0.14, 0.14),
        (0, s_c[1] - (s_len * 0.5 + 0.05) * math.sin(s_tilt), s_c[2] + (s_len * 0.5 + 0.05) * math.cos(s_tilt)),
        m["red"],
        bevel_width=0.065,
        segments=5,
    )
    knob.rotation_euler = (s_tilt, 0, 0)
    dash = add_pillowy_box("Interior_SportDash", (4.92, 0.82, dash_box(1.91)[0]), (0, -1.52, dash_box(1.91)[1]), m["dash"], bevel_width=0.14, segments=4)
    stripe = add_pillowy_box("Accent_DashStripe", (4.65, 0.08, 0.10), (0, -1.10, 1.58), m["red"], bevel_width=0.03, segments=2)
    objs.extend([console, shifter, knob, dash, stripe])
    for o in objs:
        parent_to(o, root)
    add_steering_wheel(root, m, rim_mat=m["charcoal"])
    finish(root, aid)


def build_interior_luxury_lounge():
    aid = "mod_interior_luxury_lounge"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    objs = []
    for side in (-1, 1):
        sx = side * 1.36
        objs.append(add_pillowy_box(f"Interior_CaptBase_{side}", (1.78, 1.65, 0.56), (sx, 0.25, 0.38), m["cream"], bevel_width=0.16, segments=4))
        bk = add_pillowy_box(f"Interior_CaptBack_{side}", (1.72, 0.46, 1.78), (sx, 0.92, 1.28), m["cream"], bevel_width=0.16, segments=4)
        bk.rotation_euler = (math.radians(-11), 0, 0)
        objs.append(bk)
        objs.append(add_cylinder(f"Hardware_CaptPostL_{side}", 0.028, 0.32, (sx - 0.18, 1.12, 1.98), rot_euler=(math.radians(-11), 0, 0), mat=m["chrome"]))
        objs.append(add_cylinder(f"Hardware_CaptPostR_{side}", 0.028, 0.32, (sx + 0.18, 1.12, 1.98), rot_euler=(math.radians(-11), 0, 0), mat=m["chrome"]))
        hr = add_pillowy_box(f"Interior_Headrest_{side}", (0.76, 0.30, 0.44), (sx, 1.16, 2.18), m["cream"], bevel_width=0.11, segments=4)
        hr.rotation_euler = (math.radians(-11), 0, 0)
        objs.append(hr)
    armrest = add_pillowy_box("Interior_ArmrestConsole", (0.86, 2.25, 0.92), (0, -0.05, 0.50), m["walnut"], bevel_width=0.14, segments=4)
    dash = add_pillowy_box("Interior_LuxuryDash", (4.94, 0.84, dash_box(1.93)[0]), (0, -1.52, dash_box(1.93)[1]), m["walnut"], bevel_width=0.16, segments=4)
    screen = add_pillowy_box("Accent_Infotainment", (1.25, 0.08, 0.52), (0, -1.08, 1.72), m["screen"], bevel_width=0.03, segments=3)
    objs.extend([armrest, dash, screen])
    for o in objs:
        parent_to(o, root)
    add_steering_wheel(root, m, rim_mat=m["walnut"])
    finish(root, aid)


def build_interior_work_utility():
    aid = "mod_interior_work_utility"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    mat_floor = add_pillowy_box("Accent_RubberMat", (4.70, 2.55, 0.08), (0, -0.35, 0.05), m["dash"], bevel_width=0.02, segments=2)
    base = add_pillowy_box("Interior_WorkBench", (4.65, 1.50, 0.52), (0, 0.25, 0.34), m["charcoal"], bevel_width=0.12, segments=4)
    back = add_pillowy_box("Interior_WorkBack", (4.65, 0.42, 1.52), (0, 0.88, 1.14), m["charcoal"], bevel_width=0.12, segments=4)
    back.rotation_euler = (math.radians(8), 0, 0)
    dash = add_pillowy_box("Interior_WorkDash", (4.90, 0.78, dash_box(1.91)[0]), (0, -1.52, dash_box(1.91)[1]), m["charcoal"], bevel_width=0.12, segments=4)
    radio = add_pillowy_box("Hardware_CBRadio", (0.72, 0.44, 0.30), (0, -1.24, 2.02), m["dash"], bevel_width=0.05, segments=3)
    grab = add_cylinder("Hardware_GrabHandle", 0.045, 0.95, (-1.42, -1.06, 1.66), rot_euler=(0, math.radians(90), 0), mat=m["chrome"])
    shifter = add_cylinder("Hardware_FloorShift", 0.04, 0.92, (-0.18, -0.62, 0.65), rot_euler=(math.radians(-10), 0, 0), mat=m["chrome"])
    for o in (mat_floor, base, back, dash, radio, grab, shifter):
        parent_to(o, root)
    add_steering_wheel(root, m, rim_mat=m["dash"])
    finish(root, aid)


def main():
    builders = [
        build_interior_classic_bench,
        build_interior_sport_bucket,
        build_interior_luxury_lounge,
        build_interior_work_utility,
    ]
    run_builders(builders)
    print(f"[phase12_vehicles] Built {len(builders)} swappable vehicle interiors.")


if __name__ == "__main__":
    main()
