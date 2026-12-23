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
  "fleet_truck_fire_engine" "fleet_truck_tow_wrecker" "fleet_truck_police_cruiser" "fleet_bus_school" "fleet_bus_transit_35"
  "veh_sedan_reference" "car_sedan_4door" "car_hatchback_5door" "car_wagon" "car_pickup_crewcab"
Wave 1 demo: pumper (NFPA 1900) + wrecker bodies on the straight-truck chassis; buses (unit "bus": Type C school with the
school-conventional cowl, 35 ft low-floor transit) and the police sedan (unit "car") have their own builders.
Demo passenger line: unbadged civilian cars (unit "car", body sedan / hatchback / wagon / pickup_crew) come from one
parametric passenger() builder - body stations are fractions of length per style, sizes and tires from the standard.
"""

import json
import math
import re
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

FLUSH_TUCK_IN = 0.22
_TB_LAMP = TB.lamp


def _lamp_flush(k, name, at, face, size, lens_mat, mount_mat=None, depth=1.4, shape=None, bezel=None):
    if getattr(k, "flush_lamps", False) and name.startswith("Lamp_") and at is not None:
        d = TB._DIR[face]
        at = tuple(a - FLUSH_TUCK_IN * di for a, di in zip(at, d))
    return _TB_LAMP(k, name, at, face, size, lens_mat, mount_mat, depth, shape, bezel)


TB.lamp = _lamp_flush        # module global too, so truck_body.side_markers() uses it


def _evaluated_bvh(objs):
    """BVH of objs as they will export: evaluated (modifiers applied), world space."""
    import bmesh as _bm
    from mathutils.bvhtree import BVHTree as _BVH
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    vs, ps = [], []
    for o in objs:
        b = _bm.new()
        b.from_object(o, dg)
        b.transform(o.matrix_world)
        off = len(vs)
        vs += [v.co.copy() for v in b.verts]
        ps += [[off + v.index for v in f.verts] for f in b.faces]
        b.free()
    return _BVH.FromPolygons(vs, ps)

FACTORY = "transport"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
T = json.load(open(os.path.join(ROOT, "assets/standards/transport_standards.json"), encoding="utf-8"))
V, TIRE, LIM = T["vehicles"], T["tires"], T["limits"]
# Base avatar fit (generated from the game rig, see src/engine/__tests__/avatarFitStandard.test.ts): cabins are sized
# so the seated base avatar fits with headroom, whatever the real-class exterior height says.
AVATAR_FIT = json.load(open(os.path.join(ROOT, "assets/standards/avatar_fit.json"), encoding="utf-8"))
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
    car = t["rim_in"] < 19 and not inner and getattr(k, "car_rims", False)   # style flag (sedan look)
    if car:
        rim = [(rr - 0.4, -hw * 0.85), (rr + 0.5, -hw * 0.85), (rr + 0.5, -hw * 0.75), (rr - 0.3, -hw * 0.7),
               (rr - 0.3, hw * 0.80), (rr + 0.4, hw * 0.88), (rr + 0.4, hw * 0.97), (rr - 0.5, hw * 0.97),
               (rr - 0.7, hw * 0.55), (rr * 0.8, hw * 0.5), (rr * 0.55, hw * 0.58), (rr * 0.32, hw * 0.6),
               (rr * 0.3, hw * 0.82), (0.0, hw * 0.86)]
    parts.append(tires.revolve(f"Wheel_{tag}_Disc", rim, rim_mat or k.alu, segs=48 if not inner else 32, fillet_in=0.25))
    if inner:                                                         # inner dual: hidden face, no nuts / cap
        return _place(parts, x_in, y_in, R, outboard), R
    nb, pcd = T["wheel_bolts"]["22.5" if t["rim_in"] > 20 else ("19.5" if t["rim_in"] > 19 else "18")]
    nuts = tires.lug_nuts(k.T, nb, pcd / 2 / 25.4, hw * (0.6 if car else 0.9), nut_in=1.3, mat=k.chrome)
    parts.append(merge(f"Wheel_{tag}_LugNuts", nuts))
    hz = -0.28 if car else 0.0                                          # car: centre cap on the dished face
    parts.append(tires.revolve(f"Wheel_{tag}_HubCap", ([(rr * 0.24, hw * (0.88 + hz)), (rr * 0.22, hw * (1.1 + hz)), (rr * 0.12, hw * (1.18 + hz)), (0.0, hw * (1.2 + hz))] if car
                                                         else [(rr * 0.24, hw * 0.88), (rr * 0.22, hw * 1.25), (rr * 0.12, hw * 1.4), (0.0, hw * 1.45)]),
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
    # Hub stubs: from the beam end through the (inner) tire bore to the outer wheel's disc web, so the wheels are
    # carried by the axle (the beam alone stops at the tire's inner face, where the tire has no hub-radius mesh).
    rr, thw = t["rim_in"] / 2, t["w_in"] / 2
    x_in, x_out = offs[-1][0] - thw * 1.1, offs[0][0] + thw * 0.95
    for sx in (-1, 1):
        k.add(lx(f"Axle_{tag}_Hub_{'L' if sx < 0 else 'R'}", cyl_prof(rr * 0.35, x_out - x_in), k.frame,
                 (x_in if sx > 0 else -x_out, y_in, R)))
    if a["kind"] == "drive":
        k.add(lz(f"Axle_{tag}_Differential", [(0.0, -7.0), (5.5, -6.0), (8.0, 0.0), (5.5, 6.0), (0.0, 7.0)], k.frame, (0, y_in, R), segs=32))
    br = 2.6 if a["kind"] != "steer" else 2.2
    for sx in (-1, 1):                                               # spring hangers / air bags
        # Hanger top stays at R + 6 (frame contact); its bottom reaches down onto the beam so the axle is carried.
        k.add(bx(f"Suspension_{tag}_{'L' if sx < 0 else 'R'}", (4, 30 if a["kind"] != "steer" else 40, 6.2 - br), (sx * 17, y_in, R + (br - 0.2 + 6.0) / 2), k.steel, 0.6))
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
        + (["Switch_Beacon"] if "amber_lightbar" in s.get("lights", []) else []) + (["Switch_Warning"] if "red_lightbar" in s.get("lights", []) else []) + (["Switch_Work"] if "work_lamps" in s.get("lights", []) else []) + ["Switch_Dome"]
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
    elif body == "fire":                                             # NFPA 1900 pumper: pump module, compartments, tank, hose bed
        fb = T["bodies"]["fire"]
        y0p = y_cab1 + 4
        y0b = y_cab1 + fb["pump_module_in"]
        y_max = L - fb["end_before_rear_in"]
        z0 = zf - fb["bottom_below_frame_in"]
        storage, ztop, y_end = comp_body(k, s, y0b, y_max, z0, Wb, "utility", "FireBody")
        info["pump"] = fire_pump_module(k, s, y0p, y0b - 2, z0, ztop, Wb)
        y_face, z_rear = fire_body_top(k, s, y0b, y_max, z0, ztop, Wb, L)
        access["rear"] = TB.body_step(k, "Step_Tailboard", 0, L - 7, zf - 9, zf + 2, ACC, "grate", w=Wb - 16, d=12,
                                      grab=(-(Wb / 2 + 1.2), y_max - 3, zf + 8, zf + 44))
        tail_lamps(k, y_face, Wb / 2, z0 + 10, mat=k.paint)
        body_tape(k, y0b + 4, y_max - 4, z0 + 3, Wb, y_face + 0.3)
    elif body == "wrecker":                                          # boom + winches + wheel-lift (393.86(b)(3) wheels-back)
        wb = T["bodies"]["wrecker"]
        y0b = y_cab1 + wb["start_after_cab_in"]
        ra = axles[-1]["x_ft"] * 12
        Rr = TIRE[axles[-1]["tire"]]["od_in"] / 2
        z0 = zf - 4
        storage, ztop, y_end = comp_body(k, s, y0b, ra - Rr - 6, z0, Wb, "utility", "WreckerBody")
        y_face, z_rear = wrecker_gear(k, s, y_end, ra, Rr, zf, ztop, Wb, L)
        tail_lamps(k, y_face, Wb / 2 - 4, zf - 6, mat=k.steel)
        access["rear"] = TB.body_step(k, "Step_Deck_Rear", Wb / 2 - 12, y_face - 3, zf - 6, zf + 3, ACC, "diamond", w=12, d=6,
                                      grab=(Wb / 2 - 3, y_face - 4, zf + 6, zf + 34))
        body_tape(k, y0b + 4, y_end - 4, z0 + 3, Wb, y_face + 0.3)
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
    if body in ("fire", "wrecker"):
        TB.side_markers(k, y0b + 10, y_end - 2, zf + 6, Wb / 2 + 0.9, s["length_ft"], k.white)
    elif body in ("service", "bucket", "derrick", "box"):                # markers on the body side; flatbed / dump on the rub rail / body
        y_mk0 = (y_cab1 + T["bodies"]["utility"]["start_after_cab_in"][body] + 4) if body in ("bucket", "derrick") else y0 + 10
        y_mk1 = (y_end - 2) if body in ("bucket", "derrick") else y_face
        TB.side_markers(k, y_mk0, y_mk1, (zf + 6) if body != "box" else s["floor_h_in"] + 6, Wb / 2 + (0.9 if body != "box" else 0.0), s["length_ft"], k.white)
    elif body == "flatbed":
        TB.side_markers(k, y0 + 10, L - 2, zf + 3, Wb / 2, s["length_ft"], k.steel)
    else:
        TB.side_markers(k, y0 + 10, y_face - 3, zf + 20, Wb / 2 - 2, s["length_ft"], k.paint)
    mud_flaps(k, axles[-1]["x_ft"] * 12 + R + 6, Wb / 2, R)
    if body not in ("fire", "wrecker"):                               # tailboard / wheel-lift take the guard's place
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


# --------------------------------------------------------------------------- emergency + tow bodies (wave 1 demo)
def fire_pump_module(k, s, y0, y1, z0, ztop, W):
    """Side-mount pump module behind the cab: pump panels (gauges, discharge valves + handles, 6 in steamer intake with
    its cap) on both sides, 2 crosslay hose beds across the top (NFPA 1900 pre-connects)."""
    ln = y1 - y0
    hose = make_mat("Fleet_Hose_Jacket", (0.92, 0.86, 0.72, 1), roughness=0.8)
    k.add(bx("Pump_Module_Enclosure", (W - 6, ln, ztop - z0), (0, y0 + ln / 2, (z0 + ztop) / 2), k.paint, 1.0))
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        xf = sx * (W / 2 - 3)
        k.add(bx(f"Pump_Panel_{sd}", (1.0, ln - 4, ztop - z0 - 8), (xf + sx * 0.5, y0 + ln / 2, (z0 + ztop) / 2 + 2), k.alu, 0.3))
        ax = "X" if sx > 0 else "-X"
        for i in range(4):
            k.add(disc(f"Pump_Gauge_{sd}_{i + 1}", (xf + sx * 1.0, y0 + 9 + i * (ln - 18) / 3, ztop - 10), 2.0, 0.8, k.white, axis=ax))
        for i in range(2):
            yy = y0 + 14 + i * (ln - 28)
            k.add(lx(f"Pump_Discharge_{sd}_{i + 1}", cyl_prof(1.6, 5), k.chrome, (xf + (0.6 if sx > 0 else -5.6), yy, z0 + 14), segs=24))
            k.add(bx(f"Pump_Discharge_Handle_{sd}_{i + 1}", (1.0, 1.2, 6.0), (xf + sx * 1.6, yy, z0 + 22), k.chrome, 0.3))
        k.add(lx(f"Pump_Intake_Steamer_{sd}", cyl_prof(3.6, 6), k.chrome, (xf + (0.6 if sx > 0 else -6.6), y0 + ln / 2, z0 + 8), segs=32))
        k.add(lx(f"Pump_Intake_Steamer_{sd}_Cap", cyl_prof(4.2, 1.5), k.chrome, (xf + (6.6 if sx > 0 else -8.1), y0 + ln / 2, z0 + 8), segs=32))
    for i in range(2):                                                # crosslays: folded 1-3/4 in hose across the module
        yc = y0 + ln * (0.3 + 0.4 * i)
        k.add(merge(f"Hose_Crosslay_{i + 1}", [bx(f"Hc{i}{j}", (W - 10, 9, 2.4), (0, yc, ztop + 1.4 + j * 2.5), hose, 1.0) for j in range(4)]))
    k.add(bx("Hose_Crosslay_Divider", (W - 8, 0.5, 12), (0, y0 + ln / 2, ztop + 6), k.alu, 0.15))
    return {"gpm": s["pump"]["gpm"], "crosslays": 2, "intakes": ["steamer L", "steamer R"], "discharges": 4}


def fire_body_top(k, s, y0, y1, z0, ztop, W, L):
    """Water tank between the compartment rows, hose bed with the supply load over it, ground ladders on the right
    rack, rear wall with corner warning lamps + chevrons. Returns (rear face y, z for the rear work lamps)."""
    fb = T["bodies"]["fire"]
    d = max(c["d_in"] for c in s["storage"])
    hose = make_mat("Fleet_Hose_Jacket", (0.92, 0.86, 0.72, 1), roughness=0.8)
    poly = make_mat("Fleet_Tank_Poly", (0.12, 0.12, 0.13, 1), roughness=0.6)
    k.add(bx(f"Water_Tank_{fb['tank_gal']}gal", (W - 2 * d - 2, y1 - y0 - 4, ztop - z0 - 6), (0, (y0 + y1) / 2, (z0 + ztop) / 2), poly, 1.0))
    k.add(bx("Hose_Bed_Floor", (W - 4, y1 - y0, 1.5), (0, (y0 + y1) / 2, ztop + 0.75), k.alu, 0.3))
    bw = W - 30                                                       # hose bed left of the ladder rack
    k.add(merge("Hose_Bed_Supply_LDH", [bx(f"Hs{j}", (bw / 2 - 2, y1 - y0 - 8, 4.2), (-W / 2 + 4 + bw / 4, (y0 + y1) / 2, ztop + 3.6 + j * 4.4), hose, 1.6) for j in range(3)]))
    k.add(merge("Hose_Bed_Attack_Preconnect", [bx(f"Ha{j}", (bw / 2 - 2, y1 - y0 - 8, 2.4), (-W / 2 + 4 + 3 * bw / 4, (y0 + y1) / 2, ztop + 2.7 + j * 2.6), hose, 1.0) for j in range(4)]))
    k.add(bx("Hose_Bed_Divider", (0.5, y1 - y0 - 4, 12), (-W / 2 + 4 + bw / 2, (y0 + y1) / 2, ztop + 7.5), k.alu, 0.15))
    for i, (ln, tag) in enumerate(((168, "24ft_Extension"), (168, "14ft_Roof"), (120, "10ft_Attic"))):   # bedded lengths
        x0 = W / 2 - 22 + i * 6.5
        rails = [bx(f"R{i}a", (1.2, ln, 3.0), (x0 - 2.4, y0 + 8 + ln / 2, ztop + 4 + i * 0.2), k.alu, 0.3),
                 bx(f"R{i}b", (1.2, ln, 3.0), (x0 + 2.4, y0 + 8 + ln / 2, ztop + 4 + i * 0.2), k.alu, 0.3)]
        rails += [bx(f"G{i}{j}", (4.0, 1.1, 1.1), (x0, y0 + 14 + j * 12, ztop + 4), k.alu, 0.3) for j in range(int((ln - 12) / 12) + 1)]
        k.add(merge(f"Ground_Ladder_{tag}", rails))
    for j, yy in enumerate((y0 + 20, (y0 + y1) / 2, y1 - 20)):
        k.add(bx(f"Ladder_Rack_Bracket_{j + 1}", (22, 3, 2.4), (W / 2 - 15.5, yy, ztop + 2.2), k.alu, 0.3))
    k.add(bx("FireBody_Rear_Wall", (W, 2, ztop - z0), (0, y1 + 1, (z0 + ztop) / 2), k.paint, 0.4))
    yr = y1 + 2
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        TB.lamp(k, f"Lamp_Warning_Red_Rear_{sd}", (sx * (W / 2 - 6), yr, ztop - 6), "Y", 2.6, k.red, k.paint, 1.4)
        TB.lamp(k, f"Lamp_Warning_Amber_Rear_{sd}", (sx * (W / 2 - 14), yr, ztop - 6), "Y", 2.6, k.amber, k.paint, 1.4)
    hz = ztop - z0 - 34
    segs = [((6.0, 0.3, hz), (-W / 2 + 26 + i * 7.5, yr + 0.3, z0 + 18 + hz / 2), i % 2 == 0) for i in range(int((W - 52) / 7.5) + 1)]
    TB.reflective_tape(k, "Conspicuity_Tape_Chevron_Rear", segs)
    return yr, ztop - 16


def wrecker_gear(k, s, y_end, ra, R, zf, ztop, W, L):
    """Deck over the rear frame, wheel-well fenders, boom tower (base, 2-stage boom, lift cylinders), 2 planetary winches
    with cable to the boom-tip sheave and hooks, folded wheel-lift (boom, crossbar, L-arm wheel grids, tilt cylinder),
    safety chains, stowed tow light bar, rear sill with the tail lamps. Returns (rear sill face y, work lamp z)."""
    k.add(bx("WreckerBody_Deck", (W - 16, L - y_end - 22, 3), (0, (y_end + L - 22) / 2, zf + 1.5), k.steel, 0.5))
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        k.add(bx(f"WreckerBody_Fender_{sd}", (16, 2 * R + 14, 2), (sx * (W / 2 - 8), ra, 2 * R + 4), k.steel, 0.4))
    yb = ra - 4
    k.add(bx("Wrecker_Boom_Base", (30, 26, 22), (0, yb, zf + 14), k.paint, 1.0))
    a = math.radians(16)
    piv = (0, yb + 8, zf + 24)
    for nm, (w, ln, h), off in (("Wrecker_Boom", (14, 80, 14), 40), ("Wrecker_Boom_Extension", (10, 46, 10), 86)):
        ob = bx(nm, (w, ln, h), (0, 0, 0), k.paint if nm == "Wrecker_Boom" else k.steel, 1.0)
        ob.rotation_euler = (a, 0, 0)
        ob.location = (0, (piv[1] + off * math.cos(a)) * IN, (piv[2] + 8 + off * math.sin(a)) * IN)
        k.add(ob)
    tip = (0, piv[1] + 106 * math.cos(a), piv[2] + 8 + 106 * math.sin(a))
    k.add(lx("Boom_Sheave_Tip", cyl_prof(4.5, 10), k.steel, (-5, tip[1], tip[2]), segs=32))
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        k.add(tube(f"Boom_Lift_Cylinder_{sd}", [(sx * 9, yb + 6, zf + 22), (sx * 9, yb + 34, zf + 38)], 2.2, k.chrome))
        xd = sx * 12
        k.add(lx(f"Winch_Drum_{sd}", cyl_prof(5.5, 9), k.steel, (xd - 4.5, yb + 6, zf + 32), segs=32))
        k.add(bx(f"Winch_Motor_{sd}", (6, 8, 8), (xd + sx * 8, yb + 6, zf + 32), k.black, 0.8))
        k.add(tube(f"Winch_Cable_{sd}", [(xd, yb + 6, zf + 37.5), (sx * 2, tip[1] - 6, tip[2] + 4), (sx * 2, tip[1] + 2, tip[2] - 2), (sx * 3, tip[1] + 4, tip[2] - 40)], 0.28, k.steel))
        k.add(merge(f"Wrecker_Hook_{sd}", [lz(f"Hk{sx}", cyl_prof(1.2, 5), k.yellow, (sx * 3, tip[1] + 4, tip[2] - 46), segs=16),
                                           tube(f"Hb{sx}", [(sx * 3, tip[1] + 4, tip[2] - 46), (sx * 3, tip[1] + 1, tip[2] - 50), (sx * 3, tip[1] + 4, tip[2] - 53), (sx * 3, tip[1] + 7, tip[2] - 50)], 0.55, k.yellow)]))
    yl = L - 4                                                        # wheel-lift folded up under the rear
    k.add(bx("WheelLift_Boom", (10, 36, 8), (0, yl - 20, 18), k.paint, 0.8))
    k.add(ly("WheelLift_Tilt_Cylinder", cyl_prof(2.0, 26), k.chrome, (0, yl - 46, 24), segs=24))
    k.add(bx("WheelLift_Crossbar", (64, 6, 6), (0, yl, 16), k.steel, 0.6))
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        k.add(merge(f"WheelLift_Grid_{sd}", [bx(f"Wg{sx}a", (4, 22, 3), (sx * 30, yl + 11, 15), k.yellow, 0.4),
                                             bx(f"Wg{sx}b", (14, 4, 3), (sx * 24, yl + 20, 15), k.yellow, 0.4)]))
        links = []
        for j in range(5):                                            # safety chain hanging from the crossbar
            zc = 12 - j * 1.6
            ex, ey = (0.9, 0.0) if j % 2 == 0 else (0.0, 0.9)
            ring = [(sx * 20 + ex * math.cos(t * math.pi / 6), yl + 3.2 + ey * math.cos(t * math.pi / 6), zc + 1.1 * math.sin(t * math.pi / 6)) for t in range(13)]
            links.append(tube(f"Sc{sx}{j}", ring, 0.22, k.steel))
        k.add(merge(f"Safety_Chain_{sd}", links))
    k.add(bx("Tow_Light_Bar_Stored", (56, 4, 4), (0, y_end + 10, zf + 5), k.black, 0.6))
    k.add(bx("WreckerBody_Rear_Sill", (W - 8, 6, 12), (0, L - 17, zf - 3.5), k.steel, 0.6))
    k.add(bx("WreckerBody_Rear_Light_Panel", (W - 8, 2, 10), (0, L - 15, zf + 10), k.steel, 0.4))
    return L - 14, zf + 10


# --------------------------------------------------------------------------- buses + police car (wave 1 demo)
def skirt(k, name, y0, y1, zs, ztop, x, sx, arches, mat, t=0.9):
    """Side skirt panel in the YZ plane with a wheel-arch cut for every (yc, r, zc) wholly inside [y0, y1]."""
    pts = [(y0, zs)]
    for yc, r, zc in sorted(arches):
        if yc - r < y0 + 0.5 or yc + r > y1 - 0.5:
            continue
        pts += [(yc - r, zs)] + TB.arc(yc, zc, r, 180, 0, 18) + [(yc + r, zs)]
    pts += [(y1, zs), (y1, ztop), (y0, ztop)]
    k.add(TB.slab(name, pts, [], t, mat, "YZ", x, sx, 0.3))


def segments(y0, y1, gaps):
    """[y0, y1] split at the gaps (shut lines); pieces never run past y1, even when a gap lies beyond it."""
    out, y = [], y0
    for a, b in sorted(gaps):
        if y >= y1:
            break
        if a > y:
            out.append((y, min(a, y1)))
        y = max(y, b)
    if y < y1:
        out.append((y, y1))
    return out


def seat_bench(k, name, x, y, w, floor, back_h, mat, frame):
    k.add(merge(name, [bx(f"{name}c", (w, 16, 5), (x, y, floor + 15.5), mat, 1.5),
                       bx(f"{name}b", (w, 4, back_h), (x, y + 9, floor + 18 + back_h / 2), mat, 1.5),
                       bx(f"{name}l", (2, 2, 13), (x - w / 2 + 3, y, floor + 6.5), frame, 0.3),
                       bx(f"{name}m", (2, 2, 13), (x + w / 2 - 3, y, floor + 6.5), frame, 0.3)]))


def bus(aid, k, s):
    """School (Type C conventional, NSTSP) or 35 ft low-floor transit bus (ADA). Lower body loft to the belt line, a
    roof loft over the window band, window pillars + glass (the interior reads through it: floor, seat rows, driver
    station), skirts with wheel-arch cuts, doors, emergency exits, roof hatches, lamps per FMVSS 108 (+ the 8-lamp
    school system and stop arm), mirrors, bumpers, fuel filler."""
    L, W = s["length_ft"] * 12, s["width_in"]
    hw = W / 2
    school = s["body"] == "school"
    bd = T["bodies"][s["body"]]
    fam = s["tread"]
    R, arches = 0, []
    for i, a in enumerate(s["axles"]):
        r = axle(k, pos_tag("straight", i), a, a["x_ft"] * 12, W, fam)
        R = max(R, r)
        arches.append((a["x_ft"] * 12, r + 3.0, r))
    arch_top = max(r + zc for _, r, zc in arches)
    seat_m = make_mat("Fleet_Seat_Vinyl", (0.08, 0.16, 0.3, 1) if not school else (0.12, 0.2, 0.12, 1), roughness=0.6)
    stop_red = make_mat("Fleet_StopArm_Red", (0.78, 0.05, 0.04, 1), roughness=0.4)
    sign = make_mat("Fleet_LED_Sign_Amber", (1.0, 0.6, 0.05, 1), roughness=0.3, emission=(1.0, 0.55, 0.05, 1), emission_strength=1.5)
    info = {"kind": "bus", "body": s["body"]}
    st = STYLES.get(s.get("cab_style", ""), {})
    if school:
        g = TB.front_end(k, s, st, T, None)
        y0 = g.y_cab0 - 0.5
        cowl, rake = g.cowl, g.rake
        zb, floor = arch_top + 1.0, arch_top + 3.0
        z_belt, z_wtop, roof = floor + 27, floor + 53, st["roof_in"]
        doors = [(y0 + 6, y0 + 6 + bd["door_w_in"])]
    else:
        y0, cowl, rake = 0.0, 40.0, math.radians(3)
        zb, floor = arch_top + 1.0, bd["floor_in"]
        z_belt, z_wtop, roof = zb + 6, zb + 50, s["height_ft"] * 12 - 11
        ra = s["axles"][-1]["x_ft"] * 12
        doors = [(10, 10 + bd["door_w_in"]), (ra - 112, ra - 112 + bd["door_w_in"])]
    run = (z_wtop - cowl) * math.tan(rake)
    yw = y0 + run                                                    # windshield top line (front of the roof)
    secs = [(y0, hw - 3, cowl + 1), (y0 + 3, hw - 0.8, min(z_belt, cowl + 8)), (yw + 2, hw, z_belt), (L - 4, hw, z_belt), (L - 1, hw - 1, z_belt - 0.5), (L, hw - 3, z_belt - 1.5)]
    k.add(TB.skin("Body_Shell_Lower", [TB.se_ring(y, 0, (zb + t) / 2, w, (t - zb) / 2, 10.0, 48) for y, w, t in secs], k.paint))
    zr0 = z_wtop - 1
    rs = [(yw - 0.5, hw - 4, roof - 4), (yw + 2, hw - 1, roof - 1), (yw + 6, hw, roof), (L - 6, hw, roof), (L - 1.5, hw - 1, roof - 1), (L, hw - 3, roof - 3)]
    k.add(TB.skin("Body_Shell_Roof", [TB.se_ring(y, 0, (zr0 + t) / 2, w, (t - zr0) / 2, 5.0, 48) for y, w, t in rs], k.paint))
    roof_objs = [k.parts[-1]]
    zb_g, zt_g = cowl + 2, z_wtop - 1
    gl_h = math.hypot((zt_g - zb_g) * math.tan(rake), zt_g - zb_g)
    for part, poly, holes, th, mat in (("Glass_Windshield", TB.rrect(W - 10, gl_h, 4.0), [], 0.35, k.glass),
                                       ("Glass_Windshield_Gasket", TB.rrect(W - 8.4, gl_h + 1.6, 4.6), [TB.rrect(W - 10.6, gl_h - 0.6, 3.8)], 0.5, k.black)):
        ob = TB.slab(part, poly, holes, th, mat, "XZ", 0.0, -1, 0.15)
        ob.location = (0, (y0 + run / 2 + 0.6) * IN, ((zb_g + zt_g) / 2) * IN)
        ob.rotation_euler = (-rake, 0, 0)
        k.add(ob)
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        p = bx(f"Pillar_Front_{sd}", (4, 3, gl_h), (0, 0, 0), k.paint, 0.8)
        p.location = (sx * (hw - 2.5) * IN, (y0 + run / 2 + 1.5) * IN, ((zb_g + zt_g) / 2) * IN)
        p.rotation_euler = (-rake, 0, 0)
        k.add(p)
        k.add(bx(f"Wiper_Arm_{sd}", (18, 0.8, 0.8), (sx * W / 5, y0 - 0.4, cowl + 3.5), k.black, 0.3))
    if not school:
        k.add(bx("Body_Front_Lower", (W - 6, 4, zb - 10), (0, 2, (zb + 10) / 2), k.paint, 1.0))
        k.add(bx("Bumper_Front", (W - 8, 8, 10), (0, -2, 15), k.black, 1.2))
        k.add(merge("Bike_Rack_Front", [tube("Bk0", [(-16, -7, 12), (-16, -8, 32), (16, -8, 32), (16, -7, 12)], 0.6, k.steel),
                                         tube("Bk1", [(-16, -7.5, 22), (16, -7.5, 22)], 0.5, k.steel)]))
        k.add(bx("Destination_Sign_Front", (W - 30, 0.6, 7), (0, yw - 0.6, z_wtop + 13), sign, 0.2))
        for sx in (-1, 1):
            sd = "L" if sx < 0 else "R"
            TB.lamp(k, f"Lamp_Head_{sd}", (sx * (hw - 11), 0.0, 32), "-Y", (9, 4), k.lamp, k.paint, 1.6)
            TB.lamp(k, f"Lamp_Turn_Front_{sd}", (sx * (hw - 24), 0.0, 32), "-Y", 2.0, k.amber, k.paint, 1.2)
    pitch = bd["seat_pitch_in"] if school else 50
    ww = bd["window_w_in"] if school else 44
    zc = (z_belt + z_wtop) / 2
    hwin = z_wtop - z_belt - 3
    ystart = yw + (34 if school else 46)
    yend = L - (24 if school else 70)
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        glass, pillars = [], []
        y = ystart
        blocked = doors if sx > 0 else []
        while y + pitch < yend:
            if not any(a - 2 < y + pitch and b + 2 > y for a, b in blocked):
                glass.append(TB.slab(f"G{sd}{y:.0f}", TB.rrect(ww, hwin, 2.5, y + pitch / 2, zc), [], 0.3, k.glass, "YZ", sx * (hw - 0.8), sx, 0.1))
            pillars.append(bx(f"P{sd}{y:.0f}", (1.6, pitch - ww, z_wtop - z_belt), (sx * (hw - 0.8), y + (pitch - ww) / 4, zc), k.paint, 0.3))
            y += pitch
        if not any(a < ystart and b > yw for a, b in blocked):        # driver / front side window
            glass.append(TB.slab(f"Gd{sd}", TB.rrect(ystart - yw - 8, hwin, 2.5, (yw + ystart) / 2 + 1, zc), [], 0.3, k.glass, "YZ", sx * (hw - 0.8), sx, 0.1))
        pillars.append(bx(f"Pe{sd}", (1.6, max(4.0, L - y - 2), z_wtop - z_belt), (sx * (hw - 0.8), (y + L) / 2 - 1, zc), k.paint, 0.3))
        k.add(merge(f"Glass_Side_{sd}", glass))
        k.add(merge(f"Window_Pillars_{sd}", pillars))
        for i, z in enumerate((zb + 4, z_belt - 4) if school else (z_belt - 3,)):
            k.add(bx(f"Rub_Rail_{sd}_{i + 1}", (1.4, L - yw - 14, 2.6), (sx * (hw + 0.4), (yw + L) / 2 + 2, z), k.black, 0.4))
        for j, (a, b) in enumerate(segments(yw + 1 if school else 1.0, L - 1, blocked)):
            skirt(k, f"Body_Skirt_{sd}_{j + 1}", a, b, 18 if school else 10, zb + 1, sx * (hw - 0.9), sx, arches, k.paint)
    for j, (a, b) in enumerate(doors):                                # door leaves on the right (curb) side
        nm = "Entrance" if j == 0 else "Rear"
        zd0 = 18 if school else 12
        for i, (u0, u1) in enumerate(((a, (a + b) / 2), ((a + b) / 2, b))):
            k.add(TB.slab(f"Door_{nm}_Leaf_{i + 1}", TB.rrect(u1 - u0 - 0.6, z_wtop - zd0 - 1, 1.2, (u0 + u1) / 2, (z_wtop + zd0) / 2), [], 1.0, k.black, "YZ", hw - 0.9, 1, 0.3))
            k.add(TB.slab(f"Glass_Door_{nm}_{i + 1}", TB.rrect(u1 - u0 - 4.5, z_wtop - zd0 - 12, 1.5, (u0 + u1) / 2, (z_wtop + zd0) / 2 + 2), [], 0.3, k.glass, "YZ", hw + 0.15, 1, 0.1))
        k.add(tube(f"Grab_Handle_Door_{nm}", [(hw - 3, a + 2, floor + 4), (hw - 3, a + 2, floor + 34)], 0.6, k.chrome))
        for i in range(2 if school else 0):
            k.add(bx(f"Step_{nm}_{i + 1}", (12, b - a - 2, 1.5), (hw - 7 - i * 6, (a + b) / 2, 18 + (floor - 18) * (i + 1) / 3), k.black, 0.3))
        k.mark(f"Mount_Door_{nm}", (hw, (a + b) / 2, floor))
    if not school:
        a, b = doors[0]
        k.add(bx("ADA_Ramp_Front_Door", (36, b - a - 2, 1.0), (hw - 20, (a + b) / 2, floor + 0.5), k.alu, 0.2))
        k.add(ly("ADA_Ramp_Hinge", cyl_prof(0.6, b - a - 4), k.steel, (hw - 2, a + 2, floor), segs=16))
        info["ada"] = {"ramp_slope": bd["ramp_slope"], "kneel_in": 3, "door_clear_in": bd["door_w_in"]}
        k.add(bx("Body_Rear_Lower", (W - 6, 4, zb - 10), (0, L - 2, (zb + 10) / 2), k.paint, 1.0))
        k.add(bx("Engine_Access_Door", (48, 1.0, zb - 18), (0, L + 0.5, (zb + 14) / 2), k.paint, 0.4))
        k.add(merge("Engine_Radiator_Grille", [bx(f"Eg{i}", (0.6, 30, 1.2), (-(hw + 0.2), L - 40, 20 + i * 3), k.black, 0.2) for i in range(7)]))
        k.add(bx("Destination_Sign_Rear", (24, 0.6, 6), (0, L + 0.3, z_wtop + 13), sign, 0.2))
        k.add(TB.slab("Glass_Rear", TB.rrect(W - 24, z_wtop - z_belt - 6, 3, 0, zc), [], 0.3, k.glass, "XZ", L - 0.6, 1, 0.1))
        k.add(merge("Rear_Pillars", [bx(f"Rp{sx}", (10, 1.6, z_wtop - z_belt), (sx * (hw - 6), L - 0.8, zc), k.paint, 0.3) for sx in (-1, 1)]))
        for i in range(2):
            k.add(bx(f"Emergency_Exit_Window_L_{i + 1}", (0.6, 20, 1.2), (-(hw + 0.1), ystart + pitch * (1.5 + 2 * i), z_belt + 2), k.red, 0.2))
        tail_lamps(k, L, hw - 2, 30, mat=k.paint)
    else:
        k.add(TB.slab("Emergency_Exit_Rear_Door", TB.rrect(26, z_wtop - floor, 1.5, 0, (z_wtop + floor) / 2), [], 1.0, k.paint, "XZ", L - 0.6, 1, 0.3))
        k.add(TB.slab("Glass_Emergency_Exit_Door", TB.rrect(20, 24, 1.5, 0, z_wtop - 15), [], 0.3, k.glass, "XZ", L + 0.45, 1, 0.1))
        k.add(bx("Emergency_Exit_Handle", (6, 1.2, 1.6), (8, L + 1.0, floor + 22), k.chrome, 0.3))
        k.add(TB.slab("Glass_Rear_L", TB.rrect(hw - 22, hwin, 2.5, -(hw + 12) / 2 - 2, zc), [], 0.3, k.glass, "XZ", L - 0.6, 1, 0.1))
        k.add(TB.slab("Glass_Rear_R", TB.rrect(hw - 22, hwin, 2.5, (hw + 12) / 2 + 2, zc), [], 0.3, k.glass, "XZ", L - 0.6, 1, 0.1))
        k.add(merge("Rear_Pillars", [bx(f"Rp{i}", (4, 1.6, z_wtop - z_belt), (x, L - 0.8, zc), k.paint, 0.3) for i, x in enumerate((-hw + 2, hw - 2))]))
        tail_lamps(k, L, hw - 2, zb + 10, mat=k.paint)
        k.mark("Mount_Door_Emergency", (0, L, floor))
    k.add(bx("Bumper_Rear", (W - 4, 6, 9), (0, L + 3, 20 if school else 14), k.black, 1.0))
    k.add(bx("Plate_Mount_Rear", (12, 0.6, 6), (hw - 20, L + 6.3, 20 if school else 14), k.steel, 0.2))
    for i, yy in enumerate((L * 0.35, L * 0.72)):                     # FMVSS 217 roof hatches
        k.add(bx(f"Roof_Hatch_{i + 1}", (24, 24, 2.4), (0, yy, roof + 0.6), k.white, 0.6))
        k.add(bx(f"Roof_Hatch_{i + 1}_Vent", (16, 1.0, 1.2), (0, yy - 12.2, roof + 1.2), k.black, 0.2))
    if not school:
        k.add(bx("Roof_HVAC_Pod", (72, 110, 10), (0, L * 0.55, roof + 4.5), k.white, 2.0))

    def cap(face, ycap):                                              # roof-cap lamps: ID / clearance + school 8-lamp
        sgn = -1 if face == "-Y" else 1
        for i, x in enumerate((-hw + 6, -8, 0, 8, hw - 6)):
            p = TB.surface_point(roof_objs, (x, ycap + sgn * 30, z_wtop + 4), face, 0.0, required=False)
            if p:
                TB.lamp(k, f"Lamp_Clearance_{'F' if sgn < 0 else 'R'}_{i + 1}", p, face, 1.2, k.amber if sgn < 0 else k.red, k.paint, 1.2)
        if school:
            for sx in (-1, 1):
                for col, x in (("Amber", hw - 18), ("Red", hw - 9)):
                    p = TB.surface_point(roof_objs, (sx * x, ycap + sgn * 30, roof - 9), face, 0.0, required=False)
                    if p:
                        TB.lamp(k, f"Lamp_Warning_{col}_{'F' if sgn < 0 else 'R'}_{'L' if sx < 0 else 'R'}", p, face, 3.2,
                                k.amber if col == "Amber" else k.red, k.black, 1.4)
    cap("-Y", yw)
    cap("Y", L)
    TB.side_markers(k, yw + 10, L, z_belt - 8, hw, s["length_ft"], k.paint)
    if school:                                                       # FMVSS 131 stop arm + crossing arm
        ysa = yw + 40
        octo = [(ysa + 9.2 * math.cos(math.radians(22.5 + 45 * i)), z_belt - 8 + 9.2 * math.sin(math.radians(22.5 + 45 * i))) for i in range(8)]
        k.add(TB.slab("Stop_Arm_Octagon", octo, [], 0.5, stop_red, "YZ", -(hw + 1.6), -1, 0.15))
        k.add(bx("Stop_Arm_Bracket", (1.8, 4, 6), (-(hw + 0.8), ysa - 10, z_belt - 8), k.black, 0.3))
        for tag, dz in (("Upper", 5.5), ("Lower", -5.5)):
            TB.lamp(k, f"Lamp_StopArm_{tag}", (-(hw + 2.1), ysa, z_belt - 8 + dz), "-X", 1.3, k.red, stop_red, 0.5)
        k.add(bx("Crossing_Arm_Folded", (26, 2, 2), (hw - 20, -3.5, 22), k.yellow, 0.4))
        k.add(bx("Crossing_Arm_Pivot", (3, 3, 4), (hw - 6, -2.5, 22), k.black, 0.4))
    for sx in (-1, 1):                                                # FMVSS 111 mirrors (+ cross-view on school buses)
        sd = "L" if sx < 0 else "R"
        ym = y0 + (2 if school else 4)
        k.add(tube(f"Mirror_Arm_{sd}", [(sx * (hw - 1), ym + 3, z_belt + 6), (sx * (hw + 9), ym - 2, z_belt + 12), (sx * (hw + 9), ym - 2, z_belt + 22)], 0.7, k.black))
        k.add(bx(f"Mirror_Head_{sd}", (2.2, 7, 15), (sx * (hw + 9), ym - 3, z_belt + 22), k.black, 0.8))
        k.add(bx(f"Mirror_Head_{sd}_Glass", (0.3, 6, 13.6), (sx * (hw + 9), ym - 6.6, z_belt + 22), k.mirror, 0.1))
        if school:
            cx = st["cowl_hw_in"]
            k.add(lz(f"Mirror_Crossview_{sd}", [(0, 0), (4.0, 0), (3.6, 1.4), (2.2, 2.4), (0, 2.6)], k.mirror, (sx * (cx + 6), y0 - 34, cowl + 10), segs=32))
            k.add(tube(f"Mirror_Crossview_{sd}_Stalk", [(sx * (cx - 1), y0 - 30, cowl - 4), (sx * (cx + 6), y0 - 34, cowl + 9)], 0.5, k.black))
    if school:
        k.add(bx("Floor_Interior", (W - 4, L - yw - 6, 2), (0, (yw + L) / 2, floor - 1), k.black, 0.3))
    else:
        ry = s["axles"][-1]["x_ft"] * 12 - 40
        k.add(bx("Floor_Interior_Low", (W - 4, ry - 6, 2), (0, (ry + 6) / 2, floor - 1), k.black, 0.3))
        k.add(bx("Floor_Interior_Raised", (W - 4, L - ry - 4, 2), (0, (ry + L - 4) / 2, floor + 13), k.black, 0.3))
        for a in s["axles"]:
            for sx in (-1, 1):
                k.add(bx(f"Wheel_Housing_{'F' if a['kind'] == 'steer' else 'R'}_{'L' if sx < 0 else 'R'}", (14, 2 * R + 8, zb - floor + 1), (sx * (hw - 9), a["x_ft"] * 12, (zb + floor) / 2), k.black, 0.6))
    yd = yw + 14
    zdash = cowl - 4 if school else floor + 26
    k.add(bx("Seat_Driver", (20, 20, 22), (-hw + 18, yd + 10, floor + 12), k.black, 3.0))
    k.add(lz("Steering_Wheel", [(8.2, -0.6), (9.6, -0.6), (9.6, 0.6), (8.2, 0.6)], k.black, (-hw + 18, yd - 6, floor + 30), segs=32))
    k.add(bx("Dash", (W - 14, 10, 8), (0, yw + 6, zdash), k.black, 2.0))
    TB.dash_switches(k, (-hw + 34, yw + 11.2, zdash), ["Switch_Headlamp", "Switch_Hazard"] + (["Switch_Warning"] if school else []) + ["Switch_Dome"], "Y")
    k.mark("Mount_Driver", (-hw + 18, yd + 10, floor + 24))
    if not school:
        k.add(bx("Fare_Box", (10, 10, 30), (-hw + 34, yd + 4, floor + 15), k.steel, 1.0))
    rows, back = 0, 24 if school else 18
    y = ystart + 10
    end = L - (18 if school else 36)
    while y + pitch * 0.8 < end:
        zf_ = floor if school or y < s["axles"][-1]["x_ft"] * 12 - 40 else floor + 14
        for sx in (-1, 1):
            if not school and sx > 0 and any(a - 4 < y + 18 and b + 30 > y for a, b in doors):
                continue
            seat_bench(k, f"Seat_Row_{'L' if sx < 0 else 'R'}_{rows + 1:02d}", sx * (hw - 4 - 19.5), y + 8, 39 if school else 35, zf_, back, seat_m, k.steel)
        rows += 1
        y += pitch if school else 31
    if not school:
        k.add(merge("Stanchions_Grab_Rails", [tube(f"St{i}", [(sx * 10, yy, floor), (sx * 10, yy, z_wtop + 2)], 0.7, k.yellow) for i, (sx, yy) in enumerate(((-1, 60), (1, 60), (-1, 160), (1, 160), (-1, 260), (1, 260)))]
                                             + [tube(f"Gr{sx}", [(sx * 14, 40, z_wtop - 4), (sx * 14, L - 50, z_wtop - 4)], 0.6, k.yellow) for sx in (-1, 1)]))
        for i in range(2):
            k.add(bx(f"Seat_Row_R_Flip_{i + 1}", (16, 30, 4), (hw - 12, 120 + i * 34, floor + 17), seat_m, 1.0))
    yfuel = s["axles"][0]["x_ft"] * 12 + R + 14
    k.add(disc("Fuel_Filler_Cap", (-(hw - 0.1), yfuel, zb - 8), 2.0, 0.8, k.black, axis="-X"))
    k.mark("Port_Fuel", (-(hw + 1), yfuel, zb - 8))
    info.update({"rows_per_side": rows, "doors": [list(d) for d in doors], "floor_in": round(floor, 1), "passengers": s.get("passengers"),
                 "tires": {"front": s["axles"][0]["tire"], "rear": s["axles"][-1]["tire"], "tread": fam}})
    return info


def cruiser(aid, k, s):
    """Full-size police-package sedan (fictional make): lower body loft (hood, beltline, deck lid), skirts with wheel
    arches, a tinted glass greenhouse with roof panel and A/B/C pillars, 4 door shells (white) with handles + generic
    star decals, fascias with lamps, push bumper on brackets, roof lightbar (red / blue), A-pillar spotlight, prisoner
    partition, front buckets + molded rear bench, dash with the switch panel, mirrors, wipers, antennas, plates."""
    L, W = s["length_ft"] * 12, s["width_in"]
    hw = W / 2
    fam = s["tread"]
    R, arches = 0, []
    for i, a in enumerate(s["axles"]):
        r = axle(k, pos_tag("straight", i), a, a["x_ft"] * 12, W, fam)
        R = max(R, r)
        arches.append((a["x_ft"] * 12, r + 2.2, r))
    zb = max(r + zc for _, r, zc in arches) + 0.6
    belt = 38.0
    blue = make_mat("Fleet_Lamp_Blue", (0.05, 0.2, 0.9, 1), roughness=0.3, emission=(0.05, 0.2, 1.0, 1), emission_strength=1.5)
    k.add(TB.skin("Body_Shell", [TB.se_ring(y, 0, (zb + t) / 2, w, (t - zb) / 2, 6.0, 48) for y, w, t in
                                 ((0, hw - 7, zb + 1.5), (3, hw - 2.5, 34.0), (12, hw - 0.5, 35.5), (70, hw, belt), (150, hw, belt + 1), (194, hw, belt + 0.5), (200, hw - 2, belt - 1.5), (L, hw - 7, zb + 3))], k.paint))
    for sx in (-1, 1):
        skirt(k, f"Body_Skirt_{'L' if sx < 0 else 'R'}", 1.0, L - 1.0, 8.0, zb + 1.0, sx * (hw - 0.9), sx, arches, k.paint)
    k.add(bx("Body_Front_Fascia", (W - 8, 5, zb - 8), (0, 2.5, (zb + 8) / 2), k.paint, 1.2))
    k.add(bx("Body_Rear_Fascia", (W - 8, 5, zb - 8), (0, L - 2.5, (zb + 8) / 2), k.paint, 1.2))
    k.add(bx("Body_Underfloor", (W - 6, 80, 2), (0, (arches[0][0] + arches[1][0]) / 2, 9), k.black, 0.4))
    k.add(merge("Grille_Mesh", [bx(f"Gm{i}", (30, 0.6, 0.8), (0, -0.2, 20 + i * 1.6), k.black, 0.2) for i in range(5)]))
    gh = [(70, hw - 4, belt + 0.5), (82, hw - 6.5, 50), (94, hw - 8, 57.5), (128, hw - 8, 57.5), (140, hw - 7, 51), (152, hw - 5, belt + 1.5)]
    rings = [TB.se_ring(y, 0, (belt - 2 + t) / 2, w, (t - belt + 2) / 2, 4.0, 48) for y, w, t in gh]
    k.add(TB.skin("Glass_Windshield", rings[0:3], k.glass))
    k.add(TB.skin("Glass_Side_Windows", rings[2:4], k.glass))
    k.add(TB.skin("Glass_Rear_Window", rings[3:6], k.glass))
    k.add(bx("Body_Roof_Panel", (W - 18, 36, 1.2), (0, 111, 57.9), k.paint, 0.5))
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        k.add(tube(f"Pillar_A_{sd}", [(sx * (hw - 4), 70, belt + 0.5), (sx * (hw - 6.5), 82, 50), (sx * (hw - 8), 94, 57.5)], 1.1, k.paint))
        k.add(tube(f"Pillar_C_{sd}", [(sx * (hw - 8), 128, 57.5), (sx * (hw - 7), 140, 51), (sx * (hw - 5), 152, belt + 1.5)], 1.4, k.paint))
        k.add(bx(f"Pillar_B_{sd}", (1.4, 4, 57.5 - belt), (sx * (hw - 6.6), 111, (57.5 + belt) / 2), k.paint, 0.4))
        for j, (ya, yb) in enumerate(((70, 111), (111, 150))):
            nm = f"Door_{'F' if j == 0 else 'R'}{sd}"
            k.add(TB.slab(f"{nm}_Shell", TB.rrect(yb - ya - 0.6, belt - 13, 2.0, (ya + yb) / 2, (belt + 13) / 2), [], 0.8, k.white, "YZ", sx * (hw - 0.2), sx, 0.3))
            k.add(bx(f"{nm}_Handle", (0.8, 5, 1.2), (sx * (hw + 0.9), yb - 8, belt - 4), k.black, 0.3))
            k.mark(f"Mount_{nm}", (sx * hw, (ya + yb) / 2, 20))
        star = [(91 + (4.5 if i % 2 == 0 else 1.9) * math.cos(math.radians(90 + 36 * i)), 26 + (4.5 if i % 2 == 0 else 1.9) * math.sin(math.radians(90 + 36 * i))) for i in range(10)]
        k.add(TB.slab(f"Decal_Door_Star_{sd}", star, [], 0.15, k.yellow, "YZ", sx * (hw + 0.6), sx, 0.05))
        k.add(tube(f"Mirror_Arm_{sd}", [(sx * (hw - 1), 74, belt + 1), (sx * (hw + 4), 73, belt + 3)], 0.5, k.paint))
        k.add(bx(f"Mirror_{sd}", (3.0, 3.5, 5.5), (sx * (hw + 5.5), 73, belt + 4), k.paint, 1.0))
        k.add(bx(f"Wiper_{sd}", (18, 0.6, 0.6), (sx * 10, 69, belt + 1.2), k.black, 0.2))
        TB.lamp(k, f"Lamp_Head_{sd}", (sx * (hw - 12), 0.0, zb - 4), "-Y", (10, 4), k.lamp, k.paint, 1.4)
        TB.lamp(k, f"Lamp_Turn_Front_{sd}", (sx * (hw - 4.5), 0.0, zb - 4), "-Y", 1.4, k.amber, k.paint, 1.0)
        TB.lamp(k, f"Lamp_Warning_Grille_{sd}", (sx * 20, 0.0, zb - 12), "-Y", (4, 1.4), k.red if sx < 0 else blue, k.black, 1.0)
        TB.lamp(k, f"Lamp_Tail_Stop_{sd}", (sx * (hw - 10), L, zb - 4), "Y", (9, 4), k.red, k.paint, 1.4)
        TB.lamp(k, f"Lamp_Turn_Rear_{sd}", (sx * (hw - 20), L, zb - 4), "Y", 1.6, k.amber, k.paint, 1.0)
    TB.side_markers(k, 10, L - 2, zb - 6, hw, s["length_ft"], k.paint)
    k.add(bx("Lightbar_Police_Base", (48, 11, 2.4), (0, 104, 59.7), k.black, 0.6))
    k.add(merge("Lightbar_Police_Red", [bx(f"Lr{i}", (10.5, 10, 3.0), (-18 + i * 11, 104, 62.4), k.red, 1.0) for i in range(2)]))
    k.add(merge("Lightbar_Police_Blue", [bx(f"Lb{i}", (10.5, 10, 3.0), (7 + i * 11, 104, 62.4), blue, 1.0) for i in range(2)]))
    k.add(merge("Lightbar_Feet", [bx(f"Lf{sx}", (3, 8, 1.4), (sx * 21, 104, 58.6), k.black, 0.3) for sx in (-1, 1)]))
    sp = lz("Spotlight_A_Pillar_L", [(0, 0), (2.4, 0), (2.8, 3), (2.4, 4.2), (0, 4.2)], k.chrome, (0, 0, 0), segs=32)
    sp.rotation_euler = (math.radians(90), 0, 0)
    sp.location = (-(hw - 2) * IN, 74 * IN, (belt + 5) * IN)
    k.add(sp)
    k.add(tube("Spotlight_Handle_Shaft", [(-(hw - 2), 76, belt + 4), (-(hw - 6), 80, belt + 2)], 0.35, k.chrome))
    k.add(merge("Push_Bumper", [tube("Pb0", [(-14, -3, 10), (-14, -5, 30)], 1.1, k.black), tube("Pb1", [(14, -3, 10), (14, -5, 30)], 1.1, k.black),
                                tube("Pb2", [(-14, -4, 17), (14, -4, 17)], 1.0, k.black), tube("Pb3", [(-14, -5, 27), (14, -5, 27)], 1.0, k.black)]))
    k.add(merge("Push_Bumper_Brackets", [bx(f"Pbb{sx}", (3, 6, 3), (sx * 14, 0.5, 13), k.black, 0.4) for sx in (-1, 1)]))
    k.add(bx("Plate_Mount_Rear", (12, 0.6, 6), (0, L + 0.3, zb - 12), k.steel, 0.2))
    k.add(bx("Plate_Mount_Front", (12, 0.6, 6), (0, -0.3, 12), k.steel, 0.2))
    for i, (x, y, z, h) in enumerate(((0, 120, 58.5, 30), (-10, 128, 58.0, 10), (0, 186, belt + 1.2, 28))):
        k.add(merge(f"Antenna_{i + 1}", [lz(f"Ab{i}", cyl_prof(0.7, 1.2), k.black, (x, y, z), segs=16), lz(f"Aw{i}", cyl_prof(0.12, h, 0.04), k.black, (x, y, z + 1.2), segs=8)]))
    seat = make_mat("Fleet_Seat_Cloth", (0.1, 0.1, 0.11, 1), roughness=0.8)
    for sx, nm in ((-1, "Seat_Driver"), (1, "Seat_Passenger")):
        k.add(merge(nm, [bx(f"{nm}c", (21, 20, 5), (sx * 15, 112, 19), seat, 1.5), bx(f"{nm}b", (20, 5, 26), (sx * 15, 122, 34), seat, 1.5)]))
    k.add(merge("Seat_Rear_Bench_Molded", [bx("Rbc", (W - 22, 18, 4), (0, 142, 17), k.black, 1.0), bx("Rbb", (W - 22, 5, 22), (0, 149, 30), k.black, 1.0)]))
    k.add(merge("Partition_Prisoner", [bx("Pt0", (W - 20, 1.2, 14), (0, 128, 22), k.steel, 0.3), bx("Pt1", (W - 20, 0.6, 20), (0, 128, 40), k.glass, 0.2)]))
    k.add(bx("Dash", (W - 14, 12, 7), (0, 78, 32), k.black, 2.0))
    k.add(lz("Steering_Wheel", [(6.2, -0.5), (7.3, -0.5), (7.3, 0.5), (6.2, 0.5)], k.black, (-15, 88, 31), segs=32))
    k.add(bx("Console_Laptop_Mount", (10, 10, 1.0), (0, 96, 30), k.steel, 0.3))
    TB.dash_switches(k, (0, 84.2, 30), ["Switch_Headlamp", "Switch_Hazard", "Switch_Warning", "Switch_Dome"], "Y")
    k.mark("Mount_Driver", (-15, 112, 26))
    k.add(disc("Fuel_Filler_Door", (hw - 0.3, 168, belt - 6), 2.4, 0.4, k.paint, axis="X"))
    k.mark("Port_Fuel", (hw + 1, 168, belt - 6))
    k.mark("Mount_Storage_TRUNK", (0, 180, zb))
    return {"kind": "car", "body": "sedan", "lightbar": "red / blue LED", "partition": True, "push_bumper": True,
            "storage": [{"id": "TRUNK", "mount": "Mount_Storage_TRUNK"}], "tires": {"front": s["axles"][0]["tire"], "rear": s["axles"][-1]["tire"], "tread": fam}}


# Passenger body styles: stations as fractions of overall length.
#   body  (frac, inset_in, top)  lower-body loft; top is "zb+N" (above the arches) or "belt+N"
#   glass (frac, inset_in, f)    greenhouse ring; f = 0 at the belt, 1 at the roof (6 stations: windshield 0-2, sides 2-3, rear 3-5)
#   doors [(front y0, y1), (rear y0, y1)]
PASSENGER = {
    # Cab-forward modern sedan: short hood, long greenhouse (windshield base ~29% of length, rear glass base ~78%).
    # Long cabin: the roof runs back to 68% and the long, laid-back rear glass lands at 86%, so the cabin takes trunk
    # length (short deck); a quarter glass behind the rear door glass, split by a body-colour bar, then the C sail.
    # Wedge profile of the mid-size class: hood rising from the nose to the cowl, belt rising to a deck ~3 in above it.
    # Class proportions read off ref_25 in FOUR views (rounded, nothing traced): side - windshield .257 -> roof .42,
    # roof back to .73, rear glass base .89 on a deck ~belt+3.5, B-pillar .54, quarter glass .69-.75; top - the nose
    # rounds in plan (in ~14 in at the tip, full width ~22 in back), the tail less (~9 in); front/rear - the glass leans
    # in ~27 deg to a ~45 in flat roof, its base ~2.5 in inside the shoulder. "fascia" leans the nose / tail back as
    # they rise (side view) with a rounded lower lip; "gh" sets the greenhouse section; "ends" samples the corners.
    "sedan": {"body": [(0, 16, "zb+4"), (.008, 14, "zb+5.0"), (.02, 10, "belt-5.2"), (.04, 6, "belt-4.7"), (.062, 3.2, "belt-4.2"),
                       (.08, 1.5, "belt-3.8"), (.097, 0.45, "belt-3.4"), (.114, 0, "belt-3.1"), (.17, 0, "belt-2.0"), (.257, 0, "belt-0.5"), (.885, 0, "belt+3.4"), (.935, 0, "belt+3.6"),
                       (.965, 1.2, "belt+3.4"), (.985, 3.8, "belt+2.8"), (1, 7.5, "belt+0.8")],
              "glass": [(.29, 5, 0), (.365, 8, .42), (.445, 9.5, .93), (.765, 10.8, .96), (.82, 10.6, .6), (.885, 7.5, 0)],
              "gh": {"abs": True, "sill": 2.5, "rc": 3.5, "rc_ends": 1.6, "sail_from": 9.0, "sail": 13.0, "sail_cols": 1, "flush": True, "crown": 1.0,
                     "straight_a": True, "lean": {"B": 2.0, "Q": -1.5}},
              "door_curve": True, "door_lean": 1.0, "bumper_ease": 2.2, "valance_paint": True,
          "bottom_sweep": {"front": (1.6, 0.6, 3.0), "rear": (1.9, 1.7, 3.4)}, "rear_bumper_top": 2.6,
          "shoulder": True, "fuel": "square", "repeater": False, "cover_to_arch": False, "shoulder_lamp": True,
          "tail_round": (2.6, 4.5, 1.3), "cover_flush": True, "head_taper": True, "fender_seam": True,
          "car_rims": True, "roof_rail_rear": True, "cover_trim": True, "quarter_tri": (0.6, 1.0),
              "door_frames": False, "door_hinges": True, "handles": "pull", "mirror": "door",
              "smooth_deck": True, "arch_lip": True, "flush_lamps": True, "cabin_kit": True, "wiper_kit": True, "dlo_gaskets": True, "door_seams": True, "tail_datum": 9.0,
              "rear_bumper_ease": 0.7, "skin_tris": True, "quarter_trap": (0.74, 0.40), "tire_inset": 0.75, "slate": (0.14, 0.19, 0.27), "lower_grille": True,
              "antenna": "fin", "clusters": True, "plate_rear": "deck", "front_design": True,
              "ends": (0, .008, .02, .04, .062, .08, .097, .114),
              "fascia": {"front": (7.0, 3.5), "rear": (2.0, 5.0), "side": 2.5, "side_rear": 4.5}, "valance_h": 6.0, "trunk_lid": True,
              "doors": [(.284, .528), (.528, .78)], "rear": "trunk", "quarter": (.69, .75)},
    "hatchback": {"body": [(0, 7, "zb+1.5"), (.015, 2.5, "belt-4"), (.065, .5, "belt-2.5"), (.33, 0, "belt"), (.80, 0, "belt+1"), (.955, 0, "belt+1"), (.985, 2, "belt"), (1, 6, "zb+5")],
                  "glass": [(.33, 4, 0), (.39, 6.5, .6), (.45, 8, 1), (.80, 8, 1), (.895, 7.5, .55), (.955, 6, 0)],
                  "doors": [(.33, .555), (.555, .78)], "rear": "hatch", "quarter": (.735, .79)},
    "wagon": {"body": [(0, 7, "zb+1.5"), (.015, 2.5, "belt-4"), (.06, .5, "belt-2.5"), (.33, 0, "belt"), (.90, 0, "belt+1"), (.97, 0, "belt+1"), (.988, 2, "belt"), (1, 5, "zb+5")],
              "glass": [(.33, 4, 0), (.39, 6.5, .6), (.45, 8, 1), (.925, 8, 1), (.958, 7.5, .6), (.975, 6.5, 0)],
              "doors": [(.33, .55), (.55, .75)], "rear": "hatch", "quarter": (.75, .905)},
    "pickup_crew": {"body": [(0, 5, "belt-6"), (.012, 2, "belt-3"), (.05, .5, "belt-1.5"), (.30, 0, "belt"), (.59, 0, "belt"), (.60, 1, "belt")],
                    "glass": [(.30, 4, 0), (.35, 6, .6), (.40, 7, 1), (.565, 7, 1), (.578, 7, .6), (.588, 6.5, 0)],
                    "doors": [(.30, .445), (.445, .585)], "rear": "bed", "bed_y0": .605},
}


def se_arc(y, cx, cz, hw, hh, z0, p=4.0, n=48):
    """The part of TB.se_ring above z0, open at the bottom: n points from one side over the top to the other (glass
    that ends on the body sill instead of closing into a pane across the cabin)."""
    v = max(-0.999, min(0.999, (z0 - cz) / hh))
    t0 = math.asin(math.copysign(abs(v) ** (p / 2), v))
    pts = []
    for i in range(n):
        t = t0 + (math.pi - 2 * t0) * i / (n - 1)
        c, s = math.cos(t), math.sin(t)
        pts.append((cx + hw * math.copysign(abs(c) ** (2 / p), c), y, cz + hh * math.copysign(abs(s) ** (2 / p), s)))
    return pts


def _pchip(xs, ys):
    """Monotone cubic (Fritsch-Carlson) through (xs, ys): a smooth curve with no overshoot (flat stays flat)."""
    n = len(xs)
    h = [xs[i + 1] - xs[i] for i in range(n - 1)]
    d = [(ys[i + 1] - ys[i]) / h[i] for i in range(n - 1)]
    m = [d[0]] + [0.0 if d[i - 1] * d[i] <= 0 else 3 * (h[i - 1] + h[i]) / ((2 * h[i] + h[i - 1]) / d[i - 1] + (h[i] + 2 * h[i - 1]) / d[i])
                  for i in range(1, n - 1)] + [d[-1]]

    def f(x):
        x = min(max(x, xs[0]), xs[-1])
        i = next((j for j in range(n - 1) if x <= xs[j + 1]), n - 2)
        t = (x - xs[i]) / h[i]
        return ((2 * t ** 3 - 3 * t ** 2 + 1) * ys[i] + (t ** 3 - 2 * t ** 2 + t) * h[i] * m[i]
                + (-2 * t ** 3 + 3 * t ** 2) * ys[i + 1] + (t ** 3 - t ** 2) * h[i] * m[i + 1])
    return f


GH_NS, GH_NC, GH_NT = 7, 6, 13         # greenhouse section points: side wall, roof corner, roof crown (per half)
GH_SAIL = 3                            # crown columns per side (of 12) that belong to the C-pillar sail over the rear glass


def greenhouse(k, st, L, hw, belt, gpts, shell):
    """The whole greenhouse as ONE sealed loft, split by region into flush parts (vehicle contract stages 1-2):
    windshield, A-pillars, roof with side rails, B-pillars, door glass, quarter divider + quarter glass, C-pillar
    sails, rear glass. Section: side wall rising from the door sill (1.2 in inside the body side, seated on the real
    body surface) with tumblehome, a rounded roof corner and a crowned roof. Both end sections sink into the body, so
    the cabin is closed (airtight); pillars are body-colour regions of the same surface, so they always meet the glass.
    Returns the smallest sill x (in) along the cabin, for the cabin cut."""
    from mathutils import Vector as V
    ys = [p[0] for p in gpts]
    f_w, f_z = _pchip(ys, [p[1] for p in gpts]), _pchip(ys, [p[2] for p in gpts])
    y0, ya, yb, y5 = ys[0], ys[2], ys[3], ys[5]
    gh0 = st.get("gh", {})
    if gh0.get("straight_a"):                                          # A-pillar / windshield edge: a straight line
        pw, pz = f_w, f_z
        (wa, za_), (wb2, zb3) = gpts[0][1:], gpts[2][1:]
        f_w = lambda y: wa + (wb2 - wa) * (y - y0) / (ya - y0) if y <= ya else pw(y)    # noqa: E731
        f_z = lambda y: za_ + (zb3 - za_) * (y - y0) / (ya - y0) if y <= ya else pz(y)  # noqa: E731
    f1 = st["doors"][0][1] * L
    q = st.get("quarter")
    rdiv, yc = (q[0] * L, q[1] * L) if q else (yb, yb)
    gh = st.get("gh", {})
    y_door = st["doors"][0][0] * L
    y_sail = y_door + gh["sail"] if "sail" in gh else None             # black mirror patch at the door's front corner
    bands = [(f1 - 1.4, f1 + 1.4, "Pillar_B")] + ([(rdiv - 0.8, rdiv + 0.8, "Pillar_Quarter")] if q else [])
    cuts = sorted({y0, ya, yb, y5, rdiv, yc} | {e for a, b_, _ in bands for e in (a, b_)})
    grid = list(cuts)
    for i in range(int((y5 - y0) / 1.5) + 1):
        y = y0 + i * 1.5
        if min(abs(y - c) for c in cuts) > 0.4:
            grid.append(y)
    grid.sort()

    def zcast(x, y, dflt):
        c = TB.surface_point([shell], (x, y, belt + 40), "Z", 0.0, required=False)
        return c[2] if c else dflt
    rings, sills, frame = [], [], []
    k.gh_frame = frame                                                 # side-wall (sill, glass top) per section
    for y in grid:
        xb = hw - body_inset(st, L, y) - gh.get("sill", 1.2)
        zb_ = zcast(xb, y, belt - 0.5) - 0.3
        zt = max(zcast(0.0, y, belt) - 0.25, zb_ + 0.15) if y in (y0, y5) else max(f_z(y), zb_ + 0.6)
        if gh.get("crown") and ya < y < yb:                            # one arc over the cabin, not a flat deck
            zt += gh["crown"] * math.sin(math.pi * (y - ya) / (yb - ya))
        xs = min(f_w(y), xb - 0.2)
        h = zt - zb_
        rcap = gh.get("rc", 2.5)
        if "rc_ends" in gh:                                            # slim A / C pillars, full rail over the cabin
            w_ = (max(0.0, min(1.0, (y - ya) / 10, (yb - y) / 10)) if gh.get("straight_a")       # constant along the pillars
                  else max(0.0, min(1.0, (y - ya + 6) / 12, (yb + 6 - y) / 12)))
            rcap = gh["rc_ends"] + (rcap - gh["rc_ends"]) * w_
        rc, cr = max(0.25, min(rcap, 0.3 * h)), min(1.0, 0.12 * h)
        rcv = max(0.25, min(gh.get("rc", 2.5), 0.3 * h)) if "rc_ends" in gh else rc   # glass-top line stays even
        zsh = max(zb_ + 0.1, zt - cr - rcv)
        half = [(xb + (xs - xb) * i / (GH_NS - 1), zb_ + (zsh - zb_) * i / (GH_NS - 1)) for i in range(GH_NS)]
        for i in range(1, GH_NC):
            a = math.pi / 2 * i / (GH_NC - 1)
            half.append((xs - rc + rc * math.cos(a), zsh + (zt - cr - zsh) * math.sin(a)))
        xt = xs - rc
        for i in range(1, GH_NT):
            x = xt * (1 - i / (GH_NT - 1))
            half.append((x, zt - cr * (x / max(xt, 1e-6)) ** 2))
        rings.append([(-x, y, z) for x, z in half] + [(x, y, z) for x, z in reversed(half[:-1])])
        sills.append((y, xb))
        frame.append((y, xb, zb_, xs, zsh))
    H = GH_NS + GH_NC - 1 + GH_NT - 1
    leans = [(c, hw_, gh["lean"][key]) for key, c, hw_ in (("B", f1, 1.4), ("Q", rdiv, 0.8))
             if key in gh.get("lean", {}) and (key != "Q" or q)]

    def lean_y(y, t):
        """Pillars between the windows lean (top back for the B-pillar, forward for the quarter divider): shift y by
        lean * height-fraction inside each pillar, fading out over 7 in either side so the glass stretches smoothly."""
        dy = 0.0
        for c, hw_, ln in leans:
            d, inner = abs(y - c), hw_ + 1.0
            wgt = 1.0 if d <= inner else (0.0 if d >= inner + 7 else 0.5 * (1 + math.cos(math.pi * (d - inner) / 7)))
            dy += ln * t * wgt
        return y + dy
    k.gh_lean = lean_y
    if leans:
        nh = len(rings[0]) // 2 + 1
        for r in rings:
            for j, (x, y, z) in enumerate(r):
                hi = j if j < nh else 2 * nh - 2 - j
                t = hi / (GH_NS - 1) if hi < GH_NS - 1 else 1.0
                r[j] = (x, lean_y(y, t), z)

    def part(j, y):
        seg = j if j < H - 1 else 2 * H - 3 - j
        sd = "L" if j < H - 1 else "R"
        zone = "w" if y < ya else ("c" if y < yb else "r")
        if seg < GH_NS - 1:                                            # side wall
            if y_sail is not None and y < y_door + gh.get("sail_from", 0.0):
                return f"Pillar_A_{sd}", k.paint                       # pillar base meets the fender in body colour
            if y_sail is not None and y < y_sail:
                return f"Trim_Mirror_Sail_{sd}", k.black               # small patch the mirror sits on (not a glass triangle)
            for a, b_, nm in bands:
                if a <= y <= b_:
                    return f"{nm}_{sd}", k.paint
            if y > yc:
                return f"Pillar_C_{sd}", k.paint                       # the sail
            if q and y > rdiv:
                return f"Glass_Quarter_{sd}", k.glass
            return "Glass_Side_Windows", k.glass
        if seg < GH_NS - 1 + GH_NC - 1:                                # roof corner
            if zone == "w" and "a_segs" in gh and seg - (GH_NS - 1) >= gh["a_segs"]:
                return "Glass_Windshield", k.glass                     # slim A-pillar: the glass wraps the upper corner
            return ({"w": f"Pillar_A_{sd}", "c": "Body_Roof_Panel", "r": f"{'Body_Roof_Rail_Rear' if st.get('roof_rail_rear') else 'Pillar_C'}_{sd}"}[zone]), k.paint
        if zone == "r" and seg - (GH_NS - 1 + GH_NC - 1) < gh.get("sail_cols", GH_SAIL):          # outer crown: the sail is a broad panel
            return f"{'Body_Roof_Rail_Rear' if st.get('roof_rail_rear') else 'Pillar_C'}_{sd}", k.paint
        return {"w": ("Glass_Windshield", k.glass), "c": ("Body_Roof_Panel", k.paint), "r": ("Glass_Rear_Window", k.glass)}[zone]
    faces = {}
    for r0_, r1_ in zip(rings, rings[1:]):
        ym = (r0_[0][1] + r1_[0][1]) / 2
        for j in range(len(r0_) - 1):
            nm, mat = part(j, ym)
            faces.setdefault((nm, mat), []).append((r0_[j], r0_[j + 1], r1_[j + 1], r1_[j]))
    for (nm, mat), fl in faces.items():
        bm = bmesh.new()
        vmap = {}

        def vert(p):
            key = tuple(round(c, 4) for c in p)
            if key not in vmap:
                vmap[key] = bm.verts.new(V(p) * IN)
            return vmap[key]
        for quad in fl:
            vs = [vert(p) for p in quad]
            if len(set(vs)) < 3:
                continue
            c = sum((V(p) for p in quad), V()) / 4
            nrm = (V(quad[1]) - V(quad[0])).cross(V(quad[3]) - V(quad[0]))
            out = c - V((0, c.y, belt - 12))
            try:
                bm.faces.new(vs if nrm.dot(out) >= 0 else vs[::-1])
            except ValueError:
                pass
        if mat is k.paint or nm.startswith("Trim_"):                   # body-colour / trim regions are real panels
            bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=(-0.5 if gh.get("flush") else 0.5) * IN)   # flush: inward
        k.add(TB._finish(nm, bm, mat))
    if q and st.get("quarter_tri"):
        t0, dq = st["quarter_tri"]
        fr = sorted(frame)

        def fr_at(y):
            for a, b_ in zip(fr, fr[1:]):
                if a[0] <= y <= b_[0]:
                    u = (y - a[0]) / max(b_[0] - a[0], 1e-6)
                    return [p + (r_ - p) * u for p, r_ in zip(a[1:], b_[1:])]
            return list((fr[0] if y < fr[0][0] else fr[-1])[1:])
        ys_, ye_ = rdiv + 0.8, yc + dq
        tl = lambda y: t0 * max(0.0, 1 - (y - ys_) / (ye_ - ys_))  # noqa: E731
        if st.get("quarter_trap"):                                     # a trapezoid: no pinched point at the sail
            qa, qb = st["quarter_trap"]
            tl = lambda y: qa + (qb - qa) * max(0.0, min(1.0, (y - ys_) / max(yc - ys_, 1e-6)))  # noqa: E731
        nu, nv = 12, 6
        for sx in (-1, 1):
            sd = "L" if sx < 0 else "R"
            bm = bmesh.new()
            grid_v = []
            for i in range(nu + 1):
                y = ys_ + (yc - ys_) * i / nu
                xb_, zb2, xs_, zs_ = fr_at(y)
                row = []
                for jv in range(nv + 1):
                    t = tl(y) + (1.02 - tl(y)) * jv / nv
                    p = (sx * (xb_ + (xs_ - xb_) * t + 0.12), lean_y(y, t), zb2 + (zs_ - zb2) * t)
                    row.append(bm.verts.new(V(p) * IN))
                grid_v.append(row)
            for i in range(nu):
                for jv in range(nv):
                    vs = [grid_v[i][jv], grid_v[i + 1][jv], grid_v[i + 1][jv + 1], grid_v[i][jv + 1]]
                    nrm = (vs[1].co - vs[0].co).cross(vs[3].co - vs[0].co)
                    bm.faces.new(vs if nrm.x * sx >= 0 else vs[::-1])
            bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=-0.4 * IN)
            k.add(TB._finish(f"Pillar_C_Front_{sd}", bm, k.paint))
            edge = []
            for i in range(nu + 1):
                y = ys_ + (yc - ys_) * i / nu
                xb_, zb2, xs_, zs_ = fr_at(y)
                t = tl(y)
                edge.append((sx * (xb_ + (xs_ - xb_) * t + 0.2), lean_y(y, t), zb2 + (zs_ - zb2) * t))
            if st.get("quarter_trap"):                                 # flat strip under the panel edge (gasket width)
                bm = bmesh.new()
                ro, ri = [], []
                for i in range(nu + 1):
                    y = ys_ + (yc - ys_) * i / nu
                    xb_, zb2, xs_, zs_ = fr_at(y)
                    hgt = math.hypot(xs_ - xb_, zs_ - zb2)
                    t = tl(y)
                    for lst, tt in ((ro, t), (ri, t - 0.7 / max(hgt, 1.0))):
                        lst.append(bm.verts.new(V((sx * (xb_ + (xs_ - xb_) * tt + 0.1), lean_y(y, tt), zb2 + (zs_ - zb2) * tt)) * IN))
                for i in range(nu):
                    bm.faces.new((ro[i], ro[i + 1], ri[i + 1], ri[i]))
                bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
                bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.05 * IN)
                k.add(TB._finish(f"Trim_Quarter_Edge_{sd}", bm, k.black))
            else:
                k.add(tube(f"Trim_Quarter_Edge_{sd}", edge, 0.12, k.black))
    return sills


def apply_cut(obj, cutter):
    """Boolean-difference cutter out of obj (exact solver), baked into obj's mesh; the cutter is deleted."""
    m = obj.modifiers.new("cut", "BOOLEAN")
    m.operation, m.object, m.solver = "DIFFERENCE", cutter, "EXACT"
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    obj.modifiers.clear()
    obj.data = me
    bpy.data.objects.remove(cutter, do_unlink=True)


