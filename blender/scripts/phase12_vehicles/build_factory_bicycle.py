"""
Hearth & Beam - bicycle factory (commercial line; golden rule G1, night backlog "bicycles").

Bikes by class from assets/standards/bicycle_standards.json; every point comes from _shared/bicycle.frame(), the same
model the test line checks (standover, pedal and tire clearance, seatpost insertion, gear inches):
  frame     stack/reach geometry: tubes swept between BB, seat cluster, head tube; head tube length derived so both
            axles sit level; chainstays/seatstays to the rear axle
  wheels    ISO 5775 bead seat diameter + tire width; laced spokes (class spoke count), hub, rim, tire (MTB knobs as a
            smooth tread ripple)
  drive     chainring / cog pitch diameter from the 1/2 in chain pitch (D = p / sin(180/N)), chain loop, cranks of the
            class length, pedals; cassette for geared bikes
  cockpit   drop / flat / swept / riser bar of the class width on the stem; saddle at 0.883 x inseam
  extras    suspension fork (MTB), disc rotors (MTB), fenders + chrome (cruiser), kickstand (cruiser, kids)
Wheel products (bike_wheel_*) are the same wheel() the bikes roll on (reuse rule R).
Game frame: feet, +Z up, front toward -Y; origin on the ground under the BB.
"""

import math
import os
import sys
import bmesh
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to, add_beveled_box  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
from lathe import sweep  # noqa: E402
import bicycle  # noqa: E402

FACTORY = "bicycle"
PRODUCTS = {"bike_road_54": ("bike", "road_54"), "bike_mtb_m": ("bike", "mtb_m"), "bike_cruiser_26": ("bike", "cruiser_26"),
            "bike_kids_20": ("bike", "kids_20"), "bike_kids_16": ("bike", "kids_16"),
            "bike_wheel_622": ("wheel", "road_54"), "bike_wheel_584": ("wheel", "mtb_m")}
MM = 1 / 304.8
CHAIN_PITCH = 12.7                                   # 1/2 in bicycle chain (ISO 606 08B-1 family)
PAINT = {"road_54": (0.62, 0.08, 0.08), "mtb_m": (0.05, 0.42, 0.42), "cruiser_26": (0.55, 0.82, 0.72),
         "kids_20": (0.92, 0.45, 0.08), "kids_16": (0.45, 0.25, 0.62)}


def _smooth(ob, sharp=50):
    ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
    try:
        ob.data.set_sharp_from_angle(angle=math.radians(sharp))
    except AttributeError:
        pass
    return ob


def _mesh(name, bm, mat, sharp=50):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(mat)
    return _smooth(ob, sharp)


def revolve_x(name, prof, center, mat, segs=48, ripple=None):
    """Solid of revolution about the X axis (axle) through center (ft). prof = [(r_mm, x_mm), ...] closed loop.
    ripple = (count, amp_mm, first_index, last_index): radial tread/teeth ripple on those profile points."""
    bm = bmesh.new()
    rings = []
    for j in range(segs):
        th = 2 * math.pi * j / segs
        ring = []
        for i, (r, x) in enumerate(prof):
            if ripple and ripple[2] <= i <= ripple[3]:
                r = r + ripple[1] * math.cos(ripple[0] * th)
            ring.append(bm.verts.new((center[0] + x * MM, center[1] + r * MM * math.cos(th), center[2] + r * MM * math.sin(th))))
        rings.append(ring)
    n = len(prof)
    for j in range(segs):
        a, b = rings[j], rings[(j + 1) % segs]
        for i in range(n):
            k = (i + 1) % n
            bm.faces.new([a[i], a[k], b[k], b[i]])
    return _mesh(name, bm, mat, sharp=70)


def sprocket(name, teeth, center, x_off, mat, thick=3.0):
    """Chainring / cog: pitch diameter from the chain pitch, teeth as a smooth radial ripple."""
    rp = CHAIN_PITCH / (2 * math.sin(math.pi / teeth))
    prof = [(rp * 0.55, x_off - thick / 2), (rp + 1.5, x_off - thick / 2), (rp + 1.5, x_off + thick / 2), (rp * 0.55, x_off + thick / 2)]
    segs = max(48, teeth * 4)
    return revolve_x(name, prof, center, mat, segs=segs, ripple=(teeth, 2.6, 1, 2)), rp


