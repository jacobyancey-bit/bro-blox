"""
Hearth & Beam - transport line factory (golden rule G1, night backlog "transport_line"). Fictional make only (L2):
"HB ROADWORKS". Every size and rating comes from assets/standards/transport_standards.json; the TRANSPORTATION CODE
audit (scripts/transport_code.py, src/engine/transportCode.ts) checks each trip with the same numbers.

  work trucks   insulated aerial bucket truck (ANSI A92.2), digger derrick (ANSI A10.31), electrician + plumber
                service-body trucks, tandem dump, drywall boom truck (ASME B30.22 knuckle boom), 26 ft flatbed,
                26 ft box truck with a rail lift gate
  freight       6x4 day-cab and sleeper tractors (fifth wheel, gladhands, SAE J560 7-way), 53 ft dry van,
                48 ft flatbed, 48 ft removable-gooseneck lowboy
  paving        tracked asphalt paver (hopper, conveyor, augers, extendable screed), tandem vibratory roller
Axles sit where the standard says (x_ft from the front bumper / kingpin), tires are the standard's sizes through the
shared tire kit (K1: tires.revolve / rounded_blocks / lug_nuts), lamps follow FMVSS 108 (5 clearance / ID lamps on
vehicles 80 in or wider), trailers carry the 393.86 rear impact guard and 393.11 conspicuity tape.

Game frame: feet, +Z up, front toward -Y. Trucks / tractors / equipment: origin on the ground at the front bumper
centre. Semitrailers: origin on the ground under the kingpin. Empties (never mesh names): Mount_FifthWheel,
Mount_Kingpin, Mount_Cargo, Mount_Tiedown_n, Mount_LiftGate, Mount_DockFace, Mount_Driver, Mount_Outrigger_n,
Mount_Bucket, Port_Gladhand_Service / _Emergency, Port_7Way.

ID TABLE (script_declares_asset needs the literals):
  "fleet_truck_bucket_55" "fleet_truck_digger_derrick" "fleet_truck_service_electric" "fleet_truck_service_plumb"
  "fleet_truck_dump_tandem" "fleet_truck_drywall_boom" "fleet_truck_flatbed_26" "fleet_truck_box_26_liftgate"
  "fleet_tractor_daycab" "fleet_tractor_sleeper" "fleet_trailer_van_53" "fleet_trailer_flatbed_48"
  "fleet_trailer_lowboy" "fleet_paver_asphalt" "fleet_roller_tandem"
"""

import json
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
from lathe import lathe, sweep  # noqa: E402
import street_geo as G  # noqa: E402
import tires  # noqa: E402
import truck_body as TB  # noqa: E402

FACTORY = "transport"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
T = json.load(open(os.path.join(ROOT, "assets/standards/transport_standards.json"), encoding="utf-8"))
V, TIRE, LIM = T["vehicles"], T["tires"], T["limits"]
STYLES, ACC, TREADS = T["cab_styles"], T["access"], T["tread_families"]
PRODUCTS = {a: a for a in V}


# --------------------------------------------------------------------------- kit
class Kit:
    def __init__(self, color):
        m = make_mat
        self.paint = m("Fleet_Paint", (*color, 1), roughness=0.35, metallic=0.2)
        self.white = m("Fleet_White", (0.94, 0.94, 0.92, 1), roughness=0.4)
        self.black = m("Fleet_Black", (0.04, 0.04, 0.045, 1), roughness=0.6)
        self.frame = m("Fleet_FrameBlack", (0.06, 0.06, 0.065, 1), roughness=0.5, metallic=0.4)
        self.chrome = m("Fleet_Chrome", (0.86, 0.87, 0.89, 1), roughness=0.12, metallic=1.0)
        self.alu = m("Fleet_Aluminium", (0.75, 0.76, 0.78, 1), roughness=0.3, metallic=0.95)
        self.steel = m("Fleet_Steel", (0.42, 0.43, 0.45, 1), roughness=0.45, metallic=0.85)
        self.glass = m("Fleet_Glass_Tinted", (0.55, 0.66, 0.72, 1), roughness=0.04, metallic=0.0, alpha=0.32)   # see the cab fit-out
        self.mirror = m("Fleet_Mirror", (0.78, 0.8, 0.82, 1), roughness=0.03, metallic=1.0)
        self.yellow = m("Fleet_SafetyYellow", (0.95, 0.75, 0.05, 1), roughness=0.4)
        self.fiber = m("Fleet_Fiberglass_Insulated", (0.93, 0.93, 0.9, 1), roughness=0.3)
        self.orange = m("Fleet_StrapOrange", (0.95, 0.45, 0.05, 1), roughness=0.6)
        self.wood = m("Fleet_DeckOak", (0.55, 0.38, 0.22, 1), roughness=0.8)
        self.gyp = m("Fleet_Drywall_Face", (0.88, 0.88, 0.84, 1), roughness=0.85)
        self.asphalt = m("Fleet_AsphaltResidue", (0.08, 0.08, 0.08, 1), roughness=0.9)
        self.lamp = m("Fleet_Lamp_White", (1, 1, 0.95, 1), roughness=0.2, emission=(1, 1, 0.9, 1), emission_strength=2.0)
        self.amber = m("Fleet_Lamp_Amber", (1, 0.55, 0.05, 1), roughness=0.3, emission=(1, 0.5, 0.05, 1), emission_strength=1.5)
        self.red = m("Fleet_Lamp_Red", (0.8, 0.05, 0.04, 1), roughness=0.3, emission=(0.8, 0.02, 0.02, 1), emission_strength=1.2)
        self.tape_r = m("Fleet_Conspicuity_Red", (0.85, 0.05, 0.05, 1), roughness=0.2)
        self.tape_w = m("Fleet_Conspicuity_White", (0.95, 0.95, 0.95, 1), roughness=0.2)
        self.decal = m("Fleet_Decal_Navy", (0.1, 0.16, 0.32, 1), roughness=0.5)
        self.T = tires.TireKit()
        self.parts, self.marks = [], []
        self.extra = {}

    def add(self, *obs):
        for o in obs:
            (self.parts.extend if isinstance(o, list) else self.parts.append)(o)
        return obs[0] if len(obs) == 1 else obs

    def mark(self, name, at_in, rot=(0, 0, 0)):
        self.marks.append(add_empty(name, tuple(a * IN for a in at_in), rot))


# --------------------------------------------------------------------------- primitives (inches in, feet out)
def bx(name, size_in, at_in, mat, ease=0.4):
    return add_beveled_box(name, tuple(s * IN for s in size_in), tuple(a * IN for a in at_in), mat,
                           min(ease, min(size_in) * 0.25) * IN, 3)


def rb(name, size_in, at_in, mat, bevel=0.12):
    """Rounded body panel (superellipse box): hoods, cabs, tanks, hoppers."""
    return G.rbox(name, tuple(s * IN for s in size_in), tuple(a * IN for a in at_in), mat, bevel=bevel)


def soft(prof, r=0.35):
    return tires.fillet(prof, r)


def lz(name, prof_in, mat, at_in=(0, 0, 0), segs=40):
    ob = lathe(name, [(r * IN, z * IN) for r, z in soft(prof_in)], mat, segs=segs)
    ob.location = tuple(a * IN for a in at_in)
    return ob


def lx(name, prof_in, mat, at_in=(0, 0, 0), segs=40):
    """Lathe about +X (axles, drums, rollers, augers lying across the truck)."""
    ob = lathe(name, [(r * IN, x * IN) for r, x in soft(prof_in)], mat, segs=segs)
    ob.rotation_euler = (0, math.radians(90), 0)
    ob.location = tuple(a * IN for a in at_in)
    return ob


def ly(name, prof_in, mat, at_in=(0, 0, 0), segs=40):
    """Lathe about +Y (fuel tanks, cylinders, tubes along the frame)."""
    ob = lathe(name, [(r * IN, y * IN) for r, y in soft(prof_in)], mat, segs=segs)
    ob.rotation_euler = (math.radians(-90), 0, 0)
    ob.location = tuple(a * IN for a in at_in)
    return ob


def cyl_prof(r, length, cap=0.25):
    c = min(cap, r * 0.3, length * 0.2)
    return [(0.0, 0.0), (r - c, 0.0), (r, c), (r, length - c), (r - c, length), (0.0, length)]


def tube(name, pts_in, r_in, mat, segs=12):
    return sweep(name, [tuple(v * IN for v in p) for p in pts_in], r_in * IN, mat, segs=max(12, segs))


def disc(name, at_in, r, depth, mat, axis="-Y", segs=32):
    """Round lens facing `axis` (lamps, reflectors, gauges)."""
    ob = lathe(name, [(r * IN, z * IN) for r, z in [(0.0, 0.0), (r, 0.0), (r, depth * 0.6), (r * 0.82, depth), (0.0, depth)]], mat, segs=segs)
    ob.rotation_euler = {"-Y": (math.radians(90), 0, 0), "Y": (math.radians(-90), 0, 0), "X": (0, math.radians(90), 0),
                         "-X": (0, math.radians(-90), 0), "Z": (0, 0, 0)}[axis]
    ob.location = tuple(a * IN for a in at_in)
    return ob


def merge(name, objs):
    """Join many small parts into one mesh (keeps materials + smooth flags): bolts, slats, lugs, tape."""
    objs = [o for o in objs if o is not None]
    bpy.context.view_layer.update()
    mats, bm = [], bmesh.new()
    for o in objs:
        me = o.data.copy()
        remap = []
        for m in me.materials:
            if m not in mats:
                mats.append(m)
            remap.append(mats.index(m))
        if remap:
            for p in me.polygons:
                p.material_index = remap[p.material_index]
        me.transform(o.matrix_world)
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)
    return ob


# --------------------------------------------------------------------------- wheels (shared tire kit, K1)
def _place(parts, x_in, y_in, R, outboard):
    """Tire kit frame (axle Y, outboard -Y) -> truck frame: turn about Z so outboard faces +-X, then move to the hub.
    Each part keeps its own kit transform (revolve parts carry a 90 deg X turn, lug nuts a quaternion)."""
    from mathutils import Matrix
    bpy.context.view_layer.update()
    M = Matrix.Translation((x_in * IN, y_in * IN, R * IN)) @ Matrix.Rotation(math.radians(90 if outboard > 0 else -90), 4, "Z")
    for o in parts:
        o.matrix_world = M @ o.matrix_world.copy()
    return parts


