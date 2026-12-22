"""
Hearth & Beam - forklift + loading dock factory (golden rule G1, night backlog "forklift_dock"). Fictional make only (L2):
"HB LIFTWORKS". Sizes, capacities and the dock procedures come from assets/standards/dock_standards.json; the
game runs the same numbers in src/engine/dockOps.ts (capacity derate, leveler grade, step-by-step loading).

  forklifts  LPG counterbalance (class V), electric 3-wheel (class I), stand-up reach truck (class II), walkie electric
             pallet jack and manual pallet jack (class III). OPERATIONAL: Mast_Outer / Mast_Inner / Carriage /
             Fork_L / Fork_R are separate parts with Mount_Carriage (lift travel along +Z up to lift_in) and
             Mount_Mast_Pivot (tilt about X), so the game animates lift + tilt; Capacity_Plate carries the rating
  dock       hydraulic pit leveler 6x8 + edge-of-dock leveler, 9x10 sectional dock door, molded bumper, RIG-hook
             vehicle restraint with its red/green communication light, foam dock seal, wheel chock, trailer stand,
             LED dock light
Frames: feet, +Z up, front (forks / dock face) toward -Y, origin on the ground at the footprint centre; dock items
sit on the dock face plane y = 0 with the dock floor at z = 48 in where they mount to the building.

ID TABLE (script_declares_asset needs the literals):
  "forklift_lpg_5000" "forklift_electric_3w_4000" "forklift_reach_4500" "forklift_pallet_jack_electric_4500"
  "forklift_pallet_jack_manual_5500"
  "dock_leveler_hydraulic_6x8" "dock_leveler_edge_of_dock" "dock_door_sectional_9x10" "dock_bumper_rubber_4_5"
  "dock_restraint_rig_hook" "dock_seal_foam" "dock_wheel_chock" "dock_trailer_stand" "dock_light_led_arm"
  "dock_comm_light_red_green"
"""

import json
import math
import os
import sys

import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
import tires  # noqa: E402
from inch_kit import IN, bx, fx, rb, lz, lx, ly, cyl_prof, tube, disc, merge, wheel  # noqa: E402
from truck_body import lamp  # noqa: E402  - housed lamps (lamp inspection: no floating lights)

FACTORY = "dock"
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
D = json.load(open(os.path.join(ROOT, "assets/standards/dock_standards.json"), encoding="utf-8"))
FL, DK = D["forklifts"], D["dock"]
DOCK_ITEMS = {v["id"]: k for k, v in DK.items() if isinstance(v, dict) and "id" in v}
PRODUCTS = {**{a: a for a in FL}, **{a: a for a in DOCK_ITEMS}}
DOCK_Z = DK["dock_height_in"]


class Kit:
    def __init__(self, color=(0.95, 0.62, 0.05)):
        m = make_mat
        self.paint = m("Lift_Paint", (*color, 1), roughness=0.35, metallic=0.15)
        self.black = m("Lift_Black", (0.05, 0.05, 0.055, 1), roughness=0.6)
        self.steel = m("Lift_Steel", (0.4, 0.41, 0.43, 1), roughness=0.45, metallic=0.85)
        self.fork = m("Lift_Fork_Steel", (0.12, 0.12, 0.13, 1), roughness=0.5, metallic=0.6)
        self.chrome = m("Lift_Chrome", (0.86, 0.87, 0.89, 1), roughness=0.12, metallic=1.0)
        self.galv = m("Dock_Galvanized", (0.65, 0.66, 0.67, 1), roughness=0.45, metallic=0.8)
        self.yellow = m("Dock_SafetyYellow", (0.95, 0.78, 0.08, 1), roughness=0.4)
        self.rubber = m("Dock_Rubber", (0.04, 0.04, 0.04, 1), roughness=0.85)
        self.poly = m("Lift_Poly_Wheel", (0.85, 0.75, 0.3, 1), roughness=0.5)
        self.door = m("Dock_Door_Panel", (0.9, 0.9, 0.88, 1), roughness=0.4, metallic=0.3)
        self.glass = m("Dock_Glass", (0.2, 0.26, 0.3, 1), roughness=0.05, metallic=0.3)
        self.foam = m("Dock_Seal_Vinyl", (0.08, 0.08, 0.09, 1), roughness=0.7)
        self.wear = m("Dock_Seal_WearPleat", (0.95, 0.78, 0.08, 1), roughness=0.6)
        self.plate = m("Lift_Capacity_Plate", (0.85, 0.85, 0.82, 1), roughness=0.4, metallic=0.5)
        self.lpg = m("Lift_LPG_Tank", (0.9, 0.9, 0.88, 1), roughness=0.3, metallic=0.4)
        self.seat = m("Lift_Seat_Vinyl", (0.06, 0.06, 0.07, 1), roughness=0.55)
        self.belt = m("Lift_SeatBelt_Orange", (0.95, 0.45, 0.05, 1), roughness=0.6)
        self.lamp = m("Lift_Lamp_White", (1, 1, 0.95, 1), roughness=0.2, emission=(1, 1, 0.9, 1), emission_strength=2.0)
        self.amber = m("Lift_Lamp_Amber", (1, 0.55, 0.05, 1), roughness=0.3, emission=(1, 0.5, 0.05, 1), emission_strength=1.5)
        self.blue = m("Lift_Lamp_BlueSpot", (0.1, 0.3, 1.0, 1), roughness=0.3, emission=(0.1, 0.3, 1.0, 1), emission_strength=1.5)
        self.red = m("Dock_Lamp_Red", (0.85, 0.05, 0.04, 1), roughness=0.3, emission=(0.85, 0.02, 0.02, 1), emission_strength=1.5)
        self.green = m("Dock_Lamp_Green", (0.05, 0.8, 0.15, 1), roughness=0.3, emission=(0.02, 0.8, 0.1, 1), emission_strength=1.5)
        self.T = tires.TireKit()
        self.parts, self.marks = [], []

    def add(self, *obs):
        for o in obs:
            (self.parts.extend if isinstance(o, list) else self.parts.append)(o)
        return obs[0] if len(obs) == 1 else obs

    def mark(self, name, at_in, rot=(0, 0, 0)):
        self.marks.append(add_empty(name, tuple(a * IN for a in at_in), rot))