def wheel(prefix, bk, center, mats, lat_hub=1.0):
    """ISO 5775 wheel at center (ft): tire (+ knobs on MTB), rim, hub, laced spokes. Returns (objs, R_mm)."""
    S = bicycle.spec()
    w = S["wheels"][bk["wheel"]]
    bsd, tw = w["bsd"], bk["tire_mm"]
    R = bicycle.wheel_od(bsd, tw) / 2
    rubber, alloy, steel = mats
    rr = bsd / 2
    tire_prof = []
    for i in range(16):                                          # balloon section from bead to bead
        a = math.pi * i / 15
        tire_prof.append((rr + (R - rr) * math.sin(a) ** 0.85, -tw / 2 * math.cos(a) * 0.92))
    tire_prof += [(rr + 2, tw * 0.3), (rr + 2, -tw * 0.3)]
    knobs = (int(2 * math.pi * R / 14), 2.2, 5, 10) if bk["class"] == "mountain" else None
    objs = [revolve_x(f"{prefix}_Tire", tire_prof, center, rubber, segs=max(72, knobs[0] * 2) if knobs else 72, ripple=knobs)]
    rim_w = max(18.0, tw * 0.45)
    rim_prof = [(rr - 20, -rim_w * 0.3), (rr - 2, -rim_w / 2), (rr + 3, -rim_w / 2), (rr + 3, rim_w / 2), (rr - 2, rim_w / 2), (rr - 20, rim_w * 0.3)]
    objs.append(revolve_x(f"{prefix}_Rim", rim_prof, center, alloy, segs=64))
    hub_prof = [(8, -55), (30, -48), (30, -42), (16, -36), (16, 36), (30, 42), (30, 48), (8, 55)]
    objs.append(revolve_x(f"{prefix}_Hub", hub_prof, center, alloy, segs=32))
    n = w["spokes"]
    for k in range(n):                                          # 2-cross style: flange point leads the rim point
        side = 1 if k % 2 else -1
        th_r = 2 * math.pi * k / n
        th_h = th_r + side * (2 * math.pi / n) * 1.5
        hub_pt = (center[0] + side * 44 * MM, center[1] + 26 * MM * math.cos(th_h), center[2] + 26 * MM * math.sin(th_h))
        rim_pt = (center[0] + side * 2 * MM, center[1] + (rr - 18) * MM * math.cos(th_r), center[2] + (rr - 18) * MM * math.sin(th_r))
        objs.append(connect_between(f"{prefix}_Spoke_{k:02d}", hub_pt, rim_pt, 1.1 * MM, steel, verts=8))
    return objs, R


def bar_path(bk, f, P):
    w = bk["bar_w"] / 2
    bx, bz = f["bar"]
    if bk["bar"] == "drop":
        side = [(0, 0), (70, -20), (85, -80), (45, -125), (-25, -130)]
        left = [(-w, bx + dx, bz + dz) for dx, dz in reversed(side)]
        right = [(w, bx + dx, bz + dz) for dx, dz in side]
        return left + [(-w * 0.45, bx, bz), (0, bx, bz), (w * 0.45, bx, bz)] + right
    if bk["bar"] == "swept":
        return [(-w, bx - 170, bz + 70), (-w * 0.8, bx - 80, bz + 50), (-w * 0.35, bx, bz + 10), (0, bx, bz),
                (w * 0.35, bx, bz + 10), (w * 0.8, bx - 80, bz + 50), (w, bx - 170, bz + 70)]
    rise = 45 if bk["bar"] == "riser" else 15
    return [(-w, bx - 15, bz + rise), (-w * 0.6, bx - 8, bz + rise), (-w * 0.2, bx, bz + 5), (0, bx, bz),
            (w * 0.2, bx, bz + 5), (w * 0.6, bx - 8, bz + rise), (w, bx - 15, bz + rise)]