def wheel(k, tag, tire_code, y_in, x_in, outboard, family, inner=False, rim_mat=None):
    """One tire + 22.5 / 19.5 disc wheel. outboard = +1 (right, +X) / -1 (left). EVERY tire on a vehicle carries the
    same tread family (transport_standards.tread_families): circumferential grooves in the crown + the family's
    shoulder sipes / blocks / lugs on both shoulders - steer, drive and inner duals alike."""
    t, tf = TIRE[tire_code], TREADS[family]
    R, W, rr = t["od_in"] / 2, t["w_in"], t["rim_in"] / 2
    hw = W / 2
    sh = R - 0.6                                                      # shoulder radius under the shoulder blocks
    gd = tf["groove_depth_in"]
    prof = [(rr, -hw * 0.82), (rr + (R - rr) * 0.35, -hw * 0.98), (sh - 1.0, -hw), (sh, -hw * 0.92), (sh, -hw * 0.56), (R, -hw * 0.5)]
    ng = tf["grooves"]
    for i in range(ng):                                               # crown grooves, evenly spaced
        ga = -hw * 0.5 + hw * (i + 1) / (ng + 1)
        prof += [(R, ga - 0.4), (R - gd, ga - 0.15), (R - gd, ga + 0.15), (R, ga + 0.4)]
    prof += [(R, hw * 0.5), (sh, hw * 0.56), (sh, hw * 0.92), (sh - 1.0, hw), (rr + (R - rr) * 0.35, hw * 0.98), (rr, hw * 0.82),
             (rr - 0.4, hw * 0.78), (rr - 0.4, -hw * 0.78)]                # bead seat: closes the carcass ring
    parts = [tires.revolve(f"Tire_{tag}_{tire_code.replace('/', '_')}", prof, k.T.rubber, segs=48, closed=True, fillet_in=0.12)]
    quads, n = [], tf["blocks_per_side"]
    circ = 2 * math.pi * sh
    pitch = circ / n
    kind = tf["shoulder"]
    for i in range(n):
        s0 = pitch * i
        for side in (-1, 1):
            lo, hi = sorted((side * hw * 0.56, side * hw * 0.95))
            if kind == "sipes":                                       # rib shoulder cut by thin sipes
                quads.append([(lo, s0), (hi, s0), (hi, s0 + pitch * 0.86), (lo, s0 + pitch * 0.86)])
            elif kind == "blocks":                                    # staggered shoulder blocks
                o = pitch * 0.5 if side > 0 else 0.0
                quads.append([(lo, s0 + o), (hi, s0 + o), (hi, s0 + o + pitch * 0.66), (lo, s0 + o + pitch * 0.66)])
            else:                                                     # open angled lugs
                quads.append([(lo, s0), (hi, s0 + side * 1.0), (hi, s0 + pitch * 0.5 + side * 1.0), (lo, s0 + pitch * 0.5)])
    parts.append(tires.rounded_blocks(f"Tire_{tag}_Tread_{family}", quads, sh - 0.1, R, k.T.rubber, 0.18))
    rim = [(rr - 0.4, -hw * 0.85), (rr + 0.5, -hw * 0.85), (rr + 0.5, -hw * 0.75), (rr - 0.3, -hw * 0.7),
           (rr - 0.3, hw * 0.55), (rr * 0.8, hw * 0.6), (rr * 0.55, hw * 0.85), (rr * 0.32, hw * 0.88),
           (rr * 0.3, hw * 1.15), (0.0, hw * 1.2)]
    parts.append(tires.revolve(f"Wheel_{tag}_Disc", rim, rim_mat or k.alu, segs=48 if not inner else 32, fillet_in=0.25))
    if inner:                                                         # inner dual: hidden face, no nuts / cap
        return _place(parts, x_in, y_in, R, outboard), R
    nb, pcd = T["wheel_bolts"]["22.5" if t["rim_in"] > 20 else "19.5"]
    nuts = tires.lug_nuts(k.T, nb, pcd / 2 / 25.4, hw * 0.9, nut_in=1.3, mat=k.chrome)
    parts.append(merge(f"Wheel_{tag}_LugNuts", nuts))
    parts.append(tires.revolve(f"Wheel_{tag}_HubCap", [(rr * 0.24, hw * 0.88), (rr * 0.22, hw * 1.25), (rr * 0.12, hw * 1.4), (0.0, hw * 1.45)],
                               k.chrome, segs=32, fillet_in=0.2))
    return _place(parts, x_in, y_in, R, outboard), R


def pos_tag(unit, i):
    """Front / Rear naming: trucks + tractors have a Front (steer) axle then Rear, Rear2...; trailers Rear1, Rear2..."""
    if unit == "semitrailer":
        return f"Rear{i + 1}"
    return "Front" if i == 0 else ("Rear" if i == 1 else f"Rear{i}")


def axle(k, tag, a, y_in, width_in, family, track_in=None):
    """Axle: steer (single tires), drive / trailer (duals); every tire carries the vehicle's tread family."""
    t = TIRE[a["tire"]]
    gap = T["bands"]["dual_gap_in"]
    if a["dual"]:
        centre = (track_in or (width_in - 2 * t["w_in"] - 2.0)) / 2           # pair centre from the vehicle centre
        offs = [(centre + (t["w_in"] + gap) / 2, "O"), (centre - (t["w_in"] + gap) / 2, "I")]
    else:
        offs = [((track_in or (width_in - t["w_in"] - 8.0)) / 2, "")]
    R = t["od_in"] / 2
    for side, sx in (("L", -1), ("R", 1)):
        for off, io in offs:
            ps, R = wheel(k, f"{tag}_{side}{io}", a["tire"], y_in, sx * off, sx, family, inner=(io == "I"))
            k.add(ps)
    span = offs[0][0] * 2 - t["w_in"]
    k.add(lx(f"Axle_{tag}_Beam", cyl_prof(2.6 if a["kind"] != "steer" else 2.2, span), k.frame, (-span / 2, y_in, R)))
    if a["kind"] == "drive":
        k.add(lz(f"Axle_{tag}_Differential", [(0.0, -7.0), (5.5, -6.0), (8.0, 0.0), (5.5, 6.0), (0.0, 7.0)], k.frame, (0, y_in, R), segs=32))
    for sx in (-1, 1):                                               # spring hangers / air bags
        k.add(bx(f"Suspension_{tag}_{'L' if sx < 0 else 'R'}", (4, 30 if a["kind"] != "steer" else 40, 3), (sx * 17, y_in, R + 4.5), k.steel, 0.6))
        if a["kind"] != "steer":
            k.add(lz(f"Suspension_{tag}_AirBag_{'L' if sx < 0 else 'R'}", [(0, 0), (4.5, 0.4), (5.2, 3.0), (4.5, 6.0), (0, 6.4)], k.black, (sx * 17, y_in + 9, R + 6), segs=24))
    return R


def wheel_zones(s, y_off=0.0, pad=3.0):
    """(y0, y1, top) for every non-steer axle: storage and steps must clear these."""
    out = []
    for a in s["axles"]:
        if a["kind"] == "steer":
            continue
        R = TIRE[a["tire"]]["od_in"] / 2
        y = a["x_ft"] * 12 - y_off
        out.append((y - R - pad, y + R + pad, 2 * R + 2))
    return out


def frame_rails(k, y0, y1, z_top, depth=10.5):
    for sx in (-1, 1):
        k.add(bx(f"Frame_Rail_{'L' if sx < 0 else 'R'}", (3.5, y1 - y0, depth), (sx * 17, (y0 + y1) / 2, z_top - depth / 2), k.frame, 0.25))
    n = max(3, int((y1 - y0) / 48))
    k.add(merge("Frame_Crossmembers", [bx(f"Xm{i}", (30.5, 3, 7), (0, y0 + 6 + (y1 - y0 - 12) * i / (n - 1), z_top - 5), k.frame, 0.4) for i in range(n)]))


def mud_flaps(k, y_in, half_w, R, tag="Rear", tape=False):
    for sx in (-1, 1):
        k.add(bx(f"MudFlap_{tag}_{'L' if sx < 0 else 'R'}", (24, 0.6, 24), (sx * (half_w - 13), y_in, 14), k.black, 0.25))
        k.add(tube(f"MudFlap_{tag}_Hanger_{'L' if sx < 0 else 'R'}", [(sx * 17, y_in - 2, R * 2 + 2), (sx * (half_w - 13), y_in - 1, R * 2 + 2), (sx * (half_w - 13), y_in, 27)], 0.9, k.chrome))
        if tape:                                                     # 393.11(b) red / white on the flap hangers
            TB.reflective_tape(k, f"Conspicuity_Tape_MudFlap_{'L' if sx < 0 else 'R'}",
                               [((11.5, 0.3, 2), (sx * (half_w - 13) + (i - 0.5) * 12, y_in + 0.4, 25), i % 2 == 0) for i in range(2)])


def tail_lamps(k, y_in, half_w, z_in, tag="Rear", mat=None):
    """Stop / tail, turn and red reflex set into the rear surface at y_in (face +Y); housings in the surface material."""
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        TB.lamp(k, f"Lamp_Tail_Stop_{tag}_{sd}", (sx * (half_w - 6), y_in, z_in), "Y", 2.2, k.red, mat or k.paint, 1.4)
        TB.lamp(k, f"Lamp_Turn_{tag}_{sd}", (sx * (half_w - 12), y_in, z_in), "Y", 2.2, k.amber, mat or k.paint, 1.4)
        TB.lamp(k, f"Reflector_{tag}_{sd}", (sx * (half_w - 18), y_in, z_in), "Y", 1.5, k.red, mat or k.paint, 1.0)


def clearance_lamps(k, y_in, half_w, z_in, face="-Y", mat=None):
    """FMVSS 108: 2 clearance + 3 identification lamps (centre, 6-12 in apart) on vehicles 80 in or wider."""
    col = k.amber if face == "-Y" else k.red
    for i, x in enumerate((-half_w + 4, -8, 0, 8, half_w - 4)):
        TB.lamp(k, f"Lamp_Clearance_{'F' if face == '-Y' else 'R'}_{i + 1}", (x, y_in, z_in), face, 1.3, col, mat or k.white, 1.2)


# --------------------------------------------------------------------------- cabs
class Under:
    """Frame-side space allocator: steps, fuel tanks, DEF, battery box and underbody toolboxes take the next free
    stretch of frame on their side and must stop short of the first rear wheel."""
    def __init__(self, start, limit):
        self.cur = {"L": start, "R": start}
        self.limit = limit

    def take(self, sd, length, what):
        y0 = self.cur[sd] + 2
        if y0 + length > self.limit:
            raise ValueError(f"{what}: no frame space on side {sd} ({y0:.0f}+{length:.0f} > {self.limit:.0f})")
        self.cur[sd] = y0 + length
        return y0


