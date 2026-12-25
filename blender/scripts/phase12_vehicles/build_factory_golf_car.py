"""
Hearth & Beam - golf car factory (industrial.golf_cars line; golden rule G1). Fictional make only (L2).

Everything is sized by assets/standards/golf_car_standards.json through _shared/golf_car.py:
  vehicles   golf car (ANSI/ILTVA Z130.1, <= 15 mph), PTV 2+2 (Z135.1, < 20 mph), street LSV 4-seat (FMVSS 500: lamps,
             turn signals, reflectors, mirrors, windshield, belts, VIN, park brake) and a utility car with a cargo bed;
             axles, deck, seat rows, fender line and canopy come from golf_car.layout(), the battery bank, tires and
             ratings from golf_car.report()
  parts      deep-cycle batteries by BCI group (GC2 6 V, GC8 8 V) and the 48 V LiFePO4 pack; tire + wheel assemblies
             for 18x8.50-8 turf, 20x10-10 all-terrain and 205/50-10 street sizes
Game frame: feet, +Z up, front toward -Y, origin on the ground midway between the axles (wheel parts: on the
ground under the hub). Driver sits on the left (+X when facing -Y).

ID TABLE (script_declares_asset needs the literals):
  "golf_car_fleet_2p" "golf_car_ptv_2p2" "golf_car_lsv_4p" "golf_car_utility_2p"
  "golf_battery_gc2_6v" "golf_battery_gc8_8v" "golf_battery_lfp_48v"
  "golf_wheel_18x850_8" "golf_wheel_20x10_10" "golf_wheel_205_50_10"
"""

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
from lathe import lathe  # noqa: E402
import golf_car  # noqa: E402
import street_geo as G  # noqa: E402

FACTORY = "golf_car"
IN = 1 / 12.0
S = golf_car.spec()
PRODUCTS = {f"golf_car_{v}": ("car", v) for v in golf_car.VEHICLES}
PRODUCTS.update({f"golf_battery_{b}": ("battery", b) for b in golf_car.BATTERIES})
PRODUCTS.update({f"golf_wheel_{golf_car.tire_id(t)}": ("wheel", t) for t in golf_car.TIRES})


def mats(color=(0.9, 0.9, 0.86)):
    return {
        "paint": make_mat("Body_Paint", (*color, 1), roughness=0.35),
        "black": make_mat("Trim_Black", (0.05, 0.05, 0.055, 1), roughness=0.55),
        "vinyl": make_mat("Seat_Vinyl", (0.9, 0.88, 0.8, 1), roughness=0.5),
        "canopy": make_mat("Canopy_Top", (0.93, 0.92, 0.88, 1), roughness=0.45),
        "steel": make_mat("Steel_Bright", (0.75, 0.76, 0.78, 1), roughness=0.25, metallic=0.9),
        "rubber": make_mat("Tire_Rubber", (0.04, 0.04, 0.04, 1), roughness=0.85),
        "rim": make_mat("Wheel_Rim", (0.78, 0.79, 0.8, 1), roughness=0.3, metallic=0.85),
        "glass": make_mat("Glass_AS1", (0.7, 0.8, 0.85, 1), roughness=0.05, alpha=0.3),
        "lamp": make_mat("Lamp_White", (1, 1, 0.95, 1), roughness=0.2, emission=(1, 1, 0.9, 1), emission_strength=2.0),
        "amber": make_mat("Lamp_Amber", (1, 0.55, 0.05, 1), roughness=0.3, emission=(1, 0.5, 0.05, 1), emission_strength=1.5),
        "red": make_mat("Lamp_Red", (0.8, 0.05, 0.04, 1), roughness=0.3, emission=(0.8, 0.02, 0.02, 1), emission_strength=1.2),
        "reflex": make_mat("Reflector_Red", (0.7, 0.04, 0.04, 1), roughness=0.15),
    }