def bottom_sweep(objs, y_a, y_e, z_floor, z_top, base, rise, tip, tip_from=0.8):
    """Side-view lower edge of a bumper end: from the wheel arch (y_a) to the bumper end (y_e) the bottom rises in a
    curve (quick base lift off the arch, then rise * s^1.5) and rounds up at the very end (tip * eased square), so the
    bumper never has a flat bottom with a step at the arch. Vertices between z_floor and z_top are compressed toward
    z_top in proportion (the top seam stays put). Returns the (y, z) -> z mapping for parts seated later."""
    def lift(y):
        s_ = (y - y_a) / (y_e - y_a)
        if s_ <= 0.0:
            return 0.0
        s_ = min(1.0, s_)
        return base * min(1.0, s_ / 0.15) + rise * s_ ** 1.5 + tip * max(0.0, (s_ - tip_from) / (1 - tip_from)) ** 2

    def zmap(y, z):
        return z + lift(y) * max(0.0, min(1.0, (z_top - z) / max(z_top - z_floor, 1e-6)))
    for o in objs:
        M, Mi = o.matrix_world.copy(), o.matrix_world.inverted()
        for v in o.data.vertices:
            w = M @ v.co
            z2 = zmap(w.y / IN, w.z / IN)
            if z2 != w.z / IN:
                w.z = z2 * IN
                v.co = Mi @ w
        o.data.update()
    return zmap


