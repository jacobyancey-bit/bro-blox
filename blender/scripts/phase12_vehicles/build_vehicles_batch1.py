import os
import sys
import math
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (  # noqa: E402
    reset_scene, make_mat, add_beveled_box, add_pillowy_box, add_cylinder, add_rounded_tire,
    add_empty, add_collider_box, set_origin_to_point, parent_to, export_glb,
)
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
import standards  # noqa: E402  (SSOT: tyre codes, bolt patterns, platforms)
import platform_layout  # noqa: E402  (platform standard -> chassis coordinates)
from phase12_contract import write_product_sheet  # noqa: E402

OUT = os.path.join(REPO_ROOT, "public", "models", "phase12_vehicles")
os.makedirs(OUT, exist_ok=True)


def mats():
    return {
        "frame": make_mat("Body_Frame_Steel", (0.20, 0.22, 0.24, 1.0), roughness=0.54, metallic=0.68),
        "paint": make_mat("Roof_FrontClip_Paint", (0.34, 0.61, 0.77, 1.0), roughness=0.32, metallic=0.22),
        "grille": make_mat("Accent_Grille_Dark", (0.12, 0.13, 0.15, 1.0), roughness=0.55, metallic=0.45),
        "hw": make_mat("Hardware_Aluminum", (0.64, 0.66, 0.70, 1.0), roughness=0.38, metallic=0.82),
        "dark": make_mat("Accent_EvPack_Dark", (0.14, 0.16, 0.18, 1.0), roughness=0.62, metallic=0.45),
        "tire": make_mat("Body_Rubber_Tire", (0.14, 0.14, 0.16, 1.0), roughness=0.78),
        "chrome": make_mat("Hardware_Chrome", (0.78, 0.80, 0.84, 1.0), roughness=0.22, metallic=0.90),
        "accent": make_mat("Accent_Valve_Blue", (0.22, 0.44, 0.68, 1.0), roughness=0.40),
    }


def _mount_stack(name, xy, base_z, height, mat_steel, mat_rubber, plate=0.36):
    """Steel base plate on the floor/deck + rubber isolator + top bracket; top face lands at base_z + height."""
    x, y = xy
    rubber_h = height - 0.08
    return [
        add_pillowy_box(f"{name}_Base", (plate, plate, 0.04), (x, y, base_z + 0.02), mat_steel, bevel_width=0.012, segments=2),
        add_cylinder(f"{name}_Isolator", 0.12, rubber_h, (x, y, base_z + 0.04 + rubber_h / 2), mat=mat_rubber),
        add_pillowy_box(f"{name}_Bracket", (plate * 0.84, plate * 0.84, 0.04), (x, y, base_z + height - 0.02), mat_steel, bevel_width=0.012, segments=2),
    ]


def drivetrain_mounts(m, base_z, engine_y, trans_mount_y):
    """Engine mounts (L/R under the block, 0.23 ft tall) + transmission mount under the gearbox tail (0.25 ft)."""
    parts = []
    for tag, sx in (("L", 0.45), ("R", -0.45)):
        parts += _mount_stack(f"Hardware_EngineMount_{tag}", (sx, engine_y), base_z, 0.23, m["frame"], m["tire"])
    parts += _mount_stack("Hardware_TransMount", (0.0, trans_mount_y), base_z, 0.25, m["frame"], m["tire"], plate=0.50)
    return parts


# --- Chassis factory (platform standard) ---
# Every coordinate below comes from platform_layout.layout(<chassis>), which derives it from the platform the chassis
# claims in assets/standards/vehicle_standards.json (wheelbase, track, overhangs, tyre code, ride/load-floor height,
# frame section, ground clearance). Front clips, beds and rear bodies read the same layout, so they move together.