def box(name, x0, x1, y0, y1, z0, z1, mat, bevel=0.18):
    return G.rbox(name, (x1 - x0, y1 - y0, z1 - z0), ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), mat, bevel=bevel)


def disc(name, center, r, depth, mat, axis="Y", segs=32):
    """Short round lens / cap: lathe about Z, then turned to face along `axis` (Y = faces -Y)."""
    ob = lathe(name, [(0.0, 0.0), (r, 0.0), (r, depth * 0.7), (r * 0.8, depth), (0.0, depth)], mat, segs=segs)
    if axis == "Y":
        ob.rotation_euler = (math.pi / 2, 0, 0)
    elif axis == "-Y":
        ob.rotation_euler = (-math.pi / 2, 0, 0)
    elif axis == "X":
        ob.rotation_euler = (0, math.pi / 2, 0)
    elif axis == "-X":
        ob.rotation_euler = (0, -math.pi / 2, 0)
    ob.location = center
    return ob


# ------------------------------------------------------------------ tire + wheel (shared by cars and wheel parts)
def wheel(prefix, t, x, y, m):
    """Tire on its rim, axle along X, centred at (x, y, OD/2). Tread grooves follow the tire's tread type."""
    R, W, rr = t["od_in"] / 2, t["w_in"], t["rim_in"] / 2
    grooves = {"turf": 0.06, "all_terrain": 0.12, "street": 0.08}[t["tread"]]
    prof = []
    for i in range(29):                                          # bead -> sidewall -> crown -> sidewall -> bead
        a = math.pi * i / 28
        crown = math.sin(a) ** 0.55
        g = grooves * (0.5 - 0.5 * math.cos(8 * a)) * crown ** 6     # shallow circumferential grooves on the crown
        prof.append(((rr + (R - rr) * crown - g) * IN, (-W / 2 * math.cos(a) * 0.96) * IN))
    side = 1 if x >= 0 else -1
    tire = lathe(f"{prefix}_Tire", prof, m["rubber"], segs=64)
    tire.rotation_euler = (0, math.pi / 2, 0)
    tire.location = (x, y, R * IN)
    dish = 0.3 if t["rim_in"] <= 8 else 0.18
    rim = lathe(f"{prefix}_Rim", [(rr * IN, -W * 0.46 * IN), (rr * 1.04 * IN, -W * 0.48 * IN), (rr * 1.04 * IN, -W * 0.42 * IN),
                                   (rr * 0.98 * IN, -W * 0.36 * IN), (rr * 0.98 * IN, W * 0.36 * IN), (rr * 1.04 * IN, W * 0.42 * IN),
                                   (rr * 1.04 * IN, W * 0.48 * IN), (rr * IN, W * 0.46 * IN), (rr * 0.6 * IN, W * dish * IN),
                                   (rr * 0.32 * IN, W * (dish + 0.04) * IN), (0.0, W * (dish + 0.04) * IN)], m["rim"], segs=48)
    rim.rotation_euler = (0, side * math.pi / 2, 0)
    rim.location = (x, y, R * IN)
    out = [tire, rim]
    cap = disc(f"{prefix}_HubCap", (x + side * W * (dish + 0.04) * IN, y, R * IN), rr * 0.3 * IN, 0.6 * IN, m["steel"], axis="X" if side > 0 else "-X")
    out.append(cap)
    for k in range(4):                                           # 4-lug hub (golf car standard pattern)
        a = math.pi / 4 + k * math.pi / 2
        out.append(disc(f"{prefix}_Lug{k}", (x + side * W * (dish + 0.04) * IN, y + 1.6 * IN * math.cos(a), R * IN + 1.6 * IN * math.sin(a)),
                        0.32 * IN, 0.45 * IN, m["steel"], axis="X" if side > 0 else "-X", segs=32))
    if t["rim_in"] >= 10:                                        # cast alloy: five spokes from hub to rim
        for k in range(5):
            a = 2 * math.pi * k / 5
            sp = box(f"{prefix}_Spoke{k}", -0.4 * IN, 0.4 * IN, -0.7 * IN, 0.7 * IN, rr * 0.3 * IN, rr * 0.97 * IN, m["rim"], bevel=0.3)
            sp.rotation_euler = (a, 0, 0)
            sp.location = (x + side * W * (dish - 0.02) * IN, y, R * IN)
            out.append(sp)
    return out