def cast_line(k, objs, name, sx, ys, zf, r, mat, out=0.1, gaps=(), shade=None):
    """A body line drawn ON the real surface: each (y, zf(y)) is cast from outside the side onto objs and lifted `out`;
    the line breaks at gaps (door shut lines) and wherever the cast misses. shade=(mat, dz) adds a thin dark line just
    under the bead (the crease's shadow edge, as the reference drawing shows)."""
    f = "-X" if sx < 0 else "X"
    runs, cur = [], []
    ys = sorted(set(list(ys) + [(a + b) / 2 for a, b in gaps]))
    for y in ys:
        c = None if any(a <= y <= b for a, b in gaps) else TB.surface_point(objs, (sx * 70.0, y, zf(y)), f, 0.0, required=False)
        if c is None:
            if len(cur) > 1:
                runs.append(cur)
            cur = []
            continue
        cur.append((c[0] + sx * out, c[1], c[2]))
    if len(cur) > 1:
        runs.append(cur)
    for j, pts in enumerate(runs):
        k.add(tube(f"{name}_{j + 1}", pts, r, mat))
        if shade:
            k.add(tube(f"{name}_Shade_{j + 1}", [(x - sx * out, y, z - shade[1]) for x, y, z in pts], min(0.09, r * 0.5), shade[0]))
    return runs