# --------------------------------------------------------------------------- forklift parts
def mast(k, s, y_face, h_low, width=36):
    """Two-stage (triple on the LPG) mast lowered for travel: outer + inner channels, crossbars, lift cylinder, chains,
    carriage with load backrest, forks. Mount_Carriage marks the carriage's lowered position; lift travels along +Z."""
    ym = y_face + 2.75                                                # carriage rides on the inner channels' front face
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        k.add(bx(f"Mast_Outer_Channel_{sd}", (3.5, 6, h_low), (sx * width / 2, ym + 3, h_low / 2 + 4), k.paint if s.get("paint_mast") else k.black, 0.4))
    k.add(merge("Mast_Outer", [bx(f"Mo{i}", (width, 4, 4), (0, ym + 3, 6 + i * (h_low - 8) / 2), k.black, 0.5) for i in range(3)]))
    for sx in (-1, 1):
        k.add(bx(f"Mast_Inner_Channel_{'L' if sx < 0 else 'R'}", (3, 4.5, h_low - 6), (sx * (width / 2 - 3.5), ym + 1, h_low / 2 + 6), k.black, 0.4))
    k.add(bx("Mast_Inner_Crosshead", (width - 6, 4, 4), (0, ym + 1, h_low + 2), k.black, 0.5))
    k.add(lz("Mast_Lift_Cylinder", cyl_prof(2.2, h_low - 10), k.chrome, (0, ym + 4, 4), segs=24))
    for sx in (-1, 1):                                                # leaf chains over the crosshead sheaves
        links = [fx(f"Ch{i}", (1.6, 0.6, 1.4), (sx * 8, ym - 0.5, 10 + i * 1.6), k.steel) for i in range(int((h_low - 12) / 1.6))]
        k.add(merge(f"Mast_Lift_Chain_{'L' if sx < 0 else 'R'}", links))
        k.add(lx(f"Mast_Chain_Sheave_{'L' if sx < 0 else 'R'}", cyl_prof(2.0, 1.6), k.steel, (sx * 8 - 0.8, ym, h_low + 2), segs=24))
    # carriage + load backrest + forks (lowered, forks 2 in off the floor)
    yc = y_face
    k.add(bx("Carriage_Plate", (width + 6, 3, 16), (0, yc, 12), k.black, 0.5))
    k.add(merge("Carriage_Load_Backrest", [bx(f"Lb{i}", (width + 6, 1.2, 1.2), (0, yc - 0.5, 22 + i * 7), k.black, 0.3) for i in range(5)]
                + [bx(f"Lbv{i}", (1.2, 1.2, 30), (-(width + 4) / 2 + i * (width + 4) / 5, yc - 0.5, 34), k.black, 0.3) for i in range(6)]))
    fl = s["fork_len_in"]
    sp = s["fork_spread_in"][0] + (s["fork_spread_in"][1] - s["fork_spread_in"][0]) * 0.55
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        blade = bx(f"Fork_{sd}_Blade", (4, fl, 1.6), (sx * sp / 2, yc - 1.5 - fl / 2, 2.8), k.fork, 0.3)
        shank = bx(f"Fork_{sd}_Shank", (4, 1.6, 18), (sx * sp / 2, yc - 2.3, 11), k.fork, 0.3)
        tip = bx(f"Fork_{sd}_TaperTip", (4, 6, 0.8), (sx * sp / 2, yc - 1.5 - fl - 2, 2.4), k.fork, 0.2)
        k.add(merge(f"Fork_{sd}", [blade, shank, tip]))
    for sx in (-1, 1):
        k.add(ly(f"Tilt_Cylinder_{'L' if sx < 0 else 'R'}", cyl_prof(1.6, 18), k.chrome, (sx * (width / 2 + 3), ym + 4, 30), segs=24))
    k.mark("Mount_Carriage", (0, yc, 2.0))
    k.mark("Mount_Forks", (0, yc - 1.5 - fl / 2, 3.6))
    k.mark("Mount_Mast_Pivot", (0, ym + 3, 4))
    k.mark("Mount_LoadCentre_24", (0, yc - 1.5 - 24, 3.6))


