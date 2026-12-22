"""
platform_layout.py - one place that turns a platform standard (SSOT) into chassis coordinates.

Pure Python (no bpy): the chassis, front-clip, bed and rear-body factories, the tests and the audits all read the same
numbers, so a change to assets/standards/vehicle_standards.json moves every dependent part together.

Frame: feet, +Z up, front = -Y, origin on the ground midway between the axles. Rules (S1, V2 in docs/FACTORY_RULES.md):
  * axles at y = -/+ wheelbase/2, axle height = tyre radius (tyre code from the platform)
  * wheel sockets at x = +/- track/2; hub face = track/2 - HUB_HALF_FRAC * tyre width (wheel factory hub depth)
  * body faces at front/rear overhang; body width from the platform; tyres must sit inside it
  * pickup: bed rear sits on the rear bumper, cab rear on the bed front; sedan: cab front just behind the front arch
  * engine/transmission follow the cab (the shared cab's drivetrain tunnel is built around CAB_ENGINE_DATUM)
  * exhaust runs under the axles it crosses; its lowest point must keep the platform ground clearance
Every other number here is a named derived constant with the rule that produces it.
"""
from __future__ import annotations

from functools import lru_cache

import standards

# ---- shared-part geometry the layout must respect (measured from the promoted parts' builders) ----
HUB_HALF_FRAC = 0.41            # wheel factory: hub depth 0.82 x tyre width, centred on the wheel
WHEEL_OPENING_CLEAR = 0.25      # tyre-to-body clearance along Y around every wheel opening
JOUNCE_EXTRA = 0.10             # arch top = tyre top + half the platform wheel travel + this
CAB_HALF_LEN = 2.125            # mod_truck_cab_regular: cab_len 4.25, origin at its centre, floor at the socket
CAB_ENGINE_DATUM = 2.70         # cab socket y - engine socket y: shifter boot (cab-local 0.30) = trans socket + 0.55
ENGINE_MOUNT_H = 0.23           # drivetrain_mounts: engine socket = floor top + 0.23
ENGINE_TOP = 1.59               # mod_engine_inline4 valve cover top above its socket
ENGINE_HALF_LEN = 1.075         # block 2.15 long, centred on the socket
HOOD_CLEAR = 0.05               # hood underside above the engine top
TRANS_DY, TRANS_DZ = 2.45, 0.31 # bellhousing face meets the engine rear face; crank centreline
TRANS_MOUNT_DY = 3.15
ENGINE_OUTLET = (0.88, -0.35, 0.95)   # mod_engine_inline4 Socket_ExhaustOutlet (engine-local)
DOWNPIPE_DX = 0.17              # downpipe drops this far outboard of the outlet (floor pass-through)
EXHAUST_DY = 4.80               # exhaust socket sits this far behind the engine socket (inlet just behind the outlet)
EXHAUST_TIP_END = 7.22          # mod_exhaust_stock_single tip end (exhaust-local y)
EXHAUST_LOWEST = 0.03           # muffler bottom (exhaust-local z)
EXHAUST_TOP_MAX = 0.45          # muffler top
EXHAUST_PROFILE = (             # (y0, y1, top_z) exhaust-local, mod_exhaust_stock_single
    (-4.90, -0.70, 0.32),       # header pipe
    (-0.50, 1.70, 0.45),        # muffler
    (1.60, 6.67, 0.33),         # tailpipe
    (6.67, 7.22, 0.36),         # tip
)
AXLE_CLEAR = 0.05               # exhaust top / floor underside to axle
TANK_LEN = 3.0                  # mod_fuel_tank_std overall (2.85 + neck/straps)
TANK_TOP = 0.79                 # tank top above its socket
TANK_HOLE = (-1.35, 0.86)       # recess x span (tank-local): filler-neck end .. strap edge, so both seat on the edges
TANK_BODY_HALF_LEN = 1.425      # mod_fuel_tank_std body 2.85 long: the recess hugs it (contact = load path)
FRAME_KICK = 0.35               # frame rails kick up over each axle this far beyond the axle radius
BED_FRONT_WALL, BED_TAILGATE = 0.34, 0.28   # bed outer length = inner length + walls
BED_FLOOR_T = 0.28


