"""
Hearth & Beam - trailer + hitch factory (industrial line; golden rule G1, night backlog "trailers").

Light-duty trailers and hitch hardware from assets/standards/trailer_standards.json, laid out by _shared/trailer.py:
  axle      placed where the loaded tongue weight is 12.5% of GTW (x_axle = x_cg / (1 - f)); tandem = group centre
  ratings   axle class, ST tire size, coupler ball and receiver class are the standard's (SAE J684), and the test line
            checks GTW / tongue / axle load against them
  boat      the bunk trailer is sized to the marine line hull it carries (length, beam, bottom width, deadrise)
  lights    stop/tail/turn + side markers; clearance lamps when 80 in or wider (FMVSS 108)
Hitch balls (1-7/8, 2, 2-5/16 in) and a 2 in receiver ball mount are the same parts the couplers are sized for.
Game frame: feet, +Z up, coupler (front) toward -Y; origin on the ground under the coupler ball.
"""

import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to, add_beveled_box, add_cylinder  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
from lathe import lathe, sweep  # noqa: E402
import trailer  # noqa: E402

FACTORY = "trailer"
PRODUCTS = {"trl_utility_5x8": ("trailer", "utility_5x8"), "trl_utility_6x12": ("trailer", "utility_6x12"),
            "trl_boat_16": ("trailer", "boat_16"), "trl_boat_20": ("trailer", "boat_20"),
            "trl_hitch_ball_1_7_8": ("ball", "1_7_8"), "trl_hitch_ball_2": ("ball", "2"), "trl_hitch_ball_2_5_16": ("ball", "2_5_16"),
            "trl_ball_mount_2": ("mount", "III")}
IN = 1 / 12.0
STEEL_LB_IN3 = 0.284


def _axle_x(obj):
    obj.rotation_euler = (0, math.pi / 2, 0)                     # lathe axis Z -> axle axis X
    return obj


def wheel(prefix, tire, x, y, mats):
    """ST trailer tire on a steel rim, axle along X, centred at (x, y, tire radius)."""
    rubber, rim_m, hub_m = mats
    R, W, rr = tire["od_in"] / 2, tire["w_in"], tire["rim_in"] / 2
    prof = []
    for i in range(15):
        a = math.pi * i / 14
        prof.append(((rr + (R - rr) * math.sin(a) ** 0.7) * IN, (-W / 2 * math.cos(a) * 0.95) * IN))
    # prof already starts/ends on the bead (sin 0 = 0): repeating those points made zero-area rings
    t = _axle_x(lathe(f"{prefix}_Tire", prof, rubber, segs=56))
    t.location = (x, y, R * IN)
    rim = _axle_x(lathe(f"{prefix}_Rim", [(0.0, -W * 0.42 * IN), (rr * 0.55 * IN, -W * 0.45 * IN), (rr * IN, -W * 0.47 * IN),
                                          (rr * IN, W * 0.47 * IN), (rr * 0.55 * IN, W * 0.3 * IN), (0.0, W * 0.32 * IN)], rim_m, segs=48))
    rim.location = (x, y, R * IN)
    side = 1 if x > 0 else -1
    hub = _axle_x(lathe(f"{prefix}_Hub", [(0.0, 0.0), (2.6 * IN, 0.0), (2.4 * IN, 1.6 * IN), (1.2 * IN, 2.4 * IN), (0.0, 2.5 * IN)], hub_m, segs=32))
    hub.rotation_euler = (0, side * math.pi / 2, 0)
    hub.location = (x + side * W * 0.3 * IN, y, R * IN)
    return [t, rim, hub]