def fascia_shear(objs, L, rear, s_top, s_bot, z0, zref, zt, span_f=0.12, s_side=0.0, zref_top=None, top_pow=1.6):
    """Lean an end of the car back as it rises (side view) and tuck its lower lip under: every vertex near the end moves
    toward the body centre by dy(z) * fade(distance from the end). dy grows from 0 at zref to s_top at zt (ease-in, so
    the face curves into the hood / deck) and to s_bot at z0 (squared, so the bumper's bottom rounds under)."""
    span = span_f * L
    for o in objs:
        M, Mi = o.matrix_world.copy(), o.matrix_world.inverted()
        for v in o.data.vertices:
            w = M @ v.co
            y, z = w.y / IN, w.z / IN
            d = (L - y) if rear else y
            fade = max(0.0, 1.0 - d / span)
            if fade <= 0.0:
                continue
            zr = zref if zref_top is None else zref_top
            if z >= zr:
                dy = s_top * min(1.0, (z - zr) / max(zt - zr, 1e-6)) ** top_pow
            elif z >= zref:                                            # plumb band between the lip and the lean
                dy = 0.0
            else:
                ramp = min(1.0, (zref - z) / max(zref - z0, 1e-6)) ** 2
                dy = s_bot * ramp
                if s_side:                                             # lower corners curve in (front / rear view)
                    w.x -= math.copysign(s_side * ramp * fade * IN, w.x)
            w.y += (-dy if rear else dy) * fade * IN
            v.co = Mi @ w
        o.data.update()


def seat_lamp(k, objs, name, start, face, size, lens_mat, depth, mount=None):
    """A lamp set into a CURVED surface (rounded, sloped nose / tail, corner side): cast from `start` onto the real
    surface and turn the lamp about Z so its face follows the surface's plan curve across its width (it neither floats
    off nor sinks into the corner). The turned facing is recorded as the lamp's "dir" for the lamp inspection."""
    from mathutils import Matrix, Vector as V
    c = TB.surface_point(objs, start, face, 0.05, required=False)
    if c is None:
        return None
    rest = V(TB._DIR[face])
    along = V((1, 0, 0)) if abs(rest.y) > 0.5 else V((0, 1, 0))         # sample across the lens width
    half = (size[0] / 2 if isinstance(size, (tuple, list)) else size) * 0.8
    pa = TB.surface_point(objs, tuple(V(start) - along * half), face, 0.05, required=False) or c
    pb = TB.surface_point(objs, tuple(V(start) + along * half), face, 0.05, required=False) or c
    t = V((pb[0] - pa[0], pb[1] - pa[1], 0.0))
    nd = V((t.y, -t.x, 0.0)) if t.length > 1e-6 else rest.copy()
    if nd.dot(rest) < 0:
        nd = -nd
    nd.normalize()
    yaw = max(-1.0, min(1.0, math.atan2(rest.x * nd.y - rest.y * nd.x, rest.dot(nd))))
    nh = (Matrix.Rotation(yaw, 3, "Z") @ rest).normalized()
    # tilt to the side-view lean (a sloped nose leans back as it rises): sample above / below the centre
    hh = (size[1] / 2 if isinstance(size, (tuple, list)) else size) * 0.8
    pu = TB.surface_point(objs, tuple(V(start) + V((0, 0, hh))), face, 0.05, required=False)
    pd = TB.surface_point(objs, tuple(V(start) - V((0, 0, hh))), face, 0.05, required=False)
    pitch = 0.0
    if pu and pd:
        v = V(pu) - V(pd)
        pitch = max(-0.6, min(0.6, math.atan2(-v.dot(nh), v.z)))
    axis = nh.cross(V((0, 0, 1))).normalized()
    Rr = Matrix.Rotation(pitch, 4, axis) @ Matrix.Rotation(yaw, 4, "Z")
    parts = TB.lamp(k, name, c, face, size, lens_mat, mount or k.paint, depth)
    R = Matrix.Translation(V(c) * IN) @ Rr @ Matrix.Translation(-V(c) * IN)
    for o in parts:
        o.matrix_world = R @ o.matrix_world
    k.lights[-1]["dir"] = [float(x) for x in (Rr.to_3x3() @ rest)]
    return parts


def wrap_cluster(k, objs, sx, rear, p0, th0, th1, band, segs, n=30, nv=6):
    """A lamp cluster that WRAPS a rounded body corner (end face round onto the side), lying on the real surface.
    Columns are rays fanned in plan from p0 (x, y) inside the corner, at angle th from straight ahead / behind (0) to
    straight out the side (pi/2); each is cast from outside inward onto `objs` at every row height. band(s) -> (z_lo,
    z_hi) gives the outline over s in 0..1 (end face -> side). segs = [(s0, s1, name, lens_mat)]: lenses 0.25 in proud
    and sunk 0.65 in, each in its own <name>_Housing (body colour, 0.5 in larger, sunk 1.2 in), as truck_body.lamp
    sets lamps into the body. Lamps are recorded without a fixed face (the inspection's flat probes do not apply)."""
    from mathutils import Vector as V
    from mathutils.bvhtree import BVHTree
    verts, polys = [], []
    bpy.context.view_layer.update()
    for o in objs:
        off = len(verts)
        verts += [o.matrix_world @ v.co for v in o.data.vertices]
        polys += [[off + i for i in pg.vertices] for pg in o.data.polygons]
    bvh = BVHTree.FromPolygons(verts, polys)
    fy = 1.0 if rear else -1.0

    def at(s, z, off):
        th = th0 + (th1 - th0) * s
        d = V((sx * math.sin(th), fy * math.cos(th), 0.0))
        o = V((p0[0], p0[1], z)) * IN + d * (80 * IN)
        loc, nrm, _, _ = bvh.ray_cast(o, -d, 120 * IN)
        if loc is None:
            return None
        nrm = nrm.normalized()
        if nrm.dot(d) < 0:
            nrm = -nrm
        return loc + nrm * (off * IN), nrm

    def sheet(name, s0, s1, dz, off, thick, mat, dzl=None):
        dzl = dz if dzl is None else dzl
        m = max(3, int(round(n * (s1 - s0))) + 1)
        bm = bmesh.new()
        grid = []
        for i in range(m):
            sv = s0 + (s1 - s0) * i / (m - 1)
            zl, zh = band(min(1.0, max(0.0, sv)))
            col = []
            for j in range(nv):
                h = at(sv, zl - dzl + (zh - zl + dz + dzl) * j / (nv - 1), off)
                col.append(bm.verts.new(h[0]) if h else None)
            grid.append(col)
        for i in range(m - 1):
            for j in range(nv - 1):
                q = (grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1])
                if all(q):
                    f = bm.faces.new(q[::-1] if sx * fy > 0 else q)
        if getattr(k, "flush_lamps", False) and (not name.endswith("_Housing") or getattr(k, "housing_clamp", False)):
            out_dir = V((sx, fy, 0.0)).normalized()
            ebvh = _evaluated_bvh(objs)                                 # the surface as exported (modifiers applied)
            for v in bm.verts:
                loc, nrm, _, _ = ebvh.find_nearest(v.co)
                if loc is None:
                    continue
                nrm = nrm.normalized()
                if nrm.dot(out_dir) < 0:
                    nrm = -nrm
                if (v.co - loc).dot(nrm) > off * IN:
                    v.co = loc + nrm * (off * IN)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        c = sum((v.co for v in bm.verts), V()) / max(1, len(bm.verts))
        if bm.faces and sum((f.normal for f in bm.faces), V()).dot(V((sx, fy, 0))) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thick * IN)
        ob = TB._finish(name, bm, mat)
        k.add(ob)
        return c
    for s0, s1, name, lens in segs:
        ds = 0.5 / max(1.0, 20.0 * (th1 - th0))                       # ~0.5 in of housing ring past each end
        flush = getattr(k, "flush_lamps", False)                       # tucked: lens on the body surface
        pm = getattr(k, "pocket_mat", None)                           # dark pocket: housing ring just above the paint
        sheet(f"{name}_Housing", s0 - ds, s1 + ds, 0.5, (0.02 if pm else -0.1) if flush else 0.08, 1.3, pm or k.paint,
              dzl=getattr(k, "housing_dz_lo", None))
        c = sheet(name, s0, s1, 0.0, 0.08 if flush else 0.25, 0.9, lens)   # flush: 0.08 in, clear of body / bezel
        getattr(k, "lights", None) is None and setattr(k, "lights", [])
        k.lights.append({"lamp": name, "housing_mat": (getattr(k, "pocket_mat", None) or k.paint).name, "at": [float(x / IN) for x in c], "wrap": True})