def slab_with_holes(name, x0, x1, y0, y1, z0, z1, mat, holes, bevel_width=0.10, segments=4):
    """Floor slab cut by any number of (possibly overlapping) rectangular holes (hx0, hx1, hy0, hy1): split into
    Y bands at every hole edge, each band into the X spans no hole covers. The largest piece keeps `name`."""
    holes = [(max(a, x0), min(b, x1), max(c, y0), min(d, y1)) for a, b, c, d in holes if a < x1 and b > x0 and c < y1 and d > y0]
    ys = sorted({y0, y1, *[h[2] for h in holes], *[h[3] for h in holes]})
    pieces = []
    for ya, yb in zip(ys, ys[1:]):
        if yb - ya < 1e-4:
            continue
        cuts = sorted((h[0], h[1]) for h in holes if h[2] < yb - 1e-6 and h[3] > ya + 1e-6)
        x = x0
        for a, b in cuts + [(x1, x1)]:
            if a - x > 1e-4:
                pieces.append((x, a, ya, yb))
            x = max(x, b)
    pieces.sort(key=lambda q: -(q[1] - q[0]) * (q[3] - q[2]))
    out = []
    for i, (a, b, c, d) in enumerate(pieces):
        n = name if i == 0 else f"{name}_{i + 1:02d}"
        out.append(add_pillowy_box(n, (b - a, d - c, z1 - z0), ((a + b) / 2, (c + d) / 2, (z0 + z1) / 2), mat,
                                   bevel_width=min(bevel_width, (b - a) * 0.4, (d - c) * 0.4), segments=segments))
    return out


def exhaust_hangers(m, under_z, exhaust_z, hangers):
    """Rubber exhaust hangers from the floor underside down to the exhaust top at each (x, y, part_top_local)."""
    out = []
    for i, (x, y, top_local) in enumerate(hangers, 1):
        z0 = exhaust_z + top_local
        h = under_z - z0
        out.append(add_beveled_box(f"Hardware_ExhaustHanger_{i}", (0.12, 0.12, h), (x, y, z0 + h / 2),
                                   bevel_width=0.02, segments=2, mat=m["tire"]))
    return out


def _box(name, x0, x1, y0, y1, z0, z1, mat, bevel=0.10, segments=4):
    w, l, h = x1 - x0, y1 - y0, z1 - z0
    return add_pillowy_box(name, (w, l, h), ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), mat,
                           bevel_width=min(bevel, w * 0.4, l * 0.4, h * 0.4), segments=segments)


def _front_clip(aid, chassis):
    """Front body module from the platform layout: fascia over the bumper, fenders arched around the front tyres
    (front / over-arch / rear pieces), hood from the fascia to the cab, all in chassis coordinates, exported with its
    origin at the chassis Socket_FrontClip. Hood underside clears the engine top; fenders stop at the cab front."""
    L = platform_layout.layout(chassis)
    c = L["front_clip"]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    bh, fin = c["body_half"], c["fender_in"]
    fy0, fy1, fz0, fz1 = c["fascia"]
    ay0, ay1, atop = c["arch"]
    hood_under, cab_front = c["hood"][2], c["cab_front"] - 0.02
    objs = [_box("Fender_Front_Fascia", -bh, bh, fy0, fy1, fz0, fz1, m["paint"], bevel=0.18, segments=5)]
    for tag, sx in (("L", -1), ("R", 1)):
        xs = sorted((sx * fin, sx * bh))
        objs.append(_box(f"Fender_Front_{tag}", *xs, fy1, ay0, fz0, hood_under, m["paint"], bevel=0.16, segments=5))
        objs.append(_box(f"Fender_Arch_{tag}", *xs, ay0, ay1, atop, hood_under, m["paint"], bevel=0.12, segments=4))
        if cab_front - ay1 >= 0.10:
            objs.append(_box(f"Fender_Rear_{tag}", *xs, ay1, cab_front, c["floor_top"], hood_under, m["paint"], bevel=0.12, segments=4))
    hood_o = _box("Lid_Hinge_Hood", -bh, bh, fy0, cab_front, hood_under, hood_under + c["hood_t"], m["paint"], bevel=0.12, segments=5)
    set_origin_to_point(hood_o, (0.0, cab_front, hood_under + c["hood_t"] / 2))
    objs.append(hood_o)
    objs.append(add_empty("Socket_Grille", c["grille_at"]))
    objs.append(add_empty("Socket_ChargePort", c["charge_port_at"]))   # EV charge port on the left front fender face
    ox, oy, oz = c["origin"]
    for o in objs:
        o.location = (o.location[0] - ox, o.location[1] - oy, o.location[2] - oz)
        parent_to(o, root)
    finish(root, aid)