def ball_part(prefix, key, base, mat):
    """Coupler ball (SAE J684 size) on its shank: sphere, neck, collar flange, hex nut, threaded shank."""
    b = trailer.spec()["balls"][key]
    r, sh, sl = b["dia_in"] / 2, b["shank_in"] / 2, b["shank_len_in"]
    prof = [(0.0, -sl - 0.9), (sh * 0.85, -sl - 0.9), (sh, -sl - 0.75)]
    for i in range(9):                                            # thread ripple on the shank
        z = -sl - 0.75 + (sl - 0.2) * i / 8
        prof.append((sh * (0.93 + 0.07 * (i % 2)), z))
    prof += [(sh, -0.95), (sh * 1.9, -0.95), (sh * 1.9, -0.55), (sh, -0.5),          # hex nut (round, under the plate)
             (sh, 0.0), (r * 1.25, 0.05), (r * 1.3, 0.35), (r * 1.15, 0.45),          # collar flange on top of the plate
             (r * 0.62, 0.55), (r * 0.6, 0.95)]                                       # neck
    cz = 0.95 + r * 0.92
    for i in range(1, 12):                                        # sphere from the neck to the crown
        a = -math.asin(0.92) + (math.pi / 2 + math.asin(0.92)) * i / 11
        prof.append((max(0.0, r * math.cos(a)), cz + r * math.sin(a)))
    prof.append((0.0, cz + r))
    ob = lathe(f"{prefix}_Ball", [(x * IN, z * IN) for x, z in prof], mat, segs=40)
    ob.location = base
    top = base[2] + (cz + r) * IN
    vol = 4 / 3 * math.pi * r ** 3 + math.pi * sh ** 2 * sl + math.pi * ((r * 1.25) ** 2) * 0.4
    return ob, top, vol


