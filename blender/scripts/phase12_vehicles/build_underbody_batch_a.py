"""
Hearth & Beam — Phase 12 Modular Vehicle Underbody & Mechanical Batch A (18 Physical Parts):
- Suspension Kits (4): stock coilover, off-road lift, sport lowered, heavy leaf spring
- Brake Kits (3): stock disc, slotted sport rotor/caliper, heavy-duty 6-piston caliper
- Exhaust Systems (4): stock single, dual chrome rear, side-exit sport, off-road stack
- Engine Bay (4): aluminum radiator, 12V battery, cold air intake, blower supercharger
- Driveline & Fuel (3): steel driveshaft, standard fuel tank, extended long-range fuel tank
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
    add_empty, add_collider_box, parent_to, export_glb,
)
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import pipe_route, built_socket, write_product_sheet  # noqa: E402  (connector generator helpers)
import standards  # noqa: E402  (SSOT: stock tubes, materials)

OUT = os.path.join(REPO_ROOT, "public", "models", "phase12_vehicles")
os.makedirs(OUT, exist_ok=True)


def mats():
    return {
        "steel": make_mat("Body_Steel_Dark", (0.20, 0.22, 0.24, 1.0), roughness=0.52, metallic=0.72),
        "chrome": make_mat("Hardware_Chrome", (0.84, 0.86, 0.90, 1.0), roughness=0.18, metallic=0.92),
        "alu": make_mat("Hardware_Aluminum", (0.72, 0.75, 0.79, 1.0), roughness=0.34, metallic=0.86),
        "red": make_mat("Accent_Perf_Red", (0.80, 0.14, 0.14, 1.0), roughness=0.36, metallic=0.25),
        "yellow": make_mat("Accent_Offroad_Yellow", (0.94, 0.72, 0.10, 1.0), roughness=0.38),
        "blue": make_mat("Accent_Sport_Blue", (0.16, 0.44, 0.82, 1.0), roughness=0.38),
        "rubber": make_mat("Accent_Rubber_Black", (0.12, 0.13, 0.14, 1.0), roughness=0.84),
        "copper": make_mat("Hardware_Exhaust_Heat", (0.64, 0.54, 0.42, 1.0), roughness=0.38, metallic=0.82),
    }


# --- 1. Suspension Kits (4) ---
def _build_coil_susp(aid, spring_key, height=1.25, radius=0.22):
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    objs = []
    for side in (-1, 1):
        sx = side * 2.35
        objs.append(add_cylinder(f"Hardware_ShockBody_{side}", 0.10, height, (sx, 0, height * 0.5), mat=m["alu"]))
        objs.append(add_cylinder(f"Hardware_ShockRod_{side}", 0.05, height * 0.45, (sx, 0, height * 0.85), mat=m["chrome"]))
        for c in range(5):
            objs.append(add_cylinder(f"Accent_Coil_{side}_{c}", radius, 0.08, (sx, 0, 0.22 + c * (height * 0.15)), mat=m[spring_key]))
        objs.append(add_pillowy_box(f"Body_ControlArm_{side}", (1.15, 0.34, 0.14), (side * 1.85, 0, 0.12), m["steel"], bevel_width=0.04, segments=3))
    sway = add_cylinder("Hardware_SwayBar", 0.055, 4.4, (0, -0.35, 0.24), rot_euler=(0, math.radians(90), 0), mat=m[spring_key])
    objs.append(sway)
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (5.2, 0.9, height + 0.15), (0, -0.1, height * 0.5))


def build_susp_stock_coil():
    _build_coil_susp("mod_susp_stock_coil", "steel", 1.15, 0.20)


def build_susp_offroad_lift():
    _build_coil_susp("mod_susp_offroad_lift", "yellow", 1.55, 0.25)


def build_susp_sport_lowered():
    _build_coil_susp("mod_susp_sport_lowered", "red", 0.92, 0.21)


def build_susp_heavy_leaf():
    aid = "mod_susp_heavy_leaf"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    objs = []
    for side in (-1, 1):
        sx = side * 2.15
        for leaf in range(3):
            objs.append(add_pillowy_box(f"Body_Leaf_{side}_{leaf}", (0.24, 3.8 - leaf * 0.7, 0.08), (sx, 0, 0.24 + leaf * 0.08), m["steel"], bevel_width=0.02, segments=3))
        objs.append(add_cylinder(f"Hardware_LeafShock_{side}", 0.11, 1.25, (sx + side * 0.28, 0.25, 0.72), rot_euler=(math.radians(14), 0, 0), mat=m["blue"]))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (5.0, 3.9, 1.4), (0, 0, 0.65))


# --- 2. Brake Kits (3) ---
def _build_brake(aid, caliper_key, rotor_r=0.58, cal_scale=1.0):
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    rotor = add_cylinder("Hardware_BrakeRotor", rotor_r, 0.09, (0, 0, 0), rot_euler=(0, math.radians(90), 0), mat=m["alu"])
    hat = add_cylinder("Hardware_RotorHat", rotor_r * 0.48, 0.16, (0, 0, 0), rot_euler=(0, math.radians(90), 0), mat=m["steel"])
    caliper = add_pillowy_box("Accent_BrakeCaliper", (0.22 * cal_scale, 0.34 * cal_scale, 0.56 * cal_scale), (0, -rotor_r * 0.74, 0.12), m[caliper_key], bevel_width=0.05, segments=4)
    for o in (rotor, hat, caliper):
        parent_to(o, root)
    finish(root, aid, (0.30, rotor_r * 2.1, rotor_r * 2.1), (0, 0, 0))


def build_brake_disc_stock():
    _build_brake("mod_brake_disc_stock", "steel", 0.54, 0.90)


def build_brake_slotted_sport():
    _build_brake("mod_brake_slotted_sport", "red", 0.62, 1.10)


def build_brake_heavy_caliper():
    _build_brake("mod_brake_heavy_caliper", "yellow", 0.66, 1.22)


# --- 3. Exhaust Systems (4) ---
def build_exhaust_stock_single():
    aid = "mod_exhaust_stock_single"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    pipe_f = add_cylinder("Hardware_HeaderPipe", 0.10, 4.2, (0.65, -2.8, 0.22), rot_euler=(math.radians(90), 0, 0), mat=m["copper"])
    muffler = add_pillowy_box("Hardware_MufflerBox", (0.72, 2.20, 0.42), (0.75, 0.6, 0.24), m["alu"], bevel_width=0.08, segments=4)
    tail = add_cylinder("Hardware_Tailpipe", 0.11, 5.2, (1.15, 4.2, 0.22), rot_euler=(math.radians(90), 0, 0), mat=m["alu"])
    tip = add_cylinder("Hardware_ExhaustTip", 0.14, 0.55, (1.15, 6.95, 0.22), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    inlet = add_empty("Socket_ExhaustInlet", (0.65, -4.9, 0.22))   # header pipe front end (pipe runs +Y from here)
    for o in (pipe_f, muffler, tail, tip, inlet):
        parent_to(o, root)
    finish(root, aid, (1.6, 12.2, 0.55), (0.85, 1.2, 0.26))


# Downpipes are generated per chassis: engine Socket_ExhaustOutlet -> exhaust Socket_ExhaustInlet, both read from the
# promoted audits of the real GLBs, placed through the chassis sockets. Exported with origin = chassis Socket_Exhaust.
DOWNPIPES = {
    "mod_exhaust_downpipe_sedan": ("base_chassis_car_sedan", "mod_engine_inline4", "mod_exhaust_stock_single"),
    "mod_exhaust_downpipe_van": ("base_chassis_van", "mod_engine_inline4", "mod_exhaust_stock_single"),
}
DOWNPIPE_STOCK = "exhaust_2_5in_16ga"   # raw material -> stock: 2.5 in OD 16 ga aluminized tube (part_families SINGLE-2.5)
FLANGE_R = 0.15
FLANGE_LB = 1.2                          # each 3/8 in steel flange


def _build_downpipe(aid):
    chassis, engine, exhaust = DOWNPIPES[aid]
    add = lambda a, b: tuple(x + y for x, y in zip(a, b))  # noqa: E731
    out = add(built_socket(chassis, "Socket_Engine"), built_socket(engine, "Socket_ExhaustOutlet"))
    ex_origin = built_socket(chassis, "Socket_Exhaust")
    inl = add(ex_origin, built_socket(exhaust, "Socket_ExhaustInlet"))
    # route (chassis coords): out of the turbo (+X), drop outboard of the block through the floor pass-through,
    # turn inboard at header height, then forward-to-back into the header's front end (header runs +Y).
    drop_x = out[0] + 0.17
    approach_y = inl[1] - 0.25
    pts = [out, (drop_x, out[1], out[2]), (drop_x, approach_y, inl[2]), (inl[0], approach_y, inl[2]), inl]
    if abs(out[1] - approach_y) > 1e-3:      # vertical drop first, then run along Y below the floor
        pts = [out, (drop_x, out[1], out[2]), (drop_x, out[1], inl[2]), (drop_x, approach_y, inl[2]), (inl[0], approach_y, inl[2]), inl]
    pts = [p for i, p in enumerate(pts) if i == 0 or any(abs(a - b) > 1e-4 for a, b in zip(p, pts[i - 1]))]
    local = [tuple(a - b for a, b in zip(p, ex_origin)) for p in pts]
    tube = standards.tube(DOWNPIPE_STOCK)
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    objs = pipe_route("Hardware_Downpipe", local, tube["radius_ft"], mat=m["copper"])
    objs.append(add_cylinder("Hardware_DownpipeFlange_Turbo", FLANGE_R, 0.05, (local[0][0] + 0.025, local[0][1], local[0][2]),
                             rot_euler=(0, math.radians(90), 0), mat=m["steel"]))
    objs.append(add_cylinder("Hardware_DownpipeFlange_Header", FLANGE_R, 0.05, (local[-1][0], local[-1][1] - 0.025, local[-1][2]),
                             rot_euler=(math.radians(90), 0, 0), mat=m["steel"]))
    for o in objs:
        parent_to(o, root)
    length = sum(sum((a - b) ** 2 for a, b in zip(p, q)) ** 0.5 for p, q in zip(local, local[1:]))
    mass = length * tube["lb_per_ft"] + 2 * FLANGE_LB
    print(f"[downpipe] {aid}: {len(local)} points, {length:.2f} ft of {DOWNPIPE_STOCK}, {mass:.1f} lb")
    finish(root, aid)
    write_product_sheet(aid, {"factory": "connector", "mass_lb": round(mass, 2),
                              "stock": [{"id": DOWNPIPE_STOCK, "length_ft": round(length, 3), "lb": round(length * tube["lb_per_ft"], 2)}],
                              "interfaces": {"from": f"{engine}.Socket_ExhaustOutlet", "to": f"{exhaust}.Socket_ExhaustInlet"},
                              "route_points": [[round(c, 4) for c in p] for p in local]})


def build_exhaust_downpipe_sedan():
    _build_downpipe("mod_exhaust_downpipe_sedan")


def build_exhaust_downpipe_van():
    _build_downpipe("mod_exhaust_downpipe_van")


def build_exhaust_dual_chrome():
    aid = "mod_exhaust_dual_chrome"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    objs = []
    for side in (-1, 1):
        sx = side * 1.15
        objs.append(add_cylinder(f"Hardware_DualPipe_{side}", 0.10, 9.8, (sx, 0.8, 0.22), rot_euler=(math.radians(90), 0, 0), mat=m["copper"]))
        objs.append(add_pillowy_box(f"Hardware_DualMuffler_{side}", (0.62, 1.95, 0.38), (sx, 1.0, 0.24), m["alu"], bevel_width=0.08, segments=4))
        objs.append(add_cylinder(f"Hardware_DualTip_{side}", 0.16, 0.72, (sx, 6.95, 0.22), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"]))
    xpipe = add_pillowy_box("Hardware_XPipe", (2.2, 0.55, 0.18), (0, -1.6, 0.22), m["copper"], bevel_width=0.04, segments=3)
    objs.append(xpipe)
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (3.0, 12.2, 0.55), (0, 1.2, 0.26))


def build_exhaust_side_exit():
    aid = "mod_exhaust_side_exit"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    objs = []
    for side in (-1, 1):
        objs.append(add_cylinder(f"Hardware_SidePipe_{side}", 0.10, 4.4, (side * 1.0, -1.4, 0.22), rot_euler=(math.radians(90), 0, 0), mat=m["copper"]))
        objs.append(add_pillowy_box(f"Hardware_SideMuffler_{side}", (0.56, 1.65, 0.34), (side * 1.2, 1.2, 0.24), m["alu"], bevel_width=0.07, segments=4))
        objs.append(add_cylinder(f"Hardware_SideOut_{side}", 0.14, 1.95, (side * 2.15, 2.2, 0.24), rot_euler=(0, math.radians(90), 0), mat=m["chrome"]))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (6.2, 6.5, 0.50), (0, -0.5, 0.25))


def build_exhaust_offroad_stack():
    aid = "mod_exhaust_offroad_stack"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    objs = []
    for side in (-1, 1):
        sx = side * 2.15
        objs.append(add_cylinder(f"Hardware_StackBase_{side}", 0.11, 4.8, (sx * 0.5, -1.0, 0.24), rot_euler=(math.radians(90), 0, 0), mat=m["copper"]))
        objs.append(add_cylinder(f"Hardware_StackPipe_{side}", 0.16, 4.6, (sx, 1.25, 2.45), mat=m["chrome"]))
        objs.append(add_cylinder(f"Hardware_StackTip_{side}", 0.19, 0.55, (sx, 1.25, 4.85), mat=m["chrome"]))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (4.8, 5.2, 5.2), (0, 0.2, 2.6))


# --- 4. Engine Bay Parts (4) ---
def build_engine_radiator():
    aid = "mod_engine_radiator"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    core = add_pillowy_box("Hardware_RadCore", (3.20, 0.24, 1.38), (0, 0, 0.72), m["alu"], bevel_width=0.04, segments=3)
    top_tank = add_pillowy_box("Body_RadTopTank", (3.32, 0.34, 0.18), (0, 0, 1.44), m["steel"], bevel_width=0.05, segments=3)
    cap = add_cylinder("Hardware_RadCap", 0.11, 0.08, (0.95, 0, 1.56), mat=m["chrome"])
    fan = add_cylinder("Accent_RadFanShroud", 0.58, 0.14, (0, 0.16, 0.72), rot_euler=(math.radians(90), 0, 0), mat=m["rubber"])
    for o in (core, top_tank, cap, fan):
        parent_to(o, root)
    finish(root, aid, (3.4, 0.52, 1.65), (0, 0.05, 0.82))


def build_engine_battery():
    aid = "mod_engine_battery"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    case = add_pillowy_box("Body_BatteryCase", (0.92, 0.64, 0.72), (0, 0, 0.36), m["rubber"], bevel_width=0.05, segments=3)
    top = add_pillowy_box("Accent_BatteryTop", (0.94, 0.66, 0.12), (0, 0, 0.74), m["red"], bevel_width=0.03, segments=3)
    pos = add_cylinder("Hardware_Post_Pos", 0.045, 0.12, (0.28, -0.16, 0.84), mat=m["red"])
    neg = add_cylinder("Hardware_Post_Neg", 0.045, 0.12, (-0.28, -0.16, 0.84), mat=m["chrome"])
    for o in (case, top, pos, neg):
        parent_to(o, root)
    finish(root, aid, (0.98, 0.70, 0.92), (0, 0, 0.46))


def build_engine_cold_air_intake():
    aid = "mod_engine_cold_air_intake"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    tube = add_cylinder("Hardware_IntakeTube", 0.14, 1.65, (0, 0, 0.32), rot_euler=(0, math.radians(90), 0), mat=m["chrome"])
    cone = add_cylinder("Accent_ConeFilter", 0.24, 0.58, (-1.05, 0, 0.32), rot_euler=(0, math.radians(90), 0), mat=m["red"])
    coupler = add_cylinder("Accent_SiliconeCoupler", 0.16, 0.22, (0.78, 0, 0.32), rot_euler=(0, math.radians(90), 0), mat=m["blue"])
    for o in (tube, cone, coupler):
        parent_to(o, root)
    finish(root, aid, (2.3, 0.54, 0.58), (-0.15, 0, 0.32))


def build_engine_supercharger():
    aid = "mod_engine_supercharger"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    case = add_pillowy_box("Hardware_BlowerCase", (1.25, 1.48, 0.62), (0, 0, 0.34), m["alu"], bevel_width=0.10, segments=4)
    scoop = add_pillowy_box("Hardware_BlowerScoop", (1.12, 1.15, 0.42), (0, -0.05, 0.84), m["chrome"], bevel_width=0.10, segments=4)
    butterflies = [add_cylinder(f"Accent_Butterfly_{i}", 0.14, 0.08, (-0.30 + i * 0.30, -0.62, 0.84), rot_euler=(math.radians(90), 0, 0), mat=m["red"]) for i in range(3)]
    pulley = add_cylinder("Hardware_BlowerPulley", 0.22, 0.16, (0, -0.84, 0.34), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"])
    for o in (case, scoop, pulley, *butterflies):
        parent_to(o, root)
    finish(root, aid, (1.35, 1.85, 1.10), (0, -0.08, 0.55))


# --- 5. Driveline & Fuel Tanks (3) ---
def build_driveline_driveshaft():
    aid = "mod_driveline_driveshaft"
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    shaft = add_cylinder("Hardware_Driveshaft", 0.13, 6.4, (0, 0, 0.16), rot_euler=(math.radians(90), 0, 0), mat=m["steel"])
    u1 = add_pillowy_box("Hardware_UJoint_F", (0.30, 0.30, 0.30), (0, -3.25, 0.16), m["chrome"], bevel_width=0.06, segments=3)
    u2 = add_pillowy_box("Hardware_UJoint_R", (0.30, 0.30, 0.30), (0, 3.25, 0.16), m["chrome"], bevel_width=0.06, segments=3)
    for o in (shaft, u1, u2):
        parent_to(o, root)
    finish(root, aid, (0.36, 6.85, 0.36), (0, 0, 0.16))


def _build_fuel_tank(aid, length, mat_key):
    reset_scene()
    m = mats()
    root = add_empty(aid, (0, 0, 0))
    tank = add_pillowy_box("Body_FuelTank", (1.65, length, 0.72), (0, 0, 0.38), m[mat_key], bevel_width=0.12, segments=4)
    strap_f = add_pillowy_box("Hardware_TankStrap_F", (1.72, 0.14, 0.78), (0, -length * 0.28, 0.38), m["steel"], bevel_width=0.02, segments=2)
    strap_r = add_pillowy_box("Hardware_TankStrap_R", (1.72, 0.14, 0.78), (0, length * 0.28, 0.38), m["steel"], bevel_width=0.02, segments=2)
    # Filler neck runs sideways out of the tank's left face, below the tank top, so the tank can sit flush under a
    # floor pan (it used to rise through the floor). The body-side filler door connects to its end.
    filler = add_cylinder("Hardware_FuelFillerNeck", 0.09, 0.55, (-(0.825 + 0.25), 0.35, 0.55), rot_euler=(0, math.radians(90), 0), mat=m["rubber"])
    for o in (tank, strap_f, strap_r, filler):
        parent_to(o, root)
    finish(root, aid, (2.0, length + 0.15, 0.80), (-0.17, 0, 0.39))


def build_fuel_tank_std():
    _build_fuel_tank("mod_fuel_tank_std", 2.85, "steel")


def build_fuel_tank_extended():
    _build_fuel_tank("mod_fuel_tank_extended", 4.45, "alu")


def main():
    builders = [
        build_susp_stock_coil,
        build_susp_offroad_lift,
        build_susp_sport_lowered,
        build_susp_heavy_leaf,
        build_brake_disc_stock,
        build_brake_slotted_sport,
        build_brake_heavy_caliper,
        build_exhaust_stock_single,
        build_exhaust_downpipe_sedan,
        build_exhaust_downpipe_van,
        build_exhaust_dual_chrome,
        build_exhaust_side_exit,
        build_exhaust_offroad_stack,
        build_engine_radiator,
        build_engine_battery,
        build_engine_cold_air_intake,
        build_engine_supercharger,
        build_driveline_driveshaft,
        build_fuel_tank_std,
        build_fuel_tank_extended,
    ]
    run_builders(builders)
    print(f"[phase12_vehicles] Built {len(builders)} Batch A underbody & mechanical parts.")


if __name__ == "__main__":
    main()