def build_front_clip_sedan():
    _front_clip("mod_body_front_clip_sedan", "base_chassis_car_sedan")


def build_front_clip_van():
    _front_clip("mod_body_front_clip_van", "base_chassis_van")


def _build_chassis(aid):
    """One chassis factory for every platform: ladder frame + deck (pickup) or floor pan (unibody car)."""
    L = platform_layout.layout(aid)
    problems = platform_layout.validate(L)
    if problems:
        raise RuntimeError(f"{aid}: platform layout inconsistent: {problems}")
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    y0, y1 = L["floor_y0"], L["floor_y1"]
    parts = []
    fh = L["floor_half"]
    slab = "Body_CargoDeck" if L["truck"] else "Body_Floorpan"
    parts += slab_with_holes(slab, -fh, fh, y0, y1, L["floor_bot"], L["floor_top"], m["frame"], L["floor_holes"],
                             bevel_width=0.08 if L["truck"] else 0.14)
    r, rot = L["r"], (0, math.radians(90), 0)
    if L["truck"]:
        rl = L["rails"]
        # ladder rails: full section between the axles, kicked up over each axle (frame kick-up)
        ys = sorted({y0, y1, *[k[0] for k in rl["kick"]], *[k[1] for k in rl["kick"]]})
        for tag, sx in (("L", -1), ("R", 1)):
            for i, (ya, yb) in enumerate(zip(ys, ys[1:])):
                kz = next((k[2] for k in rl["kick"] if k[0] <= ya + 1e-6 and yb <= k[1] + 1e-6), rl["z0"])
                n = f"Body_FrameRail_{tag}" if i == 0 else f"Body_FrameRail_{tag}_{i + 1:02d}"
                parts.append(add_beveled_box(n, (rl["w"], yb - ya, rl["z1"] - kz), (sx * rl["x"], (ya + yb) / 2, (kz + rl["z1"]) / 2),
                                             bevel_width=0.03, segments=3, mat=m["frame"]))
        bs = L["bed_sills"]   # transverse cross-sills lift the bed floor from the deck to the load-floor height
        for i, by in enumerate(bs["ys"], 1):
            parts.append(add_beveled_box(f"Body_BedSill_{i:02d}", (2 * bs["half"], bs["w"], bs["z1"] - bs["z0"]),
                                         (0, by, (bs["z0"] + bs["z1"]) / 2), bevel_width=0.03, segments=3, mat=m["frame"]))
        for tag, ay, ar in (("Front", L["yf"], L["axle_r_f"]), ("Rear", L["yr"], L["axle_r_r"])):
            parts.append(add_cylinder(f"Hardware_Axle_{tag}", ar, L["axle_len"], (0, ay, r), rot_euler=rot, mat=m["hw"]))
    else:
        # unibody: stub axles from the pan edge out to the hub face (no beam under the floor)
        stub = L["hub_face"] - fh - 0.02
        for tag, sx, ay, ar in (("FL", -1, L["yf"], L["axle_r_f"]), ("FR", 1, L["yf"], L["axle_r_f"]),
                                ("BL", -1, L["yr"], L["axle_r_r"]), ("BR", 1, L["yr"], L["axle_r_r"])):
            parts.append(add_cylinder(f"Hardware_Axle_{tag}", ar, stub, (sx * (L["hub_face"] - stub / 2), ay, r), rot_euler=rot, mat=m["hw"]))
    # axles end at the hub faces; the wheel hub's inner face (wheel centre - 0.41 x tyre width) bolts to the spacer
    for tag, sx, ay, ar in (("FL", -1, L["yf"], L["axle_r_f"]), ("FR", 1, L["yf"], L["axle_r_f"]),
                            ("BL", -1, L["yr"], L["axle_r_r"]), ("BR", 1, L["yr"], L["axle_r_r"])):
        # shock: from the axle top up to the floor underside (pickup) or beside the pan up to the cab floor (car)
        z0, z1 = r + ar, (L["floor_bot"] if L["truck"] else L["floor_top"])
        parts.append(add_cylinder(f"Hardware_Shock_{tag}", L["shock_r"], z1 - z0, (sx * L["shock_x"], ay, (z0 + z1) / 2), mat=m["chrome"]))
        parts.append(add_cylinder(f"Hardware_HubSpacer_{tag}", L["spacer_r"], L["spacer_len"], (sx * L["spacer_x"], ay, r), rot_euler=rot, mat=m["chrome"]))
    for tag, b in (("Front", L["bumper_front"]), ("Rear", L["bumper_rear"])):
        parts.append(add_pillowy_box(f"Hardware_Bumper_{tag}", (b["w"], b["depth"], b["h"]), (0, b["y"], b["z"]), m["chrome"], bevel_width=0.18, segments=5))
    ex = L["exhaust"]
    parts += exhaust_hangers(m, under_z=L["floor_bot"], exhaust_z=ex[2], hangers=L["hangers"])
    e, tr = L["engine"], L["trans"]
    parts += drivetrain_mounts(m, base_z=L["floor_top"], engine_y=e[1], trans_mount_y=L["trans_mount_y"])
    ft_ = L["floor_top"]
    fc = L["front_clip"]
    sockets = [
        add_empty("Socket_Cab", (0.0, L["cab_y"], ft_)),               # cab floor on the deck/pan top
        add_empty("Socket_Engine", e),                                  # top of the engine mounts
        add_empty("Socket_Transmission", tr),                           # bellhousing face meets the engine rear face
        add_empty("Socket_Headlights", fc["headlights_at"]),            # on the front clip fascia face
        add_empty("Socket_FrontClip", fc["origin"]),
        add_empty("Socket_Exhaust", ex),                                # runs under the axles it crosses
        add_empty("Socket_FuelTank", L["tank"]),                        # tank top = floor underside
        add_empty("Socket_StandUse_01", L["stand"]),
    ]
    for tag, sx, ay in (("FL", -1, L["yf"]), ("FR", 1, L["yf"]), ("BL", -1, L["yr"]), ("BR", 1, L["yr"])):
        sockets.append(add_empty(f"Socket_Wheel_{tag}", (sx * L["wx"], ay, r)))
    ev = L["ev"]   # multi-energy platform: the same chassis takes the EV powertrain (EV1)
    sockets += [add_empty("Socket_Battery", ev["battery_at"]),
                add_empty("Socket_DriveUnit_F", ev["drive_unit_f"]), add_empty("Socket_DriveUnit_R", ev["drive_unit_r"])]
    if L["truck"]:
        sockets.append(add_empty("Socket_Bed", (0.0, L["bed"]["y"], L["bed"]["z"])))
    else:
        sockets.append(add_empty("Socket_RearBody", L["rear_body"]["origin"]))
    for o in (*parts, *sockets):
        parent_to(o, root)
    # Collider from the layout envelope: body width x bumper-to-bumper x ground-to-deck-top (no literals, rule S1)
    cy0, cy1 = sorted((L["front_face"], L["rear_face"]))
    finish(root, aid, (2 * L["body_half"], cy1 - cy0, ft_), (0.0, (cy0 + cy1) / 2, ft_ / 2))
    mass =platform_layout.chassis_mass(L)   # S3: frame/pan stock + class running gear
    write_product_sheet(aid, {"factory": "chassis", "platform": L["platform"], "mass_lb": mass["total"], "mass_breakdown_lb": mass,
                              "interfaces": {"bolt_pattern": L["bolt_pattern"], "tire": L["tire"]},
                              "layout": {k: (round(v, 4) if isinstance(v, float) else v) for k, v in L.items()
                                         if isinstance(v, (int, float, str, bool))}})