def overhead_guard(k, y0, y1, w, h):
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        k.add(tube(f"Overhead_Guard_Post_Front_{sd}", [(sx * w / 2, y0, h - 46), (sx * w / 2, y0 - 3, h)], 1.3, k.black))
        k.add(tube(f"Overhead_Guard_Post_Rear_{sd}", [(sx * w / 2, y1, h - 40), (sx * w / 2, y1, h)], 1.3, k.black))
    k.add(merge("Overhead_Guard_Canopy", [bx(f"Og{i}", (w, 1.5, 1.5), (0, y0 - 3 + i * (y1 - y0 + 3) / 6, h), k.black, 0.4) for i in range(7)]
                + [bx(f"Ogs{sx}", (2, y1 - y0 + 3, 2), (sx * w / 2, (y0 + y1 - 3) / 2, h), k.black, 0.5) for sx in (-1, 1)]))


def operator_station(k, y_seat, z_seat, w, steer=True):
    k.add(rb("Seat_Suspension", (19, 18, 6), (0, y_seat, z_seat), k.seat, 0.25))
    k.add(rb("Seat_Back", (19, 5, 16), (0, y_seat + 9, z_seat + 10), k.seat, 0.25))
    k.add(bx("Seat_Belt_Buckle", (2.5, 1.2, 1.5), (9, y_seat - 2, z_seat + 3), k.belt, 0.3))
    k.add(tube("Seat_Belt_Strap", [(-9.5, y_seat + 6, z_seat + 4), (0, y_seat - 6, z_seat + 4), (9, y_seat - 2, z_seat + 3)], 0.4, k.belt))
    if steer:
        k.add(tube("Steering_Column", [(0, y_seat - 22, z_seat - 6), (0, y_seat - 16, z_seat + 14)], 1.2, k.black))
        k.add(lz("Steering_Wheel", [(6.0, -0.5), (7.2, -0.5), (7.2, 0.5), (6.0, 0.5)], k.black, (0, y_seat - 16, z_seat + 15), segs=32))
        k.add(lz("Steering_Spinner_Knob", cyl_prof(0.7, 2.0), k.black, (5.5, y_seat - 16, z_seat + 15.5), segs=16))
    k.add(merge("Hydraulic_Levers", [tube(f"Hl{i}", [(10 + i * 1.6, y_seat - 18, z_seat), (10 + i * 1.6, y_seat - 18, z_seat + 8)], 0.35, k.black) for i in range(3)]
                + [lz(f"Hk{i}", cyl_prof(0.7, 1.4), k.black if i else k.amber, (10 + i * 1.6, y_seat - 18, z_seat + 8), segs=16) for i in range(3)]))
    k.mark("Mount_Operator", (0, y_seat, z_seat + 12))


def capacity_plate(k, at):
    k.add(bx("Capacity_Plate_B56_1", (7, 0.3, 4.5), at, k.plate, 0.1))