def apply_cut_mat(obj, cutter):
    """apply_cut, but the new cut faces take the CUTTER's material (a dark pocket / opening, not body paint)."""
    m = obj.modifiers.new("cut", "BOOLEAN")
    m.operation, m.object, m.solver = "DIFFERENCE", cutter, "EXACT"
    m.material_mode = "TRANSFER"
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    obj.modifiers.clear()
    obj.data = me


def front_design(k, L, hw, zb, gc, bz0, belt, y_cowl):
    """Front fascia design of the mid-size class (positions / proportions from the class reference; outlines our own):
    an OPEN grille - a trapezoid opening (wider at the top) cut into the nose as a dark pocket, a dark back plate and
    thin slats across it; two hood creases running from the cowl forward to the grille's top corners; and a line each
    side running from there down past the headlamp's inner end and the grille, round to the lower intake, framing the
    plate (tag) area. Lines are body-colour raised beads cast onto the real surface, so they read as creases."""
    from mathutils import Vector as V
    nose = [o for o in k.parts if o.name in ("Body_Nose_Panel", "Body_Shell")]
    front = nose + [o for o in k.parts if o.name == "Bumper_Front_Cover"]
    zt, zbm, wt, wb = zb + 1.4, zb - 2.2, 14.0, 12.0                     # grille top / bottom z, half-widths (slim slot)
    yc = TB.surface_point(nose, (0, -40, (zt + zbm) / 2), "-Y", 0.0)[1]
    depth = 4.0
    trap = [(-wb, zbm), (wb, zbm), (wt, zt), (-wt, zt)]
    cut = TB.slab("_GrilleCut", TB.offset(trap, 0.0), [], depth + 12, k.black, "XZ", yc - 12, 1, 1.0)
    for o in nose:
        apply_cut_mat(o, cut)
    bpy.data.objects.remove(cut, do_unlink=True)
    k.add(TB.slab("Grille_Back", TB.offset(trap, -0.6), [], 0.6, k.black, "XZ", yc + depth - 0.3, 1, 0.2))
    bar = make_mat("Fleet_Grille_Bar", (0.16, 0.16, 0.17, 1), roughness=0.5)
    slats = []
    for i in range(1, 5):
        z = zbm + (zt - zbm) * i / 5
        w = wb + (wt - wb) * (z - zbm) / (zt - zbm)
        slats.append(bx(f"Gs{i}", (2 * w + 0.6, 1.0, 0.45), (0, yc + 1.6, z), bar, 0.1))
    slats.append(bx("Gsv", (0.6, 1.0, zt - zbm + 0.4), (0, yc + 1.6, (zt + zbm) / 2), bar, 0.1))
    k.add(merge("Grille_Mesh", slats))

    def on_front(x, z, proud=0.18):
        c = TB.surface_point(front, (x, -40, z), "-Y", proud, required=False)
        return c
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        # hood crease: cowl -> grille top corner, riding the hood surface
        hp = []
        for i in range(9):
            t = i / 8
            x = sx * (16.5 + (wt + 1.0 - 16.5) * t)
            y = y_cowl - 3.0 + (yc + 5.0 - (y_cowl - 3.0)) * t
            c = TB.surface_point(nose, (x, y, belt + 40), "Z", 0.12, required=False)
            if c:
                hp.append(c)
        if len(hp) > 2:
            k.add(tube(f"Trim_Hood_Line_{sd}", hp, 0.22, k.paint))
        # fascia line: grille top corner -> down past the lamp / grille side -> round to the lower intake corner
        ctrl = [(wt + 1.0, zt + 1.6), (wt + 1.6, zt - 1.0), (wb + 3.0, zbm - 0.6), (13.5, bz0 + 9.0), (12.4, bz0 + 6.6)]
        fp = []
        for (xa, za), (xb, zb_) in zip(ctrl, ctrl[1:]):
            for i in range(4):
                t = i / 4
                c = on_front(sx * (xa + (xb - xa) * t), za + (zb_ - za) * t)
                if c:
                    fp.append(c)
        c = on_front(sx * ctrl[-1][0], ctrl[-1][1])
        if c:
            fp.append(c)
        if len(fp) > 2:
            k.add(tube(f"Trim_Fascia_Line_{sd}", fp, 0.2, k.paint))


def trunk_lid_lines(k, L, hw, belt, y_glass, objs, mat):
    """Where the trunk opens: a dark shut line across the deck just behind the rear glass, back along both deck edges,
    over the rounded deck edge, stepping inboard round the tail lamps on the rear face, and across below the plate.
    Points are cast onto the real surface along a fan of rays (deck -> rear face), so the line hugs the body."""
    from mathutils import Vector as V
    yc_, zc_ = L - 12.0, belt - 6.0                                   # fan centre inside the tail
    xd, xf = hw - 9.0, hw - 21.0                                      # lid edge on the deck / on the rear face

    def cast(x, phi):
        d = V((0.0, math.sin(phi), math.cos(phi)))
        o = V((x, yc_, zc_)) + d * 60
        return _ray(objs, o, d)

    def _ray(objs_, o, d):
        best = None
        bpy.context.view_layer.update()
        for ob in objs_:
            mi = ob.matrix_world.inverted()
            ok, loc, nrm, _ = ob.ray_cast(mi @ (o * IN), (mi.to_3x3() @ -d).normalized())
            if ok:
                w = ob.matrix_world @ loc
                if best is None or (w - o * IN).length < (best - o * IN).length:
                    best = w
        return tuple(best / IN + d * 0.15) if best is not None else None
    z_deck = belt + 3.0
    phi0 = math.atan2(y_glass + 1.5 - yc_, z_deck - zc_)              # front edge of the lid (behind the glass)
    zdat = getattr(k, "tail_datum_z", None)
    phi1 = math.pi / 2 + (math.atan2(zc_ - (zdat + 0.35), 12.0) if zdat is not None else math.atan2(3.5, 12.0))   # lower edge
    paths = []
    for sx in (-1, 1):
        pts = []
        for i in range(25):
            ph = phi0 + (phi1 - phi0) * i / 24
            t = max(0.0, min(1.0, (ph - 0.55) / 0.6))
            c = cast(sx * (xd + (xf - xd) * t), ph)
            if c:
                pts.append(c)
        if getattr(k, "trunk_stop_z", None) is not None:              # stop on the lamp pocket's top edge
            pts = [p for p in pts if p[2] >= k.trunk_stop_z]
        paths.append((f"Trim_Trunk_Shut_{'L' if sx < 0 else 'R'}", pts))
    front = [c for c in (cast(x, phi0) for x in [-xd + 2 * xd * i / 12 for i in range(13)]) if c]
    low = [c for c in (cast(x, phi1) for x in [-xf + 2 * xf * i / 10 for i in range(11)]) if c]
    paths += [("Trim_Trunk_Shut_Front", front)] + ([] if zdat is not None else [("Trim_Trunk_Shut_Low", low)])   # datum = bumper line
    for nm, pts in paths:
        if len(pts) > 2:
            k.add(tube(nm, pts, 0.16, mat))


DOOR_OUT = 0.18   # in: door outer face over the body side (hw) at the shoulder


def door_bulge(z, belt, zd):
    """cand_7: gentle tumblehome only (0.25 in toward the window line above the shoulder crease, flat below)."""
    zs = belt - 8.0
    return -0.25 * min(1.0, (z - zs) / max(belt - zs, 1e-6)) ** 2 if z >= zs else 0.0


def _door_bulge_c6(z, belt, zd):
    """Door section of the class: fullest at the shoulder crease (belt - 8 in), tucking in 0.8 in toward the window
    line (tumblehome) and 0.5 in toward the door bottom. Returns the x offset (in, <= 0) from the full side."""
    zs = belt - 8.0
    if z >= zs:
        return -0.8 * min(1.0, (z - zs) / max(belt - zs, 1e-6)) ** 2
    return -0.5 * min(1.0, (zs - z) / max(zs - zd, 1e-6)) ** 2


def curved_door(k, name, outline, sx, hw, belt, zd, mat):
    """Door skin that follows the body section (door_bulge), meshed to the outline itself: rows of constant z, each
    spanning the outline's own y extent at that height (no boolean: the arch cut is a smooth curve, not the 2 x 1 in
    grid stair steps the exact intersect left round the rear arch), 0.8 in thick."""
    from mathutils import Vector as V
    n = len(outline)
    zs_ = [p_[1] for p_ in outline]
    z_lo, z_hi = min(zs_), max(zs_)

    def span(z):
        ys = []
        for i in range(n):
            (y_a, z_a), (y_b, z_b) = outline[i], outline[(i + 1) % n]
            if z_a != z_b and (z_a - z) * (z_b - z) <= 0:
                ys.append(y_a + (y_b - y_a) * (z - z_a) / (z_b - z_a))
        return (min(ys), max(ys)) if len(ys) >= 2 else None
    nz = max(8, int((z_hi - z_lo) / 0.5))
    ny = max(8, int((max(p_[0] for p_ in outline) - min(p_[0] for p_ in outline)) / 1.5))
    bm = bmesh.new()
    grid = []
    for j in range(nz + 1):
        z = z_lo + 1e-3 + (z_hi - z_lo - 2e-3) * j / nz
        sp = span(z)
        if sp is None:
            continue
        x = sx * (hw + DOOR_OUT + door_bulge(z, belt, zd))
        grid.append([bm.verts.new(V((x, sp[0] + (sp[1] - sp[0]) * i / ny, z)) * IN) for i in range(ny + 1)])
    for r0, r1 in zip(grid, grid[1:]):
        for i in range(ny):
            bm.faces.new((r0[i], r0[i + 1], r1[i + 1], r1[i]))
    bm.normal_update()
    if sum(f.normal.x for f in bm.faces) * sx < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.8 * IN)
    if max(abs(v.co.x) for v in bm.verts) / IN > hw + DOOR_OUT + 0.05:      # thickness must go INTO the body
        for v in bm.verts:
            if abs(v.co.x) / IN > hw + DOOR_OUT + 0.05:
                v.co.x -= sx * 1.6 * IN
    k.add(TB._finish(name, bm, mat))


def lean_edge(outline, y_edge, lean, belt, zd):
    """Slant one door edge (the shut line under the B-pillar): points near y_edge move by lean at the door bottom,
    0 at the belt, continuing the pillar's slant down the door."""
    return [(y + lean * (z - belt) / max(belt - zd, 1e-6) if abs(y - y_edge) < 2.5 else y, z) for y, z in outline]


DOOR_LIP = 3.0    # in: body-colour wheel-arch lip left between a door's arch cut and the arch opening
ARCH_GAP = 1.6    # in: wheel-arch opening radius over the tire radius (class reference ~1.5 in; gate minimum 0.75)


def wheel_liners(k, arches, hw, tires_w, mat, z_low=None):
    """Black wheel-well liners: a half-round tunnel inside every arch from the tire's inner side out to the skirt,
    so the wells read dark (as on real cars) instead of showing the body and suspension through the gap."""
    from mathutils import Vector as V
    for i, ((yc, Ra, R), tw) in enumerate(zip(arches, tires_w)):
        rad = Ra + 0.3
        for sx in (-1, 1):
            x_in, x_out = hw - 1.8 - tw - 4.5, hw - 1.0
            bm = bmesh.new()
            n = 24
            # below the hub too (down to the skirt line), so no light shows between the tire and the arch edge
            a_lo = math.asin(max(0.0, min(0.9, (R - z_low) / rad))) if z_low is not None else 0.0
            angs = [-a_lo + (math.pi + 2 * a_lo) * j / n for j in range(n + 1)]
            rows = []
            for x in (x_in, x_out):
                rows.append([bm.verts.new(V((sx * x, yc + rad * math.cos(a), R + rad * math.sin(a))) * IN) for a in angs])
            for j in range(n):
                bm.faces.new((rows[0][j], rows[0][j + 1], rows[1][j + 1], rows[1][j]))
            if z_low is not None:                                      # inner wall closes the well inboard
                bm.faces.new(rows[0])
            bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.3 * IN)
            k.add(TB._finish(f"Body_Wheel_Liner_{pos_tag('straight', i)}_{'L' if sx < 0 else 'R'}", bm, mat))


def door_outline(y0, y1, z0, z1, arches, gap=0.8, rc=2.0):
    """Door skin outline (y, z), counter-clockwise: a rounded rectangle whose lower corners curve round any wheel arch
    they reach (front arch bites the leading corner, rear arch the trailing one), `gap` in clear of the arch lip, the
    way production doors follow the wheel well instead of covering the wheel."""
    lead, trail = [(y0, z0)], [(y1, z0)]
    for yc, R, zc in arches:
        Rg = R + gap
        dz = z0 - zc
        if abs(dz) >= Rg:
            continue
        if yc < y0 < yc + Rg:                                     # front arch: leading edge -> down round the arch
            a0 = math.degrees(math.acos((y0 - yc) / Rg))
            a1 = math.degrees(math.atan2(dz, math.sqrt(Rg * Rg - dz * dz)))
            lead = TB.arc(yc, zc, Rg, a0, a1, 14)
        if yc - Rg < y1 < yc:                                     # rear arch: bottom edge -> up round the arch
            a0 = math.degrees(math.atan2(dz, -math.sqrt(Rg * Rg - dz * dz))) % 360
            a1 = math.degrees(math.acos((y1 - yc) / Rg))
            trail = TB.arc(yc, zc, Rg, a0, a1, 14)
    top = TB.arc(y1 - rc, z1 - rc, rc, 0, 90, 5) + TB.arc(y0 + rc, z1 - rc, rc, 90, 180, 5)
    return lead + trail + top


def body_inset(st, L, y):
    """How far the lower-body loft sits in from the full half-width at y (piecewise linear over the style's rings)."""
    pts = [(f * L, ins) for f, ins, _ in st["body"]]
    for (ya, ia), (yb, ib) in zip(pts, pts[1:]):
        if ya <= y <= yb:
            return ia + (ib - ia) * (y - ya) / max(yb - ya, 1e-6)
    return pts[-1][1] if y > pts[-1][0] else pts[0][1]


def _end_ys(st, L, rear):
    """Distances from the end the end panel / cover outline is sampled at."""
    if rear and st.get("cover_flush"):
        return [d * L for d in (0, .006, .015, .025, .035, .05, .065, .114)]
    return [f * L for f in st.get("ends", (0, .015, .06, .11))]


def _end_inset(st, L, d, rear):
    """Corner inset at distance d from the end: the front stations, or (cover_flush) the shell's own tail stations."""
    if not (rear and st.get("cover_flush")):
        return body_inset(st, L, d)
    pts = [((1 - f) * L, ins) for f, ins, _ in reversed(st["body"]) if f >= 0.8]
    for (da, ia), (db, ib) in zip(pts, pts[1:]):
        if da <= d <= db:
            return ia + (ib - ia) * (d - da) / max(db - da, 1e-6)
    return pts[-1][1] if d > pts[-1][0] else pts[0][1]


def bumper_cover(k, name, st, L, hw, z0, z1, rear, mat, trim, y_end=None):
    """Wrap-around bumper cover as its own part: a U in top view that follows the body corners 0.6 in proud, a dark
    shut line along its top edge where it meets the body, and a black lower valance under it."""
    ys = _end_ys(st, L, rear)
    proud = 0.15 if (rear and st.get("tail_round")) else 0.6
    sp = 0.08 if (rear and st.get("cover_flush")) else (0.3 if st.get("cover_trim") else 0.6)   # side stand-off over the skirt / quarter
    side = [(hw - _end_inset(st, L, y, rear) + sp, y - proud if y == 0 else y) for y in ys]  # right side, front -> back
    if y_end is not None and y_end > side[-1][1] + 0.5:                 # run the cover back to the wheel arch
        side.append((hw - _end_inset(st, L, y_end, rear) + sp, y_end))
    inner = [(x - 2.6, y + 2.0) for x, y in side[:-1]] + [(side[-1][0] - 2.6, side[-1][1])]
    outer = [(-x, y) for x, y in reversed(side)] + side                                     # left back -> front -> right back
    inn = [(-x, y) for x, y in reversed(inner)] + inner
    loop = outer + list(reversed(inn))
    if rear:
        loop = [(x, L - y) for x, y in reversed(loop)]
    k.add(TB.slab(f"{name}_Cover", loop, [], z1 - z0, mat, "XY", z0, 1,
                  st.get("rear_bumper_ease", st.get("bumper_ease", 0.9)) if rear else st.get("bumper_ease", 0.9)))
    k.add(TB.slab(f"{name}_Shut_Line", TB.offset(loop, -0.12), [], 0.35, trim, "XY", z1 - 0.05, 1, 0.1))
    vh = st.get("valance_h", 2.6)                                      # taller = a two-tone lower bumper band
    k.add(TB.slab(f"{name}_Valance", TB.offset(loop, 0.5 if vh <= 2.6 else 0.0), [], vh, mat if st.get("valance_paint") else trim, "XY", z0 - 2.4, 1, 0.4 if vh <= 2.6 else 1.2))