def build_chassis_car_sedan():
    _build_chassis("base_chassis_car_sedan")


def build_chassis_van():
    _build_chassis("base_chassis_van")


# --- Powertrain (4) ---
def build_engine_inline4():
    aid = "mod_engine_inline4"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    block = add_beveled_box("Body_I4Block", (1.15, 2.15, 1.25), (0, 0, 0.625), bevel_width=0.05, segments=2, mat=m["hw"])
    valve = add_beveled_box("Accent_ValveCover", (0.85, 1.95, 0.34), (0, 0, 1.42), bevel_width=0.04, segments=2, mat=m["accent"])
    turbo = add_cylinder("Hardware_Turbo", 0.24, 0.32, (0.72, -0.35, 0.95), rot_euler=(0, math.radians(90), 0), mat=m["hw"])
    outlet = add_empty("Socket_ExhaustOutlet", (0.88, -0.35, 0.95))   # turbo outlet face (+X); downpipes start here
    for o in (block, valve, turbo, outlet):
        parent_to(o, root)
    finish(root, aid, (1.75, 2.25, 1.62), (0.1, 0, 0.81))


def build_engine_ev_dual():
    aid = "mod_engine_ev_dual"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    tray = add_beveled_box("Accent_BatteryTray", (4.4, 6.8, 0.42), (0, 0, 0.21), bevel_width=0.04, segments=2, mat=m["dark"])
    motor_f = add_cylinder("Hardware_Motor_Front", 0.42, 1.65, (0, -3.1, 0.48), rot_euler=(0, math.radians(90), 0), mat=m["hw"])
    motor_r = add_cylinder("Hardware_Motor_Rear", 0.42, 1.65, (0, 3.1, 0.48), rot_euler=(0, math.radians(90), 0), mat=m["hw"])
    for o in (tray, motor_f, motor_r):
        parent_to(o, root)
    finish(root, aid, (4.5, 7.2, 0.92), (0, 0, 0.46))