def build_trailer(aid):
    _, tid = PRODUCTS[aid]
    t = trailer.trailer(tid)
    lo = trailer.layout(t)
    rep = trailer.report(tid)
    S = trailer.spec()
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    galv = make_mat("Steel_Galvanized", (0.62, 0.64, 0.66, 1), roughness=0.45, metallic=0.8)
    paint = make_mat("Paint_Frame_Black", (0.08, 0.08, 0.09, 1), roughness=0.4, metallic=0.3)
    rubber = make_mat("Tire_Rubber", (0.05, 0.05, 0.05, 1), roughness=0.85)
    rim_m = make_mat("Rim_White", (0.85, 0.85, 0.83, 1), roughness=0.35, metallic=0.4)
    wood = make_mat("Deck_Wood", (0.55, 0.4, 0.24, 1), roughness=0.75)
    carpet = make_mat("Bunk_Carpet", (0.12, 0.14, 0.2, 1), roughness=0.95)
    red = make_mat("Lamp_Red", (0.75, 0.04, 0.03, 1), roughness=0.2, emission=(0.6, 0.02, 0.01, 1), emission_strength=0.6)
    amber = make_mat("Lamp_Amber", (0.95, 0.55, 0.05, 1), roughness=0.2, emission=(0.8, 0.4, 0.02, 1), emission_strength=0.6)
    frame_m = galv if t["kind"] == "boat" else paint
    fw, fh = (v * IN for v in t["frame_in"])
    tire = lo["tire"]
    R = tire["od_in"] / 2 * IN
    deck_top = lo["deck_h_in"] * IN
    rail_z = deck_top - fh / 2
    y0, L, W = lo["deck_front"], lo["deck_len"], lo["width"]
    y1 = y0 + L
    half = W / 2
    objs = []
    # --- frame: side rails, crossmembers, A-frame tongue to the coupler ---
    for side in (-1, 1):
        nm = "L" if side < 0 else "R"
        objs.append(add_beveled_box(f"Frame_Rail{nm}", (fw, L, fh), (side * (half - fw / 2), y0 + L / 2, rail_z), frame_m, fw * 0.12, 2))
        objs.append(connect_between(f"Frame_Tongue{nm}", (side * 0.12, 0.55, rail_z), (side * (half - fw / 2), y0 + 0.1, rail_z), fh * 0.48, frame_m))
    n_cross = max(3, int(L / 2.0) + 1)
    for k in range(n_cross):
        y = y0 + 0.08 + (L - 0.16) * k / (n_cross - 1)
        objs.append(add_beveled_box(f"Frame_Cross_{k:02d}", (W - 2 * fw, fw * 0.9, fh * 0.8), (0, y, rail_z - fh * 0.1), frame_m, fw * 0.1, 2))
    objs.append(add_beveled_box("Frame_TongueSpine", (fw, y0 - 0.3, fh), (0, 0.3 + (y0 - 0.3) / 2, rail_z), frame_m, fw * 0.12, 2))
    # --- coupler + jack + safety chains ---
    ball = S["balls"][t["ball"]]
    cz = rail_z + fh * 0.3
    objs.append(add_beveled_box("Hitch_Coupler", (3.2 * IN, 14 * IN, 3.6 * IN), (0, 0.35, cz), galv, 0.8 * IN, 3))
    dome = lathe("Hitch_CouplerSocket", [(0.0, 0.0), (ball["dia_in"] * 0.72 * IN, 0.0), (ball["dia_in"] * 0.7 * IN, 1.2 * IN),
                                         (ball["dia_in"] * 0.45 * IN, 2.0 * IN), (0.0, 2.2 * IN)], galv, segs=32)
    dome.location = (0, 0.0, cz - 1.8 * IN)
    objs.append(dome)
    objs.append(add_beveled_box("Hitch_Latch", (1.2 * IN, 4 * IN, 1.4 * IN), (0, 0.2, cz + 2.2 * IN), paint, 0.4 * IN, 2))
    jy = 1.4
    objs.append(add_cylinder("Jack_Tube", 1.1 * IN, 26 * IN, (half * 0.25 + 0.15, jy, cz - 1 * IN), (0, 0, 0), galv, 32))
    objs.append(add_cylinder("Jack_Foot", 2.6 * IN, 0.8 * IN, (half * 0.25 + 0.15, jy, 0.6 * IN), (0, 0, 0), galv, 32))
    objs.append(connect_between("Jack_Crank", (half * 0.25 + 0.15, jy, cz + 12 * IN), (half * 0.25 + 0.15 + 6 * IN, jy, cz + 12 * IN), 0.4 * IN, galv))
    for side in (-1, 1):
        pts = [(side * (0.1 + 0.05 * k / 6), 0.9 - 0.8 * k / 6, cz - 0.05 - 0.45 * math.sin(math.pi * k / 6)) for k in range(7)]
        objs.append(sweep(f"Hitch_SafetyChain{'L' if side < 0 else 'R'}", pts, 0.28 * IN, galv, segs=10))
    # --- running gear: axle(s), leaf springs, wheels, fenders ---
    tandem = t["axles"] == 2
    axles_y = [lo["x_axle"] - 1.45, lo["x_axle"] + 1.45] if tandem else [lo["x_axle"]]
    track = W + 2 * (tire["w_in"] * IN * 0.6) if t["kind"] == "utility" else W + tire["w_in"] * IN * 0.8
    tube = S["axles"][t["axle"]]["tube_in"] * IN
    for i, ay in enumerate(axles_y):
        objs.append(connect_between(f"Axle_Beam_{i}", (-track / 2 + 0.25, ay, R), (track / 2 - 0.25, ay, R), tube / 2, paint))
        for side in (-1, 1):
            nm = f"{'L' if side < 0 else 'R'}{i}"
            sx = side * (half - fw / 2)
            leaf = [(sx, ay - 1.25 + 2.5 * k / 10, R + tube / 2 + 0.18 * math.sin(math.pi * k / 10) * -1 + 0.2) for k in range(11)]
            objs.append(sweep(f"Spring_Leaf{nm}", leaf, 1.0 * IN, paint, segs=12, flat=0.35, up=(1, 0, 0)))
            objs.append(connect_between(f"Spring_Hanger{nm}F", (sx, ay - 1.25, R + 0.2), (sx, ay - 1.25, rail_z - fh / 2), 0.6 * IN, paint))
            objs.append(connect_between(f"Spring_Hanger{nm}R", (sx, ay + 1.25, R + 0.2), (sx, ay + 1.25, rail_z - fh / 2), 0.6 * IN, paint))
            objs += wheel(f"Wheel{nm}", tire, side * track / 2, ay, (rubber, rim_m, galv))
    for side in (-1, 1):
        fr = R + 2.5 * IN
        ymid = sum(axles_y) / len(axles_y)
        span = (axles_y[-1] - axles_y[0]) / 2
        arc = [(side * track / 2, ymid + (span + fr) * math.cos(math.radians(a)), R + fr * math.sin(math.radians(a)) * (1 if not tandem else 0.75) + (0 if not tandem else 0.25 * R))
               for a in range(0, 181, 12)]
        objs.append(sweep(f"Body_Fender{'L' if side < 0 else 'R'}", arc, (tire["w_in"] / 2 + 1.5) * IN, galv, segs=16, flat=0.12, up=(0, 0, 1)))
    # --- deck / bunks ---
    if t["kind"] == "utility":
        planks = int(W / (5.5 * IN))
        pw = (W - 0.02) / planks
        for k in range(planks):
            x = -W / 2 + pw * (k + 0.5)
            objs.append(add_beveled_box(f"Deck_Plank_{k:02d}", (pw - 0.25 * IN, L, 1.5 * IN), (x, y0 + L / 2, deck_top + 0.75 * IN), wood, 0.2 * IN, 2))
        rail_h = t["rail_in"] * IN
        for side in (-1, 1):
            nm = "L" if side < 0 else "R"
            sx = side * (half - 0.8 * IN)
            objs.append(connect_between(f"Rail_Top{nm}", (sx, y0, deck_top + rail_h), (sx, y1, deck_top + rail_h), 1.0 * IN, paint))
            for k in range(4):
                objs.append(connect_between(f"Rail_Mid{nm}{k}", (sx, y0, deck_top + rail_h * (0.2 + 0.2 * k)), (sx, y1, deck_top + rail_h * (0.2 + 0.2 * k)),
                                            0.35 * IN, paint))
            for k in range(int(L / 2) + 1):
                y = y0 + L * k / int(L / 2)
                objs.append(connect_between(f"Rail_Post{nm}{k:02d}", (sx, y, deck_top), (sx, y, deck_top + rail_h), 0.75 * IN, paint))
        objs.append(connect_between("Rail_Front", (-half, y0, deck_top + rail_h), (half, y0, deck_top + rail_h), 1.0 * IN, paint))
        gate_h = 3.0                                              # fold-up ramp gate (~3 ft ramp)
        objs.append(add_beveled_box("Gate_Frame", (W - 0.1, 1.5 * IN, gate_h), (0, y1 + 0.1, deck_top + gate_h / 2), paint, 0.6 * IN, 2))
        for k in range(6):
            objs.append(add_beveled_box(f"Gate_Slat_{k}", (W - 0.25, 1.8 * IN, 0.8 * IN), (0, y1 + 0.05, deck_top + 0.3 + (gate_h - 0.6) * k / 5),
                                        galv, 0.3 * IN, 2))
    else:
        b = lo["boat"]
        dead = math.radians(b["hull"]["deadrise_deg"])
        span = rep["bunk_span_ft"]
        for side in (-1, 1):
            nm = "L" if side < 0 else "R"
            bx = side * span / 2
            bz = deck_top + 0.35 + span / 2 * math.tan(dead) * 0.5
            bunk = add_beveled_box(f"Bunk_{nm}", (5.5 * IN, L * 0.82, 1.5 * IN), (bx, y0 + 0.6 + L * 0.41, bz), carpet, 0.5 * IN, 3)
            bunk.rotation_euler = (0, -side * dead, 0)
            objs.append(bunk)
            for k in range(3):
                y = y0 + 0.9 + (L * 0.75) * k / 2
                objs.append(connect_between(f"Bunk_Bracket{nm}{k}", (bx, y, rail_z + fh / 2), (bx, y, bz - 0.8 * IN), 1.0 * IN, galv))
        post_y = y0 - 0.35
        objs.append(connect_between("Winch_Post", (0, post_y, rail_z), (0, post_y - 0.25, deck_top + 2.6), 1.5 * IN, galv))
        objs.append(add_beveled_box("Winch_Body", (5 * IN, 6 * IN, 7 * IN), (0, post_y - 0.45, deck_top + 2.0), paint, 1.0 * IN, 3))
        objs.append(_axle_x(lathe("Winch_Drum", [(0.0, -2.4 * IN), (1.6 * IN, -2.4 * IN), (1.2 * IN, -2.0 * IN), (1.2 * IN, 2.0 * IN),
                                                 (1.6 * IN, 2.4 * IN), (0.0, 2.4 * IN)], galv, segs=32)))
        objs[-1].location = (0, post_y - 0.45, deck_top + 2.0)
        objs.append(_axle_x(lathe("Winch_BowStop", [(0.0, -3.0 * IN), (1.4 * IN, -3.0 * IN), (1.9 * IN, 0.0), (1.4 * IN, 3.0 * IN), (0.0, 3.0 * IN)],
                                  rubber, segs=32)))
        objs[-1].location = (0, post_y - 0.2, deck_top + 2.55)
        for k in range(2):                                        # keel rollers on the centre line
            objs.append(_axle_x(lathe(f"Keel_Roller_{k}", [(0.0, -4 * IN), (1.8 * IN, -4 * IN), (1.4 * IN, 0.0), (1.8 * IN, 4 * IN), (0.0, 4 * IN)],
                                      rubber, segs=32)))
            objs[-1].location = (0, y0 + 1.5 + k * L * 0.35, rail_z + fh / 2 + 2 * IN)
    # --- lights (FMVSS 108) ---
    for side in (-1, 1):
        nm = "L" if side < 0 else "R"
        objs.append(add_beveled_box(f"Lamp_Tail{nm}", (6 * IN, 2 * IN, 4 * IN), (side * (half - 3 * IN), y1 + 0.05, rail_z), red, 0.6 * IN, 2))
        objs.append(add_beveled_box(f"Lamp_MarkerFront{nm}", (0.8 * IN, 2.5 * IN, 1.2 * IN), (side * half, y0 + 0.2, rail_z), amber, 0.3 * IN, 2))
        objs.append(add_beveled_box(f"Lamp_MarkerRear{nm}", (0.8 * IN, 2.5 * IN, 1.2 * IN), (side * half, y1 - 0.2, rail_z), red, 0.3 * IN, 2))
        if rep["needs_clearance_lamps"]:
            objs.append(add_beveled_box(f"Lamp_Clearance{nm}", (2 * IN, 1.2 * IN, 2 * IN), (side * (half - 1 * IN), y0 + 0.05, rail_z + fh / 2 + 1 * IN), amber, 0.4 * IN, 2))
    sockets = [("Socket_Coupler", (0, 0.0, cz - 1.8 * IN)), ("Socket_Axle", (0, lo["x_axle"], R))]
    if t["kind"] == "boat":
        sockets.append(("Socket_HullBow", (0, y0 - 0.3, deck_top + 2.55)))
    for name, loc in sockets:
        objs.append(add_empty(name, loc))
    for ob in objs:
        parent_to(ob, root)
    ymin, ymax = -0.2, y1 + 0.3
    zmax = max(deck_top + (t.get("rail_in", 0) * IN if t["kind"] == "utility" else 0) + (3.2 if t["kind"] == "utility" else 2.9), 2 * R + 0.3)
    wmax = max(track + tire["w_in"] * IN, W) + 0.1
    finish(root, aid, (wmax, ymax - ymin, zmax), (0, (ymax + ymin) / 2, zmax / 2))
    write_product_sheet(aid, {
        "factory": FACTORY, "class": tid, "name": t["name"], "mass_lb": t["empty_lb"],
        "ratings": {k: rep[k] for k in ("gtw_lb", "tongue_lb", "tongue_frac", "axle_load_lb", "axle_rating_lb", "tire_rating_lb",
                                        "receiver", "receiver_gtw_lb", "receiver_tw_lb", "ball_rating_lb")},
        "interfaces": {"ball": t["ball"], "x_axle_ft": rep["x_axle_ft"], "deck_h_in": rep["deck_h_in"], "carries": t.get("hull")},
        "standards": ["SAE J684 receiver classes + ball sizes", "tongue weight 10-15% GTW", "ST tire load ratings", "FMVSS 108 lamps"]})