def cab(k, s, aid):
    """Cab + front end from the shared truck-body kit (TB) and the vehicle's cab style: shaped hood, fenders, grille,
    lamps, bumper on brackets, one-piece door frames with roll-down glass, 399.207 steps, fuel + DEF fillers, lamp
    package. Returns (back of cab y, frame top z, cab width, geometry, info, frame-space allocator)."""
    st = STYLES[s["cab_style"]]
    g = TB.front_end(k, s, st, T, T.get("headlamp_housings", {}).get(aid))
    sleeper = s["cab"] == "sleeper"
    TB.cab_body(k, g, (72, s["height_ft"] * 12 - 2) if sleeper else None)
    door_info, (yf, yr, zb, zt, belt) = TB.doors(k, g, st["window_op"])
    W, zf, roof = g.W, g.zf, g.roof
    y_cab0, y_cab1 = g.y_cab0, g.y_cab1
    k.add(lz("Steering_Wheel", [(8.2, -0.6), (9.6, -0.6), (9.6, 0.6), (8.2, 0.6)], k.black, (-W / 4 + 2, y_cab0 + 18, roof - 42), segs=32))
    k.add(bx("Seat_Driver", (20, 20, 22), (-W / 4 + 2, y_cab0 + 34, g.floor + 12), k.black, 3.0))
    k.add(bx("Seat_Passenger", (20, 20, 22), (W / 4 - 2, y_cab0 + 34, g.floor + 12), k.black, 3.0))
    k.add(bx("Dash", (W - 10, 10, 8), (0, y_cab0 + 8, roof - 50), k.black, 2.0))
    k.mark("Mount_Driver", (-W / 4 + 2, y_cab0 + 34, g.floor + 24))
    y_end = y_cab1
    if sleeper:                                                      # 72 in raised-roof sleeper: shell is part of the cab loft
        for sx in (-1, 1):
            k.add(TB.slab(f"Sleeper_Bunk_Window_{'L' if sx < 0 else 'R'}", TB.rrect(16, 10, 2.5, y_cab1 + 30, zf + 52), [], 0.4, k.glass, "YZ", sx * (W / 2 - 0.2), sx, 0.15))
            k.add(TB.slab(f"Sleeper_Bunk_Window_{'L' if sx < 0 else 'R'}_Gasket", TB.rrect(17.6, 11.6, 3.2, y_cab1 + 30, zf + 52), [TB.rrect(15.4, 9.4, 2.2, y_cab1 + 30, zf + 52)], 0.6, k.black, "YZ", sx * (W / 2 - 0.2), sx, 0.15))
        y_end = y_cab1 + 72
    # switches for every light circuit this truck has + the dome lamp
    sw = ["Switch_Headlamp", "Switch_Hazard"] + (["Switch_Fog"] if "fog" in s.get("lights", []) else []) \
        + (["Switch_Beacon"] if "amber_lightbar" in s.get("lights", []) else []) + (["Switch_Work"] if "work_lamps" in s.get("lights", []) else []) + ["Switch_Dome"]
    TB.dash_switches(k, (-W / 4 + 14, y_cab0 + 13.2, roof - 49), sw, "Y")
    shell = [o for o in k.parts if o.name == "Cab_Shell"]
    def _roof(y):
        p = TB.surface_point(shell, (0, y, roof - 20), "-Z", 0.0, required=False)
        return p[2] if p else None
    cands = []
    for i in range(3, 12):                                           # flattest stretch of headliner over the seats
        y = y_cab0 + st["cab_len_in"] * i / 14
        a, b, c = _roof(y - 4), _roof(y), _roof(y + 4)
        if None not in (a, b, c):
            cands.append((abs(a - b) + abs(c - b), y))
    y_dome = min(cands)[1] if cands else y_cab0 + st["cab_len_in"] * 0.5
    TB.lamp(k, "Lamp_Dome", TB.surface_point(shell, (0, y_dome, roof - 20), "-Z", 0.6),   # 0.6 in proud of the crowned headliner
            "-Z", (8, 4), k.lamp, k.black, 1.6)          # on the headliner (the shell's underside)
    # frame-side layout: steps under the door, then tanks, DEF / battery, toolboxes up to the first rear wheel
    zones = wheel_zones(s)
    limit = min(z[0] for z in zones) - 2
    under = Under(y_cab0 + 2, limit)
    sy = under.take("L", 20, "steps")
    under.take("R", 20, "steps")
    step_info = TB.cab_steps(k, g, ACC, s.get("step_tread", st["step_tread"]), sy + 10)
    heavy = st["frame_top_in"] >= 40
    r, tl = (12.5, 54 if sleeper else (36 if aid == "fleet_tractor_daycab" else 42)) if heavy else (10.0, 36)
    fuel = []
    for sd in ("L", "R"):
        if sd in s["fuel"]["tanks"]:
            y0 = under.take(sd, tl, f"fuel tank {sd}")
            fuel.append(TB.fuel_tank(k, sd, (-1 if sd == "L" else 1) * (g.cab_hw - (10 if heavy else 9)), y0, tl, r, zf - 12 if heavy else zf - 10))
    yd = under.take("R", 14, "DEF tank")
    TB.def_tank(k, g.cab_hw - 10, yd + 7, zf - 10, k.T.cap)
    yb = under.take("L", 22, "battery box")
    k.add(bx("Battery_Box", (14, 22, 14), (-(g.cab_hw - 10), yb + 11, zf - 10), k.steel, 1.0))
    k.add(bx("Battery_Box_Lid", (14.6, 22.6, 1.2), (-(g.cab_hw - 10), yb + 11, zf - 2.6), k.steel, 0.4))
    k.add(TB.latch(k, "Battery_Box_Latch", -(g.cab_hw - 3), yb + 11, zf - 6, -1, "t_handle"))
    k.add(merge("Battery_Box_Brackets", [bx(f"Bb{j}", (g.cab_hw - 10 - 17 + 1.5, 2.5, 2.5), (-(17 + (g.cab_hw - 27) / 2), yb + 3 + j * 16, zf - 5), k.frame, 0.3) for j in range(2)]))
    if heavy:                                                        # exhaust stack behind the cab, air cleaner on vocational / regional
        if st["headlamp"] != "swept_composite":
            k.add(lz("Air_Cleaner", cyl_prof(7, 30), k.chrome, (-(W / 2 + 6), y_cab0 - 4, zf + 22), segs=36))
            k.add(merge("Air_Cleaner_Brackets", [bx(f"Ab{j}", (8, 2, 2), (-(W / 2 + 1), y_cab0 - 4, zf + 26 + j * 16), k.steel, 0.3) for j in range(2)]))
        stack_top = s["height_ft"] * 12 - (6 if sleeper else 0)
        ys = y_end + 4
        k.add(lz("Exhaust_Stack", [(0, 0), (2.5, 0), (2.5, stack_top - zf - 12), (2.2, stack_top - zf - 8), (2.6, stack_top - zf), (0, stack_top - zf)], k.chrome, (W / 2 - 2, ys, zf), segs=32))
        k.add(lz("Exhaust_HeatShield", cyl_prof(3.2, 40), k.chrome, (W / 2 - 2, ys, zf + 30), segs=32))
        k.add(merge("Exhaust_Stack_Brackets", [bx(f"Eb{j}", (4, 2.5, 2), (W / 2 - 2, ys - 3.5, zf + 20 + j * 40), k.steel, 0.3) for j in range(2)]))
    else:
        k.add(tube("Exhaust_Tailpipe", [(18, y_cab0, zf - 12), (22, y_cab0 + 60, zf - 12), (40, y_cab0 + 64, zf - 14)], 1.8, k.chrome))
    info = {"cab_style": s["cab_style"], "style_label": st["label"], "doors": door_info, "steps": step_info, "fuel": fuel,
            "bumper": st["bumper"], "grille": st["grille"]["bars"], "headlamp": st["headlamp"], "lights": s.get("lights", [])}
    return y_end, zf, W, g, info, under


# --------------------------------------------------------------------------- bodies
def comp_body(k, s, y0, y_max, z0, W, kind, tag):
    """Compartment body (service or utility): a row of real, openable storage compartments on each side (sizes from
    the vehicle's storage list), horizontal compartments at the top over the rear wheels with a wheel-well panel under
    them, cargo floor + front wall between the rows. Returns (storage records, top z, end y)."""
    zones = wheel_zones(s)
    comps = s["storage"]
    v_h = max(c["h_in"] for c in comps if c["door"] == "vertical")
    top = z0 + v_h + 1.5
    recs, y_end = [], y0
    for sd, sx in (("L", -1), ("R", 1)):
        y = y0
        for c in [c for c in comps if c["side"] == sd]:
            y1 = y + c["w_in"] + 1.5
            zc0 = z0 if c["door"] == "vertical" else top - c["h_in"] - 1.5
            for zy0, zy1, ztop in zones:                              # a compartment over a wheel must clear the tire
                if y < zy1 and y1 > zy0 and zc0 < ztop:
                    raise ValueError(f"{tag} {c['id']}: compartment at y {y:.0f}-{y1:.0f} hits the wheel (bottom {zc0:.0f} < {ztop:.0f})")
            r, _ = TB.compartments(k, [c], sd, y, zc0, sx * (W / 2), sx, k.white, tag)
            recs += r
            if c["door"] != "vertical":                               # wheel-well side panel with the arch cut out
                for zy0, zy1, ztop in zones:
                    if y < zy1 and y1 > zy0:
                        yc, rr = (zy0 + zy1) / 2, (zy1 - zy0) / 2
                        ac = [(yy, zz) for yy, zz in TB.arc(yc, ztop - rr - 2, rr, 180, 0, 16) if y + 0.5 < yy < y1 - 0.5 and zz > z0 + 0.5]
                        ac = [(yy, min(zz, zc0 - 1.5)) for yy, zz in ac]
                        pts = [(y, z0)] + ([(ac[0][0], z0)] + ac + [(ac[-1][0], z0)] if ac else []) + [(y1, z0), (y1, zc0), (y, zc0)]
                        k.add(TB.slab(f"{tag}_WheelWell_{sd}_{c['id']}", pts, [], 0.9, k.white, "YZ", sx * (W / 2 - 1.2), sx, 0.3))
            y = y1
        if y > y_max:
            raise ValueError(f"{tag} side {sd}: compartments end at {y:.0f} > {y_max:.0f}")
        y_end = max(y_end, y)
    d = max(c["d_in"] for c in comps)
    k.add(bx(f"{tag}_CargoFloor", (W - 2 * d, y_max - y0, 3), (0, (y0 + y_max) / 2, z0 + 1.5), k.steel, 0.5))
    k.add(bx(f"{tag}_Front_Wall", (W, 2, top - z0), (0, y0 - 1, (z0 + top) / 2), k.white, 0.5))
    k.add(merge(f"{tag}_Mount_Rails", [bx(f"Mr{sx}", (4, y_max - y0, 4), (sx * 17, (y0 + y_max) / 2, z0 - 2), k.frame, 0.3) for sx in (-1, 1)]))
    return recs, top, y_end


def service_body(k, s, y0, length, zf, W, trade):
    """Service body: compartment rows (comp_body), cargo well, grate bumper step, ladder / pipe racks by trade."""
    z0 = zf - T["bodies"]["service"]["bottom_below_frame_in"]
    recs, ztop, _ = comp_body(k, s, y0, y0 + length, z0, W, "service", "ServiceBody")
    st_info = TB.body_step(k, "Step_Rear_Bumper", 0, y0 + length + 5, z0, z0 + 2, ACC, "grate", w=W - 30, d=8,
                           grab=(-(W / 2 - 2), y0 + length + 1, z0 + 6, ztop - 4))
    k.add(merge("ServiceBody_RearBumper_Brackets", [bx(f"Rb{sx}", (4, 10, 4), (sx * 17, y0 + length + 1, z0 - 2), k.frame, 0.3) for sx in (-1, 1)]))
    tail_lamps(k, y0 + length + 0.25, W / 2, z0 + 10, mat=k.white)
    if trade == "electric":                                          # ladder rack + conduit tube
        rail_z = ztop + 22
        for sx in (-1, 1):
            k.add(tube(f"LadderRack_Rail_{'L' if sx < 0 else 'R'}", [(sx * (W / 2 - 4), y0 - 30, rail_z), (sx * (W / 2 - 4), y0 + length, rail_z)], 1.0, k.alu))
            for f in (0.0, 0.5, 1.0):
                k.add(tube(f"LadderRack_Post_{'L' if sx < 0 else 'R'}_{int(f * 2)}", [(sx * (W / 2 - 4), y0 + length * f, ztop), (sx * (W / 2 - 4), y0 + length * f, rail_z)], 1.0, k.alu))
        k.add(tube("LadderRack_FrontBar", [(-(W / 2 - 4), y0 - 30, rail_z), (W / 2 - 4, y0 - 30, rail_z)], 1.0, k.alu))
        ladder = [tube(f"Lr{i}", [(x, y0 - 24, rail_z + 2), (x, y0 + length + 10, rail_z + 2)], 0.8, k.yellow) for i, x in enumerate((-14, 4))]
        ladder += [tube(f"Lg{i}", [(-14, y0 - 20 + i * 12, rail_z + 2), (4, y0 - 20 + i * 12, rail_z + 2)], 0.5, k.yellow) for i in range(int((length + 30) / 12))]
        k.add(merge("Ladder_Extension_Fiberglass", ladder))
        k.add(ly("Conduit_Tube", cyl_prof(3.5, length + 36, 0.4), k.white, (W / 2 - 14, y0 - 30, rail_z + 4)))
        k.add(lx("Wire_Reel_Rack", cyl_prof(5, 18), k.steel, (-9, y0 + length - 12, z0 + 14)))
    else:                                                            # pipe rack + drain jetter hose reel
        rail_z = ztop + 14
        for sx in (-1, 1):
            k.add(tube(f"PipeRack_Rail_{'L' if sx < 0 else 'R'}", [(sx * (W / 2 - 4), y0, rail_z), (sx * (W / 2 - 4), y0 + length, rail_z)], 1.0, k.steel))
            for f in (0.05, 0.95):
                k.add(tube(f"PipeRack_Post_{'L' if sx < 0 else 'R'}_{int(f * 10)}", [(sx * (W / 2 - 4), y0 + length * f, ztop), (sx * (W / 2 - 4), y0 + length * f, rail_z)], 1.0, k.steel))
        k.add(merge("PipeRack_Pipes_PVC", [ly(f"P{i}", cyl_prof(1.3, length + 20, 0.2), k.white, (-20 + i * 3.2, y0 - 10, rail_z + 2), segs=32) for i in range(8)]))
        k.add(merge("PipeRack_Pipes_Copper", [ly(f"C{i}", cyl_prof(0.6, length, 0.1), k.T.brass, (8 + i * 1.8, y0, rail_z + 1.5), segs=32) for i in range(6)]))
        k.add(lx("Jetter_Hose_Reel", [(0, -12), (14, -12), (14, -10), (8, -9), (8, 9), (14, 10), (14, 12), (0, 12)], k.decal, (0, y0 + length - 18, z0 + 16)))
        k.add(lx("Jetter_Hose_Wrap", [(8, -9), (11, -8.5), (11, 8.5), (8, 9)], k.black, (0, y0 + length - 18, z0 + 16)))
        k.add(bx("Jetter_Pump_Unit", (24, 20, 20), (0, y0 + 16, z0 + 12), k.decal, 2.0))
    k.mark("Mount_Cargo", (0, y0 + length / 2, z0 + 4))
    body_tape(k, y0 + 4, y0 + length - 4, z0 + 4, W, y0 + length + 0.6)
    return recs, {"rear": st_info}


def body_tape(k, y0, y1, z, W, rear_y):
    """Fleet practice: red / white retroreflective band low along each body side and across the rear."""
    segs = []
    for sx in (-1, 1):
        segs += TB.tape_band(y0, y1, z, sx * (W / 2 + 1.1))
    for i in range(int((W - 20) / 12)):
        segs.append(((11.5, 0.3, 2), (-W / 2 + 16 + i * 12, rear_y + 0.3, z), i % 2 == 0))
    TB.reflective_tape(k, "Conspicuity_Tape_Body", segs)