def build_trans_manual_6spd():
    aid = "mod_trans_manual_6spd"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    bell = add_cylinder("Hardware_Bellhousing", 0.68, 0.85, (0, -0.95, 0.14), rot_euler=(math.radians(90), 0, 0), mat=m["hw"])
    case = add_beveled_box("Hardware_Gearbox", (0.86, 1.65, 0.78), (0, 0.22, 0.10), bevel_width=0.05, segments=2, mat=m["hw"])
    shifter = add_cylinder("Accent_ShifterTower", 0.06, 0.82, (0, 0.55, 0.88), mat=m["dark"])
    for o in (bell, case, shifter):
        parent_to(o, root)
    finish(root, aid, (1.38, 2.55, 1.48), (0, -0.1, 0.48))


def build_trans_transfer_4wd():
    aid = "mod_trans_transfer_4wd"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    core = add_beveled_box("Hardware_TransferCase", (1.28, 1.15, 0.92), (0, 0, 0.12), bevel_width=0.06, segments=2, mat=m["hw"])
    out_f = add_cylinder("Hardware_FrontOutput", 0.20, 0.65, (-0.42, -0.78, -0.05), rot_euler=(math.radians(90), 0, 0), mat=m["frame"])
    out_r = add_cylinder("Hardware_RearOutput", 0.22, 0.65, (0.12, 0.78, 0.10), rot_euler=(math.radians(90), 0, 0), mat=m["frame"])
    for o in (core, out_f, out_r):
        parent_to(o, root)
    finish(root, aid, (1.35, 2.25, 0.96), (0, 0, 0.12))


# --- Wheels (4: Steelie A/T, Classic Mesh, Mud Beadlock Crawler, Sport Split-Y) ---
# Wheel factory: every wheel is a tyre size code + bolt pattern from the SSOT (part_families.json "wheel").
# Tyre radius/width and rim size come from the code; RIM_FLANGE_FT is the visible flange beyond the bead seat.
WHEELS = {
    "mod_wheel_steelie_work": {"tire": "265/70R17", "bolt_pattern": "6x139.7"},
    "mod_wheel_classic_mesh": {"tire": "245/60R18", "bolt_pattern": "6x139.7"},
    "mod_wheel_mud_beadlock": {"tire": "35x12.50R17", "bolt_pattern": "6x139.7"},
    "mod_wheel_sport_split_y": {"tire": "255/50R20", "bolt_pattern": "6x139.7"},
    "mod_wheel_steelie_car16": {"tire": "205/55R16", "bolt_pattern": "5x114.3"},   # compact-sedan platform wheel
}
RIM_FLANGE_FT = 0.05


def wheel_dims(aid):
    spec = WHEELS[aid]
    t = standards.tire(spec["tire"])
    standards.bolt_pattern(spec["bolt_pattern"])          # must be a standard pattern (universal fit)
    return {"outer_r": t["radius_ft"], "width": t["width_ft"], "rim_r": t["rim_radius_ft"] + RIM_FLANGE_FT}