def counterbalance(aid, k, s):
    L, W = s["length_to_fork_face_in"], s["width_in"]
    three = "3w" in aid
    y_face = -L / 2
    zb = 14
    k.add(rb("Chassis_Body", (W - 4, L - 18, 22), (0, 4, zb + 8), k.paint, 0.12))
    k.add(rb("Counterweight", (W, 22, 30), (0, L / 2 - 10, zb + 12), k.paint, 0.15))
    k.add(bx("Hood_Engine_Battery_Cover", (W - 12, 26, 3), (0, 10, zb + 20), k.paint, 1.0))
    k.add(merge("Step_Treads", [fx(f"St{sx}{i}", (8, 1.2, 0.4), (sx * (W / 2 - 4), y_face + 22 + i * 2, zb + 2.2), k.steel) for sx in (-1, 1) for i in range(6)]))
    k.add(bx("Dash_Cowl", (W - 10, 8, 12), (0, y_face + 14, zb + 24), k.paint, 1.2))
    operator_station(k, 12, zb + 24, W)
    overhead_guard(k, y_face + 14, L / 2 - 16, W - 6, s["overhead_guard_in"])
    k.add(lz("Horn_Button", cyl_prof(1.2, 0.6), k.black, (0, -4, zb + 40), segs=16))
    h = s["overhead_guard_in"]
    y0g, y1g = y_face + 14, L / 2 - 16
    for sx in (-1, 1):                                                # housed lamps clamped to the guard posts / canopy / counterweight
        xp = sx * (W - 6) / 2
        lamp(k, f"Lamp_Work_Front_{'L' if sx < 0 else 'R'}", (xp, y0g - 2.74 - 1.6, h - 4), "-Y", 2.0, k.lamp, k.black, 2.8)
        lamp(k, f"Lamp_Rear_{'L' if sx < 0 else 'R'}", (xp, y1g + 1.6, h - 6), "Y", 1.6, k.amber, k.black, 1.8)
    lamp(k, "Lamp_Beacon_Amber", (0, y1g, h + 1.2), "Z", 2.2, k.amber, k.black, 2.6)
    lamp(k, "Lamp_BlueSpot_Rear", (0, L / 2 + 1.0, zb + 18), "Y", 1.4, k.blue, k.paint, 1.4)
    capacity_plate(k, (W / 2 - 14, y_face + 10, zb + 30))
    if s["power"] == "lpg":                                           # 33.5 lb LPG cylinder on its swing bracket
        k.add(lx("LPG_Cylinder_33lb", [(0, 0), (5.6, 0.3), (6.0, 2), (6.0, 24), (5.6, 25.7), (0, 26)], k.lpg, (-13, L / 2 - 8, s["overhead_guard_in"] - 46), segs=40))
        k.add(lz("LPG_Valve", cyl_prof(1.0, 2.5), k.chrome, (13.5, L / 2 - 8, s["overhead_guard_in"] - 40), segs=16))
        k.add(merge("LPG_Bracket", [bx(f"Lpb{i}", (1.2, 2, 14), (-10 + i * 20, L / 2 - 8, s["overhead_guard_in"] - 46), k.black, 0.3) for i in range(2)]))
        k.add(tube("Exhaust_Pipe", [(W / 2 - 6, L / 2 - 14, zb + 2), (W / 2 - 6, L / 2 + 1, zb + 4)], 1.2, k.black))
        k.mark("Mount_LPG_Tank", (0, L / 2 - 8, s["overhead_guard_in"] - 40))
        k.mark("Port_Fuel_LPG", (13.5, L / 2 - 8, s["overhead_guard_in"] - 37.5))
    else:
        k.add(bx("Battery_Compartment_Lid", (W - 14, 24, 1.5), (0, 8, zb + 21.5), k.black, 0.5))
        k.add(bx("Battery_Connector", (6, 3, 4), (W / 2 - 8, 20, zb + 18), k.red, 0.5))
        k.mark("Mount_Battery_Charge", (W / 2 - 8, 20, zb + 18))
        k.mark("Port_Charge", (W / 2 - 8, 21.5, zb + 18))
    # wheels: front drive (dual cushion / pneumatic lug), rear steer
    fr, fw = (14.0, 7.0) if s["power"] == "lpg" else (9.0, 6.0)
    od_f = 28.0 if s["power"] == "lpg" else 18.0
    od_r = 22.0 if s["power"] == "lpg" else 15.0
    tread = "lug" if s["power"] == "lpg" else "smooth"
    for sx in (-1, 1):
        k.add(wheel(k.T, f"Front_Drive_{'L' if sx < 0 else 'R'}", od_f, fw, fr if s["power"] == "lpg" else 12.0, sx * (W / 2 - fw / 2), y_face + 9 + od_f / 2, sx, tread))   # drive axle just behind the mast
    if three:                                                         # single dual-tire steer wheel at the centre
        for sx in (-1, 1):
            k.add(wheel(k.T, f"Rear_Steer_C{'L' if sx < 0 else 'R'}", od_r, 5.0, 8.0, sx * 2.8, L / 2 - 14, sx, "smooth"))
    else:
        for sx in (-1, 1):
            k.add(wheel(k.T, f"Rear_Steer_{'L' if sx < 0 else 'R'}", od_r, 6.0, 10.0, sx * (W / 2 - 6), L / 2 - 14, sx, tread))
    mast(k, s, y_face, s["mast_lowered_in"])
    return {"kind": "counterbalance", "class": s["class"]}


def reach_truck(aid, k, s):
    L, W = s["length_to_fork_face_in"], s["width_in"]
    y_face = -26                                                      # mast retracted against the power unit (front at y = -14)
    k.add(rb("Power_Unit_Body", (W - 6, 40, 44), (0, 6, 26), k.paint, 0.12))
    k.add(bx("Operator_Compartment_Floor", (24, 22, 3), (W / 2 - 16, 18, 8), k.black, 0.6))
    k.add(rb("Operator_Compartment_Wall", (3, 26, 40), (W / 2 - 3, 18, 28), k.paint, 0.2))
    k.add(bx("Operator_Backrest_Pad", (14, 3, 12), (W / 2 - 16, 31, 40), k.seat, 1.2))
    k.add(bx("Control_Handle_Console", (10, 10, 8), (W / 2 - 14, 4, 46), k.black, 1.0))
    k.add(lz("Steering_Tiller_Knob", cyl_prof(3.5, 1.2), k.black, (W / 2 - 22, 4, 50), segs=24))
    k.mark("Mount_Operator", (W / 2 - 16, 18, 48))
    overhead_guard(k, -10, 22, W - 8, s["overhead_guard_in"])
    for sx in (-1, 1):                                                # baselegs (outriggers) with load wheels
        sd = "L" if sx < 0 else "R"
        k.add(bx(f"Baseleg_{sd}", (5, 48, 6), (sx * (W / 2 - 3), -36, 4), k.paint, 0.8))
        k.add(wheel(k.T, f"Front_Load_{sd}", 6.0, 3.5, 3.0, sx * (W / 2 - 3), -54, sx, "smooth", rubber=k.poly))
    k.add(wheel(k.T, "Rear_Drive", 13.0, 5.5, 7.0, -10, 22, -1, "smooth", rubber=k.poly))
    k.add(wheel(k.T, "Rear_Caster", 8.0, 3.5, 4.0, 10, 22, 1, "smooth", rubber=k.poly))
    # reach pantograph in its retracted position
    for sx in (-1, 1):
        for j in (0, 1):
            k.add(tube(f"Reach_Pantograph_{'L' if sx < 0 else 'R'}{j}", [(sx * 12, -13, 10 + j * 18), (sx * 12, -19, 22 - j * 6)], 1.0, k.steel))
    k.add(ly("Reach_Cylinder", cyl_prof(1.6, 6), k.chrome, (0, -19, 18), segs=24))
    mast(k, {**s, "paint_mast": True}, y_face, s["mast_lowered_in"], width=30)
    capacity_plate(k, (W / 2 - 4.3, 12, 40))
    lamp(k, "Lamp_BlueSpot_Rear", (0, 26.25, 30), "Y", 1.4, k.blue, k.paint, 1.4)
    k.mark("Port_Charge", (-W / 2 + 1, 5, 30))
    k.add(merge("Battery_Rollout_Handle", [tube("Bh", [(-W / 2 + 4, 10, 30), (-W / 2 + 1, 10, 30), (-W / 2 + 1, 0, 30), (-W / 2 + 4, 0, 30)], 0.6, k.black)]))
    return {"kind": "reach", "class": s["class"], "reach_in": s.get("reach_in")}