def flat_deck(k, y0, length, z, W, tag="Deck", wood=True, pockets=True):
    k.add(bx(f"{tag}_Platform", (W, length, 4), (0, y0 + length / 2, z - 2), k.wood if wood else k.steel, 0.4))
    if wood:
        k.add(merge(f"{tag}_Planks", [bx(f"Pl{i}", (0.6, length - 2, 0.6), (-W / 2 + 6 + i * (W - 12) / 11, y0 + length / 2, z + 0.1), k.black, 0.2) for i in range(12)]))
    for sx in (-1, 1):
        k.add(bx(f"{tag}_RubRail_{'L' if sx < 0 else 'R'}", (2.5, length, 6), (sx * (W / 2 - 1.25), y0 + length / 2, z - 3), k.steel, 0.5))
    if pockets:
        n = int(length / 24)
        k.add(merge(f"{tag}_StakePockets", [bx(f"Sp{i}{sx}", (2.5, 4, 5), (sx * (W / 2 + 0.6), y0 + 12 + i * (length - 24) / max(1, n - 1), z - 3), k.steel, 0.4)
                                            for i in range(n) for sx in (-1, 1)]))
    n = max(2, int(length / 48))
    for i in range(n):
        for sx in (-1, 1):
            k.mark(f"Mount_Tiedown_{i * 2 + (sx > 0) + 1}", (sx * (W / 2), y0 + 12 + i * (length - 24) / max(1, n - 1), z))
    k.mark("Mount_Cargo", (0, y0 + length / 2, z))


def winches(k, y0, length, z, W, n):
    """Side-rail strap winches with a strap thrown over the deck every other one."""
    ws = []
    for i in range(n):
        y = y0 + 18 + i * (length - 36) / max(1, n - 1)
        for sx in (-1, 1):
            ws.append(lx(f"W{i}{sx}", [(0, 0), (2.2, 0), (2.2, 5), (0, 5)], k.steel, (sx * (W / 2 + 1) - (5 if sx < 0 else 0), y, z - 6), segs=32))
    k.add(merge("Winches_Strap", ws))


def headache_rack(k, y, z, W, h=48):
    k.add(bx("HeadacheRack_Frame", (W - 4, 4, h), (0, y, z + h / 2), k.alu, 1.0))
    k.add(merge("HeadacheRack_Louvers", [bx(f"Hl{i}", (W - 10, 1.0, 3), (0, y - 2.2, z + 6 + i * (h - 12) / 6), k.steel, 0.3) for i in range(7)]))
    k.add(bx("HeadacheRack_Window_Guard", (30, 1.2, 14), (0, y - 2.6, z + h - 10), k.black, 0.3))


def dump_body(k, y0, length, zf, W):
    zb = zf + 8
    h = 48
    k.add(rb("Dump_Body_Box", (W - 4, length, h), (0, y0 + length / 2, zb + h / 2), k.paint, 0.06))
    k.add(rb("Dump_Body_Floor_Longsill", (40, length, 6), (0, y0 + length / 2, zb - 3), k.frame, 0.15))
    k.add(rb("Dump_CabShield", (W - 6, 36, 6), (0, y0 - 14, zb + h + 2), k.paint, 0.2))
    k.add(bx("Dump_Tailgate", (W - 2, 3, h + 4), (0, y0 + length + 1.5, zb + h / 2), k.paint, 0.6))
    k.add(tube("Dump_Tailgate_Chain_L", [(-(W / 2 - 2), y0 + length - 4, zb + h), (-(W / 2 - 1), y0 + length + 2, zb + h - 12)], 0.5, k.steel))
    k.add(tube("Dump_Tailgate_Chain_R", [(W / 2 - 2, y0 + length - 4, zb + h), (W / 2 - 1, y0 + length + 2, zb + h - 12)], 0.5, k.steel))
    k.add(merge("Dump_Body_SideBraces", [bx(f"Db{i}{sx}", (2.5, 3, h - 4), (sx * (W / 2 - 1), y0 + 10 + i * (length - 20) / 4, zb + h / 2), k.paint, 0.5)
                                         for i in range(5) for sx in (-1, 1)]))
    k.add(lz("Dump_Hoist_Cylinder", cyl_prof(5, 40), k.chrome, (0, y0 + 10, zf - 6), segs=32))
    k.add(lx("Dump_Tarp_Roll", cyl_prof(3, W - 10), k.black, (-(W - 10) / 2, y0 - 4, zb + h + 8)))
    k.add(tube("Dump_Tarp_Arm_L", [(-(W / 2 - 2), y0 + length * 0.5, zb + 4), (-(W / 2 - 2), y0 - 2, zb + h + 8)], 1.0, k.steel))
    tail_lamps(k, y0 + length + 3.25, W / 2, zb + 6)
    k.mark("Mount_Cargo", (0, y0 + length / 2, zb + 4))
    k.mark("Mount_Hoist_Pivot", (0, y0 + length, zb - 6))


