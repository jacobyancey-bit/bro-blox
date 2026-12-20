import os
import sys
import math
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (  # noqa: E402
    reset_scene, make_mat, add_pillowy_box, add_cylinder,
    add_empty, add_collider_box, parent_to, export_glb,
)

OUT = os.path.join(REPO_ROOT, "public", "models", "phase12_vehicles")
os.makedirs(OUT, exist_ok=True)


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


def add_steering_wheel(root, m, x=1.30, y=-1.02, z=1.78, rim_mat=None):
    col = add_cylinder("Hardware_SteerCol", 0.11, 0.95, (x, y - 0.32, z - 0.12), rot_euler=(math.radians(68), 0, 0), mat=m["dash"])
    parent_to(col, root)

    # Outer mount holds the 68° column tilt at the exact left-hand-drive steering hub position
    mount = add_empty("Steering_Column_Mount", (x, y + 0.12, z + 0.06), rot_euler=(math.radians(68), 0, 0))
    parent_to(mount, root)

    # Inner pivot sits at (0,0,0) inside mount with zero rest rotation so spinning it rotates strictly in place
    pivot = add_empty("Steering_Wheel_Pivot", (0, 0, 0))
    pivot.parent = mount

    hub = add_cylinder("Hardware_SteerHub", 0.15, 0.14, (0, 0, 0), mat=m["chrome"])
    spoke_h = add_pillowy_box("Hardware_SteerSpoke_H", (0.82, 0.08, 0.06), (0, 0, 0), m["chrome"], bevel_width=0.02, segments=2)
    spoke_v = add_pillowy_box("Hardware_SteerSpoke_V", (0.09, 0.42, 0.06), (0, -0.20, 0), m["chrome"], bevel_width=0.02, segments=2)
    top_mark = add_pillowy_box("Accent_SteerTopMark", (0.10, 0.11, 0.12), (0, 0.44, 0), m["red"], bevel_width=0.02, segments=2)
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.44,
        minor_radius=0.055,
        major_segments=28,
        minor_segments=12,
        location=(0, 0, 0),
    )
    rim = bpy.context.active_object
    rim.name = "Hardware_SteeringWheel"
    rim.data.polygons.foreach_set("use_smooth", [True] * len(rim.data.polygons))
    rim.data.materials.append(rim_mat or m["dash"])
    # Direct parent (identity parent inverse) keeps every wheel piece centered at (0,0,0) on Steering_Wheel_Pivot
    for o in (hub, spoke_h, spoke_v, top_mark, rim):
        o.parent = pivot

    # First-person cockpit details: hooded speedometer/tachometer cluster, turn-signal stalk,
    # footwell gas/brake pedals, HVAC vents, overhead rearview mirror & sun visors
    hood = add_pillowy_box("Interior_GaugeHood", (1.28, 0.42, 0.36), (x, y - 0.38, z + 0.14), m["dash"], bevel_width=0.07, segments=3)
    speedo = add_cylinder("Accent_SpeedoDial", 0.17, 0.04, (x + 0.24, y - 0.18, z + 0.12), rot_euler=(math.radians(90), 0, 0), mat=m["screen"])
    tach = add_cylinder("Accent_TachDial", 0.15, 0.04, (x - 0.22, y - 0.18, z + 0.12), rot_euler=(math.radians(90), 0, 0), mat=m["screen"])
    stalk = add_cylinder("Hardware_TurnStalk", 0.022, 0.36, (x + 0.22, y - 0.06, z + 0.04), rot_euler=(0, math.radians(78), 0), mat=m["dash"])
    pedal_gas = add_pillowy_box("Hardware_Pedal_Gas", (0.14, 0.06, 0.32), (x - 0.26, y - 0.42, 0.34), m["chrome"], bevel_width=0.02, segments=2)
    pedal_brk = add_pillowy_box("Hardware_Pedal_Brake", (0.24, 0.06, 0.22), (x + 0.06, y - 0.42, 0.40), m["chrome"], bevel_width=0.02, segments=2)
    vent_l = add_pillowy_box("Accent_Vent_L", (0.36, 0.08, 0.16), (x + 0.88, y - 0.12, z - 0.04), m["dash"], bevel_width=0.02, segments=2)
    vent_c = add_pillowy_box("Accent_Vent_C", (0.48, 0.08, 0.16), (0.0, y - 0.12, z - 0.04), m["dash"], bevel_width=0.02, segments=2)
    mirror_arm = add_cylinder("Hardware_MirrorArm", 0.03, 0.34, (0.0, y - 0.22, 3.12), rot_euler=(math.radians(25), 0, 0), mat=m["dash"])
    mirror_box = add_pillowy_box("Hardware_RearviewMirror", (0.86, 0.10, 0.24), (0.0, y - 0.12, 2.94), m["dash"], bevel_width=0.03, segments=3)
    mirror_glass = add_pillowy_box("Mirror_Surface_Rearview", (0.78, 0.03, 0.18), (0.0, y - 0.06, 2.94), m["chrome"], bevel_width=0.01, segments=2)
    visor_l = add_pillowy_box("Interior_Visor_L", (1.45, 0.48, 0.07), (x, y - 0.16, 3.24), m["dash"], bevel_width=0.02, segments=2)
    visor_r = add_pillowy_box("Interior_Visor_R", (1.45, 0.48, 0.07), (-x, y - 0.16, 3.24), m["dash"], bevel_width=0.02, segments=2)
    for o in (hood, speedo, tach, stalk, pedal_gas, pedal_brk, vent_l, vent_c, mirror_arm, mirror_box, mirror_glass, visor_l, visor_r):
        parent_to(o, root)