# ------------------------------------------------------------------ vehicles
def seat(prefix, cx, y, z, width, facing, m):
    """Bench: cushion top at z, backrest behind (forward-facing: toward +Y)."""
    s = 1 if facing == "forward" else -1
    objs = [box(f"{prefix}_Cushion", cx - width / 2, cx + width / 2, y - 9 * IN, y + 9 * IN, z - 5 * IN, z, m["vinyl"], bevel=0.35)]
    back = box(f"{prefix}_Back", cx - width / 2, cx + width / 2, -2 * IN, 2 * IN, 0, 16 * IN, m["vinyl"], bevel=0.35)
    back.rotation_euler = (s * math.radians(-10), 0, 0)
    back.location = (0, y + s * 9.5 * IN, z + 1 * IN)
    objs.append(back)
    return objs


def build_car(aid):
    vid = PRODUCTS[aid][1]
    v = golf_car.vehicle(vid)
    lo = golf_car.layout(vid)
    rep = golf_car.report(vid)
    t = lo["tire"]
    reset_scene()                                                # materials after the reset (it purges datablocks)
    m = mats(tuple(v["color"]))
    root = add_empty(aid, (0, 0, 0))
    objs = []
    hw = lo["half_w"]
    yf, yr = lo["front_y"], lo["rear_y"]
    deck, seat_z, fz, top = lo["deck_z"], lo["seat_z"], lo["fender_z"], lo["canopy_z"]
    tw = t["w_in"] * IN
    # running gear
    for nm, ay, tr in (("F", lo["axle_f_y"], v["track_f_in"]), ("R", lo["axle_r_y"], v["track_r_in"])):
        for side, sn in ((1, "L"), (-1, "R")):
            objs += wheel(f"Wheel{nm}{sn}", t, side * tr * IN / 2, ay, m)
        objs.append(connect_between(f"Axle_{nm}", (-tr * IN / 2 + tw * 0.3, ay, lo["wheel_r"]), (tr * IN / 2 - tw * 0.3, ay, lo["wheel_r"]), 1.0 * IN, m["black"]))
    inner_f = v["track_f_in"] * IN / 2 - tw / 2 - 1.5 * IN
    inner_r = v["track_r_in"] * IN / 2 - tw / 2 - 1.5 * IN
    for side in (1, -1):                                         # frame rails
        objs.append(box(f"Frame_Rail{'L' if side > 0 else 'R'}", side * inner_f * 0.75 - 1.5 * IN, side * inner_f * 0.75 + 1.5 * IN,
                        lo["axle_f_y"] - 0.4, lo["axle_r_y"] + 0.4, v["clearance_in"] * IN, deck - 0.5 * IN, m["black"], bevel=0.25))
    # floor deck from the dash to the first seat
    row0 = lo["rows"][0]
    objs.append(box("Body_Floor", -hw * 0.82, hw * 0.82, lo["dash_y"] - 4 * IN, row0["y"] - 8 * IN, deck - 1.5 * IN, deck, m["black"], bevel=0.12))
    # front: cowl above the front wheels, valance between them, bumper, dash
    objs.append(box("Body_Cowl", -hw, hw, yf + 2 * IN, lo["dash_y"] + 2 * IN, fz, fz + 11 * IN, m["paint"], bevel=0.4))
    objs.append(box("Body_FrontValance", -inner_f, inner_f, yf + 4 * IN, lo["axle_f_y"] + 8 * IN, v["clearance_in"] * IN + 3 * IN, fz + 2 * IN, m["paint"], bevel=0.35))
    objs.append(box("Trim_FrontBumper", -hw * 0.92, hw * 0.92, yf, yf + 4 * IN, 11 * IN, 16 * IN, m["black"], bevel=0.45))
    objs.append(box("Body_Dash", -hw * 0.86, hw * 0.86, lo["dash_y"] - 3 * IN, lo["dash_y"] + 4 * IN, fz + 9 * IN, fz + 17 * IN, m["black"], bevel=0.35))
    dx = hw * 0.48                                                # driver on the left (+X)
    col0 = (dx, lo["dash_y"] + 3 * IN, fz + 13 * IN)
    col1 = (dx, lo["dash_y"] + 11 * IN, fz + 22 * IN)
    objs.append(connect_between("Steer_Column", col0, col1, 1.0 * IN, m["black"]))
    ring = [((7.5 + 0.6 * math.cos(2 * math.pi * k / 16)) * IN, 0.6 * IN * math.sin(2 * math.pi * k / 16)) for k in range(17)]
    sw = lathe("Steer_Wheel", ring, m["black"], segs=48)
    sw.rotation_euler = (math.radians(-48), 0, 0)
    sw.location = col1
    objs.append(sw)
    objs.append(disc("Steer_Hub", col1, 2.2 * IN, 1.0 * IN, m["black"]))
    objs[-1].rotation_euler = (math.radians(-48), 0, 0)
    # seat rows on their pods (battery bay under the front seat), rear body over the rear wheels
    seats = []
    for i, rw in enumerate(lo["rows"]):
        if rw["facing"] == "forward":
            objs.append(box(f"Body_SeatPod{i}", -hw * 0.9, hw * 0.9, rw["y"] - 10 * IN, rw["y"] + 10 * IN, deck - 0.5 * IN, seat_z - 5 * IN, m["paint"], bevel=0.3))
        objs += seat(f"Seat{i}", 0, rw["y"], seat_z, hw * 1.7, rw["facing"], m)
        for k, sx in enumerate((dx, -dx)):
            seats.append(add_mount(f"Mount_Seat{i}_{k}", (sx, rw["y"], seat_z)))
    rb0 = lo["rows"][0]["y"] + 10 * IN if len(lo["rows"]) == 1 or lo["rows"][1]["facing"] == "rearward" else lo["rows"][1]["y"] + 10 * IN
    objs.append(box("Body_Rear", -hw, hw, rb0 - 1 * IN, yr - 2 * IN, fz, seat_z - 5 * IN, m["paint"], bevel=0.35))
    objs.append(box("Body_RearValance", -inner_r, inner_r, lo["axle_r_y"] - 8 * IN, yr - 3 * IN, v["clearance_in"] * IN + 3 * IN, fz + 2 * IN, m["paint"], bevel=0.35))
    objs.append(box("Trim_RearBumper", -hw * 0.92, hw * 0.92, yr - 4 * IN, yr, 11 * IN, 16 * IN, m["black"], bevel=0.45))
    if len(lo["rows"]) > 1 and lo["rows"][1]["facing"] == "forward":   # floor for the second row
        objs.append(box("Body_Floor2", -hw * 0.82, hw * 0.82, lo["rows"][0]["y"] + 10 * IN, lo["rows"][1]["y"] - 8 * IN, deck - 1.5 * IN, deck, m["black"], bevel=0.12))
    # canopy on four posts
    cy0, cy1 = lo["canopy_y0"], lo["canopy_y1"]
    objs.append(box("Canopy_Roof", -hw, hw, cy0, cy1, top - 2.5 * IN, top, m["canopy"], bevel=0.3))
    for side in (1, -1):
        sn = "L" if side > 0 else "R"
        objs.append(connect_between(f"Canopy_PostF{sn}", (side * hw * 0.8, lo["dash_y"] - 1 * IN, fz + 11 * IN), (side * hw * 0.85, cy0 + 4 * IN, top - 2.5 * IN), 0.75 * IN, m["black"], embed=0.5 * IN))
        ry = (lo["rows"][0]["y"] + 11 * IN) if len(lo["rows"]) == 1 or lo["rows"][1]["facing"] == "rearward" else lo["rows"][1]["y"] + 11 * IN
        objs.append(connect_between(f"Canopy_PostR{sn}", (side * hw * 0.85, ry, seat_z - 5 * IN), (side * hw * 0.85, cy1 - 4 * IN, top - 2.5 * IN), 0.75 * IN, m["black"], embed=0.5 * IN))
    ex = v["extras"]
    if "headlamps" in ex or v["class"] != "golf_car" or vid == "utility_2p":
        for side in (1, -1):
            objs.append(disc(f"Lamp_Head{'L' if side > 0 else 'R'}", (side * hw * 0.6, yf + 1.9 * IN, fz + 6 * IN), 2.2 * IN, 0.8 * IN, m["lamp"]))
    if "turn_signals_front" in ex:
        for side in (1, -1):
            objs.append(disc(f"Lamp_TurnF{'L' if side > 0 else 'R'}", (side * hw * 0.85, yf + 2.2 * IN, fz + 6 * IN), 1.0 * IN, 0.6 * IN, m["amber"]))
    if "tail_lamps" in ex:
        for side in (1, -1):
            sn = "L" if side > 0 else "R"
            objs.append(disc(f"Lamp_TailStop{sn}", (side * hw * 0.7, yr - 1.9 * IN, fz + 6 * IN), 1.6 * IN, 0.6 * IN, m["red"], axis="-Y"))
            objs.append(disc(f"Lamp_TurnR{sn}", (side * hw * 0.88, yr - 1.9 * IN, fz + 6 * IN), 1.0 * IN, 0.6 * IN, m["amber"], axis="-Y"))
    if "reflex_reflectors" in ex:
        objs.append(disc("Reflector_Rear", (0, yr - 1.9 * IN, fz + 4 * IN), 1.2 * IN, 0.3 * IN, m["reflex"], axis="-Y"))
        for side in (1, -1):
            objs.append(disc(f"Reflector_Side{'L' if side > 0 else 'R'}", (side * (hw - 0.05 * IN), yr - 6 * IN, fz + 4 * IN), 0.8 * IN, 0.3 * IN, m["reflex"], axis="X" if side > 0 else "-X"))
    if "windshield" in ex:                                       # AS-1 glazing from the cowl to the roof front
        p0 = (0.0, lo["dash_y"] - 1 * IN, fz + 11 * IN)
        p1 = (0.0, cy0 + 4 * IN, top - 3 * IN)
        ln = math.dist(p0, p1)
        ws = box("Glass_Windshield", -hw * 0.82, hw * 0.82, -0.12 * IN, 0.12 * IN, 0, ln, m["glass"], bevel=0.2)
        ws.rotation_euler = (-math.atan2(p1[1] - p0[1], p1[2] - p0[2]), 0, 0)
        ws.location = p0
        objs.append(ws)
    if "mirror_driver" in ex:
        mp = (hw * 0.85 + 3 * IN, lo["dash_y"] + 1 * IN, fz + 16 * IN)
        objs.append(connect_between("Mirror_DriverArm", (hw * 0.82, lo["dash_y"], fz + 13 * IN), mp, 0.35 * IN, m["black"]))
        objs.append(box("Mirror_Driver", mp[0] - 1.5 * IN, mp[0] + 1.5 * IN, mp[1] - 0.6 * IN, mp[1] + 0.6 * IN, mp[2] - 1.4 * IN, mp[2] + 1.4 * IN, m["black"], bevel=0.4))
    if "mirror_interior" in ex:
        objs.append(box("Mirror_Interior", -4 * IN, 4 * IN, cy0 + 6 * IN, cy0 + 7 * IN, top - 5.5 * IN, top - 3 * IN, m["black"], bevel=0.4))
    if "seat_belts" in ex:
        for i, rw in enumerate(lo["rows"]):
            for k, sx in enumerate((dx, -dx)):
                st = box(f"Belt_{i}_{k}", sx - 1 * IN, sx + 1 * IN, -0.15 * IN, 0.15 * IN, 0, 15 * IN, m["black"], bevel=0.3)
                st.rotation_euler = (math.radians(-10), math.radians(25), 0)
                st.location = (sx, rw["y"] + 7.2 * IN, seat_z)
                objs.append(st)
    if "parking_brake" in ex:
        objs.append(box("Pedal_ParkBrake", dx - 3.5 * IN, dx - 1 * IN, lo["dash_y"] + 3 * IN, lo["dash_y"] + 4 * IN, deck + 1 * IN, deck + 5 * IN, m["black"], bevel=0.4))
    if "vin" in ex:
        objs.append(box("Plate_VIN", hw * 0.3, hw * 0.3 + 3 * IN, lo["dash_y"] + 4 * IN, lo["dash_y"] + 4.1 * IN, fz + 10 * IN, fz + 11 * IN, m["steel"], bevel=0.2))
    if "bag_rack" in ex:                                         # fleet car: bag well, strap bar, sweater basket, sand bottle
        objs.append(box("Rack_BagWell", -hw * 0.8, hw * 0.8, yr - 14 * IN, yr - 1 * IN, seat_z - 5 * IN, seat_z - 3 * IN, m["black"], bevel=0.25))
        for side in (1, -1):
            objs.append(connect_between(f"Rack_Upright{'L' if side > 0 else 'R'}", (side * hw * 0.6, yr - 12 * IN, seat_z - 4 * IN), (side * hw * 0.6, yr - 14 * IN, seat_z + 20 * IN), 0.6 * IN, m["steel"]))
        objs.append(connect_between("Rack_StrapBar", (hw * 0.6, yr - 14 * IN, seat_z + 20 * IN), (-hw * 0.6, yr - 14 * IN, seat_z + 20 * IN), 0.6 * IN, m["steel"]))
        objs.append(box("Rack_SweaterBasket", -hw * 0.55, hw * 0.55, lo["rows"][0]["y"] + 11 * IN, lo["rows"][0]["y"] + 17 * IN, seat_z + 12 * IN, seat_z + 18 * IN, m["black"], bevel=0.3))
        objs.append(lathe("Rack_SandBottle", [(0.0, 0.0), (1.6 * IN, 0.0), (1.6 * IN, 9 * IN), (0.8 * IN, 10.5 * IN), (0.8 * IN, 11.5 * IN), (0.0, 11.5 * IN)], m["paint"], segs=32,
                          location=(hw - 2.2 * IN, yr - 10 * IN, seat_z - 3 * IN)))
    if "flip_seat" in ex:                                        # PTV rear-facing seat: footrest platform + grab bar
        objs.append(box("Rear_FootRest", -hw * 0.85, hw * 0.85, yr - 6 * IN, yr + 6 * IN, deck + 2 * IN, deck + 3.5 * IN, m["black"], bevel=0.2))
        gy = lo["rows"][1]["y"] - 10 * IN
        objs.append(connect_between("Rear_GrabBar", (hw * 0.85, gy, seat_z + 2 * IN), (-hw * 0.85, gy, seat_z + 2 * IN), 0.6 * IN, m["steel"]))
        for side in (1, -1):
            objs.append(connect_between(f"Rear_GrabPost{'L' if side > 0 else 'R'}", (side * hw * 0.85, gy, seat_z - 5 * IN), (side * hw * 0.85, gy, seat_z + 2 * IN), 0.6 * IN, m["steel"]))
    if "cargo_bed" in ex:                                        # utility bed: floor + four walls, open top
        bw, bl, bh = (d * IN for d in v["cargo_bed_in"])
        by0, bz0 = yr - bl - 1 * IN, seat_z - 5 * IN
        objs.append(box("Bed_Floor", -bw / 2, bw / 2, by0, by0 + bl, bz0, bz0 + 1 * IN, m["paint"], bevel=0.2))
        for nm, x0, x1, y0, y1 in (("L", bw / 2 - 1 * IN, bw / 2, by0, by0 + bl), ("R", -bw / 2, -bw / 2 + 1 * IN, by0, by0 + bl),
                                   ("Front", -bw / 2, bw / 2, by0, by0 + 1 * IN), ("Tail", -bw / 2, bw / 2, by0 + bl - 1 * IN, by0 + bl)):
            objs.append(box(f"Bed_Wall{nm}", x0, x1, y0, y1, bz0, bz0 + bh, m["paint"], bevel=0.3))
    objs += seats
    for nm, ay in (("F", lo["axle_f_y"]), ("R", lo["axle_r_y"])):
        objs.append(add_mount(f"Socket_Axle{nm}", (0, ay, lo["wheel_r"])))
    for o in objs:
        parent_to(o, root)
    L, Wd, H = yr - yf, 2 * hw, top
    finish(root, aid, (Wd, L, H), (0, (yf + yr) / 2, H / 2))
    write_product_sheet(aid, {
        "factory": FACTORY, "make": S["make"], "vehicle": vid, "class": v["class"], "mass_lb": rep["curb_lb"],
        "ratings": {k: (round(rep[k], 2) if isinstance(rep[k], float) else rep[k]) for k in
                    ("top_mph", "bank_v", "bank_kwh", "usable_kwh", "range_mi", "curb_lb", "gvwr_lb", "tire_capacity_lb", "tire_reserve", "tip_deg", "seat_h_in")},
        "tire": t["code"], "battery": rep["bank"], "equipment": ex, "lsv_missing": rep["lsv_missing"],
        "standards": ["ANSI/ILTVA Z130.1 golf cars", "ANSI/ILTVA Z135.1 PTV", "FMVSS 500 low-speed vehicles", "BCI battery groups"]})