@lru_cache(maxsize=None)
def layout(chassis_id: str) -> dict:
    found = standards.platform_for_build(chassis_id)
    if not found:
        raise KeyError(f"{chassis_id} claims no platform in vehicle_standards.json builds")
    pid, _ = found
    p = standards.platform(pid)
    ft = standards.ft
    truck = "bed" in p                                     # body-on-frame pickup vs unibody car
    t = standards.tire(p["wheel"]["tire"])
    r, tw = t["radius_ft"], t["width_ft"]
    wb = ft(p["wheelbase_in"])
    yf, yr = -wb / 2, wb / 2
    track = ft(min(p["track_front_in"], p["track_rear_in"]))
    wx = track / 2
    hub_face = wx - HUB_HALF_FRAC * tw
    body_half = ft(p["body_width_in"]) / 2
    front_face = yf - ft(p["front_overhang_in"])
    rear_face = yr + ft(p["rear_overhang_in"])
    gc = ft(p["ground_clearance_in"])
    jounce = ft(max(p["suspension"]["wheel_travel_in"])) / 2 + JOUNCE_EXTRA
    arch_top = 2 * r + jounce
    arch_half = r + WHEEL_OPENING_CLEAR

    L = {"chassis": chassis_id, "platform": pid, "truck": truck, "r": r, "tire_w": tw, "tire": t["code"],
         "bolt_pattern": p["wheel"]["bolt_pattern"], "wb": wb, "yf": yf, "yr": yr, "track": track, "wx": wx,
         "hub_face": hub_face, "body_half": body_half, "front_face": front_face, "rear_face": rear_face,
         "ground_clearance": gc, "arch_top": arch_top, "arch_half": arch_half}

    if truck:
        b = p["bed"]
        axle_r_f, axle_r_r, spacer_len, spacer_r = 0.16, 0.18, 0.28, 0.32
        bump_f = dict(depth=0.68, h=0.66)
        bump_r = dict(depth=0.60, h=0.62)
        floor_t = 0.28
        floor_top = ft(p["cab_floor_height_in"])                     # cab floor on the frame deck
        bed_z = ft(b["load_floor_height_in"]) - BED_FLOOR_T          # bed floor top = load-floor height (on sills)
        floor_half = ft(b["between_wheelwells_in"]) / 2             # deck fits between the wheel wells
        rail_w, rail_h = ft(p["frame"]["rail_section_in"][0]), ft(p["frame"]["rail_section_in"][1])
        rail_x = ft(p["frame"]["rail_spacing_outside_in"]) / 2 - rail_w / 2
        bed_len = ft(b["inner_length_in"]) + BED_FRONT_WALL + BED_TAILGATE
        bed_rear = rear_face - bump_r["depth"]
        bed_y = bed_rear - bed_len / 2
        cab_rear = bed_y - bed_len / 2 - 0.05
        cab_y = cab_rear - CAB_HALF_LEN
    else:
        axle_r_f = axle_r_r = 0.14
        spacer_len, spacer_r = 0.24, 0.28
        bump_f = dict(depth=0.64, h=0.56)
        bump_r = dict(depth=0.58, h=0.54)
        floor_t = 0.44
        # unibody: stub axles outboard of the pan, so the pan only has to clear the exhaust above ground clearance
        floor_top = gc - EXHAUST_LOWEST + EXHAUST_TOP_MAX + AXLE_CLEAR + 0.02 + floor_t
        cab_front = yf + arch_half
        cab_y = cab_front + CAB_HALF_LEN
        cab_rear = cab_y + CAB_HALF_LEN
    floor_bot = floor_top - floor_t
    shock_r = 0.14 if truck else 0.11
    shock_x = hub_face - spacer_len - (0.36 if truck else 0.28)
    if not truck:
        floor_half = shock_x - shock_r                              # shocks rise beside the pan to the cab floor
    cab_front = cab_y - CAB_HALF_LEN

    engine_y = cab_y - CAB_ENGINE_DATUM
    engine_z = floor_top + ENGINE_MOUNT_H
    hood_under = engine_z + ENGINE_TOP + HOOD_CLEAR

    # exhaust: as far forward as the engine allows, tip never past the rear face; under every axle it crosses
    ex_y = min(engine_y + EXHAUST_DY, rear_face - EXHAUST_TIP_END)
    axles = [(yf, axle_r_f), (yr, axle_r_r)] if truck else []      # unibody stub axles never cross the exhaust
    zs = []
    for ay, ar in axles:
        for y0, y1, top in EXHAUST_PROFILE:
            if y0 + ex_y < ay + ar and y1 + ex_y > ay - ar:
                zs.append(r - ar - AXLE_CLEAR - top)
    ex_z = min(zs + [floor_bot - AXLE_CLEAR - EXHAUST_TOP_MAX])    # and always under the floor (hangers)
    out_x, out_y, _ = ENGINE_OUTLET
    downpipe_xy = (out_x + DOWNPIPE_DX, engine_y + out_y)

    if truck:   # behind the rear axle, between the rails, hung from the deck
        tank_x, tank_y, tank_top = 0.12, yr + axle_r_r + 0.10 + TANK_LEN / 2, floor_bot
    else:       # under the rear seat / trunk, recessed through the pan (top flush with the pan top)
        tank_x, tank_y, tank_top = -0.5, cab_rear + 0.26 + TANK_LEN / 2, floor_top
    holes = [(downpipe_xy[0] - 0.2, downpipe_xy[0] + 0.2, downpipe_xy[1] - 0.2, downpipe_xy[1] + 0.2)]
    if not truck:
        holes.append((tank_x + TANK_HOLE[0], tank_x + TANK_HOLE[1], tank_y - TANK_BODY_HALF_LEN, tank_y + TANK_BODY_HALF_LEN))
    hangers = [(0.75, ex_y + 0.0, 0.45), (0.75, ex_y + 1.2, 0.45), (1.15, yr + 0.8, 0.33)]

    bump_z = (floor_bot - rail_h + floor_bot) / 2 if truck else (floor_top + floor_bot) / 2
    bump_w = 2 * body_half - 0.10
    rail_y0 = front_face + bump_f["depth"]
    rail_y1 = rear_face - bump_r["depth"]

    L.update(axle_r_f=axle_r_f, axle_r_r=axle_r_r, axle_len=2 * hub_face, spacer_len=spacer_len, spacer_r=spacer_r,
             spacer_x=hub_face - spacer_len / 2, shock_x=shock_x, shock_r=shock_r,
             floor_top=floor_top, floor_bot=floor_bot, floor_t=floor_t, floor_half=floor_half,
             floor_y0=rail_y0, floor_y1=rail_y1, floor_holes=holes,
             cab_y=cab_y, cab_front=cab_front, cab_rear=cab_rear,
             engine=(0.0, engine_y, engine_z), trans=(0.0, engine_y + TRANS_DY, engine_z + TRANS_DZ),
             trans_mount_y=engine_y + TRANS_MOUNT_DY, hood_under=hood_under,
             exhaust=(0.0, ex_y, ex_z), downpipe_xy=downpipe_xy,
             tank=(tank_x, tank_y, tank_top - TANK_TOP), hangers=hangers,
             bumper_front=dict(y=front_face + bump_f["depth"] / 2, z=bump_z, w=bump_w, **bump_f),
             bumper_rear=dict(y=rear_face - bump_r["depth"] / 2, z=bump_z, w=bump_w, **bump_r),
             front_clip=_front_clip(L, front_face, bump_f, bump_z, cab_front, floor_top, hood_under, truck),
             stand=(body_half + 0.7, engine_y, 0.0))
    if truck:
        kick = [(ay - ar - FRAME_KICK, ay + ar + FRAME_KICK, r + ar + AXLE_CLEAR) for ay, ar in axles]
        L["rails"] = dict(x=rail_x, w=rail_w, h=rail_h, z0=floor_bot - rail_h, z1=floor_bot, kick=kick)
        L["bed"] = _bed(L, p, bed_y, bed_len, bed_z)
        # transverse bed cross-sills lift the bed floor from the cab-floor deck to the load-floor height
        n = 4
        L["bed_sills"] = dict(half=rail_x + rail_w / 2, w=rail_w, z0=floor_top, z1=bed_z,
                              ys=[bed_y - bed_len / 2 + 0.5 + i * (bed_len - 1.0) / (n - 1) for i in range(n)])
    else:
        L["rear_body"] = _rear_body(L, cab_rear, rear_face - bump_r["depth"], floor_top)
    L["ev"] = _ev(L, p, truck)
    L["front_clip"]["charge_port_at"] = (-body_half, (L["front_clip"]["fascia"][1] + L["front_clip"]["arch"][0]) / 2,
                                         hood_under - 0.45)
    return L