def box_body(k, y0, length, z_floor, W, height_top, gate=None):
    h = height_top - z_floor
    k.add(rb("Box_Body", (W, length, h), (0, y0 + length / 2, z_floor + h / 2), k.white, 0.04))
    for sx in (-1, 1):                                               # corner posts + scuff band
        k.add(bx(f"Box_CornerPost_Rear_{'L' if sx < 0 else 'R'}", (3, 3, h), (sx * (W / 2 - 1.2), y0 + length - 1.2, z_floor + h / 2), k.alu, 0.5))
        k.add(bx(f"Box_CornerPost_Front_{'L' if sx < 0 else 'R'}", (3, 3, h), (sx * (W / 2 - 1.2), y0 + 1.2, z_floor + h / 2), k.alu, 0.5))
        k.add(bx(f"Box_ScuffBand_{'L' if sx < 0 else 'R'}", (0.8, length - 4, 8), (sx * (W / 2 + 0.3), y0 + length / 2, z_floor + 6), k.alu, 0.3))
        k.add(bx(f"Box_Decal_{'L' if sx < 0 else 'R'}", (0.4, length * 0.45, 22), (sx * (W / 2 + 0.25), y0 + length * 0.45, z_floor + h * 0.55), k.decal, 0.15))
    k.add(merge("Box_RollUpDoor_Slats", [bx(f"Rs{i}", (W - 8, 1.2, (h - 8) / 14 - 0.4), (0, y0 + length + 0.5, z_floor + 4 + (i + 0.5) * (h - 8) / 14), k.white, 0.4) for i in range(14)]))
    k.add(bx("Box_RollUpDoor_Handle", (10, 2, 1.5), (0, y0 + length + 1.6, z_floor + 8), k.chrome, 0.5))
    k.add(bx("Box_Rear_Sill", (W, 4, 4), (0, y0 + length, z_floor - 2), k.alu, 0.5))
    clearance_lamps(k, y0 + length + 0.25, W / 2 - 4, height_top - 3, "Y")
    if gate:                                                         # a folded lift gate covers the sill: lamps go up the corner posts
        for sx in (-1, 1):                                           # (FMVSS 108 stop / tail 15-72 in: tall narrow lamps on the posts)
            sd = "L" if sx < 0 else "R"
            xp, yp = sx * (W / 2 - 1.2), y0 + length + 0.3
            TB.lamp(k, f"Lamp_Tail_Stop_Rear_{sd}", (xp, yp, z_floor + 14), "Y", (2.2, 6.0), k.red, k.alu, 1.2)
            TB.lamp(k, f"Lamp_Turn_Rear_{sd}", (xp, yp, z_floor + 22), "Y", (2.2, 6.0), k.amber, k.alu, 1.2)
            TB.lamp(k, f"Reflector_Rear_{sd}", (xp, yp, z_floor + 6), "Y", (2.0, 3.0), k.red, k.alu, 1.0)
    else:
        tail_lamps(k, y0 + length + 2.25, W / 2, z_floor - 2, mat=k.alu)
    k.mark("Mount_Cargo", (0, y0 + length / 2, z_floor))
    k.mark("Mount_DockFace", (0, y0 + length + 1, z_floor))
    for i in range(4):                                               # E-track rows inside (cargo straps clip here)
        k.mark(f"Mount_ETrack_{i + 1}", ((-1) ** i * (W / 2 - 2), y0 + length * (0.25 + 0.5 * (i // 2)), z_floor + 36))
    if gate:
        g = T["lift_gates"][gate]
        pw, pd = g["platform_in"]
        if g["kind"] == "rail":                                      # rail gate stowed upright behind the door
            for sx in (-1, 1):
                k.add(bx(f"LiftGate_Rail_{'L' if sx < 0 else 'R'}", (4, 4, z_floor - 8), (sx * (W / 2 - 4), y0 + length + 4, 10 + (z_floor - 8) / 2), k.steel, 0.6))   # rails stop 10 in above grade
                k.add(lz(f"LiftGate_Cylinder_{'L' if sx < 0 else 'R'}", cyl_prof(1.6, z_floor - 16), k.chrome, (sx * (W / 2 - 10), y0 + length + 3, 12), segs=24))
            k.add(bx("LiftGate_Platform_Folded", (pw - 4, 3, pd / 2), (0, y0 + length + 8, z_floor + pd / 4 - 2), k.alu, 0.6))
            k.add(bx("LiftGate_Platform_Flipover", (pw - 4, 2, pd / 2 - 6), (0, y0 + length + 10.5, z_floor + pd / 4), k.alu, 0.6))
            k.add(merge("LiftGate_Treadplate", [bx(f"Tp{i}", (pw - 10, 0.6, 0.6), (0, y0 + length + 11.8, z_floor + 6 + i * 3.5), k.steel, 0.2) for i in range(int(pd / 2 / 3.5) - 2)]))
            k.add(bx("LiftGate_Control_Box", (5, 3, 7), (W / 2 - 3, y0 + length - 6, z_floor - 12), k.black, 0.5))
            k.add(bx("LiftGate_Capacity_Plate", (6, 0.4, 3), (W / 2 - 3, y0 + length - 4.2, z_floor - 6), k.white, 0.1))
        k.mark("Mount_LiftGate", (0, y0 + length + 8, z_floor))
        k.mark("Mount_LiftGate_Ground", (0, y0 + length + 8 + pd / 2, 0))


def knuckle_boom(k, y, z, folded_len=80, tag="Boom"):
    """ASME B30.22 rear-mount articulating crane, folded for travel (column, inner + outer boom, fork/grapple)."""
    k.add(lz(f"{tag}_Column", cyl_prof(8, 48), k.yellow, (0, y, z), segs=40))
    k.add(lz(f"{tag}_Turret_Base", cyl_prof(14, 8), k.yellow, (0, y, z - 4), segs=40))
    k.add(bx(f"{tag}_Inner", (10, folded_len, 12), (0, y - folded_len / 2 + 8, z + 54), k.yellow, 1.2))
    k.add(bx(f"{tag}_Outer", (8, folded_len - 10, 9), (0, y - folded_len / 2 + 4, z + 66), k.yellow, 1.0))
    k.add(ly(f"{tag}_Cylinder_Lift", cyl_prof(3, 50), k.chrome, (0, y - 4, z + 40), segs=24))
    k.add(bx(f"{tag}_Fork_Carriage", (30, 4, 20), (0, y - folded_len + 8, z + 50), k.steel, 0.8))
    k.add(merge(f"{tag}_Forks", [bx(f"F{i}", (3, 36, 2), (sx * 10, y - folded_len + 26, z + 40), k.steel, 0.4) for i, sx in enumerate((-1, 1))]))
    k.add(bx(f"{tag}_Control_Station", (8, 6, 12), (18, y + 8, z + 18), k.black, 0.8))
    k.mark(f"Mount_{tag}_Hook", (0, y - folded_len + 8, z + 50))


def outriggers(k, y, z, W, n_pairs=1, tag="Rear"):
    for i in range(n_pairs):
        for sx in (-1, 1):
            sd = "L" if sx < 0 else "R"
            k.add(bx(f"Outrigger_{tag}{i}_{sd}_Beam", (W / 2 - 4, 8, 8), (sx * (W / 4), y + i * 20, z), k.yellow, 0.8))
            k.add(lz(f"Outrigger_{tag}{i}_{sd}_Jack", cyl_prof(3.5, z - 10), k.yellow, (sx * (W / 2 - 3), y + i * 20, 10), segs=24))
            k.add(lz(f"Outrigger_{tag}{i}_{sd}_Pad", cyl_prof(9, 2.5, 0.6), k.black, (sx * (W / 2 - 3), y + i * 20, 7), segs=32))
            k.mark(f"Mount_Outrigger_{tag}{i}_{sd}", (sx * (W / 2 + 30), y + i * 20, 0))


def bucket_boom(k, y_turret, z, length_in, s):
    """ANSI A92.2 Category C: steel lower boom, insulated fiberglass upper boom with its dielectric band, one-man
    bucket with liner, jib winch; stowed over the cab on a boom rest."""
    k.add(lz("Boom_Turret", cyl_prof(16, 14), k.white, (0, y_turret, z), segs=48))
    k.add(bx("Boom_Pedestal", (24, 24, 18), (0, y_turret, z + 20), k.white, 1.5))
    lb = length_in * 0.48
    k.add(bx("Boom_Lower_Steel", (12, lb, 14), (0, y_turret - lb / 2 + 6, z + 36), k.white, 1.4))
    k.add(ly("Boom_Lower_Cylinder", cyl_prof(3.2, lb * 0.6), k.chrome, (0, y_turret - lb * 0.55, z + 26), segs=24))
    k.add(lx("Boom_Elbow", cyl_prof(8, 14), k.white, (-7, y_turret - lb + 6, z + 42), segs=32))
    ub = length_in * 0.5
    k.add(bx("Boom_Upper_Insulated_Fiberglass", (10, ub, 11), (0, y_turret - lb + 6 + ub / 2, z + 52), k.fiber, 1.2))
    k.add(bx("Boom_Upper_Dielectric_Band", (10.6, 18, 11.6), (0, y_turret - lb + 30, z + 52), k.orange, 1.2))
    by = y_turret - lb + 6 + ub - 8
    k.add(bx("Bucket_Fiberglass", (24, 30, 42), (0, y_turret + 26, z + 40), k.yellow, 3.0))
    k.add(bx("Bucket_Liner", (21, 27, 2), (0, y_turret + 26, z + 60), k.black, 0.6))
    k.add(bx("Bucket_Controls", (6, 4, 8), (8, y_turret + 12, z + 58), k.black, 0.6))
    k.add(lx("Jib_Winch", cyl_prof(3, 10), k.steel, (-5, by, z + 60), segs=24))
    k.mark("Mount_Bucket", (0, y_turret + 26, z + 22))
    k.mark("Mount_Boom_Tip", (0, by, z + 52))


def derrick(k, y_turret, z, length_in, roof_in=None):
    """ANSI A10.31 digger derrick: turret, 3-section telescoping boom stowed forward OVER the cab (its underside clears
    the roof by 3 in, never through the cab), auger on its hanger, pole guide."""
    zb = z + 46 if roof_in is None else max(z + 46, roof_in + 3 + 7)   # boom centre line (section 1 is 14 in deep)
    k.add(lz("Derrick_Turret", cyl_prof(20, 16), k.white, (0, y_turret, z), segs=48))
    ph = zb - 7 - (z + 16)
    k.add(bx("Derrick_Pedestal", (28, 28, ph), (0, y_turret, z + 16 + ph / 2), k.white, 1.5))
    secs = [(16, 14, length_in * 0.95), (12, 11, length_in * 0.8), (9, 8, length_in * 0.65)]
    for i, (w, h, l) in enumerate(secs):
        k.add(bx(f"Derrick_Boom_Section_{i + 1}", (w, l, h), (0, y_turret - l / 2 + 10, zb + i * 0.5), k.white if i < 2 else k.fiber, 1.2))
    k.add(lx("Derrick_Sheave", [(0, 0), (6, 0), (6, 3), (0, 3)], k.steel, (-1.5, y_turret - secs[2][2] + 10, zb), segs=32))
    k.add(lz("Derrick_Lift_Cylinder", cyl_prof(4, ph), k.chrome, (0, y_turret - 18, z + 16), segs=24))   # turret -> boom heel, behind the cab
    k.extra["derrick_boom_z_in"] = round(zb, 1)
    ay = y_turret - length_in * 0.35                                  # auger hanging on its stow bracket, flighting helix
    ax, az = 30, z + 6
    k.add(lz("Auger_Kelly_Bar", cyl_prof(2.4, 40), k.steel, (ax, ay, az + 20), segs=24))
    hel = [(ax + 11 * math.cos(t * 0.5), ay + 11 * math.sin(t * 0.5), az - 18 + t * 1.6) for t in [i * 0.5 for i in range(int(36 / 0.8))]]
    k.add(tube("Auger_Flighting_24in", hel, 1.0, k.steel))
    k.add(lz("Auger_Core", cyl_prof(3, 40), k.steel, (ax, ay, az - 18), segs=24))
    k.add(lz("Auger_Pilot_Bit", [(0, 0), (3, 4), (3, 6), (0, 6)], k.steel, (ax, ay, az - 24), segs=24))
    k.add(lz("Derrick_Winch_Drum", cyl_prof(7, 14), k.steel, (-16, y_turret + 6, z + 30), segs=32))
    for sx in (-1, 1):
        k.add(tube(f"Pole_Guide_Claw_{'L' if sx < 0 else 'R'}", [(sx * 4, y_turret - length_in * 0.7, z + 40), (sx * 14, y_turret - length_in * 0.7, z + 34), (sx * 12, y_turret - length_in * 0.7, z + 24)], 1.4, k.yellow))
    k.mark("Mount_Auger", (ax, ay, az - 24))
    k.mark("Mount_Boom_Tip", (0, y_turret - secs[2][2] + 10, z + 46))


# --------------------------------------------------------------------------- vehicles
def underbody_storage(k, s, under, z_rail_bottom, W_half, skip=()):
    """Every underbody toolbox in the vehicle's storage list, hung from the frame rail in the next free frame space."""
    recs = []
    for c in s["storage"]:
        if not c.get("underbody") or c["side"] in skip:
            continue
        y0 = under.take(c["side"], c["w_in"] + 1.5, f"toolbox {c['id']}")
        sx = -1 if c["side"] == "L" else 1
        recs += TB.toolbox(k, c, sx * (W_half - 2), y0, z_rail_bottom, sx)
    return recs


def rear_guard_truck(k, y, Wb, zf):
    """393.86-style rear guard on the frame: bar + two uprights bolted to the rail ends."""
    zg = LIM["rear_guard_max_h_in"]
    k.add(bx("Rear_Impact_Guard", (Wb - 10, 4, 5), (0, y, zg - 3), k.steel, 0.6))
    for sx in (-1, 1):
        h = (zf - 8) - (zg - 3)
        k.add(bx(f"Rear_Impact_Guard_Upright_{'L' if sx < 0 else 'R'}", (4, 4, h), (sx * 17, y, zg - 3 + h / 2), k.steel, 0.5))
    TB.reflective_tape(k, "Conspicuity_Tape_RearGuard", [((11.5, 0.3, 2), (-Wb / 2 + 11 + i * 12, y + 2.2, zg - 3), i % 2 == 0) for i in range(int((Wb - 16) / 12))])


def straight_truck(aid, k, s):
    y_cab1, zf, W, g, info, under = cab(k, s, aid)
    L = s["length_ft"] * 12
    Wb = s["width_in"]
    axles = s["axles"]
    fam = s["tread"]
    R = 0
    for i, a in enumerate(axles):
        R = max(R, axle(k, pos_tag("straight", i), a, a["x_ft"] * 12, Wb, fam))
    frame_rails(k, 8, L - 6, zf)
    body = s["body"]
    y0 = y_cab1 + 4
    blen = L - y0 - 4
    storage, access = [], {}
    z_rail_bottom = zf - 10.5
    if body == "service":
        storage, access = service_body(k, s, y0, blen, zf, Wb, s["trade"])
        y_face, z_rear = y0 + blen, zf + 20
    elif body == "dump":
        dump_body(k, y0, blen - 6, zf, Wb)
        storage = underbody_storage(k, s, under, z_rail_bottom, Wb / 2)
        y_face, z_rear = y0 + blen - 6 + 3, zf + 30
        access["body_ladder"] = TB.body_step(k, "Step_Dump_Body_Ladder", -(Wb / 2 - 6), y0 + 2, zf + 8, zf + 56, ACC, "grate", w=10, d=6,
                                             grab=(-(Wb / 2 - 1), y0 - 1, zf + 30, zf + 60))
    elif body == "box":
        z_floor = s["floor_h_in"]
        box_body(k, y0, blen, z_floor, Wb, s["height_ft"] * 12, s.get("lift_gate"))
        storage = underbody_storage(k, s, under, z_rail_bottom, Wb / 2)
        access["rear"] = TB.body_step(k, "Step_Rear_Pullout", -(Wb / 2 - 9), y0 + blen - 6, z_floor - 4, z_floor, ACC, "diamond", w=12, d=8,
                                      grab=(-(Wb / 2 + 1.2), y0 + blen - 1, z_floor + 6, z_floor + 40))
        y_face, z_rear = y0 + blen, z_floor + 40
        body_tape(k, y0 + 6, y0 + blen - 6, z_floor + 3, Wb, y0 + blen + 1.6)
    elif body == "flatbed":
        z = zf + 6
        dl = s["deck_ft"] * 12
        y0 = L - dl - 2
        headache_rack(k, y0 - 2, z, Wb)
        flat_deck(k, y0, dl, z, Wb)
        tail_lamps(k, L - 2 + 0.25, Wb / 2, z - 2, mat=k.steel)
        storage = underbody_storage(k, s, under, z_rail_bottom, Wb / 2)
        access["rear"] = TB.body_step(k, "Step_Deck_Rear", Wb / 2 - 14, L - 4, z - 4, z, ACC, "grate", w=14, d=7,
                                      grab=(Wb / 2 - 3, L - 1, z + 2, z + 30))
        TB.reflective_tape(k, "Conspicuity_Tape_Deck", [seg for sx in (-1, 1) for seg in TB.tape_band(y0 + 6, L - 8, z - 3, sx * (Wb / 2 + 0.2))])
        y_face, z_rear = L - 2, z - 2
        if "boom" in s:                                              # drywall: rear-mount knuckle boom + board stacks
            knuckle_boom(k, L - 22, z, 100)
            outriggers(k, L - 30, z - 10, Wb)
            stacks = []
            for i in range(3):
                for j in range(2):
                    stacks.append(bx(f"Ds{i}{j}", (48, 96, 22), (-25 + j * 50, y0 + 54 + i * 100, z + 11), k.gyp, 0.5))
            k.add(merge("Drywall_Bundles_4x8", stacks))
            k.add(merge("Drywall_Straps", [bx(f"Dst{i}", (Wb + 2, 2, 0.5), (0, y0 + 54 + (i // 2) * 100 + (i % 2) * 30 - 15, z + 22.4), k.orange, 0.2) for i in range(6)]))
        else:
            winches(k, y0, dl, z, Wb, 6)
            k.add(merge("Cargo_Straps", [bx(f"St{i}", (Wb + 2, 2, 0.4), (0, y0 + 30 + i * (dl - 60) / 3, z + 0.4), k.orange, 0.15) for i in range(4)]))
    elif body in ("bucket", "derrick"):
        ub = T["bodies"]["utility"]
        y0b = y_cab1 + ub["start_after_cab_in"][body]
        y_max = L - ub["end_before_rear_in"][body]
        z0 = zf - ub["bottom_below_frame_in"]
        storage, ztop, y_end = comp_body(k, s, y0b, y_max, z0, Wb, "utility", "UtilityBody")
        k.add(bx("UtilityBody_Turret_Deck", (Wb - 8, L - 4 - y_max, 3), (0, (y_max + L - 4) / 2, zf + 1.5), k.steel, 0.5))
        tail_lamps(k, L - 0.25 + 0.25, Wb / 2, zf - 6, mat=k.steel)
        k.add(bx("UtilityBody_RearBumper", (Wb - 6, 8, 6), (0, L - 4, zf - 6), k.steel, 0.8))
        access["rear"] = TB.body_step(k, "Step_Rear_Bumper", -(Wb / 2 - 14), L - 1, zf - 9, zf + 2, ACC, "grate", w=16, d=7,
                                      grab=(-(Wb / 2 - 3), L - 4, zf + 4, zf + 34))
        body_tape(k, y0b + 4, y_max - 4, z0 + 4, Wb, L - 0.5)
        y_face, z_rear = L, zf - 6
        if body == "bucket":
            bucket_boom(k, L - 36, zf + 4, s["boom"]["working_h_ft"] * 12 * 0.36, s)
            outriggers(k, L - 24, zf - 6, Wb)
            k.add(bx("Boom_Rest_Cab", (16, 8, 20), (0, y_cab1 + 2, zf + 54), k.white, 1.0))
        else:
            derrick(k, y_cab1 + 30, zf + 4, (L - y_cab1) * 0.9, roof_in=g.roof)
            zb = max(zf + 50, g.roof + 10)
            k.add(bx("Boom_Rest_Cab", (16, 8, zb - 7 - zf), (0, y_cab1 + 2, zf + (zb - 7 - zf) / 2), k.white, 1.0))   # boom rest behind the cab
            outriggers(k, y_cab1 + 14, zf - 6, Wb, 1, "Front")
            outriggers(k, L - 22, zf - 6, Wb, 1, "Rear")
    TB.lamp_package(k, g, s, y_face, z_rear)
    if body in ("service", "bucket", "derrick", "box"):                # markers on the body side; flatbed / dump on the rub rail / body
        y_mk0 = (y_cab1 + T["bodies"]["utility"]["start_after_cab_in"][body] + 4) if body in ("bucket", "derrick") else y0 + 10
        y_mk1 = (y_end - 2) if body in ("bucket", "derrick") else y_face
        TB.side_markers(k, y_mk0, y_mk1, (zf + 6) if body != "box" else s["floor_h_in"] + 6, Wb / 2 + (0.9 if body != "box" else 0.0), s["length_ft"], k.white)
    elif body == "flatbed":
        TB.side_markers(k, y0 + 10, L - 2, zf + 3, Wb / 2, s["length_ft"], k.steel)
    else:
        TB.side_markers(k, y0 + 10, y_face - 3, zf + 20, Wb / 2 - 2, s["length_ft"], k.paint)
    mud_flaps(k, axles[-1]["x_ft"] * 12 + R + 6, Wb / 2, R)
    rear_guard_truck(k, L - 6, Wb, zf)
    info.update({"kind": "straight_truck", "body": body, "storage": storage, "access": access,
                 "tires": {"front": axles[0]["tire"], "rear": axles[-1]["tire"], "tread": fam, "positions": [pos_tag("straight", i) for i in range(len(axles))]}})
    return info


def tractor(aid, k, s):
    y_end, zf, W, g, info, under = cab(k, s, aid)
    L = s["length_ft"] * 12
    fam = s["tread"]
    R = 0
    for i, a in enumerate(s["axles"]):
        R = max(R, axle(k, pos_tag("tractor", i), a, a["x_ft"] * 12, s["width_in"], fam))
    L = max(L, s["axles"][-1]["x_ft"] * 12 + R + 9)                 # frame end (lamp bar) behind the rear tires + mud flaps
    frame_rails(k, 8, L - 2, zf)
    storage = underbody_storage(k, s, under, zf - 10.5, s["width_in"] / 2)
    if s["cab"] == "sleeper":                                        # sleeper side storage doors (luggage boxes)
        for sd, sx in (("L", -1), ("R", 1)):
            recs, _ = TB.compartments(k, [c for c in s["storage"] if c["side"] == sd and not c.get("underbody")], sd, g.y_cab1 + 34, zf + 4,
                                      sx * (W / 2), sx, k.paint, "Sleeper_Storage")
            storage += recs
    fy, fz = s["fifth_wheel_ft"] * 12, s["fifth_wheel_h_in"]
    k.add(bx("FifthWheel_Mount_Plate", (34, 30, 3), (0, fy, fz - 4.5), k.frame, 0.5))
    k.add(lz("FifthWheel_Top_Plate", [(0, 0), (17.5, 0), (18, 1.2), (17.5, 2.4), (0, 2.4)], k.frame, (0, fy, fz - 2.4), segs=48))
    k.add(bx("FifthWheel_Throat", (4.5, 16, 2.6), (0, fy + 10, fz - 1.1), k.black, 0.4))
    k.add(tube("FifthWheel_Release_Handle", [(18, fy, fz - 2), (26, fy - 2, fz - 4)], 0.5, k.yellow))
    k.add(TB.tread("Deck_Plate_Grip", 36, 30, (0, y_end + 18, zf + 1), "grate", k))
    deck_step = TB.body_step(k, "Step_Catwalk", -(W / 2 - 12), y_end + 6, zf - 10, zf + 1, ACC, "grate", w=12, d=7,
                             grab=(-(W / 2 - 1), y_end + 2, zf + 4, zf + 40))
    coil_y = y_end + 8
    for nm, col, off in (("Service", k.T.cap, -3), ("Emergency", k.red, 3)):   # coiled air lines (blue/red) + 7-way (green)
        pts = [(off + 4 * math.cos(t), coil_y + 6 * math.sin(t) * 0.3 + t * 0.6, zf + 30 + 8 * math.sin(t)) for t in [i * 0.4 for i in range(60)]]
        k.add(tube(f"Air_Line_{nm}_Coil", pts, 0.45, col))
    pts = [(-8 + 4 * math.cos(t), coil_y + t * 0.6, zf + 30 + 8 * math.sin(t)) for t in [i * 0.4 for i in range(60)]]
    k.add(tube("Electrical_7Way_Coil", pts, 0.5, k.decal))
    k.add(bx("Pogo_Stick", (2, 2, 30), (0, y_end + 4, zf + 16), k.steel, 0.4))
    k.add(merge("Gladhand_Couplers", [lz(f"Gh{i}", cyl_prof(1.4, 1.2), col, (sx * 3, y_end + 6, zf + 46), segs=24) for i, (sx, col) in enumerate(((-1, k.T.cap), (1, k.red)))]))
    mud_flaps(k, s["axles"][-1]["x_ft"] * 12 + R + 6, s["width_in"] / 2, R, tape=True)
    k.add(merge("Rear_Frame_EndCap", [bx("Re", (38, 3, 8), (0, L - 2, zf - 5), k.frame, 0.4)]))
    k.add(bx("Rear_Lamp_Bar", (s["width_in"] - 30, 3, 6), (0, L - 1.5, zf - 5), k.frame, 0.5))   # bolted across the rail ends
    tail_lamps(k, L, s["width_in"] / 2 - 15, zf - 5, mat=k.frame)
    TB.tractor_tape(k, g, y_end)
    TB.lamp_package(k, g, s, L, zf - 5)
    TB.side_markers(k, g.y_cab0 + 10, y_end, zf + 8, W / 2, s["length_ft"], k.paint)
    k.mark("Mount_FifthWheel", (0, fy, fz))
    k.mark("Port_Gladhand_Service", (-3, y_end + 6, zf + 46))
    k.mark("Port_Gladhand_Emergency", (3, y_end + 6, zf + 46))
    k.mark("Port_7Way", (-8, y_end + 6, zf + 44))
    info.update({"kind": "tractor", "fifth_wheel_in": [fy, fz], "storage": storage, "access": {"catwalk": deck_step},
                 "tires": {"front": s["axles"][0]["tire"], "rear": s["axles"][-1]["tire"], "tread": fam,
                           "positions": [pos_tag("tractor", i) for i in range(len(s["axles"]))]}})
    return info


def landing_gear(k, y, z_deck, W):
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        k.add(bx(f"LandingGear_Leg_{sd}", (5, 5, z_deck - 6.5), (sx * 18, y, 2.5 + (z_deck - 6.5) / 2), k.frame, 0.6))   # gear down: leg sits on its shoe
        k.add(bx(f"LandingGear_SandShoe_{sd}", (10, 10, 2.5), (sx * 18, y, 1.25), k.frame, 0.6))
    k.add(tube("LandingGear_CrossShaft", [(-18, y, z_deck - 18), (18, y, z_deck - 18)], 0.8, k.steel))
    k.add(tube("LandingGear_Crank", [(-18, y, z_deck - 18), (-(W / 2 + 2), y, z_deck - 18), (-(W / 2 + 2), y + 2, z_deck - 28)], 0.6, k.steel))
    k.add(merge("LandingGear_Braces", [tube(f"Lb{sx}", [(sx * 18, y, 14), (sx * 18, y + 30, z_deck - 6)], 1.0, k.frame) for sx in (-1, 1)]))


def kingpin(k, z_deck):
    k.add(lz("Kingpin_2in_SAE", [(0, -3.4), (1.0, -3.4), (1.4, -2.9), (1.0, -2.2), (1.0, -0.8), (1.45, 0), (0, 0)], k.steel, (0, 0, z_deck - 3.5), segs=32))
    k.add(bx("Kingpin_Upper_Coupler_Plate", (60, 48, 2), (0, 12, z_deck - 4.5), k.frame, 0.4))
    k.mark("Mount_Kingpin", (0, 0, z_deck - 6.9))


def trailer_bogie(k, s, z_deck, W):
    R = 0
    for i, a in enumerate(s["axles"]):
        R = max(R, axle(k, pos_tag("semitrailer", i), a, (a["x_ft"] - s["kingpin_ft"]) * 12, W, s["tread"]))
    ys = [(a["x_ft"] - s["kingpin_ft"]) * 12 for a in s["axles"]]
    for sx in (-1, 1):
        k.add(bx(f"Slider_Box_Rail_{'L' if sx < 0 else 'R'}", (4, ys[-1] - ys[0] + 60, 6), (sx * 18, (ys[0] + ys[-1]) / 2, z_deck - 9), k.frame, 0.4))
    k.add(tube("Slider_Pin_Handle", [(-(W / 2 - 6), ys[0] - 20, z_deck - 10), (-(W / 2 + 1), ys[0] - 20, z_deck - 14)], 0.6, k.yellow))
    return R, ys


def conspicuity(k, y0, y1, z, W, rear_y, rear_top):
    """49 CFR 393.11: alternating red/white retroreflective tape along >= 50% of each side, full width at the rear, and
    the upper rear corners."""
    seg = 18
    side, n = [], int((y1 - y0) / (2 * seg))
    for i in range(n):
        for sx in (-1, 1):
            side.append(bx(f"Ts{i}{sx}", (0.3, seg - 0.5, 2), (sx * (W / 2 + 0.2), y0 + i * 2 * seg + seg / 2, z), k.tape_r if i % 2 else k.tape_w, 0.1))
    for i in range(int(W / 12)):
        side.append(bx(f"Tr{i}", (11.5, 0.3, 2), (-W / 2 + 6 + i * 12, rear_y + 0.2, z), k.tape_r if i % 2 else k.tape_w, 0.1))
    for sx in (-1, 1):
        side.append(bx(f"Tc{sx}", (12, 0.3, 2), (sx * (W / 2 - 6), rear_y + 0.2, rear_top - 2), k.tape_w, 0.1))
        side.append(bx(f"Tcv{sx}", (2, 0.3, 12), (sx * (W / 2 - 1), rear_y + 0.2, rear_top - 8), k.tape_w, 0.1))
    k.add(merge("Conspicuity_Tape_DOT_C2", side))


def rear_guard(k, y, W):
    zg = LIM["rear_guard_max_h_in"]
    k.add(bx("Rear_Impact_Guard_393_86", (W - 8, 4, 5), (0, y, zg - 2.5), k.steel, 0.6))
    for sx in (-1, 1):
        k.add(bx(f"Rear_Impact_Guard_Upright_{'L' if sx < 0 else 'R'}", (4, 4, 22), (sx * 30, y, zg + 9), k.steel, 0.5))


def semitrailer(aid, k, s):
    W = s["width_in"]
    L = s["length_ft"] * 12
    kp = s["kingpin_ft"] * 12
    y_front, y_rear = -kp, L - kp
    body = s["body"]
    zf = s["floor_h_in"]
    if body == "lowboy":
        z_goose, z_deck = 52, zf
        dstart = s["deck_start_ft"] * 12 - kp
        dend = dstart + s["deck_ft"] * 12
        k.add(bx("Gooseneck_Removable", (W - 6, dstart - y_front, 10), (0, (y_front + dstart) / 2, z_goose - 5), k.paint, 0.8))
        k.add(bx("Gooseneck_Drop_Wall", (W - 6, 12, z_goose - z_deck), (0, dstart - 6, (z_goose + z_deck) / 2 - 2), k.paint, 0.8))
        k.add(lx("Gooseneck_Hinge_Pins", cyl_prof(2.0, W - 20), k.chrome, (-(W - 20) / 2, dstart - 10, z_deck + 6)))
        for sx in (-1, 1):
            k.add(bx(f"Lowboy_Main_Beam_{'L' if sx < 0 else 'R'}", (6, dend - dstart, 14), (sx * 18, (dstart + dend) / 2, z_deck - 7), k.paint, 0.6))
        flat_deck(k, dstart, dend - dstart, z_deck, W, "Lowboy_Deck", wood=True, pockets=True)
        k.add(bx("Lowboy_Rear_Deck", (W - 6, y_rear - dend, 12), (0, (dend + y_rear) / 2, 44), k.paint, 0.8))
        k.add(bx("Lowboy_Rear_Ramp_Step", (W - 6, 14, 44 - z_deck), (0, dend + 7, (44 + z_deck) / 2 - 4), k.paint, 0.8))
        k.add(merge("Lowboy_DRings", [lx(f"Dr{i}{sx}", [(1.6, -0.6), (2.2, 0), (1.6, 0.6), (1.0, 0)], k.steel, (sx * (W / 2 - 3), dstart + 12 + i * (dend - dstart - 24) / 5, z_deck + 0.8), segs=24)
                                      for i in range(6) for sx in (-1, 1)]))
        k.add(bx("Oversize_Banner_Stow", (60, 2, 12), (0, y_rear + 1, 34), k.yellow, 0.4))
        kingpin(k, z_goose)
        z_frame_rear = 44
        R, ys = trailer_bogie(k, s, z_frame_rear, W)
        landing_gear(k, 30 - 0, z_goose, W)
        tail_lamps(k, y_rear + 0.25, W / 2, 41, mat=k.paint)
        rear_guard(k, y_rear - 4, W)
        conspicuity(k, dstart + 10, dend - 10, z_deck - 6, W, y_rear, 50)
        mud_flaps(k, ys[-1] + R + 6, W / 2, R)
    else:
        top = s["height_ft"] * 12 if body == "van" else zf
        for sx in (-1, 1):
            k.add(bx(f"Main_Beam_{'L' if sx < 0 else 'R'}", (5, L - 40, 14 if body == "van" else 18), (sx * 18, (y_front + y_rear) / 2 + 20, zf - 9), k.frame, 0.5))
        kingpin(k, zf)
        R, ys = trailer_bogie(k, s, zf, W)
        landing_gear(k, 30, zf, W)
        if body == "van":
            h = top - zf
            k.add(rb("Van_Body_Aluminium", (W, L, h), (0, (y_front + y_rear) / 2, zf + h / 2), k.white, 0.03))
            k.add(merge("Van_Side_Posts", [bx(f"Vp{i}{sx}", (0.6, 2.5, h - 8), (sx * (W / 2 + 0.25), y_front + 12 + i * 24, zf + h / 2), k.alu, 0.2)
                                           for i in range(int(L / 24) - 1) for sx in (-1, 1)]))
            k.add(bx("Van_Top_Rail_L", (2.5, L, 4), (-(W / 2 - 0.5), (y_front + y_rear) / 2, top - 2), k.alu, 0.4))
            k.add(bx("Van_Top_Rail_R", (2.5, L, 4), (W / 2 - 0.5, (y_front + y_rear) / 2, top - 2), k.alu, 0.4))
            k.add(bx("Van_Bottom_Rail_L", (2.5, L, 7), (-(W / 2 - 0.5), (y_front + y_rear) / 2, zf + 2), k.alu, 0.4))
            k.add(bx("Van_Bottom_Rail_R", (2.5, L, 7), (W / 2 - 0.5, (y_front + y_rear) / 2, zf + 2), k.alu, 0.4))
            for sx in (-1, 1):                                       # swing doors: 4 hinges, 2 lock rods, cam keepers
                sd = "L" if sx < 0 else "R"
                k.add(bx(f"Van_Swing_Door_{sd}", (W / 2 - 4, 1.5, h - 10), (sx * (W / 4 - 1), y_rear + 0.8, zf + h / 2), k.white, 0.4))
                k.add(merge(f"Van_Door_Hinges_{sd}", [bx(f"Hg{i}", (4, 2, 3), (sx * (W / 2 - 3), y_rear + 1.8, zf + 10 + i * (h - 20) / 3), k.steel, 0.3) for i in range(4)]))
                for j, f in enumerate((0.3, 0.75)):
                    x = sx * (W / 2 - 4) * f
                    k.add(lz(f"Van_Lock_Rod_{sd}{j + 1}", cyl_prof(0.65, h - 6, 0.1), k.steel, (x, y_rear + 2.2, zf + 3), segs=16))
                    k.add(bx(f"Van_Lock_Handle_{sd}{j + 1}", (1.2, 1.5, 12), (x + sx * 2.5, y_rear + 3, zf + h * 0.45), k.steel, 0.3))
            k.add(bx("Van_Header", (W, 3, 8), (0, y_rear, top - 4), k.alu, 0.5))
            k.add(bx("Van_Rear_Sill", (W, 3, 6), (0, y_rear, zf - 3), k.alu, 0.5))
            k.add(merge("Dock_Bumper_Pads", [bx(f"Db{sx}", (8, 3, 6), (sx * 30, y_rear + 1, zf - 8), k.black, 0.6) for sx in (-1, 1)]))
            k.add(bx("Front_Wall_Nose_Box", (20, 6, 14), (0, y_front - 3, zf + 60), k.black, 1.0))
            clearance_lamps(k, y_rear + 1.75, W / 2 - 4, top - 4, "Y", k.alu)
            clearance_lamps(k, y_front - 0.25, W / 2 - 4, top - 4, "-Y", k.white)
            for i in range(s.get("logistics_posts", 0) // 2):
                k.mark(f"Mount_ETrack_{i + 1}", ((-1) ** i * (W / 2 - 1.5), y_front + 30 + i * (L - 60) / max(1, s["logistics_posts"] // 2 - 1), zf + 50))
            k.mark("Mount_Cargo", (0, (y_front + y_rear) / 2, zf))
            k.mark("Mount_DockFace", (0, y_rear + 2, zf))
        else:                                                        # flatbed: oak deck, winches, stake pockets
            flat_deck(k, y_front, L, zf, W, "Flatbed_Deck")
            winches(k, y_front, L, zf, W, s.get("winches", 12) // 2)
            k.add(bx("Flatbed_Front_Bulkhead_Rack", (W - 8, 4, 36), (0, y_front + 4, zf + 18), k.alu, 1.0))
            k.add(merge("Flatbed_Front_Bulkhead_Louvers", [bx(f"Fl{i}", (W - 14, 1, 2.5), (0, y_front + 1.5, zf + 6 + i * 5), k.steel, 0.3) for i in range(6)]))
        tail_lamps(k, y_rear + (1.75 if body == "van" else 0.25), W / 2, zf - 3, mat=k.alu if body == "van" else k.steel)
        rear_guard(k, y_rear - 6, W)
        conspicuity(k, y_front + 20, y_rear - 20, zf + (6 if body == "van" else -4), W, y_rear + (2.5 if body == "van" else 0), top)
        mud_flaps(k, ys[-1] + R + 6, W / 2, R)
        for sx in (-1, 1):
            k.add(lz(f"Gladhand_Trailer_{'L' if sx < 0 else 'R'}", cyl_prof(1.4, 1.2), k.T.cap if sx < 0 else k.red, (sx * 4, y_front - 0.5, zf + 30), segs=24))
        k.add(lz("Receptacle_7Way_J560", cyl_prof(1.6, 2.0), k.black, (-10, y_front - 1, zf + 34), segs=24))
    k.mark("Port_Gladhand_Service", (-4, y_front - 1, (zf if body != "lowboy" else 52) + 30))
    k.mark("Port_Gladhand_Emergency", (4, y_front - 1, (zf if body != "lowboy" else 52) + 30))
    k.mark("Port_7Way", (-10, y_front - 1, (zf if body != "lowboy" else 52) + 34))
    storage = []
    z_beam = (zf if body != "lowboy" else 44) - 16
    for c in s["storage"]:                                           # underbody toolbox ahead of the bogie
        sx = -1 if c["side"] == "L" else 1
        yt = ys[0] - R - 12 - c["w_in"] - 1.5
        storage += TB.toolbox(k, c, sx * (W / 2 - 2), yt, z_beam, sx, rail_x=18.0)
    if body == "lowboy":
        TB.side_markers(k, dstart, dend, z_deck - 3, W / 2, s["length_ft"], k.steel)
    else:
        TB.side_markers(k, y_front + 12, y_rear, (zf + 2.5) if body == "van" else zf - 3, W / 2, s["length_ft"], k.alu if body == "van" else k.steel)
    return {"kind": "semitrailer", "body": body, "kingpin_in": kp, "storage": storage, "fuel": [],
            "tires": {"rear": s["axles"][0]["tire"], "tread": s["tread"], "positions": [pos_tag("semitrailer", i) for i in range(len(s["axles"]))]}}


def track_loop(k, tag, x, y0, y1, r, w, mat):
    """Rubber track: two idlers + a loop of pads (paver)."""
    k.add(lx(f"Track_{tag}_Idler_Front", cyl_prof(r - 2, w - 2), k.steel, (x - (w - 2) / 2, y0, r)))
    k.add(lx(f"Track_{tag}_Drive_Sprocket", cyl_prof(r - 2, w - 2), k.steel, (x - (w - 2) / 2, y1, r)))
    pads, n = [], int(2 * (y1 - y0) / 6 + 2 * math.pi * r / 6)
    perim = 2 * (y1 - y0) + 2 * math.pi * r
    for i in range(n):
        d = perim * i / n
        if d < y1 - y0:
            p, ang = (y0 + d, 0.6), 0
        elif d < y1 - y0 + math.pi * r:
            a = (d - (y1 - y0)) / r
            p, ang = (y1 + r * math.sin(a), r - r * math.cos(a) + 0.6), a
        elif d < 2 * (y1 - y0) + math.pi * r:
            p, ang = (y1 - (d - (y1 - y0) - math.pi * r), 2 * r + 0.6), math.pi
        else:
            a = (d - 2 * (y1 - y0) - math.pi * r) / r
            p, ang = (y0 - r * math.sin(a), r + r * math.cos(a) + 0.6), math.pi + a
        ob = bx(f"Tp{i}", (w, 5, 1.6), (x, p[0], p[1]), mat, 0.4)
        ob.rotation_euler = (-ang, 0, 0)
        pads.append(ob)
    k.add(merge(f"Track_{tag}_Pads_Rubber", pads))
    k.add(bx(f"Track_{tag}_Frame", (w - 6, y1 - y0, r * 1.2), (x, (y0 + y1) / 2, r), k.yellow, 1.0))
    for i in range(4):
        k.add(lx(f"Track_{tag}_Roller_{i + 1}", cyl_prof(4, w - 8), k.steel, (x - (w - 8) / 2, y0 + (y1 - y0) * (i + 1) / 5, 5), segs=32))


def paver(aid, k, s):
    """Tracked paver: hopper with folding wings at the front, slat conveyors, engine hood, operator deck with two
    consoles and a canopy, augers, screed (base width extendable to 20 ft) at the rear."""
    L, W = s["length_ft"] * 12, s["width_in"]
    tl = s["tracks"]["len_ft"] * 12
    tw = s["tracks"]["w_in"]
    for sx in (-1, 1):
        track_loop(k, "L" if sx < 0 else "R", sx * (W / 2 - 20 - tw / 2), 40, 40 + tl, 14, tw, k.black)
    k.add(rb("Paver_Chassis", (W - 40, L - 70, 28), (0, 34 + (L - 70) / 2, 34), k.yellow, 0.12))
    k.add(rb("Hopper_Floor", (W - 30, 66, 8), (0, 38, 44), k.yellow, 0.1))
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        w = bx(f"Hopper_Wing_{sd}", (4, 66, 30), (sx * (W / 2 - 4), 38, 60), k.yellow, 1.0)
        w.rotation_euler = (0, sx * math.radians(-25), 0)
        k.add(w)
        k.add(lz(f"Hopper_Wing_Cylinder_{sd}", cyl_prof(2, 20), k.chrome, (sx * (W / 2 - 22), 50, 42), segs=24))
    k.add(bx("Hopper_Front_Apron", (W - 34, 4, 14), (0, 6, 50), k.yellow, 0.8))
    k.add(lx("Push_Roller_L", cyl_prof(5, 12), k.steel, (-36, 2, 26)))
    k.add(lx("Push_Roller_R", cyl_prof(5, 12), k.steel, (24, 2, 26)))
    k.add(merge("Conveyor_Slats", [bx(f"Cs{i}", (18, 1.5, 1.2), (sx * 12, 10 + i * 4, 49), k.steel, 0.3) for i in range(16) for sx in (-1, 1)]))
    k.add(rb("Engine_Hood", (W - 52, 54, 34), (0, 136, 68), k.yellow, 0.18))
    k.add(lz("Exhaust_Stack", cyl_prof(2.5, 30), k.black, (W / 2 - 40, 132, 84), segs=24))
    k.add(bx("Operator_Deck", (W - 20, 44, 3), (0, 186, 62), k.steel, 0.5))
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        k.add(bx(f"Operator_Seat_{sd}", (20, 20, 20), (sx * 28, 190, 74), k.black, 3.0))
        k.add(bx(f"Operator_Console_{sd}", (16, 12, 18), (sx * 28, 176, 74), k.black, 1.5))
        k.add(tube(f"Canopy_Post_{sd}", [(sx * (W / 2 - 16), 168, 62), (sx * (W / 2 - 16), 168, 120)], 1.4, k.black))
        k.add(tube(f"Canopy_Post_Rear_{sd}", [(sx * (W / 2 - 16), 204, 62), (sx * (W / 2 - 16), 204, 120)], 1.4, k.black))
        k.add(tube(f"Handrail_{sd}", [(sx * (W / 2 - 8), 166, 64), (sx * (W / 2 - 8), 166, 96), (sx * (W / 2 - 8), 206, 96), (sx * (W / 2 - 8), 206, 64)], 1.0, k.yellow))
        k.mark(f"Mount_Operator_{sd}", (sx * 28, 190, 84))
    k.add(rb("Canopy_Roof", (W - 20, 50, 4), (0, 186, 122), k.black, 0.2))
    TB.lamp(k, "Lamp_Beacon_Amber", (0, 186, 126.5), "Z", 3.0, k.amber, k.black, 2.6)
    k.add(lx("Auger_Left", [(0, 0), (6, 0), (6, 50), (0, 50)], k.steel, (-55, 214, 10)))
    k.add(lx("Auger_Right", [(0, 0), (6, 0), (6, 50), (0, 50)], k.steel, (5, 214, 10)))
    hel = []
    for side in (-1, 1):
        hel += [tube(f"Af{side}{j}", [(side * 5 + side * t * 1.0, 214 + 7 * math.cos(t), 10 + 7 * math.sin(t)) for t in [j * 6.28 + i * 0.4 for i in range(16)]], 0.5, k.steel) for j in range(8)]
    k.add(merge("Auger_Flighting", hel))
    sw = s["screed_ft"][0] * 12
    k.add(rb("Screed_Main_Plate", (sw, 30, 16), (0, L - 15, 12), k.yellow, 0.1))
    k.add(bx("Screed_Mouldboard", (sw - 4, 4, 22), (0, L - 32, 16), k.yellow, 0.8))
    k.add(merge("Screed_Endgates", [bx(f"Eg{sx}", (2, 34, 24), (sx * (sw / 2 + 1), L - 17, 14), k.yellow, 0.6) for sx in (-1, 1)]))
    k.add(bx("Screed_Walkway", (sw, 14, 2), (0, L - 2, 26), k.steel, 0.4))
    for sx in (-1, 1):
        k.add(bx(f"Screed_Control_Box_{'L' if sx < 0 else 'R'}", (8, 6, 10), (sx * (sw / 2 - 10), L - 6, 32), k.black, 0.6))
        k.add(bx(f"Tow_Arm_{'L' if sx < 0 else 'R'}", (5, L - 120, 6), (sx * (W / 2 - 10), 120 + (L - 120) / 2 - 20, 22), k.yellow, 0.6))
    k.add(merge("Asphalt_Residue", [bx(f"Ar{i}", (W - 50 - i * 8, 30, 2), (0, 40 + i * 6, 49.5 + i * 0.3), k.asphalt, 0.8) for i in range(2)]))
    for i, (x, y) in enumerate(((-W / 2 + 26, 30), (W / 2 - 26, 30), (-W / 2 + 26, L - 40), (W / 2 - 26, L - 40))):
        k.mark(f"Mount_Tiedown_{i + 1}", (x, y, 18))
    k.mark("Mount_Hopper", (0, 38, 52))
    k.mark("Mount_Screed", (0, L - 15, 0))
    equip_extras(k, s, fill_at=(W / 2 - 44, 150, 102), deck=(W / 2 - 14, 186, 62), box_at=(W / 2 - 22, 92, 50),
                 work=[(sx * (W / 2 - 16), 205.6, 112) for sx in (-1, 1)], switches_at=(28, 182.0, 78))
    return {"kind": "paver", "screed_ft": s["screed_ft"], **k.extra}


def roller(aid, k, s):
    """Tandem vibratory roller: front + rear steel drums with scrapers + water spray bars, articulated frame, ROPS
    canopy with seat and console."""
    L, W = s["length_ft"] * 12, s["width_in"]
    dw = 66
    df, dr = s["drum_in"][1], s["drum_in"][1]
    yf, yr = 30, L - 30
    for tag, y in (("Front", yf), ("Rear", yr)):
        k.add(lx(f"Drum_{tag}_Steel", [(0, 0), (df / 2 - 0.5, 0), (df / 2, 0.6), (df / 2, dw - 0.6), (df / 2 - 0.5, dw), (0, dw)], k.steel, (-dw / 2, y, df / 2), segs=56))
        for sx in (-1, 1):
            k.add(bx(f"Drum_{tag}_Yoke_{'L' if sx < 0 else 'R'}", (4, 30, 30), (sx * (dw / 2 + 3), y, df / 2 + 4), k.yellow, 1.0))
        k.add(bx(f"Drum_{tag}_Scraper", (dw - 2, 2, 4), (0, y + (df / 2 + 1) * (1 if tag == "Front" else -1), df * 0.3), k.black, 0.4))
        k.add(tube(f"Water_Spray_Bar_{tag}", [(-dw / 2 + 2, y + (df / 2 + 4) * (-1 if tag == "Front" else 1), df * 0.8), (dw / 2 - 2, y + (df / 2 + 4) * (-1 if tag == "Front" else 1), df * 0.8)], 0.8, k.steel))
        k.add(rb(f"Frame_{tag}", (dw + 10, 34, 18), (0, y, df + 6), k.yellow, 0.12))
    k.add(lz("Articulation_Joint", cyl_prof(6, 16), k.steel, (0, L / 2, df - 2), segs=32))
    k.add(rb("Water_Tank_Engine_Hood", (W - 10, L - 90, 30), (0, L / 2 + 10, df + 26), k.yellow, 0.15))
    k.add(bx("Operator_Platform", (W - 16, 36, 3), (0, L / 2 - 20, df + 44), k.steel, 0.5))
    k.add(bx("Operator_Seat", (20, 20, 22), (0, L / 2 - 14, df + 56), k.black, 3.0))
    k.add(bx("Operator_Console", (24, 10, 20), (0, L / 2 - 32, df + 56), k.black, 1.5))
    k.add(lz("Steering_Wheel", [(6.5, -0.6), (7.8, -0.6), (7.8, 0.6), (6.5, 0.6)], k.black, (0, L / 2 - 30, df + 70), segs=32))
    top = s["height_ft"] * 12
    for sx in (-1, 1):
        for j, y in enumerate((L / 2 - 40, L / 2 + 6)):
            k.add(tube(f"ROPS_Post_{'L' if sx < 0 else 'R'}{j}", [(sx * (W / 2 - 6), y, df + 44), (sx * (W / 2 - 6), y, top - 6)], 2.0, k.yellow))
    k.add(rb("ROPS_Canopy_Roof", (W - 4, 56, 5), (0, L / 2 - 17, top - 3), k.yellow, 0.25))
    TB.lamp(k, "Lamp_Beacon_Amber", (0, L / 2 - 17, top + 0.5), "Z", 3.0, k.amber, k.yellow, 2.6)
    k.add(lz("Exhaust_Stack", cyl_prof(2, 18), k.black, (W / 2 - 14, L / 2 + 30, df + 40), segs=24))
    k.mark("Mount_Operator", (0, L / 2 - 14, df + 66))
    for i, (x, y) in enumerate(((-dw / 2, yf), (dw / 2, yf), (-dw / 2, yr), (dw / 2, yr))):
        k.mark(f"Mount_Tiedown_{i + 1}", (x * 1.2, y, df / 2 + 8))
    equip_extras(k, s, fill_at=(-(W / 2 - 16), L / 2 + 20, df + 41), deck=(-(W / 2 - 8), L / 2 - 20, df + 44), box_at=(-(W / 2 - 6), L / 2 + 30, df + 20),
                 work=[(sx * (W / 2 - 6), L / 2 + 8.2, top - 12) for sx in (-1, 1)], switches_at=(0, L / 2 - 27.0, df + 60))
    return {"kind": "roller", **k.extra}


def equip_extras(k, s, fill_at, deck, box_at, work, switches_at):
    """Paving equipment: diesel filler + cap on the engine hood, grate access ladder (399.207 spacing) to the operator
    deck with grab rails, side toolbox, rear work lamps."""
    fx, fy, fz = fill_at
    k.add(lz("Fuel_Filler_Neck", cyl_prof(1.9, 2.0, 0.3), k.alu, (fx, fy, fz), segs=24))
    k.add(lz("Fuel_Filler_Cap", [(0, 0), (2.3, 0), (2.4, 0.4), (2.4, 1.0), (2.0, 1.4), (0, 1.5)], k.black, (fx, fy, fz + 1.8), segs=24))
    k.mark("Port_Fuel_Body", (fx, fy, fz + 3.4))
    dx, dy, dz = deck
    sx = 1 if dx > 0 else -1
    acc = TB.body_step(k, "Step_Operator", dx + sx * 4, dy, dz, dz, ACC, "grate", w=14, d=7,
                       grab=(dx + sx * 11, dy - 2, dz * 0.4, dz + 34))
    k.add(tube("Step_Operator_Grab_Rail_2", [(dx + sx * 11, dy + 9, dz * 0.4), (dx + sx * 11.8, dy + 9, dz * 0.7), (dx + sx * 11, dy + 9, dz + 34)], 0.65, k.yellow))
    bxx, byy, bzz = box_at
    c = s["storage"][0]
    bs = 1 if bxx > 0 else -1
    recs, _ = TB.compartments(k, [c], c["side"], byy, bzz, bxx + bs * 2, bs, k.yellow, "Toolbox")
    for (wx, wy, wz) in work:                                         # work lamps bolted to the canopy / ROPS rear posts
        sd = 'L' if wx < 0 else 'R'
        TB.lamp(k, f"Lamp_Work_Rear_{sd}", (wx, wy, wz), "Y", (5, 3.6), k.lamp, k.black, 3.0)
        k.add(merge(f"Work_Lamp_Bracket_{sd}", [bx("Wb", (3.2, 4.2, 1.2), (wx, wy - 3.0, wz - 2.6), k.black, 0.3),     # U-bracket clamped to the post
                                                 bx("Wc", (3.2, 1.0, 4.0), (wx, wy - 3.6, wz - 0.6), k.black, 0.2)]))
    TB.dash_switches(k, switches_at, ["Switch_Headlamp", "Switch_Beacon", "Switch_Work"], "Y")   # on the operator console face
    k.extra = {"storage": recs, "access": {"operator": acc}, "fuel": [{"side": "body", "type": "diesel"}]}


def build(aid):
    from mathutils import Vector
    reset_scene()
    s = V[aid]
    k = Kit(tuple(s["color"]))
    unit = s["unit"]
    if unit == "straight":
        info = straight_truck(aid, k, s)
    elif unit == "tractor":
        info = tractor(aid, k, s)
    elif unit == "semitrailer":
        info = semitrailer(aid, k, s)
    elif aid == "fleet_paver_asphalt":
        info = paver(aid, k, s)
    else:
        info = roller(aid, k, s)
    bad = TB.inspect_lamps(k)
    if bad:
        raise RuntimeError(f"{aid} lamp inspection failed: " + "; ".join(bad))
    root = add_empty(f"{aid}_root", (0, 0, 0))
    for o in k.parts + k.marks:
        parent_to(o, root)
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in k.parts if o.type == "MESH" for c in o.bound_box]
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    root.location.z = -lo[2]
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in k.parts if o.type == "MESH" for c in o.bound_box]
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    finish(root, aid, tuple(hi[i] - lo[i] for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    sheet = {"factory": FACTORY, "brand": T["brand"], "spec": s,
             "dims_in": [round((hi[i] - lo[i]) * 12, 2) for i in range(3)],
             "standards": ["transport_standards.json"] + list(T["_sources"].values())[:3]}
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
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} transport products.")


if __name__ == "__main__":
    main()