# ------------------------------------------------------------------ parts
def build_battery(aid):
    bid = PRODUCTS[aid][1]
    b = S["batteries"][bid]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    L, W, H = b["l_in"] * IN, b["w_in"] * IN, b["h_in"] * IN
    objs = []
    lead = make_mat("Terminal_Lead", (0.55, 0.56, 0.58, 1), roughness=0.4, metallic=0.6)
    if b["chem"] == "lifepo4":
        case = make_mat("Case_LFP", (0.18, 0.24, 0.32, 1), roughness=0.4)
        objs.append(box("Case", -L / 2, L / 2, -W / 2, W / 2, 0, H, case, bevel=0.15))
        objs.append(box("Case_Lid", -L / 2 * 0.98, L / 2 * 0.98, -W / 2 * 0.98, W / 2 * 0.98, H - 0.1 * IN, H + 0.4 * IN, make_mat("Lid_Black", (0.05, 0.05, 0.05, 1), roughness=0.5), bevel=0.2))
        objs.append(box("Display_SOC", -2 * IN, 2 * IN, -W / 2 - 0.05 * IN, -W / 2 + 0.1 * IN, H * 0.55, H * 0.75,
                        make_mat("Display_Glow", (0.2, 0.9, 0.5, 1), roughness=0.2, emission=(0.2, 0.9, 0.5, 1), emission_strength=1.5), bevel=0.3))
        for side in (1, -1):
            objs.append(connect_between(f"Handle_{'L' if side > 0 else 'R'}", (side * L * 0.2, 0, H + 0.4 * IN), (side * L * 0.2, 0, H + 1.6 * IN), 0.4 * IN, lead))
        objs.append(connect_between("Handle_Grip", (L * 0.2, 0, H + 1.6 * IN), (-L * 0.2, 0, H + 1.6 * IN), 0.5 * IN, lead))
        posts = [(L * 0.38, 0), (-L * 0.38, 0)]
    else:
        case = make_mat("Case_Black", (0.06, 0.06, 0.065, 1), roughness=0.55)
        objs.append(box("Case", -L / 2, L / 2, -W / 2, W / 2, 0, H - 0.6 * IN, case, bevel=0.1))
        objs.append(box("Case_Lid", -L / 2 * 1.01, L / 2 * 1.01, -W / 2 * 1.01, W / 2 * 1.01, H - 0.9 * IN, H - 0.2 * IN, case, bevel=0.2))
        cells = int(round(b["volts"] / 2))                       # 2 V per lead-acid cell: one vent cap each
        cap = make_mat("Vent_Cap", (0.75, 0.15, 0.1, 1), roughness=0.5)
        for k in range(cells):
            x = -L * 0.3 + L * 0.6 * k / max(1, cells - 1)
            objs.append(lathe(f"Vent_Cap{k}", [(0.0, 0.0), (0.55 * IN, 0.0), (0.55 * IN, 0.4 * IN), (0.45 * IN, 0.55 * IN), (0.0, 0.55 * IN)], cap, segs=32,
                              location=(x, W * 0.12, H - 0.25 * IN)))
        posts = [(L * 0.4, -W * 0.3), (-L * 0.4, -W * 0.3)]
    for k, (px, py) in enumerate(posts):                         # + / - terminal posts
        z0 = H + (0.4 * IN if b["chem"] == "lifepo4" else -0.2 * IN)
        objs.append(lathe(f"Terminal_{'Pos' if k == 0 else 'Neg'}", [(0.0, 0.0), (0.45 * IN, 0.0), (0.42 * IN, 0.7 * IN), (0.38 * IN, 0.9 * IN), (0.0, 0.9 * IN)], lead, segs=32,
                          location=(px, py, z0)))
    objs.append(add_mount("Socket_Base", (0, 0, 0)))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (L, W, H + 1 * IN), (0, 0, (H + 1 * IN) / 2))
    write_product_sheet(aid, {"factory": FACTORY, "battery": bid, "group": b["group"], "volts": b["volts"], "ah_20hr": b["ah_20hr"],
                              "mass_lb": b["mass_lb"], "chem": b["chem"], "size_in": [b["l_in"], b["w_in"], b["h_in"]],
                              "standards": ["BCI group size (Battery Replacement Data Book)"]})


def build_wheel(aid):
    code = PRODUCTS[aid][1]
    t = golf_car.tire(code)
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    objs = wheel("Wheel", t, 0.0, 0.0, mats())
    objs.append(add_mount("Anchor_Hub", (0, 0, t["od_in"] / 2 * IN)))
    for o in objs:
        parent_to(o, root)
    D, W = t["od_in"] * IN, t["w_in"] * IN
    finish(root, aid, (W, D, D), (0, 0, D / 2))
    write_product_sheet(aid, {"factory": FACTORY, "tire": code, "od_in": round(t["od_in"], 2), "w_in": round(t["w_in"], 2), "rim_in": t["rim_in"],
                              "load_lb": t["load_lb"], "tread": t["tread"], "mass_lb": round(4 + 0.9 * t["od_in"] * t["w_in"] / 18, 1),
                              "standards": ["golf/turf tire size code", "load range B (4-ply)"]})


def _builder(aid):
    kind = PRODUCTS[aid][0]
    fn = {"car": lambda: build_car(aid), "battery": lambda: build_battery(aid), "wheel": lambda: build_wheel(aid)}[kind]
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} golf cars + parts.")


if __name__ == "__main__":
    main()