def finish(root, aid):
    parent_to(add_collider_box("Collider_Box_01", (4.9, 3.2, 2.3), (0, -0.1, 1.15)), root)
    export_glb(os.path.join(OUT, f"{aid}.glb"))


def build_interior_classic_bench():
    aid = "mod_interior_classic_bench"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    # Full-width cozy bench seat
    base = add_pillowy_box("Interior_BenchBase", (4.70, 1.55, 0.56), (0, 0.25, 0.36), m["tan"], bevel_width=0.14, segments=4)
    back = add_pillowy_box("Interior_BenchBack", (4.70, 0.44, 1.55), (0, 0.90, 1.16), m["tan"], bevel_width=0.14, segments=4)
    back.rotation_euler = (math.radians(10), 0, 0)
    # Vintage cream + wood dash
    dash = add_pillowy_box("Interior_Dash", (4.92, 0.78, 0.72), (0, -1.52, 1.54), m["cream"], bevel_width=0.14, segments=4)
    wood_strip = add_pillowy_box("Interior_DashTrim", (4.70, 0.12, 0.26), (0, -1.12, 1.56), m["walnut"], bevel_width=0.04, segments=3)
    gauge1 = add_cylinder("Hardware_Gauge_01", 0.16, 0.08, (1.52, -1.10, 1.66), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    gauge2 = add_cylinder("Hardware_Gauge_02", 0.16, 0.08, (1.06, -1.10, 1.66), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    shifter = add_cylinder("Hardware_ColumnShift", 0.03, 0.55, (0.98, -1.10, 1.72), rot_euler=(0, math.radians(-52), 0), mat=m["chrome"])
    for o in (base, back, dash, wood_strip, gauge1, gauge2, shifter):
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
        bk.rotation_euler = (math.radians(12), 0, 0)
        objs.append(bk)
        objs.append(add_pillowy_box(f"Accent_Bolster_L_{side}", (0.24, 0.44, 1.35), (sx - 0.72, 0.76, 1.14), m["red"], bevel_width=0.08, segments=3))
        objs.append(add_pillowy_box(f"Accent_Bolster_R_{side}", (0.24, 0.44, 1.35), (sx + 0.72, 0.76, 1.14), m["red"], bevel_width=0.08, segments=3))
    console = add_pillowy_box("Interior_CenterConsole", (0.76, 2.35, 0.76), (0, -0.15, 0.42), m["dash"], bevel_width=0.10, segments=4)
    shifter = add_cylinder("Hardware_SportShifter", 0.045, 0.56, (0, -0.68, 0.96), rot_euler=(math.radians(-12), 0, 0), mat=m["chrome"])
    knob = add_pillowy_box("Accent_ShiftKnob", (0.14, 0.14, 0.14), (0, -0.74, 1.24), m["red"], bevel_width=0.05, segments=3)
    dash = add_pillowy_box("Interior_SportDash", (4.92, 0.82, 0.74), (0, -1.52, 1.54), m["dash"], bevel_width=0.14, segments=4)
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
        bk.rotation_euler = (math.radians(10), 0, 0)
        objs.append(bk)
        objs.append(add_pillowy_box(f"Interior_Headrest_{side}", (0.76, 0.30, 0.46), (sx, 1.06, 2.24), m["cream"], bevel_width=0.10, segments=4))
    armrest = add_pillowy_box("Interior_ArmrestConsole", (0.86, 2.25, 0.92), (0, -0.05, 0.50), m["walnut"], bevel_width=0.14, segments=4)
    dash = add_pillowy_box("Interior_LuxuryDash", (4.94, 0.84, 0.78), (0, -1.52, 1.54), m["walnut"], bevel_width=0.16, segments=4)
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
    dash = add_pillowy_box("Interior_WorkDash", (4.90, 0.78, 0.74), (0, -1.52, 1.54), m["charcoal"], bevel_width=0.12, segments=4)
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
    for b in builders:
        b()
    print(f"[phase12_vehicles] Built {len(builders)} swappable vehicle interiors.")


if __name__ == "__main__":
    main()