def _ev(L, p, truck):
    """EV powertrain on the SAME chassis (multi-energy platform): one drive unit on each axle line, battery pack in the
    floor between them, bottom above ground clearance. Sizes come from the layout + standards.ev() (EV3/EV4)."""
    e, ft = standards.ev(), standards.ft
    gc_min = L["ground_clearance"] + ft(e["pack"]["ground_clearance_margin_in"])
    du_l = ft(e["drive_units"]["heavy" if truck else "compact"]["length_in"])
    if truck:   # e-axle module just inboard of each beam axle, between the rails, under the deck
        d = e["drive_units"]["heavy"]
        du = dict(cls="heavy", w=ft(d["width_in"]), l=du_l, h=ft(d["height_in"]))
        f_y = L["yf"] + L["axle_r_f"] + du_l / 2
        r_y = L["yr"] - L["axle_r_r"] - du_l / 2
        du_z = L["floor_bot"] - du["h"] / 2          # hangs from the deck (load path), beside the axle
        half = L["rails"]["x"] - L["rails"]["w"] / 2 - ft(e["pack"]["side_inset_in"])
    else:       # under the pan on the axle line, between the stub axles
        h = L["floor_bot"] - gc_min
        du = dict(cls="compact", w=2 * L["floor_half"], l=du_l, h=h)
        f_y, r_y, du_z = L["yf"], L["yr"], L["floor_bot"] - h / 2
        half = L["floor_half"] - ft(e["pack"]["side_inset_in"])
    y0, y1 = f_y + du_l / 2, r_y - du_l / 2
    h = min(ft(e["pack"]["height_in"]), L["floor_bot"] - gc_min)
    vol_l = (2 * half) * (y1 - y0) * h * 28.3168
    kwh = vol_l * e["pack"]["volumetric_wh_per_l"] / 1000
    return dict(drive_unit=du, drive_unit_f=(0.0, f_y, du_z), drive_unit_r=(0.0, r_y, du_z),
                pack=dict(half=half, y0=y0, y1=y1, h=h, top=L["floor_bot"]), battery_at=(0.0, (y0 + y1) / 2, L["floor_bot"]),
                pack_kwh=round(kwh, 1), pack_mass_lb=round(kwh * 1000 / e["pack"]["gravimetric_wh_per_kg"] * 2.20462, 1),
                nominal_v=e["pack"]["nominal_v"])