def pallet_jack(aid, k, s):
    electric = s["power"] != "manual"
    fl, sp = s["fork_len_in"], s["fork_spread_in"][0]
    W = s["width_in"]
    body_y = fl / 2 + (8 if electric else 4)
    for sx in (-1, 1):                                                # forks with entry + load rollers
        sd = "L" if sx < 0 else "R"
        k.add(merge(f"Fork_{sd}", [bx(f"Fb{sd}", (6.3, fl, 2.6), (sx * sp / 2, 0, 3.3), k.paint, 0.5),
                                    bx(f"Ft{sd}", (6.3, 6, 1.6), (sx * sp / 2, -fl / 2 - 2, 2.6), k.paint, 0.4)]))
        for j in (0, 1):
            k.add(lx(f"Load_Roller_{sd}{j}", cyl_prof(1.6, 3.2), k.poly, (sx * sp / 2 - 1.6, -fl / 2 + 3 + j * 4, 1.6), segs=24))
        k.add(lx(f"Entry_Roller_{sd}", cyl_prof(0.9, 4), k.poly, (sx * sp / 2 - 2, -fl / 2 - 4.2, 1.0), segs=24))
        k.add(tube(f"Push_Rod_{sd}", [(sx * sp / 2, fl / 2 - 2, 2.6), (sx * sp / 2, -fl / 2 + 6, 2.2)], 0.4, k.steel))
    k.add(bx("Fork_Frame_Cross", (sp + 6, 6, 4), (0, fl / 2 + 1, 4), k.paint, 0.8))
    if electric:
        k.add(rb("Drive_Unit_Housing", (W - 2, 18, 30), (0, body_y, 20), k.paint, 0.15))
        k.add(bx("Battery_Cover", (W - 6, 12, 2), (0, body_y, 35.5), k.black, 0.6))
        k.add(wheel(k.T, "Drive", 9.0, 3.5, 5.0, 0, body_y + 2, 1, "smooth", rubber=k.poly))
        for sx in (-1, 1):
            k.add(wheel(k.T, f"Caster_{'L' if sx < 0 else 'R'}", 4.0, 2.0, 2.0, sx * (W / 2 - 3), body_y + 4, sx, "smooth", rubber=k.poly))
        k.add(tube("Tiller_Arm", [(0, body_y + 4, 34), (0, body_y + 20, 46)], 1.2, k.black))
        k.add(bx("Tiller_Head_Controls", (14, 5, 4), (0, body_y + 22, 47), k.black, 1.2))
        k.add(merge("Tiller_Throttle_Butterflies", [lz(f"Tb{sx}", cyl_prof(1.6, 1.0), k.amber, (sx * 5, body_y + 22, 49), segs=16) for sx in (-1, 1)]))
        k.add(lz("Belly_Button_Reverse", cyl_prof(1.4, 0.8), k.red, (0, body_y + 24.5, 47), segs=16))
        capacity_plate(k, (0, body_y - 9.2, 24))
        k.mark("Mount_Battery_Charge", (W / 2 - 1, body_y, 30))
        k.mark("Port_Charge", (W / 2 - 1, body_y, 30))
    else:
        k.add(lz("Hydraulic_Pump_Body", cyl_prof(3.2, 12), k.paint, (0, body_y, 4), segs=32))
        k.add(lz("Pump_Ram", cyl_prof(1.3, 6), k.chrome, (0, body_y, 16), segs=24))
        for sx in (-1, 1):
            k.add(wheel(k.T, f"Steer_{'L' if sx < 0 else 'R'}", 7.0, 2.0, 3.0, sx * 3.2, body_y + 2, sx, "smooth", rubber=k.poly))
        k.add(tube("Handle_Shaft", [(0, body_y, 20), (0, body_y + 14, 42)], 0.9, k.paint))
        k.add(tube("Handle_Loop", [(0, body_y + 14, 42)] + [(6 * math.sin(t), body_y + 14 + 1.5 * math.cos(t) * 0.5, 42 + 6 * (1 - math.cos(t))) for t in [i * math.pi / 8 for i in range(-8, 9)]], 0.7, k.black))
        k.add(bx("Release_Lever", (3, 1, 1), (2.5, body_y + 15, 47), k.chrome, 0.3))
        capacity_plate(k, (0, body_y - 3.5, 10))
    k.mark("Mount_Forks", (0, 0, 4))
    k.mark("Mount_Operator", (0, body_y + 34, 0))
    k.mark("Mount_LoadCentre_24", (0, fl / 2 - 24, 4))
    return {"kind": "pallet_jack", "class": s["class"]}