def wheel_sheet(aid):
    spec = WHEELS[aid]
    write_product_sheet(aid, {"factory": "wheel", "interfaces": {"bolt_pattern": spec["bolt_pattern"], "tire": spec["tire"]},
                              "tire": standards.tire(spec["tire"])})


def build_wheel_steelie_work():
    aid = "mod_wheel_steelie_work"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    parts = add_rounded_tire(
        **wheel_dims(aid),
        mat_tire=m["tire"], mat_rim=m["frame"], mat_hub=m["hw"],
        spokes=0, tread_blocks=24, segs=36,
        tread_style="all_terrain", rim_style="steelie", caliper_color=(0.56, 0.58, 0.62, 1.0),
    )
    for o in parts:
        parent_to(o, root)
    finish(root, aid, (0.98, 2.64, 2.64), (0, 0, 0))
    wheel_sheet(aid)


def build_wheel_classic_mesh():
    aid = "mod_wheel_classic_mesh"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    parts = add_rounded_tire(
        **wheel_dims(aid),
        mat_tire=m["tire"], mat_rim=m["chrome"], mat_hub=m["accent"],
        spokes=10, tread_blocks=0, segs=36,
        tread_style="classic", rim_style="mesh", caliper_color=(0.68, 0.70, 0.74, 1.0),
    )
    for o in parts:
        parent_to(o, root)
    finish(root, aid, (0.90, 2.48, 2.48), (0, 0, 0))
    wheel_sheet(aid)


def build_wheel_mud_beadlock():
    aid = "mod_wheel_mud_beadlock"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    parts = add_rounded_tire(
        **wheel_dims(aid),
        mat_tire=m["tire"], mat_rim=m["frame"], mat_hub=m["chrome"],
        spokes=5, tread_blocks=24, segs=36,
        tread_style="mud", rim_style="star5", caliper_color=(0.94, 0.68, 0.14, 1.0), beadlock=True,
    )
    for o in parts:
        parent_to(o, root)
    finish(root, aid, (1.14, 2.88, 2.88), (0, 0, 0))
    wheel_sheet(aid)


def build_wheel_sport_split_y():
    aid = "mod_wheel_sport_split_y"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    parts = add_rounded_tire(
        **wheel_dims(aid),
        mat_tire=m["tire"], mat_rim=m["dark"], mat_hub=m["chrome"],
        spokes=10, tread_blocks=0, segs=36,
        tread_style="street", rim_style="split_y", caliper_color=(0.86, 0.12, 0.12, 1.0),
    )
    for o in parts:
        parent_to(o, root)
    finish(root, aid, (0.98, 2.48, 2.48), (0, 0, 0))
    wheel_sheet(aid)


def build_wheel_steelie_car16():
    aid = "mod_wheel_steelie_car16"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    parts = add_rounded_tire(
        **wheel_dims(aid),
        mat_tire=m["tire"], mat_rim=m["frame"], mat_hub=m["hw"],
        spokes=0, tread_blocks=0, segs=36,
        tread_style="street", rim_style="steelie", caliper_color=(0.56, 0.58, 0.62, 1.0),
    )
    for o in parts:
        parent_to(o, root)
    d = wheel_dims(aid)
    finish(root, aid, (d["width"] * 1.1, d["outer_r"] * 2, d["outer_r"] * 2), (0, 0, 0))
    wheel_sheet(aid)


def main():
    builders = [
        build_chassis_car_sedan,
        build_chassis_van,
        build_front_clip_sedan,
        build_front_clip_van,
        build_engine_inline4,
        build_engine_ev_dual,
        build_trans_manual_6spd,
        build_trans_transfer_4wd,
        build_wheel_steelie_work,
        build_wheel_classic_mesh,
        build_wheel_mud_beadlock,
        build_wheel_sport_split_y,
        build_wheel_steelie_car16,
    ]
    run_builders(builders)
    print(f"[phase12_vehicles] Built {len(builders)} batch-1 vehicle modules.")


if __name__ == "__main__":
    main()