def _front_clip(L, front_face, bump_f, bump_z, cab_front, floor_top, hood_under, truck):
    bh, yf = L["body_half"], L["yf"]
    fascia_y0, fascia_y1 = front_face + 0.10, front_face + 0.70
    fascia_z0 = bump_z + bump_f["h"] / 2
    arch_y0, arch_y1 = yf - L["arch_half"], yf + L["arch_half"]
    fender_in = bh - 1.10
    hood_t = 0.34 if truck else 0.30
    return dict(origin=(0.0, cab_front, floor_top), body_half=bh, fender_in=fender_in, hood_t=hood_t,
                fascia=(fascia_y0, fascia_y1, fascia_z0, hood_under), hood=(fascia_y0, cab_front - 0.02, hood_under),
                arch=(arch_y0, arch_y1, L["arch_top"]), floor_top=floor_top, cab_front=cab_front,
                grille_at=(0.0, fascia_y0 - 0.11, fascia_z0 + 0.77),
                headlights_at=(0.0, fascia_y0 - 0.14, fascia_z0 + 0.36))


def _bed(L, p, bed_y, bed_len, floor_top):
    b, ft = p["bed"], standards.ft
    return dict(y=bed_y, z=floor_top, length=bed_len, inner_len=ft(b["inner_length_in"]),
                inner_half=ft(b["inner_width_in"]) / 2, wheelwell_half=ft(b["between_wheelwells_in"]) / 2,
                depth=ft(b["depth_in"]), outer_half=L["body_half"],
                arch_y=L["yr"] - bed_y, arch_half=L["arch_half"], arch_top=L["arch_top"] - floor_top)