# --------------------------------------------------------------------------- dock items
def leveler(k, spec, edge=False):
    w, l = spec["w_in"], spec.get("l_in", 18)
    if edge:
        k.add(bx("Leveler_Edge_Plate", (w, 18, 1.5), (0, 9, DOCK_Z - 0.75), k.yellow, 0.4))
        k.add(bx("Leveler_Edge_Lip", (w, 12, 1.0), (0, -5, DOCK_Z - 2), k.yellow, 0.3))
        k.add(lx("Leveler_Edge_Hinge_Tube", cyl_prof(1.2, w), k.steel, (-w / 2, 1, DOCK_Z - 1.2), segs=24))
        k.add(bx("Leveler_Edge_Mount_Angle", (w, 4, 10), (0, 2, DOCK_Z - 6), k.steel, 0.4))
        k.add(tube("Leveler_Edge_Lever", [(w / 2 - 6, 10, DOCK_Z), (w / 2 + 2, 14, DOCK_Z + 24)], 0.6, k.steel))
        k.add(merge("Leveler_Edge_Treadplate", [fx(f"E{i}", (w - 4, 0.6, 0.15), (0, 2 + i * 1.6, DOCK_Z + 0.07), k.yellow) for i in range(10)]))
        k.add(merge("Leveler_Edge_Bumpers", [bx(f"Eb{sx}", (10, 4.5, 12), (sx * (w / 2 + 8), -2.25, DOCK_Z - 10), k.rubber, 0.8) for sx in (-1, 1)]))
        k.mark("Mount_Leveler_Lip", (0, -11, DOCK_Z - 2))
        k.mark("Mount_Leveler_Hinge", (0, 1, DOCK_Z))
        return
    k.add(bx("Leveler_Pit_Frame", (w + 6, l + 4, 20), (0, l / 2 + 2, DOCK_Z - 12), k.steel, 0.6))
    k.add(bx("Leveler_Deck_Plate", (w, l, 1.5), (0, l / 2 + 2, DOCK_Z - 0.6), k.yellow, 0.4))
    k.add(merge("Leveler_Deck_Treadplate", [fx(f"D{i}", (w - 6, 0.6, 0.15), (0, 4 + i * 2.4, DOCK_Z + 0.22), k.yellow) for i in range(int(l / 2.4) - 2)]))
    lip = spec["lip_in"]
    k.add(bx("Leveler_Lip", (w, lip, 1.0), (0, -lip / 2 + 1.5, DOCK_Z - 1.4), k.yellow, 0.3))
    k.add(lx("Leveler_Lip_Hinge", cyl_prof(1.3, w - 2), k.steel, (-(w - 2) / 2, 2, DOCK_Z - 1.6), segs=24))
    for sx in (-1, 1):
        k.add(bx(f"Leveler_Toe_Guard_{'L' if sx < 0 else 'R'}", (0.4, l * 0.6, 12), (sx * (w / 2 + 0.2), l * 0.3 + 2, DOCK_Z - 7), k.yellow, 0.15))
        k.add(bx(f"Dock_Bumper_{'L' if sx < 0 else 'R'}", (10, 4.5, 20), (sx * (w / 2 + 10), -2.25, DOCK_Z - 12), k.rubber, 0.8))
    k.add(lz("Leveler_Hydraulic_Cylinder", cyl_prof(2.0, 14), k.chrome, (0, l * 0.55, DOCK_Z - 20), segs=24))
    k.add(bx("Dock_Edge_Curb_Angle", (w + 32, 4, 6), (0, 1.5, DOCK_Z - 3), k.steel, 0.3))      # embedded steel edge angle
    cx, cy = w / 2 + 10, 10                                           # push-button station on its stanchion
    k.add(lz("Leveler_Control_Stanchion", cyl_prof(1.5, 40), k.yellow, (cx, cy, DOCK_Z), segs=24))
    k.add(bx("Leveler_Control_Station", (6, 4, 10), (cx, cy - 2.5, DOCK_Z + 40), k.black, 0.6))
    k.add(merge("Leveler_Control_Buttons", [ly(f"Cb{i}", cyl_prof(0.9, 0.6), (k.green, k.red, k.amber)[i], (cx - 2 + i * 2, cy - 5.1, DOCK_Z + 42), segs=16) for i in range(3)]))
    k.mark("Mount_Leveler_Lip", (0, -lip + 1.5, DOCK_Z - 1.4))
    k.mark("Mount_Leveler_Hinge", (0, l + 2, DOCK_Z))