def build_hitch(aid):
    kind, key = PRODUCTS[aid]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    chrome = make_mat("Steel_Chrome", (0.8, 0.81, 0.83, 1), roughness=0.12, metallic=1.0)
    blk = make_mat("Steel_Powdercoat_Black", (0.07, 0.07, 0.08, 1), roughness=0.45, metallic=0.4)
    S = trailer.spec()
    if kind == "ball":
        b = S["balls"][key]
        ob, top, vol = ball_part("Hitch", key, (0, 0, (b["shank_len_in"] + 0.9) * IN), chrome)
        objs = [ob, add_empty("Socket_Coupler", (0, 0, top - b["dia_in"] / 2 * IN)), add_empty("Anchor_Mount", (0, 0, (b["shank_len_in"] + 0.9) * IN))]
        for o in objs:
            parent_to(o, root)
        d = b["dia_in"] * 1.3 * IN
        finish(root, aid, (d, d, top), (0, 0, top / 2))
        write_product_sheet(aid, {"factory": FACTORY, "ball_in": b["dia_in"], "mass_lb": round(vol * STEEL_LB_IN3, 2),
                                  "interfaces": {"shank_in": b["shank_in"], "rating_lb": b["rating_lb"]},
                                  "standards": ["SAE J684 coupler ball sizes"]})
        return
    rec = S["receivers"][key]
    s = rec["size_in"]
    shank_l, drop = 10.0, 2.0
    objs = [add_beveled_box("Mount_Shank", (s * IN, shank_l * IN, s * IN), (0, shank_l / 2 * IN, s / 2 * IN), blk, 0.25 * IN, 3)]
    objs.append(add_beveled_box("Mount_Riser", (s * IN, s * IN, (drop + s) * IN), (0, -0.2 * IN, (s - drop) / 2 * IN), blk, 0.3 * IN, 3))
    objs.append(add_beveled_box("Mount_Platform", (3.2 * IN, 6.5 * IN, 0.9 * IN), (0, -3.6 * IN, (-drop + 0.45) * IN), blk, 0.3 * IN, 3))
    objs.append(add_cylinder("Mount_PinHole", 0.33 * IN, s * 1.06 * IN, (0, shank_l * 0.72 * IN, s / 2 * IN), (0, math.pi / 2, 0), chrome, 32))
    ball, top, _ = ball_part("Mount", "2", (0, -4.6 * IN, (-drop + 0.9) * IN), chrome)
    objs.append(ball)
    objs += [add_empty("Anchor_Mount", (0, shank_l * IN, s / 2 * IN)), add_empty("Socket_Coupler", (0, -4.6 * IN, top - 1.0 * IN))]
    for o in objs:
        parent_to(o, root)
    zmin = (-drop - 2.2) * IN
    finish(root, aid, (3.4 * IN, (shank_l + 8) * IN, top - zmin), (0, (shank_l - 8) / 2 * IN, (top + zmin) / 2))
    write_product_sheet(aid, {"factory": FACTORY, "receiver_class": key, "mass_lb": round((s * s * shank_l + 3.2 * 6.5 * 0.9) * STEEL_LB_IN3 * 0.35, 1),
                              "interfaces": {"receiver_in": s, "drop_in": drop, "gtw_lb": rec["gtw_lb"], "tw_lb": rec["tw_lb"], "ball": "2"},
                              "standards": ["SAE J684 receiver classes"]})


def _builder(aid):
    fn = (lambda: build_trailer(aid)) if PRODUCTS[aid][0] == "trailer" else (lambda: build_hitch(aid))
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} trailer/hitch products.")


if __name__ == "__main__":
    main()