def _triangulate_skin(objs):
    """Triangulate skin panels in place (BEAUTY), so what later parts are cast onto is exactly what the GLB holds."""
    for o in objs:
        b = bmesh.new()
        b.from_mesh(o.data)
        bmesh.ops.triangulate(b, faces=b.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
        b.to_mesh(o.data)
        b.free()
        o.data.update()


def _loft(name, pts, nrms, prof, mat):
    """Closed section swept along a surface path: pts / nrms in inches; prof(i) -> [(u, v)], u across the path (in the
    surface), v along the surface normal. Ends capped."""
    from mathutils import Vector as V
    bm = bmesh.new()
    rings = []
    for i, p in enumerate(pts):
        t = (V(pts[min(i + 1, len(pts) - 1)]) - V(pts[max(i - 1, 0)])).normalized()
        n = V(nrms[i])
        n = (n - t * n.dot(t)).normalized()
        b = t.cross(n).normalized()
        rings.append([bm.verts.new((V(p) + b * u + n * v) * IN) for u, v in prof(i)])
    m = len(rings[0])
    for r0, r1 in zip(rings, rings[1:]):
        for j in range(m):
            bm.faces.new((r0[j], r0[(j + 1) % m], r1[(j + 1) % m], r1[j]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return TB._finish(name, bm, mat)


def wiper_kit(k, st, L):
    """US sedan wipers (class lessons, low poly): a black cowl / vent strip across the windshield base, two pivots on it,
    tapered arms and slim blades with a curved (pentagon) section resting on the glass in the park position. Pivots on
    the driver side of each half, blades parked pointing away from the driver (driver at -X in the build frame)."""
    from mathutils import Vector as V
    P = {o.name: o for o in k.parts if o.type == "MESH"}
    bvh = _evaluated_bvh([P[n] for n in ("Body_Shell", "Glass_Windshield") if n in P])
    y0 = st["glass"][0][0] * L

    def hit(x, y):
        loc, nrm, _, _ = bvh.ray_cast(V((x, y, 400.0)) * IN, V((0, 0, -1)), 800 * IN)
        if loc is None:
            return None
        nrm = nrm.normalized()
        return loc / IN, (nrm if nrm.z >= 0 else -nrm)
    # cowl: a strip over the hood / glass junction, 0.1 in proud, 0.3 in deep
    xs_ = [-(28.0) + 56.0 * i / 40 for i in range(41)]
    rows = [y0 - 3.4, y0 - 2.2, y0 - 1.0, y0 + 0.4]
    bm = bmesh.new()
    grid = []
    for y in rows:
        row = []
        for x in xs_:
            h = hit(x, y)
            row.append(bm.verts.new((h[0] + h[1] * 0.1) * IN) if h else None)
        grid.append(row)
    for r0, r1 in zip(grid, grid[1:]):
        for i in range(len(xs_) - 1):
            q = (r0[i], r0[i + 1], r1[i + 1], r1[i])
            if all(q):
                bm.faces.new(q)
    bm.normal_update()
    if bm.faces and sum(f.normal.z for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.3 * IN)
    k.add(TB._finish("Trim_Cowl_Vent", bm, k.black))
    # vent slots: short raised ribs across the front half of the cowl
    for i in range(12):
        x = -20.0 + 40.0 * i / 11
        h = hit(x, y0 - 2.8)
        if h:
            k.add(bx(f"Trim_Cowl_Rib_{i + 1}", (0.3, 1.2, 0.2), tuple(h[0] + h[1] * 0.24), k.black, 0.06))
    ds = -1.0
    for i, (xp, xa, xb, yb_) in enumerate(((ds * 23.0, ds * 21.5, ds * 0.5, y0 + 2.7), (ds * -1.5, ds * -3.0, ds * -21.5, y0 + 2.2))):
        hp = hit(xp, y0 - 1.9)
        if hp is None:
            continue
        pc = hp[0]
        k.add(merge(f"Wiper_Pivot_{i + 1}", [lz(f"Wpb{i}", cyl_prof(1.0, 0.5), k.black, (pc.x, pc.y, pc.z - 0.1), segs=16),
                                             lz(f"Wpc{i}", cyl_prof(0.6, 1.1), k.black, (pc.x, pc.y, pc.z - 0.1), segs=16)]))
        # blade: lies along the glass 2-3 in above the cowl edge, its spine 0.5 in off the glass
        bp, bn = [], []
        for j in range(17):
            h = hit(xa + (xb - xa) * j / 16, yb_ + 0.25 * j / 16)
            if h:
                bp.append(h[0])
                bn.append(h[1])
        if len(bp) > 2:
            sec = [(-0.32, 0.03), (0.32, 0.03), (0.22, 0.28), (0.0, 0.52), (-0.22, 0.28)]
            k.add(_loft(f"Wiper_Blade_{i + 1}", bp, bn, lambda j: sec, k.black))
        # arm: from the pivot cap up over the glass to the blade middle, tapering 0.85 -> 0.45 in, lifted 1.0 -> 0.6 in
        xm, ym = (xa + xb) / 2, yb_ + 0.12
        ap, an = [], []
        nA = 14
        for j in range(nA + 1):
            u = j / nA
            x = xp + (xm - xp) * u
            y = (y0 - 1.9) + (ym - (y0 - 1.9)) * min(1.0, u * 1.8)
            h = hit(x, y)
            if h:
                lift = 1.05 - 0.45 * u
                ap.append(h[0] + h[1] * lift)
                an.append(h[1])
        if len(ap) > 2:
            def asec(j, n_=len(ap)):
                w = 0.42 - 0.2 * j / max(1, n_ - 1)
                return [(-w, -0.2), (w, -0.2), (w * 0.8, 0.2), (-w * 0.8, 0.2)]
            k.add(_loft(f"Wiper_Arm_{i + 1}", ap, an, asec, k.black))


def glass_gaskets(k, names, w=0.7, lift=0.08, th=0.05):
    """A flat dark gasket round every opening of each glass part: the part's own boundary loops (edges with one face),
    each vertex stepped w in into the glass along the surface (mitred) and lifted `lift` off it, 0.05 in thick. The
    glass then always ends inside one even frame (no tubes floating off the curve, no gaps at the pillar corners)."""
    from mathutils import Vector as V
    for o in [p for p in k.parts if p.name in names]:
        src_bm = bmesh.new()
        src_bm.from_mesh(o.data)
        src_bm.transform(o.matrix_world)
        src_bm.normal_update()
        bed = [e for e in src_bm.edges if len(e.link_faces) == 1]
        adj = {}
        for e in bed:
            a, b = e.verts
            adj.setdefault(a, []).append((b, e))
            adj.setdefault(b, []).append((a, e))
        used, loops = set(), []
        for e in bed:
            if e in used:
                continue
            used.add(e)
            lp = list(e.verts)
            while True:
                nxt = next(((v2, e2) for v2, e2 in adj[lp[-1]] if e2 not in used), None)
                if nxt is None:
                    break
                used.add(nxt[1])
                if nxt[0] is lp[0]:
                    break
                lp.append(nxt[0])
            if len(lp) > 3:
                loops.append(lp)
        out = bmesh.new()
        for lp in loops:
            n_ = len(lp)
            inner, outer = [], []
            for i, v in enumerate(lp):
                dirs = []
                for a, b in ((lp[i - 1], v), (v, lp[(i + 1) % n_])):
                    e = src_bm.edges.get((a, b))
                    if e is None or not e.link_faces:
                        continue
                    f = e.link_faces[0]
                    t = (b.co - a.co).normalized()
                    d = f.calc_center_median() - (a.co + b.co) / 2
                    d = (d - t * d.dot(t))
                    if d.length > 1e-9:
                        dirs.append(d.normalized())
                d = sum(dirs, V()) if dirs else V((0, 0, 0))
                if d.length < 1e-9:
                    d = V((0, 0, 0))
                else:
                    cosh = max(0.5, d.normalized().dot(dirs[0]))
                    d = d.normalized() / cosh
                nrm = v.normal.normalized()
                outer.append(out.verts.new(v.co + nrm * (lift * IN)))
                inner.append(out.verts.new(v.co + d * (w * IN) + nrm * (lift * IN)))
            for i in range(n_):
                j = (i + 1) % n_
                try:
                    out.faces.new((outer[i], outer[j], inner[j], inner[i]))
                except ValueError:
                    pass
        src_bm.free()
        if not out.faces:
            out.free()
            continue
        bmesh.ops.recalc_face_normals(out, faces=out.faces[:])
        bmesh.ops.solidify(out, geom=out.faces[:], thickness=th * IN)
        k.add(TB._finish("Trim_Gasket_" + o.name[len("Glass_"):], out, k.black))


def door_seam(k, name, ol, sx, hw, belt, zd, curved, inset=0.1, r=0.1):
    """One dark shut line round a door (front edge, bottom / arch cut, rear edge; not the top under the glass gasket),
    on the door's outer edge, so the panel step reads as a single clean seam."""
    from mathutils import Vector as V
    n = len(ol)
    ins = TB.offset(ol, inset)
    keep = [p[1] <= belt - 0.7 for p in ol]
    if all(keep):
        run = list(range(n))
    else:
        start = next(i for i in range(n) if not keep[i] and keep[(i + 1) % n]) + 1
        run = []
        for t in range(n):
            i = (start + t) % n
            if not keep[i]:
                break
            run.append(i)
    xo = lambda z: sx * (hw + DOOR_OUT + (door_bulge(z, belt, zd) if curved else 0.0))  # noqa: E731
    pts = [(xo(ins[i][1]), ins[i][0], ins[i][1]) for i in run]
    dense = []
    for a, b in zip(pts, pts[1:]):
        m = max(1, int((V(b) - V(a)).length / 2.0))
        for t in range(m):
            u = t / m
            y, z = a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u
            dense.append((xo(z), y, z))
    if pts:
        dense.append(pts[-1])
    if len(dense) > 1:
        k.add(tube(name, dense, r, k.black))


def passenger(aid, k, s):
    """Unbadged civilian car: lower-body loft, skirts with wheel arches, tinted greenhouse with A/B/C pillars and roof
    panel, 4 door shells with handles, fascias, grille, FMVSS 108 lamps + side markers, mirrors, wipers, plates, antenna,
    fuel door, dash + wheel + seats; a crew-cab pickup adds an open bed (floor, sides, wheel wells, tailgate)."""
    st = PASSENGER[s["body"]]
    k.car_rims = bool(st.get("car_rims"))
    L, W, H = s["length_ft"] * 12, s["width_in"], s["height_ft"] * 12
    k.flush_lamps = bool(st.get("flush_lamps"))
    globals()["_FLUSH_ACTIVE"] = k.flush_lamps
    hw = W / 2
    fam = s["tread"]
    arches = []
    for i, a in enumerate(s["axles"]):
        trk = (W - TIRE[a["tire"]]["w_in"] - 2 * st["tire_inset"]) if "tire_inset" in st else None
        r = axle(k, pos_tag("straight", i), a, a["x_ft"] * 12, W, fam, track_in=trk)
        arches.append((a["x_ft"] * 12, r + ARCH_GAP, r))
    zb = max(r + zc for _, r, zc in arches) + 0.6
    for i, (ya_, _r, R_) in enumerate(arches):                    # struts: suspension hangers up into the body
        for sx in (-1, 1):
            k.add(tube(f"Suspension_{pos_tag('straight', i)}_Strut_{'L' if sx < 0 else 'R'}",
                       [(sx * 17, ya_ - 4, R_ + 5.5), (sx * 17, ya_ - 4, zb + 1.2)], 1.3, k.steel))
    belt, roof = s["belt_in"], H - 1.6
    gc = s.get("ground_clear_in", 7.0)
    # Cabin fit for the base avatar: cushion top + seated head height + margin, measured to the roof panel's underside
    # (0.7 in below the glass top; +0.1 in so the vehicle gate's ray never lands on the limit).
    cushion = zb - 9.9
    need_roof = cushion + (AVATAR_FIT["seated_head_above_cushion_ft"] + AVATAR_FIT["headroom_margin_ft"]) * 12 + 0.8
    roof_raise = max(0.0, need_roof - roof)
    roof += roof_raise

    def top(expr):                                             # "zb+1.5" / "belt-4" / "belt" -> inches
        m = re.fullmatch(r"(zb|belt)([+-][\d.]+)?", expr)
        return {"zb": zb, "belt": belt}[m[1]] + float(m[2] or 0)
    k.add(TB.skin("Body_Shell", [TB.se_ring(f * L, 0, (zb + top(t)) / 2, hw - ins, (top(t) - zb) / 2, 6.0, 48) for f, ins, t in st["body"]], k.paint))
    # Side skirts run between the bumpers / end panels (which shape the rounded corners), always clear of the arches.
    sk0 = min(0.11 * L, arches[0][0] - arches[0][1] - 1.0)
    sk1 = L - 1.0 if st["rear"] == "bed" else max(L - 0.11 * L, arches[-1][0] + arches[-1][1] + 1.0)
    for sx in (-1, 1):
        skirt(k, f"Body_Skirt_{'L' if sx < 0 else 'R'}", sk0, sk1, gc, zb + 1.0, sx * (hw - 0.9), sx, arches, k.paint)
    wheel_liners(k, arches, hw, [TIRE[a["tire"]]["w_in"] for a in s["axles"]], k.black, z_low=gc + 0.5)
    if st.get("arch_lip"):
        for i, (ya_, ro_, R_) in enumerate(arches):
            for sx in (-1, 1):
                pts = [(sx * (hw - 0.1), ya_ + (ro_ + 0.45) * math.cos(math.radians(a)), R_ + (ro_ + 0.45) * math.sin(math.radians(a)))
                       for a in range(14, 167, 6)]
                k.add(tube(f"Trim_Arch_Lip_{'F' if i == 0 else 'R'}{'L' if sx < 0 else 'R'}", pts, 0.32, k.paint))
    bz0, bz1 = gc + 2.4, zb - 6.0
    bumper_cover(k, "Bumper_Front", st, L, hw, bz0, bz1, False, k.chrome if st["rear"] == "bed" else k.paint, k.black,
                 y_end=(arches[0][0] - arches[0][1] - 0.4) if st.get("cover_to_arch") else None)
    if st.get("lower_grille"):                                          # trapezoid lower grille, wider at the bottom
        lg = [(-17.0, bz0 + 1.6), (17.0, bz0 + 1.6), (12.0, bz0 + 7.4), (-12.0, bz0 + 7.4)]
        k.add(merge("Bumper_Front_Intake", [TB.slab("Lg0", lg, [], 0.8, k.black, "XZ", -1.15, 1, 0.5)]
                    + [bx(f"Lg{i}", (2 * (17.0 - 5.0 * i / 4) - 1.5, 0.5, 0.4), (0, -1.5, bz0 + 1.6 + 5.8 * i / 4), k.chrome, 0.1) for i in (1, 2, 3)]))
    else:
        k.add(bx("Bumper_Front_Intake", (24.0 if st.get("front_design") else W * 0.52, 0.8, 4.4), (0, -0.75, bz0 + 4.2), k.black, 0.6))
    # Nose / tail panels between the bumper top and the body loft: what the head and tail lamps (and their side wraps)
    # are set into, following the body's corner shape.
    def end_panel(name, rear):
        ys = _end_ys(st, L, rear)
        side = [(hw - _end_inset(st, L, y, rear) - (0.25 if rear and st.get("cover_flush") else 0.0), y) for y in ys]   # backing inside the cover
        loop = [(-x, y) for x, y in reversed(side)] + side
        if rear:
            loop = [(x, L - y) for x, y in reversed(loop)]
        k.add(TB.slab(name, loop, [], zb + 1.5 - bz1, k.paint, "XY", bz1, 1, 0.8))
    end_panel("Body_Nose_Panel", False)
    if st["rear"] != "bed":
        end_panel("Body_Tail_Panel", True)
    if st["rear"] == "bed":
        k.add(bx("Bumper_Rear_Step", (W - 2.0, 6, 6), (0, L + 1.5, gc + 6), k.chrome, 1.2))      # spans to the skirt ends
    else:
        bumper_cover(k, "Bumper_Rear", st, L, hw, bz0 + st.get("rear_lift", 0.0), (belt - st["tail_datum"]) if st.get("tail_datum") else bz1 + st.get("rear_bumper_top", 0.0), True, k.paint, k.black,
                     y_end=(L - (arches[-1][0] + arches[-1][1] + 1.0)) if st.get("cover_flush") else None)
    k.add(bx("Body_Underfloor", (W - 2.4, arches[1][0] - arches[0][0] - 30, 2), (0, (arches[0][0] + arches[1][0]) / 2, gc + 1), k.black, 0.4))
    gw = 30 if s["body"] != "pickup_crew" else W - 26
    if not st.get("front_design"):
        k.add(merge("Grille_Mesh", [bx(f"Gm{i}", (gw, 0.6, 0.8), (0, -0.2, zb - 5.2 + i * 1.25), k.black, 0.2) for i in range(5)]))
    fa = st.get("fascia")
    if fa:                                                             # sloped nose / tail, rounded lower lips
        fascia_shear([o for o in k.parts if o.name in ("Body_Shell", "Body_Nose_Panel", "Grille_Mesh") or o.name.startswith("Bumper_Front")],
                     L, False, *fa["front"], z0=gc, zref=bz0 + 5.0, zt=zb + 4.0, s_side=fa.get("side", 0.0))
        fascia_shear([o for o in k.parts if o.name in ("Body_Shell", "Body_Tail_Panel") or o.name.startswith("Bumper_Rear")],
                     L, True, *((st["tail_round"][0], fa["rear"][1]) if st.get("tail_round") else fa["rear"]),
                     z0=gc + st.get("rear_lift", 0.0), zref=bz0 + 5.0 + st.get("rear_lift", 0.0), zt=belt + 3.5,
                     s_side=fa.get("side_rear", fa.get("side", 0.0)),
                     zref_top=(belt - st["tail_datum"] + st["tail_round"][1]) if st.get("tail_round") and st.get("tail_datum") else None,
                     top_pow=st["tail_round"][2] if st.get("tail_round") else 1.6)
    zmap_f = zmap_r = (lambda y, z: z)  # noqa: E731
    bs = st.get("bottom_sweep")
    if bs:                                                             # bumper bottoms curve up from the arch to the end
        low = lambda pre: [o for o in k.parts if o.name.startswith(pre)]  # noqa: E731
        zmap_f = bottom_sweep(low("Bumper_Front") + low("Body_Skirt") + low("Body_Nose_Panel"), arches[0][0] - arches[0][1], 0.0, gc, bz1, *bs["front"])
        zmap_r = bottom_sweep(low("Bumper_Rear") + low("Body_Skirt") + low("Body_Tail_Panel"), arches[-1][0] + arches[-1][1], L, gc,
                              bz1 + st.get("rear_bumper_top", 0.0), *bs["rear"])
    if st.get("skin_tris"):                                            # cast onto the triangles that export
        _triangulate_skin([o for o in k.parts if o.name.startswith(("Body_Shell", "Body_Nose_Panel", "Body_Tail_Panel", "Bumper_"))])
    if st.get("front_design"):
        front_design(k, L, hw, zb, gc, bz0, belt, st["glass"][0][0] * L)
    front_objs = [o for o in k.parts if o.name in ("Body_Nose_Panel", "Bumper_Front_Cover", "Body_Shell")]
    fcov = [o for o in k.parts if o.name == "Bumper_Front_Cover"]
    for sx in (-1, 1):                                                 # fog lamps set into the bumper corners
        tall_v = st.get("valance_h", 2.6) > 2.6                         # fog lamps sit in the dark lower band
        seat_lamp(k, fcov + ([o for o in k.parts if o.name == "Bumper_Front_Valance"] if tall_v else []), f"Lamp_Fog_{'L' if sx < 0 else 'R'}",
                  (sx * (hw - (11.5 if fa else 10)), -40.0, zmap_f(3.0, gc + 3.2) if tall_v else bz0 + 4.2), "-Y", 1.2 if fa else 1.5, k.lamp, 0.8, k.black)
    # Roomier greenhouse: less tumblehome above the belt (base insets kept so the glass still meets the body).
    gpts = [(f * L, hw - (ins if g == 0 or st.get("gh", {}).get("abs") else ins * 0.68), belt + 0.5 + g * (roof - belt - 0.5)) for f, ins, g in st["glass"]]
    shell = next(o for o in k.parts if o.name == "Body_Shell")
    sills = greenhouse(k, st, L, hw, belt, gpts, shell)
    if st.get("dlo_gaskets"):
        glass_gaskets(k, ("Glass_Windshield", "Glass_Rear_Window", "Glass_Side_Windows", "Glass_Quarter_L", "Glass_Quarter_R"))
    ya, yb = gpts[2][0], gpts[3][0]
    (f0, f1), (r0, r1) = [(a * L, b * L) for a, b in st["doors"]]
    # The rear door never runs past the wheel: it ends over the front of the rear arch, and its trailing corner
    # follows the arch DOOR_LIP in clear, leaving the arch lip to the rear quarter panel (production practice).
    r1 = min(r1, arches[-1][0] - 0.3 * (arches[-1][1] + DOOR_LIP))
    zd = s.get("door_bottom_in", 13.0)
    # Open cabin (vehicle contract stage 1): the body loft is solid from the arch tops to the belt, so the passenger
    # compartment is cut out of it from the dash to the rear seat back, leaving a sill under the glass's lower edge;
    # a floor at the seat-base height, a firewall and a rear bulkhead close it between the skirts.
    cy0 = f0 + 2.0
    cy1 = min(gpts[4][0] + 4.0, arches[-1][0] - arches[-1][1] - 2.0)
    gx = min(x for y, x in sills if cy0 <= y <= cy1) - 1.3          # leaves a sill under the glass base
    floor_z = zb - 14.9
    apply_cut(shell, bx("_CabinCut", (2 * gx, cy1 - cy0, belt + 44 - zb), (0, (cy0 + cy1) / 2, (belt + 40 + zb - 4) / 2), k.paint, 1.5))
    fw = hw - 1.3
    k.add(bx("Body_Cabin_Floor", (2 * fw, cy1 - cy0 + 1.0, 1.0), (0, (cy0 + cy1) / 2, floor_z - 0.5), k.black, 0.3))
    for nm, yy in (("Body_Firewall", cy0 - 0.5), ("Body_Rear_Bulkhead", cy1 + 0.5)):
        k.add(bx(nm, (2 * fw, 1.0, zb - floor_z + 1.5), (0, yy, (zb + 1.5 + floor_z) / 2), k.black, 0.3))
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        for j, (y0, y1) in enumerate(((f0, f1), (r0, r1))):
            nm = f"Door_{'F' if j == 0 else 'R'}{sd}"
            g_ = 0.12 if st.get("door_seams") else 0.3
            ol = door_outline(y0 + g_, y1 - g_, zd, belt, arches, gap=DOOR_LIP)
            if st.get("door_lean"):
                ol = lean_edge(ol, (y1 - g_) if j == 0 else (y0 + g_), st["door_lean"], belt, zd)
            if st.get("door_curve"):
                curved_door(k, f"{nm}_Shell", ol, sx, hw, belt, zd, k.paint)
            else:
                k.add(TB.slab(f"{nm}_Shell", ol, [], 0.8, k.paint, "YZ", sx * (hw - 0.2), sx, 0.3))
            if st.get("door_seams"):
                door_seam(k, f"{nm}_Shut_Line", ol, sx, hw, belt, zd, st.get("door_curve"))
            if st.get("handles") == "pull":                            # pull handle sitting in a dark recess
                hb_ = door_bulge(belt - 4, belt, zd) if st.get("door_curve") else 0.0
                k.add(bx(f"{nm}_Handle", (0.6, 7.5, 1.5), (sx * (hw + DOOR_OUT + hb_ - 0.1), y1 - 8, belt - 4), k.paint, 0.25))
                k.add(bx(f"{nm}_Handle_Recess", (0.4, 8.6, 2.6), (sx * (hw + DOOR_OUT + hb_ - 0.17), y1 - 8, belt - 4.3), k.black, 0.15))
            else:
                k.add(bx(f"{nm}_Handle", (0.8, 5, 1.2), (sx * (hw + 0.9), y1 - 8, belt - 4), k.black, 0.3))
            k.mark(f"Mount_{nm}", (sx * hw, (y0 + y1) / 2, 20))
        if st.get("door_seams"):                                       # dark backing in the gap between the doors
            gy = lambda z: f1 + st.get("door_lean", 0.0) * (z - belt) / max(belt - zd, 1e-6)  # noqa: E731
            bz = lambda z: door_bulge(z, belt, zd) if st.get("door_curve") else 0.0  # noqa: E731
            k.add(tube(f"Trim_Door_Gap_B_{sd}", [(sx * (hw + DOOR_OUT + bz(z) - 0.35), gy(z), z) for z in [zd + 0.6 + i * (belt - zd - 2.2) / 16 for i in range(17)]], 0.25, k.black))
        # One character line and one belt molding along the whole side: on the fender, each door and the rear
        # quarter at the same (gently rising) height, broken only by the door shut lines, so the door trim reads as
        # the body's own line.
        line_z = lambda y: belt - 8.0 + 2.5 * y / L  # noqa: E731
        y_fend0 = arches[0][0] + arches[0][1] + 1.5
        y_q1 = (arches[-1][0] - arches[-1][1] - 1.5) if st["rear"] == "bed" else L - 0.11 * L
        cuts = [(f0 - 0.3, f0 + 0.3), (f1 - 0.3, f1 + 0.3), (r1 - 0.3, r1 + 0.3)]
        side_objs = [o for o in k.parts if o.name in ("Body_Shell", "Body_Nose_Panel", "Body_Tail_Panel", f"Body_Skirt_{sd}")
                     or (o.name.startswith("Door_") and o.name.endswith("_Shell"))]
        if st.get("shoulder"):                                         # reference shoulder line: headlamp -> handles -> tail lamp
            ys0, ys1, yh = 21.0, L - 19.0, arches[0][0] + 6.0
            if st.get("shoulder_lamp"):                                # starts at the headlamp's rear tip
                ys0, yh = (st["ends"][-1] * L if st.get("head_taper") else 26.0), f0 - 3.0
            def sh_z(y):
                if y < yh and st.get("shoulder_lamp"):
                    t = (y - ys0) / (yh - ys0)
                    z0_ = zb + (3.4 if st.get("head_taper") else 3.8)
                    return z0_ + (belt - 4.4 - z0_) * (1 - (1 - t) ** 2)
                if y < yh:
                    t = (y - ys0) / (yh - ys0)
                    return belt - 8.0 + 3.6 * (3 * t * t - 2 * t ** 3)
                return belt - 4.4 + 0.8 * max(0.0, (y - r1) / (ys1 - r1))
            cast_line(k, side_objs, f"Trim_Shoulder_Line_{sd}", sx, [ys0 + i * 0.75 for i in range(int((ys1 - ys0) / 0.75) + 1)], sh_z,
                      0.18, k.paint, 0.02, cuts + [(f1 - 12.8, f1 - 3.2), (r1 - 12.8, r1 - 3.2)], (k.black, 0.26))
        for j, (a, b) in enumerate(segments(y_fend0, y_q1, cuts) if not st.get("shoulder") else []):
            xo = hw + 0.75 if f0 <= a < r1 else hw - body_inset(st, L, (a + b) / 2) + 0.12
            k.add(tube(f"Trim_Character_Line_{sd}_{j + 1}", [(sx * xo, a + 0.4, line_z(a)), (sx * xo, b - 0.4, line_z(b))], 0.32, k.paint))
        for j, (a, b) in enumerate([] if st.get("dlo_gaskets") else segments(max(gpts[0][0] + 2, f0 + 0.4), (r1 - 0.4) if st.get("shoulder") else gpts[5][0] - 2, cuts)):   # doors back (not on the hood shoulder)
            xo = (hw + 0.7 + (door_bulge(belt - 0.4, belt, zd) if st.get("door_curve") else 0.0)) if f0 <= a < r1 else hw - body_inset(st, L, (a + b) / 2) + 0.1
            k.add(tube(f"Trim_Belt_Molding_{sd}_{j + 1}", [(sx * xo, a + 0.4, belt - 0.4), (sx * xo, b - 0.4, belt - 0.4)], 0.28, k.black))
        # Lower body crease between the wheel arches (rocker line), on the doors, broken at the shut lines.
        ra0, ra1 = arches[0][0] + arches[0][1] + DOOR_LIP + 1.0, arches[-1][0] - arches[-1][1] - DOOR_LIP - 1.0
        if st.get("shoulder"):                                         # rocker crease under the doors, rising into the rear arch
            yr1 = arches[-1][0] - arches[-1][1] * 0.75
            rk_z = lambda y: zd - 1.4 + 4.0 * max(0.0, (y - (yr1 - 12.0)) / 12.0) ** 2  # noqa: E731
            cast_line(k, side_objs, f"Trim_Rocker_Line_{sd}", sx, [ra0 + i * 1.5 for i in range(int((yr1 - ra0) / 1.5) + 1)], rk_z,
                      0.18, k.paint, 0.02, (), (k.black, 0.24))
        for j, (a, b) in enumerate(segments(max(ra0, f0 + 0.5), min(ra1, r1 - 0.5), cuts) if not st.get("shoulder") else []):
            xr = hw + 0.7 + (door_bulge(zd + 3.0, belt, zd) if st.get("door_curve") else 0.0)
            k.add(tube(f"Trim_Rocker_Line_{sd}_{j + 1}", [(sx * xr, a + 0.4, zd + 3.0), (sx * xr, b - 0.4, zd + 3.0)], 0.3, k.paint))
        # Mirror stalk rooted in the door's top corner (never floating above it).
        if st.get("mirror") == "door":                                 # door-mounted: arm rooted in the front door skin
            ym = f0 + st["gh"]["sail"] - 1.0
            xr = hw + door_bulge(belt - 2.2, belt, zd) - 0.4               # root sunk 0.4 in into the door shell
            k.add(tube(f"Mirror_Arm_{sd}", [(sx * xr, ym, belt - 2.2), (sx * (hw + 1.6), ym + 0.6, belt - 0.4), (sx * (hw + 2.6), ym + 1.0, belt + 1.0)], 0.75, k.paint))
            k.add(bx(f"Mirror_{sd}", (7.0, 4.0, 4.6), (sx * (hw + 4.6), ym + 1.4, belt + 2.6), k.paint, 1.6))
            k.add(bx(f"Mirror_Glass_{sd}", (5.8, 0.3, 3.5), (sx * (hw + 4.7), ym + 3.45, belt + 2.6), k.glass, 0.6))
        elif st.get("mirror") == "compact":                            # housing close to the glass on the black patch
            ym = f0 + st["gh"]["sail"] + 2.0
            k.add(tube(f"Mirror_Arm_{sd}", [(sx * (hw - 2.9), ym - 2.6, belt + 1.4), (sx * (hw - 0.6), ym - 1.2, belt + 1.8)], 0.7, k.paint))
            k.add(bx(f"Mirror_{sd}", (7.5, 4.0, 4.8), (sx * (hw + 1.6), ym, belt + 2.6), k.paint, 1.6))
            k.add(bx(f"Mirror_Glass_{sd}", (6.2, 0.3, 3.7), (sx * (hw + 1.7), ym + 2.05, belt + 2.6), k.glass, 0.6))
        else:
            k.add(tube(f"Mirror_Arm_{sd}", [(sx * (hw - 1.4), f0 + 4, belt - 1.5), (sx * (hw + 1.0), f0 + 3.6, belt + 0.8), (sx * (hw + 4.2), f0 + 3, belt + 3)], 0.6, k.paint))
            k.add(bx(f"Mirror_{sd}", (3.0, 3.5, 5.5), (sx * (hw + 5.5), f0 + 3, belt + 4), k.paint, 1.0))
        if st.get("door_frames"):                                      # door frames run up round the glass to the roof
            fr = sorted(k.gh_frame)

            def fr_at(y):
                for a, b in zip(fr, fr[1:]):
                    if a[0] <= y <= b[0]:
                        t = (y - a[0]) / max(b[0] - a[0], 1e-6)
                        return [u + (v - u) * t for u, v in zip(a[1:], b[1:])]
                return list((fr[0] if y < fr[0][0] else fr[-1])[1:])
            q_ = st.get("quarter")
            yg0, yq = f0 + st["gh"]["sail"], (q_[0] * L - 0.8) if q_ else r1
            top = []
            y = yg0
            while y <= yq:
                xb_, zb2, xs_, zs_ = fr_at(y)
                top.append((sx * (xs_ + 0.3), k.gh_lean(y, 1.0), zs_ + 0.3))
                y += 1.5
            k.add(tube(f"Door_F{sd}_Frame_Top", [p for p in top if p[1] <= f1 - 1.4], 0.13, k.black))
            k.add(tube(f"Door_R{sd}_Frame_Top", [p for p in top if p[1] >= f1 + 1.4], 0.13, k.black))
            for j, yv in enumerate((yg0, f1 - 1.4, f1 + 1.4, yq)):
                xb_, zb2, xs_, zs_ = fr_at(yv)
                k.add(tube(f"Door_{'F' if j < 2 else 'R'}{sd}_Frame_{j + 1}", [(sx * (xb_ + (xs_ - xb_) * t + 0.3), k.gh_lean(yv, t), zb2 + (zs_ - zb2) * t + 0.15) for t in (0.0, 0.5, 1.0)], 0.13, k.black))
        if not st.get("wiper_kit"):
            wz = TB.surface_point([o for o in k.parts if o.name in ("Body_Shell", "Glass_Windshield")], (sx * 10, f0 - 1, belt + 30), "Z", 0.0)[2]
            k.add(bx(f"Wiper_{sd}", (18, 0.6, 0.6), (sx * 10, f0 - 1, wz + 0.25), k.black, 0.2))   # resting on the cowl / glass
        if st.get("clusters"):                                         # class position: outer nose corner, wrapping the side
            # reference: a slim streak swept back along the fender, low at the grille end, rising and narrowing rearward
            hb = lambda u: (zb - 4.0 + 4.4 * u - 1.0 * max(0.0, 1 - u / 0.2), zb - 0.6 + 3.1 * u)  # noqa: E731
            if st.get("shoulder_lamp"):                                # rear tip rises to meet the shoulder line
                hb = lambda u: (zb - 4.0 + 4.9 * u - 1.0 * max(0.0, 1 - u / 0.2), zb - 0.6 + 4.2 * u)  # noqa: E731
            th1_f, n_f = 1.5, 30
            if st.get("head_taper"):                                   # stop at the nose-panel seam, taper to a point
                y_seam = st["ends"][-1] * L
                th1_f, n_f = math.atan2(22.0, 27.0 - (y_seam - 0.3)), 96
                def hb(u, _b=hb):
                    lo, hi = _b(u)
                    w = min(1.0, max(0.0, (u - 0.55) / 0.45))
                    w = w * w * (3 - 2 * w)
                    return lo + (hi - 0.7 - lo) * w, hi
            wrap_cluster(k, front_objs, sx, False, (sx * (hw - 22), 27.0), 0.12, th1_f, hb,
                         [(0.0, 0.8 if st.get("head_taper") else 0.78, f"Lamp_Head_{sd}", k.lamp), (0.8, 1.0, f"Lamp_Turn_Front_{sd}", k.amber)], n=n_f)
        elif fa:                                                       # set into the rounded, sloped nose (follow its curve)
            seat_lamp(k, front_objs, f"Lamp_Head_{sd}", (sx * (hw - 15), -40.0, zb - 2), "-Y", (10.5, 3.8), k.lamp, 1.4)
            seat_lamp(k, front_objs, f"Lamp_Turn_Front_{sd}", (sx * (hw - 7.5), -40.0, zb - 2.5), "-Y", 1.3, k.amber, 1.0)
        else:
            TB.lamp(k, f"Lamp_Head_{sd}", (sx * (hw - 12), 0.0, zb - 4), "-Y", (10, 4), k.lamp, k.paint, 1.4)
            TB.lamp(k, f"Lamp_Turn_Front_{sd}", (sx * (hw - 4.5), 0.0, zb - 4), "-Y", 1.4, k.amber, k.paint, 1.0)
        if st["rear"] == "bed":
            TB.lamp(k, f"Lamp_Tail_Stop_{sd}", (sx * (hw - 1.5), L, belt - 8), "Y", (3, 9), k.red, k.paint, 1.4)
            TB.lamp(k, f"Lamp_Turn_Rear_{sd}", (sx * (hw - 1.5), L, belt - 16), "Y", 1.4, k.amber, k.paint, 1.0)
        elif st["rear"] == "trunk" and st.get("clusters"):        # class position: deck corners, wrapping the side
            rear_objs = [o for o in k.parts if o.name in ("Body_Shell", "Body_Tail_Panel")]
            # reference: a wedge under the deck edge, its lower edge rising to a point at the front of the side wrap
            tb = lambda u: (belt - 8.4 + 1.6 * max(0.0, 1 - u / 0.14) + 4.0 * max(0.0, (u - 0.6) / 0.4) ** 1.3, belt - 3.4 - 0.4 * u)  # noqa: E731
            th1_ = 1.54
            if st.get("tail_datum"):                                   # flat lower edge 0.6 in over the bumper datum
                zdat_ = belt - st["tail_datum"]
                tb = lambda u: (zdat_ + (0.4 if st.get("cover_flush") else 0.6), belt - 3.4 - 0.5 * u)  # noqa: E731
                th1_ = 1.12                                            # ends on the corner radius (no side wrap)
                k.pocket_mat = k.black
                k.housing_clamp = bool(st.get("cover_flush"))          # pocket ring never stands past the lens
                k.housing_dz_lo = 0.05 if st.get("cover_flush") else None    # lens sits on the bumper shut line
                k.trunk_stop_z = (belt - 2.8) if st.get("cover_flush") else None   # lid lines end on the pocket top
            wrap_cluster(k, rear_objs, sx, True, (sx * (hw - 22), L - 21.0), 0.04, th1_, tb,
                         [(0.0, 0.2, f"Lamp_Turn_Rear_{sd}", k.amber), (0.2, 0.7, f"Lamp_Tail_Stop_{sd}", k.red),
                          (0.7, 1.0, f"Lamp_Tail_Wrap_{sd}", k.red)], n=96 if st.get("tail_datum") else 30, nv=12 if st.get("cover_flush") else 6)
            k.pocket_mat = None
            k.housing_clamp = False
            k.housing_dz_lo = None
        elif st["rear"] == "trunk":                              # high on the deck corners, cast onto the real rear face
            rear_objs = [o for o in k.parts if o.name in ("Body_Shell", "Body_Tail_Panel")]
            for nm, xo, zo, size, mat in ((f"Lamp_Tail_Stop_{sd}", hw - (13 if fa else 9), belt - 3.5, (10, 4) if fa else (10, 4), k.red),
                                          (f"Lamp_Turn_Rear_{sd}", hw - 7, belt - 7.5, 1.6, k.amber)):   # one corner cluster
                if fa:
                    seat_lamp(k, rear_objs, nm, (sx * xo, L + 40.0, zo), "Y", size, mat, 1.4 if mat is k.red else 1.0)
                    continue
                c = TB.surface_point(rear_objs, (sx * xo, L + 30, zo), "Y", 0.05, required=False)
                TB.lamp(k, nm, c or (sx * xo, L, zb - 4), "Y", size, mat, k.paint, 1.4 if mat is k.red else 1.0)
        else:
            TB.lamp(k, f"Lamp_Tail_Stop_{sd}", (sx * (hw - 10), L, zb - 4), "Y", (9, 4), k.red, k.paint, 1.4)
            TB.lamp(k, f"Lamp_Turn_Rear_{sd}", (sx * (hw - 20), L, zb - 4), "Y", 1.6, k.amber, k.paint, 1.0)
    if st.get("rear_bumper_top"):                                      # reference: marker + reflector high on the bumper corner
        TB.side_markers(k, 10, L - (12 if st.get("cover_flush") else 2), bz1 + 0.6, hw, s["length_ft"], k.paint)   # on the straight cover side
    else:
        TB.side_markers(k, 10, L - 2, zb - (11 if st.get("bumper_ease", 0.9) > 1.5 else 6), hw, s["length_ft"], k.paint)
    if st.get("wiper_kit"):
        wiper_kit(k, st, L)
    if st.get("fender_seam"):                                          # lamp tip -> bumper shut line, one joint
        ys_ = st["ends"][-1] * L
        so = [o for o in k.parts if o.name in ("Body_Shell", "Body_Nose_Panel") or o.name.startswith(("Body_Skirt", "Bumper_Front_Cover"))]
        for sx in (-1, 1):
            pts = []
            for i in range(15):
                z = bz1 + 0.3 + (zb + 2.4 - bz1 - 0.3) * i / 14
                c = TB.surface_point(so, (sx * (hw + 30), ys_, z), "-X" if sx < 0 else "X", 0.02, required=False)
                if c:
                    pts.append(c)
            if len(pts) > 2:
                k.add(tube(f"Trim_Fender_Seam_{'L' if sx < 0 else 'R'}", pts, 0.1, k.black))
    if st.get("repeater"):                                             # small lens on the fender behind the front arch
        for sx in (-1, 1):
            seat_lamp(k, [o for o in k.parts if o.name == "Body_Shell"], f"Lamp_Repeater_{'L' if sx < 0 else 'R'}",
                      (sx * (hw + 30), arches[0][0] + 8.5, belt - 7.5), "-X" if sx < 0 else "X", (3.0, 1.0), k.amber, 0.6)
    if st.get("rear_bumper_top") and not st.get("tail_datum"):        # seam from the tail lamp's front down to the bumper
        sobj = [o for o in k.parts if o.name in ("Body_Shell", "Body_Tail_Panel") or o.name.startswith("Bumper_Rear_Cover")]
        zt0, zt1 = belt - 4.2, bz1 + st["rear_bumper_top"]
        for sx in (-1, 1):
            cast_line(k, sobj, f"Trim_Tail_Seam_{'L' if sx < 0 else 'R'}", sx, [L - 20.5 + i * 0.75 for i in range(9)],
                      lambda y: zt0 + (zt1 - zt0) * ((y - (L - 20.5)) / 6.0) ** 0.8, 0.1, k.black, 0.05)
    # Head and tail lamps wrap onto the body sides: a lens on each corner's side face, cast onto the real surface.
    ends = [o for o in k.parts if o.type == "MESH" and o.name in ("Body_Nose_Panel", "Body_Tail_Panel")]
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        f = "-X" if sx < 0 else "X"
        # On the flat side just behind each corner (the corner curve itself would bury a side-facing lens). The front
        # wrap is amber: it is the car's front side marker, as in most US headlamp clusters; the red tail wrap sits
        # above the rear side marker.
        wraps = [] if st.get("clusters") else [(f"Lamp_Head_Wrap_{sd}", (0.102 if fa else 0.075) * L, zb - 3.5, k.amber)]
        if st["rear"] != "bed" and not st.get("clusters"):
            wraps.append((f"Lamp_Tail_Wrap_{sd}", max(L - 0.07 * L, sk1 + 4.5), belt - 3.0 if st["rear"] == "trunk" else zb - 1.8, k.red))   # clear of the skirt end
        for nm, y, z, mat in wraps:
            if fa:                                                     # rounded corners: follow the curve
                seat_lamp(k, ends + [shell], nm, (sx * (hw + 30), y, z), f, (4.8, 2.4), mat, 1.2)
                continue
            c = TB.surface_point(ends, (sx * (hw + 30), y, z), f, 0.05, required=False)
            if c:
                TB.lamp(k, nm, c, f, (6.0, 2.6), mat, k.paint, 1.2)
    k.tail_datum_z = (belt - st["tail_datum"]) if st.get("tail_datum") else None
    if st.get("trunk_lid") and st["rear"] == "trunk":
        trunk_lid_lines(k, L, hw, belt, st["glass"][-1][0] * L, [o for o in k.parts if o.name in ("Body_Shell", "Body_Tail_Panel", "Deck_Lid")], k.black)
    if st.get("plate_rear") == "deck":                                # between the tail lamps, on the trunk face
        zp = (k.tail_datum_z + 3.5) if getattr(k, "tail_datum_z", None) is not None else belt - 6.0
        pr = TB.surface_point([o for o in k.parts if o.name in ("Body_Shell", "Body_Tail_Panel")], (0, L + 40, zp), "Y", 0.0)
        k.add(bx("Plate_Mount_Rear", (12, 0.6, 6), (0, pr[1] + 0.3, zp), k.steel, 0.2))
    else:
        k.add(bx("Plate_Mount_Rear", (12, 0.6, 6), (0, L + 4.8, gc + 6) if st["rear"] == "bed" else (0, L + 0.3, zb - 12), k.steel, 0.2))  # pickup: in the step face
    zpf = zmap_f(2.0, gc + 5)
    pf = TB.surface_point(fcov, (0, -40, zpf), "-Y", 0.0, required=False) if fa else None
    k.add(bx("Plate_Mount_Front", (12, 0.6, 6), (0, (pf[1] if pf else 0.0) - 0.3, zpf), k.steel, 0.2))
    if st.get("antenna") == "fin":                                    # short roof fin seated on the roof panel
        rz = TB.surface_point([o for o in k.parts if o.name == "Body_Roof_Panel"], (0, yb - 6, roof + 20), "Z", 0.0)[2]
        k.add(merge("Antenna_1", [bx("Af0", (1.6, 6.0, 1.4), (0, yb - 6, rz + 0.5), k.black, 0.5),
                                  bx("Af1", (1.2, 3.5, 1.4), (0, yb - 5.2, rz + 1.6), k.black, 0.5)]))
    else:
        k.add(merge("Antenna_1", [lz("Ab0", cyl_prof(0.7, 1.2), k.black, (0, yb - 6, roof - 0.2), segs=16), lz("Aw0", cyl_prof(0.12, 14, 0.04), k.black, (0, yb - 6, roof + 1.0), segs=8)]))
    seat = make_mat("Fleet_Seat_Cloth", (0.18, 0.18, 0.2, 1), roughness=0.8)
    xs = W * 0.19
    for sx, nm in ((-1, "Seat_Driver"), (1, "Seat_Passenger")):
        k.add(merge(nm, [bx(f"{nm}c", (21, 20, 5), (sx * xs, f1 + 1, zb - 12.4), seat, 1.5), bx(f"{nm}b", (20, 5, 26), (sx * xs, f1 + 11, zb + 2.6), seat, 1.5)]))
    k.add(merge("Seat_Rear_Bench", [bx("Rbc", (W - 22, 18, 5), (0, (r0 + r1) / 2 + 2, zb - 13), seat, 1.5), bx("Rbb", (W - 22, 5, 22), (0, (r0 + r1) / 2 + 11, zb + 1), seat, 1.5)]))
    k.add(bx("Dash", (W - 14, 12, 7), (0, f0 + 8, belt - 6), k.black, 2.0))
    k.door_info = dict(f0=f0, f1=f1, r0=r0, r1=r1, hw=hw, zd=zd, belt=belt) if st.get("door_hinges") else None
    # Steering wheel tilted toward the driver (65 deg from flat), hub + 3 spokes, column into the dash.
    th = math.radians(-65)
    swc = (-xs, f0 + 19, belt - 6)
    rot = lambda x, y, z: (swc[0] + x, swc[1] + y * math.cos(th) - z * math.sin(th), swc[2] + y * math.sin(th) + z * math.cos(th))  # noqa: E731
    sw_ring = lz("Swr", [(6.2, -0.5), (7.3, -0.5), (7.3, 0.5), (6.2, 0.5)], k.black, swc, segs=32)
    sw_hub = lz("Swh", [(0.0, -1.2), (2.2, -1.2), (2.2, 1.2), (0.0, 1.2)], k.black, swc, segs=24)
    for o in (sw_ring, sw_hub):
        o.rotation_euler = (th, 0, 0)
    spokes = [tube(f"Sws{i}", [rot(0, 0, 0), rot(*p)], 0.55, k.black) for i, p in enumerate(((6.5, 0, 0), (-6.5, 0, 0), (0, -6.5, 0)))]
    column = tube("Swc", [rot(0, 0, 0), rot(0, 0, -7.0)], 1.1, k.black)
    k.add(merge("Steering_Wheel", [sw_ring, sw_hub, column] + spokes))
    k.mark("Mount_Driver", (-xs, f1 + 4.5, zb - 9.9))              # hip point: cushion top, 4 in ahead of the backrest
    if st.get("fuel") == "square":                                     # reference: rounded square on the rear quarter
        yf, zf = r1 + 13.5, belt - 4.2
        cf = TB.surface_point([o for o in k.parts if o.name == "Body_Shell"], (-(hw + 30), yf, zf), "-X", 0.0)
        k.add(bx("Fuel_Filler_Gap", (0.5, 6.1, 5.3), (cf[0] + 0.17, yf, zf), k.black, 0.25))
        k.add(bx("Fuel_Filler_Door", (0.5, 5.8, 5.0), (cf[0] + 0.05, yf, zf), k.paint, 0.2))
        k.mark("Port_Fuel", (cf[0] - 1, yf, zf))
    else:
        k.add(disc("Fuel_Filler_Door", (hw - 0.3, r1 + (L - r1) * 0.35, belt - 6), 2.4, 0.4, k.paint, axis="X"))
        k.mark("Port_Fuel", (hw + 1, r1 + (L - r1) * 0.35, belt - 6))
    store = s["storage"][0]["id"]
    if st["rear"] == "bed":
        y0, y1 = st["bed_y0"] * L, L
        n = (y0 + y1) / 2
        k.add(bx("Bed_Floor", (W - 6, y1 - y0 - 2, 1.5), (0, n, zb + 0.75), k.black, 0.3))
        for sx in (-1, 1):
            sd = "L" if sx < 0 else "R"
            k.add(bx(f"Bed_Side_{sd}", (2.0, y1 - y0, belt - zb), (sx * (hw - 1.0), n, (belt + zb) / 2), k.paint, 0.5))
            k.add(tube(f"Bed_Rail_Cap_{sd}", [(sx * (hw - 1.0), y0 + 0.5, belt + 0.3), (sx * (hw - 1.0), y1 - 0.5, belt + 0.3)], 0.8, k.black))
            k.add(bx(f"Bed_Wheel_Well_{sd}", (8, arches[1][1] * 2, 10), (sx * (hw - 6), arches[1][0], zb + 5), k.black, 1.5))
        k.add(bx("Bed_Front_Wall", (W - 4, 2.0, belt - zb), (0, y0 + 1.0, (belt + zb) / 2), k.paint, 0.5))
        k.add(bx("Tailgate", (W - 6, 2.0, belt - zb - 0.5), (0, L - 1.0, (belt + zb) / 2 - 0.25), k.paint, 0.5))
        k.add(bx("Tailgate_Handle", (8, 0.8, 1.6), (0, L + 0.3, belt - 4), k.black, 0.3))
        k.mark("Mount_Cargo", (0, n, zb + 1.5))
        k.mark(f"Mount_Storage_{store}", (0, n, zb + 1.5))
    else:
        if st["rear"] == "trunk" and not st.get("smooth_deck"):   # deck-lid trim cast onto the real deck surface
            c = TB.surface_point([shell], (0, L - 4, belt + 30), "Z", 0.0)
            k.add(bx("Deck_Lid", (W - 20, 1.0, 0.8), (0, L - 4, c[2] + 0.3), k.paint, 0.3))
            c = TB.surface_point([shell], (0, L - 2.2, belt + 30), "Z", 0.0)      # integrated lip spoiler on the deck edge
            k.add(bx("Deck_Lid_Spoiler", (W - 26, 2.6, 0.9), (0, L - 2.2, c[2] + 0.35), k.paint, 0.4))
        else:
            k.add(bx("Liftgate_Handle", (10, 0.8, 1.4), (0, L - 0.2, belt - 2), k.black, 0.3))
        k.mark(f"Mount_Storage_{store}", (0, L - 24, zb))
    return {"kind": "car", "body": s["body"], "brand": "unbadged", "storage": [{"id": store, "mount": f"Mount_Storage_{store}"}],
            "tires": {"front": s["axles"][0]["tire"], "rear": s["axles"][-1]["tire"], "tread": fam}, "belt_in": belt}


def _bbi(o):
    """World bounding box of o in inches: (lo, hi, centre)."""
    from mathutils import Vector as V
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ V(c) for c in o.bound_box]
    lo = [min(p[i] for p in pts) / IN for i in range(3)]
    hi = [max(p[i] for p in pts) / IN for i in range(3)]
    return lo, hi, [(a + b) / 2 for a, b in zip(lo, hi)]


def _ray_in(objs, o_in, d):
    """First hit of a ray (inches in / inches out) against the evaluated objs, or None."""
    from mathutils import Vector as V
    loc, _, _, _ = _evaluated_bvh(objs).ray_cast(V(o_in) * IN, V(d).normalized(), 200 * IN)
    return None if loc is None else [c / IN for c in loc]


def cabin_kit(k):
    """US mid-size sedan cabin fit-out (class lessons, simple boxes): instrument cluster, centre stack, 4 dash vents,
    glovebox, dash-top sensor, shifter, centre console, armrest, rear vents, 4 inner door trims, 2 window switches,
    interior mirror, 2 sun visors. Names follow classes.sedan.cabin_checklist."""
    P = {o.name: o for o in k.parts if o.type == "MESH"}
    dash, seat = P.get("Dash"), P.get("Seat_Driver")
    if not dash or not seat:
        return
    dlo, dhi, dc = _bbi(dash)
    slo, shi, sc = _bbi(seat)
    ds = -1.0 if sc[0] < 0 else 1.0                          # driver side in the build frame (mirrored to LHD later)
    span = sc[1] - dc[1]                                      # dash centre -> driver seat centre (in)
    dface, dtop = dhi[1], dhi[2]
    dhw = (dhi[0] - dlo[0]) / 2
    md = dash.material_slots[0].material if dash.material_slots else k.black
    ms = seat.material_slots[0].material if seat.material_slots else k.black
    sw = P.get("Steering_Wheel")
    swx = _bbi(sw)[2][0] if sw else sc[0]
    cush = slo[2] + 0.45 * (shi[2] - slo[2])
    floor_hit = _ray_in([o for n, o in P.items() if n.startswith(("Body_", "Bumper_"))], (0, dc[1] + 0.8 * span, cush), (0, 0, -1))
    floor = floor_hit[2] if floor_hit else slo[2]
    # dash zone
    k.add(merge("Dash_Cluster", [bx("Clh", (15, 7, 4.5), (swx, dface - 3.5, dtop + 1.2), md, 1.2),
                                 bx("Clf", (12, 0.6, 3.2), (swx, dface - 0.2, dtop + 1.0), k.steel, 0.2)]))
    k.add(merge("Dash_Center_Stack", [bx("Csb", (12, 4, 16), (0, dface + 1.0, dc[2] - 6), md, 0.8),
                                      bx("Css", (8, 0.4, 4.5), (0, dface + 3.1, dc[2] - 2.5), k.steel, 0.15),
                                      bx("Csc", (9, 0.4, 2.5), (0, dface + 3.1, dc[2] - 8.5), k.alu, 0.15)]))
    for nm, x in (("C_L", -3.6), ("C_R", 3.6), ("O_L", -(dhw - 5)), ("O_R", dhw - 5)):
        k.add(merge(f"Dash_Vent_{nm}", [bx(f"Vf{nm}", (5, 1.2, 3), (x, dface + 0.3, dc[2] + 0.5), k.black, 0.3)]
                    + [bx(f"Vs{nm}{i}", (4.4, 0.3, 0.25), (x, dface + 0.95, dc[2] - 0.4 + 0.9 * i), k.steel, 0.05) for i in range(3)]))
    k.add(merge("Dash_Glovebox", [bx("Gbl", (16, 1.2, 7), (-ds * 15, dface + 0.3, dc[2] - 3.5), md, 0.5),
                                  bx("Gbk", (3, 0.5, 0.8), (-ds * 15, dface + 1.0, dc[2] - 1.5), k.alu, 0.1)]))
    k.add(bx("Dash_Sensor_Solar", (2.2, 2.2, 0.5), (0, dc[1] - 2, dtop + 0.15), k.black, 0.2))
    # between the seats: a narrow console in the seat gap, tray + armrest above the cushions
    y0, y1 = dc[1] + 0.35 * span, dc[1] + 1.3 * span
    gap = max(2.4, 2 * (abs(sc[0]) - (shi[0] - slo[0]) / 2) - 0.4)    # clear of the seat cushions
    k.add(merge("Console_Center", [bx("Cnb", (gap, y1 - y0, cush + 0.5 - floor + 0.3), (0, (y0 + y1) / 2, (cush + 0.5 + floor - 0.3) / 2), md, 0.6),
                                   bx("Cnt", (7, (y1 - y0) * 0.55, 1.5), (0, y0 + (y1 - y0) * 0.3, cush + 1.2), md, 0.5)]))
    k.add(merge("Console_Shifter", [bx("Shb", (3, 5, 0.6), (0, dc[1] + 0.55 * span, cush + 2.1), k.black, 0.2),
                                    bx("Shs", (0.8, 0.8, 3.0), (0, dc[1] + 0.55 * span, cush + 3.6), k.black, 0.2),
                                    bx("Shk", (1.8, 2.2, 1.8), (0, dc[1] + 0.55 * span, cush + 5.4), k.steel, 0.6)]))
    k.add(bx("Console_Armrest", (7, 12, 3), (0, dc[1] + 1.1 * span, cush + 2.0), ms, 1.0))
    k.add(merge("Console_Rear_Vent", [bx("Rvf", (gap + 0.6, 1.0, 3), (0, y1 + 0.3, cush - 6), k.black, 0.3)]
                + [bx(f"Rvs{i}", (gap, 0.3, 0.25), (0, y1 + 0.85, cush - 6.9 + 0.9 * i), k.steel, 0.05) for i in range(3)]))
    # doors: an inner trim panel on each door shell (outer face on the shell's most inboard point) + window switches
    for tag in ("FL", "FR", "RL", "RR"):
        sh = P.get(f"Door_{tag}_Shell")
        if not sh:
            continue
        lo, hi, c = _bbi(sh)
        sg = 1.0 if c[0] >= 0 else -1.0
        ya, yb, za, zb2 = lo[1] + 4, hi[1] - 4, lo[2] + 5, hi[2] - 2
        for tn, to in P.items():                              # stay above any wheel arch the door wraps (rear doors)
            if tn.startswith("Tire_"):
                tlo, thi, _ = _bbi(to)
                if tlo[1] - 2 < yb and thi[1] + 2 > ya and (thi[0] > 0) == (sg > 0):
                    za = max(za, thi[2] + 3.0)
        hits = [_ray_in([sh], (sg * 4.0, y, z), (sg, 0, 0)) for y in (ya, (ya + yb) / 2, yb) for z in (za, (za + zb2) / 2, zb2)]
        xs = [abs(h[0]) for h in hits if h]
        if not xs:
            continue
        xf = min(xs)
        xc = sg * (xf - 0.5)
        k.add(merge(f"Trim_Door_Inner_{tag}", [bx(f"Tdp{tag}", (1.0, yb - ya, zb2 - za), (xc, (ya + yb) / 2, (za + zb2) / 2), md, 0.4),
                                                bx(f"Tda{tag}", (2.5, (yb - ya) * 0.6, 2.0), (xc - sg * 1.6, (ya + yb) / 2, za + (zb2 - za) * 0.45), ms, 0.6)]))
        if tag.startswith("F"):
            k.add(bx(f"Switch_Window_{tag}", (1.0, 4.0, 2.5), (xc - sg * 1.4, ya + (yb - ya) * 0.3, za + (zb2 - za) * 0.45 + 1.8), k.black, 0.2))
    # overhead: visors on the roof header, the mirror on the windshield top (both found by casting up)
    over = [o for n, o in P.items() if n.startswith(("Body_Roof", "Body_Shell", "Glass_Windshield", "Pillar_"))]
    roofs = [o for o in over if o.name.startswith("Body_Roof")]
    for nm, x in (("L", -13.0), ("R", 13.0)):
        for f in [0.45 + 0.025 * i for i in range(14)]:      # first roof hit from t = 0.45 rearward (header)
            h = _ray_in(roofs, (x, dc[1] + f * span, dtop + 2), (0, 0, 1))
            if h:
                k.add(bx(f"Visor_{nm}", (14, 6, 0.8), (x, h[1] + 3, h[2] - 0.3), ms, 0.3))
                break
    h = _ray_in(over, (0, dc[1] + 0.4 * span, dtop + 2), (0, 0, 1))
    if h:
        k.add(merge("Mirror_Interior", [bx("Mis", (0.8, 0.8, 3.0), (0, h[1] + 0.6, h[2] - 1.3), k.black, 0.2),
                                        bx("Mih", (9, 1.4, 2.8), (0, h[1] + 1.2, h[2] - 4.0), k.black, 0.4),
                                        bx("Mig", (8.2, 0.2, 2.2), (0, h[1] + 1.95, h[2] - 4.0), k.chrome, 0.05)]))


def build(aid):
    from mathutils import Vector
    reset_scene()
    s = V[aid]
    if s.get("body") in PASSENGER and PASSENGER[s["body"]].get("slate"):
        s = dict(s, color=list(PASSENGER[s["body"]]["slate"]))
    k = Kit(tuple(s["color"]))
    unit = s["unit"]
    if unit == "straight":
        info = straight_truck(aid, k, s)
    elif unit == "tractor":
        info = tractor(aid, k, s)
    elif unit == "semitrailer":
        info = semitrailer(aid, k, s)
    elif unit == "bus":
        info = bus(aid, k, s)
    elif unit == "car":
        info = cruiser(aid, k, s) if aid == "fleet_truck_police_cruiser" else passenger(aid, k, s)
        if PASSENGER.get(s.get("body"), {}).get("cabin_kit"):
            cabin_kit(k)
    elif aid == "fleet_paver_asphalt":
        info = paver(aid, k, s)
    else:
        info = roller(aid, k, s)
    bad = TB.inspect_lamps(k)
    if bad:
        raise RuntimeError(f"{aid} lamp inspection failed: " + "; ".join(bad))
    mirror_to_left_hand_drive(k.parts + k.marks)
    hinges = door_assemblies(k)
    root = add_empty(f"{aid}_root", (0, 0, 0))
    for o in k.parts + k.marks + hinges:
        if o.parent is None:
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


HINGE_NODE = {"FL": "Door_Leaf_Driver", "FR": "Door_Leaf_Passenger", "RL": "Door_Leaf_Rear_L", "RR": "Door_Leaf_Rear_R"}


def door_assemblies(k):
    """After the LHD mirror (L = +X, FL = driver): split the shared side glass and its gasket per door, then parent
    to a hinge empty on each door's front edge everything that swings with it: skin, glass, window frame, handle and
    recess, shut line, inner trim, window switch, the shoulder-bead pieces on the door, and on the front doors the
    mirror and its sail patch. B-pillar, quarter glass, roof and body stay put. Returns the hinge empties."""
    from mathutils import Vector as Vv
    di = getattr(k, "door_info", None)
    if not di:
        return []
    bpy.context.view_layer.update()

    def find(n):
        return next((q for q in k.parts if q.name == n), None)

    def tag_at(c):                                                      # world point -> door tag (FL / FR / RL / RR)
        x, y = c.x / IN, c.y / IN
        d = "F" if di["f0"] - 1 <= y < di["f1"] else ("R" if di["f1"] <= y <= di["r1"] + 1 else None)
        return None if d is None else d + ("L" if x > 0 else "R")

    def split(name, fmt):
        o = find(name)
        if o is None:
            return
        mw = o.matrix_world.copy()
        sb = bmesh.new()
        sb.from_mesh(o.data)
        keys, seen = {}, set()                                          # by connected island (one per window), not
        for f0_ in sb.faces:                                            # per face: the B-pillar leans 2 in back at the
            if f0_.index in seen:                                       # top, so a window crosses f1 near its top
                continue
            isl, stack = [], [f0_]
            seen.add(f0_.index)
            while stack:
                f = stack.pop()
                isl.append(f)
                for e in f.edges:
                    for g in e.link_faces:
                        if g.index not in seen:
                            seen.add(g.index)
                            stack.append(g)
            c = sum((mw @ f.calc_center_median() for f in isl), mw @ isl[0].calc_center_median() * 0) / len(isl)
            keys.setdefault(tag_at(c), set()).update(f.index for f in isl)
        left = keys.pop(None, set())
        for t, idx in keys.items():
            b = sb.copy()
            b.faces.ensure_lookup_table()
            bmesh.ops.delete(b, geom=[f for f in b.faces if f.index not in idx], context="FACES")
            me = bpy.data.meshes.new(fmt.format(t))
            b.to_mesh(me)
            b.free()
            for m in o.data.materials:
                me.materials.append(m)
            ob = bpy.data.objects.new(fmt.format(t), me)
            bpy.context.collection.objects.link(ob)
            ob.matrix_world = mw
            k.parts.append(ob)
        sb.free()
        if left:
            print(f"[cand_7] {name}: {len(left)} faces outside every door left on the body")
        k.parts.remove(o)
        bpy.data.objects.remove(o, do_unlink=True)
    split("Glass_Side_Windows", "Door_{}_Glass")
    split("Trim_Gasket_Side_Windows", "Door_{}_Window_Frame")
    bpy.context.view_layer.update()
    hinges = []
    zc = (di["zd"] + di["belt"]) / 2
    for t, node in HINGE_NODE.items():
        sg, side = (1.0 if t[1] == "L" else -1.0), t[1]
        ya, yb = (di["f0"], di["f1"]) if t[0] == "F" else (di["r0"], di["r1"])
        h = bpy.data.objects.new(node, None)
        bpy.context.collection.objects.link(h)
        h.location = Vv((sg * (di["hw"] + DOOR_OUT), ya, zc)) * IN
        bpy.context.view_layer.update()
        names = [f"Door_{t}_Shell", f"Door_{t}_Handle", f"Door_{t}_Handle_Recess", f"Door_{t}_Shut_Line", f"Door_{t}_Glass",
                 f"Door_{t}_Window_Frame", f"Trim_Door_Inner_{t}", f"Switch_Window_{t}"]
        if t[0] == "F":
            names += [f"Mirror_{side}", f"Mirror_Arm_{side}", f"Mirror_Glass_{side}", f"Trim_Mirror_Sail_{side}"]
        else:                                                           # the quarter light is part of the rear door frame
            names += [f"Glass_Quarter_{side}", f"Pillar_Quarter_{side}", f"Trim_Gasket_Quarter_{side}",
                      f"Pillar_C_Front_{side}", f"Trim_Quarter_Edge_{side}"]
        for o in k.parts:                                               # shoulder-bead pieces lying on this door
            if o.name.startswith(f"Trim_Shoulder_Line_{side}_"):
                pts = [o.matrix_world @ Vv(c) for c in o.bound_box]
                if min(p.y for p in pts) / IN >= ya - 0.5 and max(p.y for p in pts) / IN <= yb + 0.5:
                    names.append(o.name)
        for n in names:
            o = find(n)
            if o is not None:
                parent_to(o, h)
        hinges.append(h)
    print(f"[cand_7] door assemblies: {[(h.name, sorted(c.name for c in h.children)) for h in hinges]}")
    return hinges


def _final_flush(objs, off_in=0.08):
    from mathutils import Vector as V
    bpy.context.view_layer.update()
    meshes = [o for o in objs if o.type == "MESH"]
    skin = [o for o in meshes if o.name.startswith(("Body_", "Bumper_", "Deck_")) and "Shut_Line" not in o.name]
    occl = [o for o in meshes if not o.name.startswith(("Lamp_", "Collider", "_"))]
    import bmesh as _bm
    for o in skin:                     # fix the triangulation the exporter would otherwise choose per side (non-planar quads)
        b = _bm.new()
        b.from_mesh(o.data)
        _bm.ops.triangulate(b, faces=b.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
        b.to_mesh(o.data)
        b.free()
        o.data.update()
    sk, oc = _evaluated_bvh(skin), _evaluated_bvh(occl)
    rays = [V((i, j, q)).normalized() for i in range(-2, 3) for j in range(-2, 3) for q in range(-2, 3) if (i, j, q) != (0, 0, 0)]
    moved, baked = 0, 0
    dg = bpy.context.evaluated_depsgraph_get()
    for o in meshes:
        if not o.name.startswith("Lamp_") or o.name.endswith("_Housing"):
            continue
        if o.modifiers:                                                # bake what the exporter would apply anyway
            o.data = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
            o.modifiers.clear()
            baked += 1
        mw, mi = o.matrix_world, o.matrix_world.inverted()
        for v in o.data.vertices:
            w = mw @ v.co
            loc, nrm, _, _ = sk.find_nearest(w)
            if loc is None or (w - loc).dot(nrm) <= off_in * IN:
                continue
            if not any(oc.ray_cast(w + d * 0.002, d, 200 * IN)[0] is None for d in rays):
                continue                                               # buried lens back: not proud of anything
            v.co = mi @ (loc + nrm * (off_in * IN))
            moved += 1
        o.data.update()
    print(f"[cand_4] final flush pass (after LHD mirror): baked {baked} lens modifier stacks, {moved} visible lens vertices pulled to {off_in} in")


_LHD = None


def mirror_to_left_hand_drive(objs):
    out = _LHD(objs)
    if globals().get("_FLUSH_ACTIVE"):
        _final_flush(objs)
        globals()["_FLUSH_ACTIVE"] = False
    return out


def _mirror_to_left_hand_drive(objs):
    """The builders above place the driver, steering wheel, curb-side doors and 'L'/'R' parts as if +X were the
    vehicle's right, but the game frame has the front toward -Y, where +X is the LEFT. Mirror the finished vehicle
    across X once, so US left-hand drive (driver on +X, curb doors on -X) and every L/R name come out true.
    Conjugating each transform by S = diag(-1, 1, 1) keeps rotations proper; each mesh is mirrored once and its
    normals flipped. (The golf-car factory already builds in the correct frame.)"""
    from mathutils import Matrix

    S = Matrix.Diagonal((-1.0, 1.0, 1.0, 1.0))
    meshes = set()
    for o in objs:
        o.matrix_basis = S @ o.matrix_basis @ S
        o.matrix_parent_inverse = S @ o.matrix_parent_inverse @ S
        if o.type == "MESH" and o.data.name not in meshes:
            meshes.add(o.data.name)
            o.data.transform(S)
            o.data.flip_normals()
            o.data.update()
    bpy.context.view_layer.update()


_LHD = _mirror_to_left_hand_drive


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