def build_dock_item(aid, k, key, spec):
    if key == "leveler":
        leveler(k, spec)
    elif key == "edge_of_dock":
        leveler(k, spec, edge=True)
    elif key == "door":
        w, h = spec["w_in"], spec["h_in"]
        n = 5
        for i in range(n):
            ph = h / n
            k.add(bx(f"Door_Panel_{i + 1}", (w, 2, ph - 0.4), (0, 1, DOCK_Z + ph * (i + 0.5)), k.door, 0.5))
            if i == 3:
                k.add(merge("Door_Vision_Windows", [bx(f"Dw{j}", (18, 0.6, 8), (-w / 2 + 14 + j * (w - 28) / 3, -0.2, DOCK_Z + ph * 3.5), k.glass, 0.2) for j in range(4)]))
        k.add(merge("Door_Panel_Ribs", [fx(f"Dr{i}", (w - 4, 0.4, 0.6), (0, -0.1, DOCK_Z + h / n * (i + 0.5) + s_) , k.door) for i in range(n) for s_ in (-4, 4)]))
        for sx in (-1, 1):
            sd = "L" if sx < 0 else "R"
            k.add(bx(f"Door_Track_Vertical_{sd}", (2, 3, h + 6), (sx * (w / 2 + 2), 2.5, DOCK_Z + h / 2), k.galv, 0.3))
            k.add(bx(f"Door_Track_Horizontal_{sd}", (2, 140, 3), (sx * (w / 2 + 2), 72, DOCK_Z + h + 10), k.galv, 0.3))
            k.add(bx(f"Door_Jamb_Guard_{sd}", (4, 4, 48), (sx * (w / 2 + 6), -2, DOCK_Z + 24), k.yellow, 0.5))
        k.add(lx("Door_Spring_Shaft", cyl_prof(0.6, w + 6), k.steel, (-(w + 6) / 2, 6, DOCK_Z + h + 14), segs=16))
        k.add(merge("Door_Torsion_Springs", [tube(f"Sp{sx}", [(sx * (12 + t * 0.9), 6 + 1.6 * math.cos(t * 2.2), DOCK_Z + h + 14 + 1.6 * math.sin(t * 2.2)) for t in [i * 0.35 for i in range(80)]], 0.25, k.black) for sx in (-1, 1)]))
        k.add(bx("Door_Bottom_Seal", (w, 2.5, 2), (0, 1, DOCK_Z + 1), k.rubber, 0.5))
        k.add(bx("Door_Pull_Handle", (8, 2, 2), (0, -1, DOCK_Z + 14), k.steel, 0.4))
        k.mark("Mount_Door_Opening", (0, 0, DOCK_Z))
    elif key == "bumper":
        w, h, p = spec["w_in"], spec["h_in"], spec["projection_in"]
        k.add(merge("Bumper_Laminated_Pads", [bx(f"Bp{i}", (w, p, h / 12 - 0.3), (0, -p / 2, h / 12 * (i + 0.5)), k.rubber, 0.3) for i in range(12)]))
        for sx in (-1, 1):
            k.add(bx(f"Bumper_Steel_Angle_{'L' if sx < 0 else 'R'}", (0.5, p + 1, h + 1), (sx * (w / 2 + 0.25), -p / 2 + 0.5, h / 2), k.steel, 0.15))
        k.add(merge("Bumper_Anchor_Bolts", [ly(f"Ab{i}", cyl_prof(0.5, 1.0), k.galv, (sx * (w / 2 + 0.25), -p - 0.2, z), segs=16) for i, (sx, z) in enumerate(((-1, 3), (1, 3), (-1, h - 3), (1, h - 3)))]))
        k.mark("Mount_Wall", (0, 0, h / 2))
    elif key == "restraint":
        k.add(bx("Restraint_Housing", (18, 10, 20), (0, -5, 22), k.yellow, 1.0))
        k.add(bx("Restraint_Carriage_Track", (6, 3, 30), (0, -1.5, 15), k.steel, 0.4))
        k.add(merge("Restraint_RIG_Hook", [bx("Hk0", (3, 12, 2.5), (0, -14, 30), k.yellow, 0.5), bx("Hk1", (3, 2.5, 8), (0, -19, 34), k.yellow, 0.5)]))
        k.add(bx("Restraint_Warning_Label", (10, 0.3, 4), (0, -10.2, 26), k.plate, 0.1))
        k.add(lz("Restraint_Spring", cyl_prof(1.5, 8), k.black, (0, -4, 6), segs=16))
        k.mark("Mount_RIG_Hook", (0, -19, 30))
        k.mark("Mount_Wall", (0, 0, 22))
    elif key == "seal":
        w, h, p = spec["w_in"], spec["h_in"], spec["projection_in"]
        for sx in (-1, 1):
            sd = "L" if sx < 0 else "R"
            k.add(rb(f"Seal_Side_Pad_{sd}", (12, p, h), (sx * (w / 2 - 6), -p / 2, DOCK_Z + h / 2), k.foam, 0.1))
            k.add(merge(f"Seal_Wear_Pleats_{sd}", [bx(f"Wp{sd}{i}", (8, 0.6, 4), (sx * (w / 2 - 8), -p - 0.2, DOCK_Z + 10 + i * 10), k.wear, 0.15) for i in range(int(h / 10) - 1)]))
            k.add(bx(f"Seal_Guide_Stripe_{sd}", (2, 0.4, h - 10), (sx * (w / 2 - 12.5), -p - 0.2, DOCK_Z + h / 2), k.wear, 0.15))
        k.add(rb("Seal_Head_Pad", (w, p, 14), (0, -p / 2, DOCK_Z + h + 7), k.foam, 0.1))
        k.mark("Mount_Wall", (0, 0, DOCK_Z + h / 2))
    elif key == "chock":
        prof_len, hgt, wid = 12.0, 7.0, 7.0
        k.add(rb("Chock_Wedge_Body", (wid, prof_len, hgt * 0.65), (0, 0, hgt * 0.32), k.yellow, 0.2))
        k.add(rb("Chock_Wedge_Face", (wid, 4, hgt), (0, -prof_len / 2 + 2, hgt / 2), k.yellow, 0.2))
        k.add(merge("Chock_Grip_Ribs", [fx(f"Gr{i}", (wid - 1, 0.6, 0.5), (0, -prof_len / 2 + 4 + i * 1.6, hgt * 0.66), k.black) for i in range(5)]))
        k.add(tube("Chock_Handle", [(0, prof_len / 2 - 1, hgt * 0.5), (0, prof_len / 2 + 6, hgt * 0.7), (0, prof_len / 2 + 9, hgt * 0.6)], 0.5, k.steel))
        k.add(tube("Chock_Chain", [(0, prof_len / 2 + 9, hgt * 0.6), (2, prof_len / 2 + 18, 0.6), (8, prof_len / 2 + 30, 0.6)], 0.25, k.steel))
        k.mark("Mount_Tire_Face", (0, -prof_len / 2, hgt * 0.6))
    elif key == "trailer_stand":
        k.add(lz("Stand_Column", cyl_prof(2.5, 40), k.yellow, (0, 0, 6), segs=24))
        k.add(lz("Stand_Screw_Top", cyl_prof(1.2, 8), k.chrome, (0, 0, 46), segs=24))
        k.add(bx("Stand_Saddle_Plate", (10, 10, 1.5), (0, 0, 54.75), k.steel, 0.3))
        k.add(bx("Stand_Base", (24, 18, 3), (0, 0, 4.5), k.yellow, 0.6))
        for sx in (-1, 1):
            k.add(tube(f"Stand_Brace_{'L' if sx < 0 else 'R'}", [(sx * 10, 0, 6), (sx * 2, 0, 30)], 0.8, k.yellow))
            k.add(wheel(k.T, f"Stand_{'L' if sx < 0 else 'R'}", 6.0, 2.0, 2.5, sx * 13, 8, sx, "smooth"))
        k.add(tube("Stand_Handle", [(0, -9, 6), (0, -24, 30), (-6, -26, 32), (6, -26, 32)], 0.7, k.yellow))
        k.mark("Mount_Trailer_Nose", (0, 0, 56))
    elif key == "light":
        k.add(bx("Light_Wall_Bracket", (6, 2, 8), (0, -1, 80), k.black, 0.4))
        k.add(tube("Light_Arm_Inner", [(0, -2, 80), (0, -22, 82)], 0.8, k.black))
        k.add(lz("Light_Arm_Joint", cyl_prof(1.4, 2.4), k.black, (0, -22, 81), segs=16))
        k.add(tube("Light_Arm_Outer", [(0, -22, 82), (0, -40, 78)], 0.7, k.black))
        k.add(rb("Light_LED_Head", (8, 4, 5), (0, -42, 77), k.black, 0.2))
        k.add(bx("Light_LED_Lens", (6.5, 0.4, 3.5), (0, -44.2, 77), k.lamp, 0.15))
        k.mark("Mount_Wall", (0, 0, 80))
    elif key == "comm_light":
        k.add(bx("CommLight_Housing", (8, 4, 16), (0, -2, 72), k.black, 0.6))
        k.add(disc("CommLight_Red", (0, -4.1, 76), 2.6, 1.0, k.red))
        k.add(disc("CommLight_Green", (0, -4.1, 68), 2.6, 1.0, k.green))
        k.add(merge("CommLight_Visors", [bx(f"V{i}", (6, 3, 0.4), (0, -5.5, 79 - i * 8), k.black, 0.15) for i in range(2)]))
        k.add(bx("CommLight_Sign_Plate", (12, 0.3, 6), (0, -0.2, 86), k.plate, 0.1))
        k.mark("Mount_Wall", (0, 0, 72))
    return {"kind": key}