def saddle(name, at, bk, mat):
    """Saddle shell: superellipse sections lofted nose (front, -Y) to tail; cruiser saddles are broad and sprung."""
    cr = bk["class"] == "cruiser"
    L, W = (260, 250) if cr else (270, 140) if bk["class"] in ("road", "mountain") else (220, 150)
    secs = [(-0.5, 0.18), (-0.3, 0.32), (0.0, 0.5 if not cr else 0.7), (0.25, 0.95), (0.42, 1.0), (0.5, 0.75)]
    bm = bmesh.new()
    rings = []
    for fx, fw in secs:
        ring = []
        for i in range(20):
            t = 2 * math.pi * i / 20
            c, s = math.cos(t), math.sin(t)
            x = W / 2 * fw * math.copysign(abs(c) ** 0.6, c)
            z = (22 if s > 0 else 14) * math.copysign(abs(s) ** 0.9, s)
            ring.append(bm.verts.new((at[0] + x * MM, at[1] + fx * L * MM, at[2] + z * MM)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(20):
            bm.faces.new([a[i], a[(i + 1) % 20], b[(i + 1) % 20], b[i]])
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    return _mesh(name, bm, mat, sharp=70)


def build_bike(aid):
    kind, bid = PRODUCTS[aid]
    bk = bicycle.bike(bid)
    f = bicycle.frame(bk)
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    paint = make_mat(f"Paint_Frame_{bid}", (*PAINT[bid], 1), roughness=0.28, metallic=0.25)
    rubber = make_mat("Tire_Rubber", (0.05, 0.05, 0.05, 1), roughness=0.85)
    alloy = make_mat("Alloy_Silver", (0.72, 0.73, 0.75, 1), roughness=0.3, metallic=0.85)
    black = make_mat("Component_Black", (0.08, 0.08, 0.09, 1), roughness=0.45, metallic=0.3)
    steel = make_mat("Steel_Spoke", (0.78, 0.79, 0.8, 1), roughness=0.2, metallic=0.95)
    leather = make_mat("Saddle_Leather", (0.32, 0.2, 0.12, 1) if bk["class"] == "cruiser" else (0.06, 0.06, 0.06, 1), roughness=0.55)
    bbh = f["bb_h"]

    def P(x, z, lat=0.0):
        return (lat * MM, -x * MM, (z + bbh) * MM)

    if kind == "wheel":                                        # the wheel product: same part the bike rolls on
        objs, R = wheel("Wheel", bk, (0, 0, (bicycle.wheel_od(bicycle.spec()["wheels"][bk["wheel"]]["bsd"], bk["tire_mm"]) / 2) * MM),
                        (rubber, alloy, steel))
        objs.append(add_empty("Socket_Axle", (0, 0, R * MM)))
        for ob in objs:
            parent_to(ob, root)
        finish(root, aid, (130 * MM, 2 * R * MM, 2 * R * MM), (0, 0, R * MM))
        write_product_sheet(aid, {"factory": FACTORY, "wheel": bk["wheel"], "tire_mm": bk["tire_mm"],
                                  "mass_lb": round(0.0028 * 2 * R + 0.4, 2),
                                  "interfaces": {"bsd_mm": bicycle.spec()["wheels"][bk["wheel"]]["bsd"], "od_mm": round(2 * R, 1),
                                                 "fits": aid.replace("wheel", "bike")},
                                  "standards": ["ISO 5775 bead seat diameter"]})
        return

    tb = bk["tube_mm"]
    objs = []
    rear, front = f["rear"], f["front"]
    # --- wheels ---
    wr, R = wheel("WheelRear", bk, P(*rear), (rubber, alloy, steel))
    wf, _ = wheel("WheelFront", bk, P(*front), (rubber, alloy, steel))
    objs += wr + wf
    # --- frame ---
    tube = lambda n, a, b, d, m=paint: sweep(n, [a, b], d / 2 * MM, m, segs=20)  # noqa: E731
    objs.append(tube("Frame_HeadTube", P(*f["ht_top"]), P(*f["ht_bot"]), tb["head"]))
    objs.append(tube("Frame_DownTube", P(0, 0), P(*[f["ht_bot"][i] + (f["ht_top"][i] - f["ht_bot"][i]) * 0.15 for i in (0, 1)]), tb["down"]))
    objs.append(tube("Frame_SeatTube", P(0, 0), P(*f["seat_top"]), tb["seat"]))
    a, b = f["tt_rear"], f["tt_front"]
    if bk.get("curved_top_tube"):                              # cruiser: top tube sweeps down in a gentle arc
        pts = [P(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 90 * math.sin(math.pi * t)) for t in [i / 12 for i in range(13)]]
        objs.append(sweep("Frame_TopTube", pts, tb["top"] / 2 * MM, paint, segs=20))
    else:
        objs.append(tube("Frame_TopTube", P(*a), P(*b), tb["top"]))
    objs.append(revolve_x("Frame_BBShell", [(19, -34), (21, -34), (21, 34), (19, 34)], P(0, 0), paint, segs=32))
    for side in (-1, 1):
        nm = "L" if side < 0 else "R"
        objs.append(sweep(f"Frame_Chainstay{nm}", [P(0, 0, side * 30), P(rear[0] * 0.5, rear[1] * 0.5, side * 55), P(rear[0], rear[1], side * 62)],
                          tb["stay"] / 2 * MM, paint, segs=16))
        st = f["tt_rear"]
        objs.append(sweep(f"Frame_Seatstay{nm}", [P(st[0], st[1] - 10, side * 12), P(rear[0] * 0.6 + st[0] * 0.4, rear[1] * 0.6 + st[1] * 0.4, side * 50),
                                                   P(rear[0], rear[1], side * 62)], tb["stay"] * 0.42 * MM, paint, segs=16))
    # --- fork ---
    d = f["steer_dir"]
    crown = (f["ht_bot"][0] + 15 * d[0], f["ht_bot"][1] + 15 * d[1])
    objs.append(tube("Fork_Steerer", P(*f["steer_top"]), P(*crown), tb["head"] * 0.62, black))
    fork_w = bk["tire_mm"] / 2 + 22
    objs.append(add_beveled_box("Fork_Crown", (2 * fork_w * MM + 0.06, 40 * MM, 28 * MM), P(*crown), paint if not bk.get("suspension_fork") else black, 8 * MM, 3))
    for side in (-1, 1):
        nm = "L" if side < 0 else "R"
        if bk.get("suspension_fork"):
            mid = (crown[0] + (front[0] - crown[0]) * 0.55, crown[1] + (front[1] - crown[1]) * 0.55)
            objs.append(tube(f"Fork_Stanchion{nm}", P(crown[0], crown[1], side * fork_w), P(*mid, side * fork_w), 34, alloy))
            objs.append(sweep(f"Fork_Lower{nm}", [P(*mid, side * fork_w), P(front[0], front[1], side * 52)], 21 * MM, black, segs=20))
        else:
            bend = (crown[0] + (front[0] - crown[0]) * 0.7 - 8, crown[1] + (front[1] - crown[1]) * 0.7)
            objs.append(sweep(f"Fork_Blade{nm}", [P(crown[0], crown[1], side * fork_w), P(*bend, side * (fork_w * 0.7 + 15)), P(front[0], front[1], side * 52)],
                              13 * MM, paint, segs=16, radii=[14 * MM, 11 * MM, 8 * MM]))
    # --- cockpit ---
    objs.append(tube("Cockpit_Stem", P(*f["steer_top"]), P(*f["bar"]), 32, black if bk["class"] != "cruiser" else alloy))
    bp = bar_path(bk, f, P)
    objs.append(sweep("Cockpit_Bar", [P(x, z, lat) for lat, x, z in bp], 12 * MM, black if bk["class"] in ("road", "mountain") else alloy, segs=16))
    if bk["bar"] == "drop":
        for side in (-1, 1):
            objs.append(add_beveled_box(f"Cockpit_Hood{'L' if side < 0 else 'R'}", (28 * MM, 70 * MM, 38 * MM),
                                        P(f["bar"][0] + 75, f["bar"][1] - 5, side * bk["bar_w"] / 2), black, 10 * MM, 3))
    else:
        for side in (-1, 1):
            lat, x, z = bp[0] if side < 0 else bp[-1]
            lat2, x2, z2 = bp[1] if side < 0 else bp[-2]
            t = min(1.0, 120 / max(1.0, math.dist((lat, x, z), (lat2, x2, z2))))
            objs.append(sweep(f"Cockpit_Grip{'L' if side < 0 else 'R'}", [P(x, z, lat), P(x + (x2 - x) * t, z + (z2 - z) * t, lat + (lat2 - lat) * t)],
                              16 * MM, rubber, segs=16))
    su = f["seat_dir"]
    post_a = (su[0] * bk["seat_tube"] * 0.85, su[1] * bk["seat_tube"] * 0.85)
    post_b = (su[0] * (f["saddle_h"] - 35), su[1] * (f["saddle_h"] - 35))
    objs.append(tube("Cockpit_Seatpost", P(*post_a), P(*post_b), tb["seat"] * 0.8, alloy))
    objs.append(saddle("Cockpit_Saddle", P(f["saddle"][0] - 10, f["saddle"][1] - 12), bk, leather))
    if bk["class"] == "cruiser":                               # sprung saddle: two coil springs under the tail
        for side in (-1, 1):
            objs.append(sweep(f"Cockpit_SaddleSpring{'L' if side < 0 else 'R'}",
                              [P(f["saddle"][0] - 60 + 10 * math.cos(k), f["saddle"][1] - 50 + 4 * k, side * 55 + 10 * math.sin(k)) for k in
                               [i * 0.8 for i in range(12)]], 2.5 * MM, alloy, segs=10))
    # --- drivetrain (drive side = +X) ---
    rings = []
    for i, t in enumerate(sorted(bk["rings"], reverse=True)):
        ob, rp = sprocket(f"Drive_Chainring_{t}", t, P(0, 0), 48 - i * 6, black if bk["class"] != "cruiser" else alloy)
        objs.append(ob)
        rings.append(rp)
    cogs = bk["cogs"]
    if len(cogs) > 1:                                          # cassette: geometric steps between the extreme cogs
        n = 7
        teeth = [round(cogs[0] * (cogs[1] / cogs[0]) ** (k / (n - 1))) for k in range(n)]
    else:
        teeth = cogs
    cog_r = []
    for k, t in enumerate(teeth):
        ob, rp = sprocket(f"Drive_Cog_{t}", t, P(*rear), 50 - k * 4.2 * (11 / len(teeth)) * 0.5, alloy, thick=2.2)
        objs.append(ob)
        cog_r.append(rp)
    r1, r2 = rings[0], cog_r[0]                                # chain on the big ring / small cog
    rx, rz = rear
    loop = []
    for k in range(13):                                        # around the chainring front half (top -> bottom)
        a = math.pi / 2 - math.pi * k / 12
        loop.append((r1 * math.cos(a), r1 * math.sin(a)))
    for k in range(13):                                        # around the cog rear half (bottom -> top)
        a = -math.pi / 2 - math.pi * k / 12
        loop.append((rx + r2 * math.cos(a), rz + r2 * math.sin(a)))
    loop.append(loop[0])
    objs.append(sweep("Drive_Chain", [P(x, z, 48) for x, z in loop], 3.6 * MM, black, segs=10, flat=1.6, up=(1, 0, 0), cap=False))
    cr = bk["crank"]
    for side, ang in ((1, -0.6), (-1, math.pi - 0.6)):
        nm = "R" if side > 0 else "L"
        end = (cr * math.cos(ang), cr * math.sin(ang))
        objs.append(sweep(f"Drive_Crank{nm}", [P(0, 0, side * 62), P(*end, side * 72)], 9 * MM, black if bk["class"] != "cruiser" else alloy, segs=16, flat=0.55, up=(1, 0, 0)))
        objs.append(add_beveled_box(f"Drive_Pedal{nm}", (90 * MM, 70 * MM, 22 * MM), P(*end, side * 125), black, 6 * MM, 3))
    objs.append(revolve_x("Drive_BBAxle", [(8, -80), (10, -80), (10, 80), (8, 80)], P(0, 0), alloy, segs=32))
    if len(cogs) > 1:                                          # rear derailleur cage hanging under the cassette
        objs.append(add_beveled_box("Drive_Derailleur", (18 * MM, 30 * MM, 90 * MM), P(rear[0] + 15, rear[1] - cog_r[-1] - 40, 42), black, 6 * MM, 3))
    # --- brakes / extras ---
    if bk["class"] == "mountain":
        for nm, c in (("Rear", rear), ("Front", front)):
            rot = 180 if nm == "Front" else 160
            objs.append(revolve_x(f"Brake_Rotor{nm}", [(rot / 2 - 18, -57), (rot / 2, -57), (rot / 2, -55), (rot / 2 - 18, -55)], P(*c), steel, segs=48))
            objs.append(add_beveled_box(f"Brake_Caliper{nm}", (24 * MM, 50 * MM, 34 * MM),
                                        P(c[0] - 40 if nm == "Rear" else c[0] + 30, c[1] + rot / 2 - 10, -62), black, 6 * MM, 3))
    elif bk["class"] == "road":
        objs.append(add_beveled_box("Brake_CaliperFront", (30 * MM, 30 * MM, 45 * MM), P(crown[0] + 10, crown[1] - 25), black, 7 * MM, 3))
        st = f["tt_rear"]
        objs.append(add_beveled_box("Brake_CaliperRear", (30 * MM, 30 * MM, 45 * MM), P(st[0] - 60, st[1] - 120), black, 7 * MM, 3))
    elif bk["class"] == "kids":                                # coaster brake: reaction arm clamped to the left chainstay
        objs.append(sweep("Brake_CoasterArm", [P(*rear, -58), P(rear[0] * 0.55, rear[1] * 0.55, -52)], 7 * MM, black, segs=12, flat=0.5, up=(0, 0, 1)))
        objs.append(add_beveled_box("Brake_CoasterClamp", (16 * MM, 20 * MM, 26 * MM), P(rear[0] * 0.55, rear[1] * 0.55, -48), alloy, 4 * MM, 3))
    # --- CPSC 16 CFR 1512.16 reflectors: front white, rear red, amber/white wheel reflectors on the spokes ---
    refl_w = make_mat("Reflector_Clear", (0.92, 0.92, 0.88, 1), roughness=0.15)
    refl_r = make_mat("Reflector_Red", (0.75, 0.04, 0.04, 1), roughness=0.15)
    refl_a = make_mat("Reflector_Amber", (0.95, 0.55, 0.05, 1), roughness=0.15)
    objs.append(add_beveled_box("Reflector_Front", (50 * MM, 10 * MM, 34 * MM), P(f["bar"][0] + 35, f["bar"][1] - 45), refl_w, 3 * MM, 3))
    objs.append(add_beveled_box("Reflector_Rear", (50 * MM, 10 * MM, 34 * MM), P(f["saddle"][0] - 30, f["saddle"][1] - 95), refl_r, 3 * MM, 3))
    for nm, c in (("Front", front), ("Rear", rear)):
        objs.append(add_beveled_box(f"Reflector_Wheel{nm}", (8 * MM, 60 * MM, 24 * MM), P(c[0], c[1] + R * 0.55, 14), refl_a, 3 * MM, 3))
    if bk.get("fenders"):
        for nm, c, a0, a1 in (("Rear", rear, 15, 165), ("Front", front, 20, 150)):
            fr = R + 22
            arc = [P(c[0] - fr * math.cos(math.radians(a)) * (1 if nm == "Rear" else -1), c[1] + fr * math.sin(math.radians(a))) for a in range(a0, a1 + 1, 10)]
            objs.append(sweep(f"Body_Fender{nm}", arc, (bk["tire_mm"] / 2 + 14) * MM, alloy, segs=20, flat=0.18, up=(0, 0, 1)))
    if bk.get("kickstand"):
        objs.append(sweep("Body_Kickstand", [P(rear[0] * 0.35, rear[1] * 0.35 - 10, -40), P(rear[0] * 0.55, -bbh + 4, -95)], 6 * MM, alloy, segs=12))
    sockets = [("Socket_Saddle", P(*f["saddle"])), ("Socket_Bar", P(*f["bar"])), ("Socket_RearAxle", P(*rear)),
               ("Socket_FrontAxle", P(*front)), ("Socket_BB", P(0, 0))]
    for name, loc in sockets:
        objs.append(add_empty(name, loc))
    for ob in objs:
        parent_to(ob, root)
    ymin, ymax = -(front[0] + R) * MM, -(rear[0] - R) * MM
    zmax = max(f["saddle"][1], f["bar"][1] + 70) * MM + bbh * MM + 0.1
    w = max(bk["bar_w"], 300) * MM + 0.05
    finish(root, aid, (w, ymax - ymin, zmax), (0, (ymax + ymin) / 2, zmax / 2))
    r = bicycle.report(bid)
    write_product_sheet(aid, {
        "factory": FACTORY, "class": bk["class"], "name": bk["name"], "mass_lb": round(bk["mass_kg"] * 2.20462, 1),
        "fit": {k: r[k] for k in ("standover_mm", "standover_clear_mm", "pedal_clear_mm", "tire_clear_mm", "post_exposed_mm",
                                  "bb_height_mm", "wheelbase_mm", "head_tube_mm")},
        "gear_inches": r["gear_inches"], "rider_inseam_mm": bk["inseam"],
        "interfaces": {"wheel_bsd_mm": bicycle.spec()["wheels"][bk["wheel"]]["bsd"], "tire_mm": bk["tire_mm"], "crank_mm": bk["crank"]},
        "standards": ["ISO 5775 BSD", "stack/reach geometry", "saddle 0.883 x inseam", "1/2 in chain pitch", "gear inches"]})


def _builder(aid):
    fn = lambda: build_bike(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} bicycle products.")


if __name__ == "__main__":
    main()