def _rear_body(L, cab_rear, rear_end, floor_top):
    y0 = cab_rear + 0.01
    return dict(origin=(0.0, y0, floor_top), length=rear_end - y0, half=L["body_half"],
                wheelhouse_x=L["wx"] - L["tire_w"] / 2 - 0.12,
                arch_y=L["yr"] - y0, arch_half=L["arch_half"], arch_top=L["arch_top"] - floor_top)


UNIBODY_STRUCTURE_FACTOR = 1.5   # floor rails, rockers and crossmembers welded to the pan: ~ +50% of the pan sheet
DECK_GAUGE = 14                  # frame deck / mounting plate sheet
PAN_GAUGE = 16                   # unibody floor pan sheet


def chassis_mass(L: dict) -> dict:
    """Chassis mass from raw material (S3): frame/pan stock x length/area + the class running-gear archetype."""
    p = standards.platform(L["platform"])
    length = L["floor_y1"] - L["floor_y0"]
    sheet_lb_ft2 = lambda g: standards.sheet(g) * standards.material("steel")["density"]  # noqa: E731
    out = {"running_gear": p["mass"]["running_gear_lb"]}
    if L["truck"]:
        ch = standards.channel("frame_c_3x8_0_25")
        n_cross = max(4, int(length / 4.0))
        out["rails"] = 2 * length * ch["lb_per_ft"]
        out["crossmembers"] = n_cross * 2 * L["rails"]["x"] * ch["lb_per_ft"]
        out["bed_sills"] = len(L["bed_sills"]["ys"]) * 2 * L["bed_sills"]["half"] * ch["lb_per_ft"]
        out["deck"] = 2 * L["floor_half"] * length * sheet_lb_ft2(DECK_GAUGE)
    else:
        out["floor_structure"] = 2 * L["floor_half"] * length * sheet_lb_ft2(PAN_GAUGE) * UNIBODY_STRUCTURE_FACTOR
    out = {k: round(v, 1) for k, v in out.items()}
    out["total"] = round(sum(out.values()), 1)
    return out


def validate(L: dict) -> list[str]:
    """Self-audit of the layout (pure maths, before any geometry is built). Empty list = consistent."""
    errs = []
    if L["wx"] + L["tire_w"] / 2 > L["body_half"] + 1e-6:
        errs.append(f"tyres outside the body: {L['wx'] + L['tire_w'] / 2:.3f} > {L['body_half']:.3f}")
    if L["cab_front"] < L["yf"] + L["arch_half"] - 1e-6:
        errs.append(f"cab front {L['cab_front']:.2f} inside the front wheel opening (needs >= {L['yf'] + L['arch_half']:.2f})")
    if L["cab_rear"] > L["yr"] - L["arch_half"] and not L["truck"]:
        errs.append(f"cab rear {L['cab_rear']:.2f} inside the rear wheel opening")
    ex = L["exhaust"]
    if ex[2] + EXHAUST_LOWEST < L["ground_clearance"] - 1e-6:
        errs.append(f"exhaust lowest point {ex[2] + EXHAUST_LOWEST:.3f} below ground clearance {L['ground_clearance']:.3f}")
    if ex[1] + EXHAUST_TIP_END > L["rear_face"] + 1e-6:
        errs.append("exhaust tip past the rear face")
    if L["engine"][1] - ENGINE_HALF_LEN < L["front_clip"]["fascia"][1]:
        errs.append("engine front inside the fascia")
    if L["truck"] and L["floor_half"] > L["wx"] - L["tire_w"] / 2:
        errs.append("deck wider than the tyre inner faces")
    if L["shock_x"] + L["shock_r"] > L["hub_face"] - L["spacer_len"]:
        errs.append("shock overlaps the hub spacer")
    ev = L["ev"]
    if ev["pack"]["top"] - ev["pack"]["h"] < L["ground_clearance"]:
        errs.append("EV pack bottom below ground clearance")
    if ev["pack"]["y1"] <= ev["pack"]["y0"]:
        errs.append("EV pack has no room between the drive units")
    return errs