def build(aid):
    from mathutils import Vector
    reset_scene()
    if aid in FL:
        s = FL[aid]
        k = Kit(tuple(s["color"]))
        if aid == "forklift_reach_4500":
            info = reach_truck(aid, k, s)
        elif "pallet_jack" in aid:
            info = pallet_jack(aid, k, s)
        else:
            info = counterbalance(aid, k, s)
    else:
        key = DOCK_ITEMS[aid]
        s = DK[key]
        k = Kit()
        info = build_dock_item(aid, k, key, s)
    root = add_empty(f"{aid}_root", (0, 0, 0))
    for o in k.parts + k.marks:
        parent_to(o, root)
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in k.parts if o.type == "MESH" for c in o.bound_box]
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    if aid in FL or DOCK_ITEMS.get(aid) in ("chock", "trailer_stand", "bumper", "restraint"):
        root.location.z = -lo[2]                                     # free-standing: rest on the floor
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in k.parts if o.type == "MESH" for c in o.bound_box]
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    finish(root, aid, tuple(hi[i] - lo[i] for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    sheet = {"factory": FACTORY, "brand": D["brand"], "spec": s, "dims_in": [round((hi[i] - lo[i]) * 12, 2) for i in range(3)],
             "standards": ["dock_standards.json"] + list(D["_sources"].values())[:2]}
    sheet.update(info)
    write_product_sheet(aid, sheet)


def _builder(aid):
    fn = lambda: build(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} forklift + dock products.")


if __name__ == "__main__":
    main()
