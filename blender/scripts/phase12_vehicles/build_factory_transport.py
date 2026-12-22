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

FACTORY = "transport"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
T = json.load(open(os.path.join(ROOT, "assets/standards/transport_standards.json"), encoding="utf-8"))
V, TIRE, LIM = T["vehicles"], T["tires"], T["limits"]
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
        self.glass = m("Fleet_Glass", (0.18, 0.24, 0.28, 1), roughness=0.05, metallic=0.3)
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


def wheel(k, tag, tire_code, y_in, x_in, outboard, kind, rim_mat=None):
    """One tire + 22.5 / 19.5 disc wheel. outboard = +1 (right, +X) / -1 (left). Drive tires get lug blocks; steer and
    trailer tires are rib tires (circumferential grooves in the carcass profile)."""
    t = TIRE[tire_code]
    R, W, rr = t["od_in"] / 2, t["w_in"], t["rim_in"] / 2
    hw = W / 2
    prof = [(rr, -hw * 0.82), (rr + (R - rr) * 0.35, -hw * 0.98), (R - 1.0, -hw), (R - 0.15, -hw * 0.9)]
    if kind in ("steer", "trailer"):                                 # rib tire: 4 circumferential grooves, 0.5 in deep
        for g in (-0.5, -0.17, 0.17, 0.5):
            ga = g * hw * 0.9
            prof += [(R, ga - 0.35), (R - 0.5, ga - 0.15), (R - 0.5, ga + 0.15), (R, ga + 0.35)]
    prof += [(R, hw * 0.75), (R - 0.15, hw * 0.9), (R - 1.0, hw), (rr + (R - rr) * 0.35, hw * 0.98), (rr, hw * 0.82),
             (rr - 0.4, hw * 0.78), (rr - 0.4, -hw * 0.78)]                # bead seat: closes the carcass ring
    segs = 32 if kind == "inner" else 48
    parts = [tires.revolve(f"Tire_{tag}_{tire_code.replace('/', '_')}", prof, k.T.rubber, segs=segs, closed=True, fillet_in=0.15)]
    if kind == "drive":                                              # drive lugs across the shoulders
        quads, n = [], 30
        circ = 2 * math.pi * R
        for i in range(n):
            s0 = circ * i / n
            for side in (-1, 1):
                a0, a1 = side * hw * 0.42, side * hw * 0.9
                lo, hi = sorted((a0, a1))
                quads.append([(lo, s0), (hi, s0 + side * 1.2), (hi, s0 + circ / n * 0.55 + side * 1.2), (lo, s0 + circ / n * 0.55)])
        parts.append(tires.rounded_blocks(f"Tire_{tag}_DriveLugs", quads, R - 0.35, R + 0.45, k.T.rubber, 0.25))
    rim = [(rr - 0.4, -hw * 0.85), (rr + 0.5, -hw * 0.85), (rr + 0.5, -hw * 0.75), (rr - 0.3, -hw * 0.7),
           (rr - 0.3, hw * 0.55), (rr * 0.8, hw * 0.6), (rr * 0.55, hw * 0.85), (rr * 0.32, hw * 0.88),
           (rr * 0.3, hw * 1.15), (0.0, hw * 1.2)]
    parts.append(tires.revolve(f"Wheel_{tag}_Disc", rim, rim_mat or k.alu, segs=segs, fillet_in=0.25))
    if kind == "inner":                                              # inner dual: hidden face, no nuts / cap
        return _place(parts, x_in, y_in, R, outboard), R
    nb, pcd = T["wheel_bolts"]["22.5" if t["rim_in"] > 20 else "19.5"]
    nuts = tires.lug_nuts(k.T, nb, pcd / 2 / 25.4, hw * 0.9, nut_in=1.3, mat=k.chrome)
    parts.append(merge(f"Wheel_{tag}_LugNuts", nuts))
    parts.append(tires.revolve(f"Wheel_{tag}_HubCap", [(rr * 0.24, hw * 0.88), (rr * 0.22, hw * 1.25), (rr * 0.12, hw * 1.4), (0.0, hw * 1.45)],
                               k.chrome, segs=32, fillet_in=0.2))
    return _place(parts, x_in, y_in, R, outboard), R


def axle(k, tag, a, y_in, width_in, track_in=None):
    """Axle: steer (single tires), drive / trailer (duals). Returns tire radius."""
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
            ps, R = wheel(k, f"{tag}{side}{io}", a["tire"], y_in, sx * off, sx, a["kind"] if io in ("O", "") else "inner")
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


def frame_rails(k, y0, y1, z_top, depth=10.5):
    for sx in (-1, 1):
        k.add(bx(f"Frame_Rail_{'L' if sx < 0 else 'R'}", (3.5, y1 - y0, depth), (sx * 17, (y0 + y1) / 2, z_top - depth / 2), k.frame, 0.25))
    n = max(3, int((y1 - y0) / 48))
    k.add(merge("Frame_Crossmembers", [bx(f"Xm{i}", (30.5, 3, 7), (0, y0 + 6 + (y1 - y0 - 12) * i / (n - 1), z_top - 5), k.frame, 0.4) for i in range(n)]))


def mud_flaps(k, y_in, half_w, R, tag="Rear"):
    for sx in (-1, 1):
        k.add(bx(f"MudFlap_{tag}_{'L' if sx < 0 else 'R'}", (24, 0.6, 24), (sx * (half_w - 13), y_in, 14), k.black, 0.25))
        k.add(tube(f"MudFlap_{tag}_Hanger_{'L' if sx < 0 else 'R'}", [(sx * 17, y_in - 2, R * 2 + 2), (sx * (half_w - 13), y_in - 1, R * 2 + 2), (sx * (half_w - 13), y_in, 27)], 0.9, k.chrome))


def tail_lamps(k, y_in, half_w, z_in, tag="Rear"):
    for sx in (-1, 1):
        k.add(disc(f"Lamp_Tail_Stop_{tag}_{'L' if sx < 0 else 'R'}", (sx * (half_w - 6), y_in, z_in), 2.2, 1.0, k.red, "Y"))
        k.add(disc(f"Lamp_Turn_{tag}_{'L' if sx < 0 else 'R'}", (sx * (half_w - 12), y_in, z_in), 2.2, 1.0, k.amber, "Y"))
        k.add(disc(f"Reflector_{tag}_{'L' if sx < 0 else 'R'}", (sx * (half_w - 6), y_in, z_in - 6), 1.5, 0.5, k.red, "Y"))


def clearance_lamps(k, y_in, half_w, z_in, face="-Y"):
    """FMVSS 108: 2 clearance + 3 identification lamps (centre, 6-12 in apart) on vehicles 80 in or wider."""
    col = k.amber if face == "-Y" else k.red
    for i, x in enumerate((-half_w + 4, -8, 0, 8, half_w - 4)):
        k.add(disc(f"Lamp_Clearance_{'F' if face == '-Y' else 'R'}_{i + 1}", (x, y_in, z_in), 1.3, 0.8, col, face))


# --------------------------------------------------------------------------- cabs
def cab(k, s, aid):
    """Conventional (class 7-8), medium (class 4-6) or sleeper cab with hood, grille, glass, doors, mirrors, steps,
    tanks and stacks. Returns (back of cab y, frame top z)."""
    kind = s["cab"]
    heavy = kind in ("conventional", "sleeper")
    hood_l, cab_l = (60, 58) if heavy else (44, 54)
    W = 92 if heavy else 82
    zf = 40 if heavy else 34                                         # frame top
    roof = 110 if heavy else 100
    hz = 62 if heavy else 56                                         # hood top
    y_hood0, y_cab0 = 6, 6 + hood_l
    y_cab1 = y_cab0 + cab_l
    k.add(bx("Bumper_Front", (W + 2, 10, 13), (0, 4, 20), k.chrome, 1.5))
    k.add(rb("Hood_Body", (60 if heavy else 56, hood_l, hz - zf + 6), (0, y_hood0 + hood_l / 2, (zf + hz) / 2 + 1), k.paint, 0.18))
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        k.add(rb(f"Fender_Front_{sd}", (16, hood_l * 0.75, 18), (sx * (W / 2 - 9), y_hood0 + hood_l * 0.38 + 4, zf + 6), k.paint, 0.25))
        k.add(disc(f"Lamp_Head_{sd}", (sx * (W / 2 - 9), y_hood0 + 2, zf + 8), 3.4, 1.4, k.lamp))
        k.add(disc(f"Lamp_Turn_Front_{sd}", (sx * (W / 2 - 3), y_hood0 + 6, zf + 8), 1.6, 1.0, k.amber, "-X" if sx < 0 else "X"))
    gw, gh = (40, 34) if heavy else (36, 26)
    k.add(bx("Grille_Surround", (gw + 3, 2.5, gh + 3), (0, y_hood0 - 0.5, zf + gh / 2 - 6), k.chrome, 0.8))
    k.add(merge("Grille_Bars", [bx(f"Gb{i}", (gw, 1.2, 1.1), (0, y_hood0 - 1.6, zf - 6 + 2.5 + i * (gh - 4) / 9), k.black, 0.3) for i in range(10)]))
    k.add(bx("Badge_HB_ROADWORKS", (10, 0.6, 2.4), (0, y_hood0 - 2.4, zf + gh - 3), k.chrome, 0.2))
    # cab shell + glass
    k.add(rb("Cab_Shell", (W, cab_l, roof - zf + 4), (0, y_cab0 + cab_l / 2, (zf + roof) / 2 - 2), k.paint, 0.1))
    k.add(bx("Glass_Windshield_L", (W / 2 - 6, 1.0, 26), (-W / 4 + 1, y_cab0 - 0.2, roof - 20), k.glass, 0.3))
    k.add(bx("Glass_Windshield_R", (W / 2 - 6, 1.0, 26), (W / 4 - 1, y_cab0 - 0.2, roof - 20), k.glass, 0.3))
    k.add(bx("Windshield_Divider", (2.2, 1.4, 26), (0, y_cab0 - 0.3, roof - 20), k.black, 0.3))
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        x = sx * (W / 2 + 0.2)
        k.add(bx(f"Glass_Door_{sd}", (1.0, cab_l * 0.55, 22), (x, y_cab0 + cab_l * 0.38, roof - 22), k.glass, 0.3))
        k.add(bx(f"Door_Seam_Front_{sd}", (0.6, 0.5, roof - zf - 14), (x, y_cab0 + 4, (roof + zf) / 2 - 4), k.black, 0.2))
        k.add(bx(f"Door_Seam_Rear_{sd}", (0.6, 0.5, roof - zf - 14), (x, y_cab0 + cab_l * 0.72, (roof + zf) / 2 - 4), k.black, 0.2))
        k.add(bx(f"Door_Handle_{sd}", (1.2, 5, 1.2), (x + sx * 0.4, y_cab0 + cab_l * 0.62, zf + 30), k.chrome, 0.4))
        k.add(tube(f"Grab_Handle_{sd}", [(x + sx * 1.5, y_cab0 + cab_l * 0.74, zf + 8), (x + sx * 1.5, y_cab0 + cab_l * 0.74, zf + 40)], 0.6, k.chrome))
        for i, z in enumerate((zf - 20, zf - 6)):
            k.add(bx(f"Step_{sd}_{i + 1}", (8, 18, 1.5), (sx * (W / 2 - 3), y_cab0 + cab_l * 0.55, z), k.alu, 0.5))
        # west-coast mirror on two arms
        mx, my, mz = sx * (W / 2 + 10), y_cab0 + 2, roof - 24
        k.add(tube(f"Mirror_Arm_Upper_{sd}", [(sx * W / 2, y_cab0 + 4, mz + 12), (mx, my, mz + 10)], 0.5, k.chrome))
        k.add(tube(f"Mirror_Arm_Lower_{sd}", [(sx * W / 2, y_cab0 + 4, mz - 14), (mx, my, mz - 10)], 0.5, k.chrome))
        k.add(bx(f"Mirror_Head_{sd}", (2.5, 7.5, 16), (mx, my, mz), k.black, 0.8))
        k.add(bx(f"Mirror_Glass_{sd}", (0.4, 6.5, 14.5), (mx, my + 3.9, mz), k.glass, 0.15))
    k.add(lz("Steering_Wheel", [(8.2, -0.6), (9.6, -0.6), (9.6, 0.6), (8.2, 0.6)], k.black, (-W / 4 + 2, y_cab0 + 16, roof - 42), segs=32))
    k.add(bx("Seat_Driver", (20, 20, 22), (-W / 4 + 2, y_cab0 + 32, zf + 22), k.black, 3.0))
    k.add(bx("Seat_Passenger", (20, 20, 22), (W / 4 - 2, y_cab0 + 32, zf + 22), k.black, 3.0))
    k.add(bx("Dash", (W - 10, 10, 8), (0, y_cab0 + 6, roof - 50), k.black, 2.0))
    k.mark("Mount_Driver", (-W / 4 + 2, y_cab0 + 32, zf + 34))
    k.mark("Mount_Door_L", (-W / 2, y_cab0 + cab_l * 0.4, zf + 30))
    k.mark("Mount_Door_R", (W / 2, y_cab0 + cab_l * 0.4, zf + 30))
    clearance_lamps(k, y_cab0 + 6, W / 2 - 6, roof + 1.2, "-Y")
    k.add(merge("Lamp_Clearance_Bases", [bx(f"Lb{i}", (3.2, 3.2, 1.0), (x, y_cab0 + 7, roof + 0.4), k.black, 0.3)
                                         for i, x in enumerate((-W / 2 + 10, -8, 0, 8, W / 2 - 10))]))
    y_end = y_cab1
    if kind == "sleeper":                                            # 72 in raised-roof sleeper
        sl, sroof = 72, s["height_ft"] * 12 - 2
        k.add(rb("Sleeper_Box", (W, sl, sroof - zf), (0, y_cab1 + sl / 2 - 2, (zf + sroof) / 2), k.paint, 0.08))
        f = bx("Roof_Fairing", (W - 6, cab_l + 10, sroof - roof + 6), (0, y_cab0 + cab_l / 2 + 10, (roof + sroof) / 2 - 2), k.paint, 4.0)
        f.rotation_euler = (math.radians(-10), 0, 0)                 # raked front: wind deflector over the cab
        k.add(f)
        for sx in (-1, 1):
            k.add(bx(f"Sleeper_Bunk_Window_{'L' if sx < 0 else 'R'}", (0.8, 16, 10), (sx * (W / 2 + 0.2), y_cab1 + 30, zf + 50), k.glass, 0.3))
            k.add(bx(f"Sleeper_Storage_Door_{'L' if sx < 0 else 'R'}", (0.8, 22, 16), (sx * (W / 2 + 0.2), y_cab1 + 42, zf + 14), k.paint, 0.4))
        y_end = y_cab1 + sl
    if heavy:                                                        # air cleaner, exhaust stack, fuel + DEF tanks
        k.add(lz("Air_Cleaner", cyl_prof(7, 30), k.chrome, (-(W / 2 + 6), y_cab0 - 4, zf + 22), segs=36))
        stack_top = s["height_ft"] * 12 - (6 if kind == "sleeper" else 0)
        sy = y_end + 4
        k.add(lz("Exhaust_Stack", [(0, 0), (2.5, 0), (2.5, stack_top - zf - 12), (2.2, stack_top - zf - 8), (2.6, stack_top - zf), (0, stack_top - zf)], k.chrome, (W / 2 - 2, sy, zf), segs=32))
        k.add(lz("Exhaust_HeatShield", cyl_prof(3.2, 40), k.chrome, (W / 2 - 2, sy, zf + 30), segs=32))
        tl = 54 if kind == "sleeper" else 42
        for sx, nm in ((-1, "Fuel_Tank_L"), (1, "Fuel_Tank_R")):
            ty = y_cab0 + cab_l * 0.15 + (0 if sx < 0 else 8)
            k.add(ly(nm, cyl_prof(12.5, tl, 1.5), k.alu, (sx * (W / 2 - 10), ty, zf - 12), segs=40))
            for j in (0.2, 0.8):
                k.add(ly(f"{nm}_Strap_{int(j * 10)}", [(0, 0), (12.9, 0), (12.9, 2), (0, 2)], k.steel, (sx * (W / 2 - 10), ty + tl * j, zf - 12), segs=40))
        k.add(bx("DEF_Tank", (12, 14, 14), (W / 2 - 10, y_cab0 + cab_l * 0.15 + tl + 18, zf - 10), k.white, 2.0))
        k.add(bx("Battery_Box", (14, 22, 14), (-(W / 2 - 10), y_cab0 + cab_l * 0.15 + tl + 18, zf - 10), k.steel, 1.0))
    else:
        k.add(ly("Fuel_Tank_L", cyl_prof(10, 36, 1.2), k.alu, (-(W / 2 - 8), y_cab0 + 10, zf - 10), segs=36))
        k.add(tube("Exhaust_Tailpipe", [(18, y_cab0, zf - 12), (22, y_cab0 + 60, zf - 12), (40, y_cab0 + 64, zf - 14)], 1.8, k.chrome))
    return y_end, zf, W


# --------------------------------------------------------------------------- bodies
def service_body(k, y0, length, zf, W, trade, s):
    """Compartment body: 3 vertical + 2 horizontal compartments a side, cargo well, bumper step."""
    h, depth = 46, 21
    zb = zf + 2
    k.add(bx("ServiceBody_Floor", (W, length, 3), (0, y0 + length / 2, zb + 1.5), k.steel, 0.5))
    for sx in (-1, 1):
        sd = "L" if sx < 0 else "R"
        k.add(bx(f"ServiceBody_Compartments_{sd}", (depth, length, h), (sx * (W / 2 - depth / 2), y0 + length / 2, zb + h / 2 - 6), k.white, 1.0))
        doors = [(0.0, 0.22, "V"), (0.22, 0.44, "H"), (0.44, 0.66, "H"), (0.66, 0.84, "V"), (0.84, 1.0, "V")]
        ds = []
        for i, (a, b, o) in enumerate(doors):
            yy, dl = y0 + length * (a + b) / 2, length * (b - a) - 2
            ds.append(bx(f"Door{i}", (0.8, dl, h - 12), (sx * (W / 2 + 0.3), yy, zb + h / 2 - 4), k.white, 0.4))
            ds.append(bx(f"Latch{i}", (1.2, 4, 2), (sx * (W / 2 + 1), yy + (dl / 2 - 4 if o == "V" else 0), zb + (h / 2 - 4 if o == "V" else h - 14)), k.chrome, 0.4))
        k.add(merge(f"ServiceBody_Doors_{sd}", ds))
    k.add(bx("ServiceBody_RearBumper_Step", (W - 8, 10, 6), (0, y0 + length + 4, zb - 8), k.steel, 0.8))
    k.add(merge("ServiceBody_Hinges", [bx(f"H{i}", (0.8, 1.2, h - 14), (sx * (W / 2 + 0.8), y0 + length * f, zb + h / 2 - 4), k.chrome, 0.3)
                                       for i, (sx, f) in enumerate([(sx, f) for sx in (-1, 1) for f in (0.01, 0.43, 0.65, 0.99)])]))
    tail_lamps(k, y0 + length + 0.5, W / 2, zb + 6)
    ztop = zb + h - 6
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
        k.add(lx("Wire_Reel_Rack", cyl_prof(5, 18), k.steel, (-9, y0 + length - 12, zb + 14)))
    else:                                                            # pipe rack + drain jetter hose reel
        rail_z = ztop + 14
        for sx in (-1, 1):
            k.add(tube(f"PipeRack_Rail_{'L' if sx < 0 else 'R'}", [(sx * (W / 2 - 4), y0, rail_z), (sx * (W / 2 - 4), y0 + length, rail_z)], 1.0, k.steel))
        k.add(merge("PipeRack_Pipes_PVC", [ly(f"P{i}", cyl_prof(1.3, length + 20, 0.2), k.white, (-20 + i * 3.2, y0 - 10, rail_z + 2), segs=32) for i in range(8)]))
        k.add(merge("PipeRack_Pipes_Copper", [ly(f"C{i}", cyl_prof(0.6, length, 0.1), k.T.brass, (8 + i * 1.8, y0, rail_z + 1.5), segs=32) for i in range(6)]))
        k.add(lx("Jetter_Hose_Reel", [(0, -12), (14, -12), (14, -10), (8, -9), (8, 9), (14, 10), (14, 12), (0, 12)], k.decal, (0, y0 + length - 18, zb + 16)))
        k.add(lx("Jetter_Hose_Wrap", [(8, -9), (11, -8.5), (11, 8.5), (8, 9)], k.black, (0, y0 + length - 18, zb + 16)))
        k.add(bx("Jetter_Pump_Unit", (24, 20, 20), (0, y0 + 16, zb + 12), k.decal, 2.0))
    k.mark("Mount_Cargo", (0, y0 + length / 2, zb + 4))
    k.mark("Mount_Toolbox_L", (-(W / 2 + 1), y0 + length * 0.33, zb + 20))
    k.mark("Mount_Toolbox_R", (W / 2 + 1, y0 + length * 0.33, zb + 20))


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
    tail_lamps(k, y0 + length + 3.5, W / 2, zb + 6)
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
    clearance_lamps(k, y0 + length + 0.6, W / 2 - 4, height_top - 3, "Y")
    tail_lamps(k, y0 + length + 0.5, W / 2, z_floor - 8)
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


def derrick(k, y_turret, z, length_in):
    """ANSI A10.31 digger derrick: turret, 3-section telescoping boom stowed forward, auger on its hanger, pole guide."""
    k.add(lz("Derrick_Turret", cyl_prof(20, 16), k.white, (0, y_turret, z), segs=48))
    k.add(bx("Derrick_Pedestal", (28, 28, 22), (0, y_turret, z + 26), k.white, 1.5))
    secs = [(16, 14, length_in * 0.95), (12, 11, length_in * 0.8), (9, 8, length_in * 0.65)]
    for i, (w, h, l) in enumerate(secs):
        k.add(bx(f"Derrick_Boom_Section_{i + 1}", (w, l, h), (0, y_turret - l / 2 + 10, z + 46 + i * 0.5), k.white if i < 2 else k.fiber, 1.2))
    k.add(lx("Derrick_Sheave", [(0, 0), (6, 0), (6, 3), (0, 3)], k.steel, (-1.5, y_turret - secs[2][2] + 10, z + 46), segs=32))
    k.add(ly("Derrick_Lift_Cylinder", cyl_prof(4, length_in * 0.35), k.chrome, (0, y_turret - length_in * 0.38, z + 32), segs=24))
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
def straight_truck(aid, k, s):
    y_cab1, zf, W = cab(k, s, aid)
    L = s["length_ft"] * 12
    Wb = s["width_in"]
    axles = s["axles"]
    R = 0
    for i, a in enumerate(axles):
        R = max(R, axle(k, f"A{i + 1}", a, a["x_ft"] * 12, Wb))
    frame_rails(k, 8, L - 6, zf)
    body = s["body"]
    y0 = y_cab1 + 4
    blen = L - y0 - 4
    if body == "service":
        service_body(k, y0, blen, zf, Wb, s["trade"], s)
    elif body == "dump":
        dump_body(k, y0, blen - 6, zf, Wb)
    elif body == "box":
        z_floor = s["floor_h_in"]
        box_body(k, y0, blen, z_floor, Wb, s["height_ft"] * 12, s.get("lift_gate"))
    elif body == "flatbed":
        z = zf + 6
        dl = s["deck_ft"] * 12
        y0 = L - dl - 2
        headache_rack(k, y0 - 2, z, Wb)
        flat_deck(k, y0, dl, z, Wb)
        tail_lamps(k, L - 1, Wb / 2, z - 8)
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
        y0b = y_cab1 + 4
        blen = L - y0b - 4
        # utility body (shorter, taller compartments) with a turret mid-body
        h = 50
        for sx in (-1, 1):
            k.add(bx(f"UtilityBody_Compartments_{'L' if sx < 0 else 'R'}", (22, blen, h), (sx * (Wb / 2 - 11), y0b + blen / 2, zf + h / 2 - 4), k.white, 1.0))
            k.add(merge(f"UtilityBody_Doors_{'L' if sx < 0 else 'R'}", [bx(f"Ud{i}", (0.8, blen / 4 - 2, h - 12), (sx * (Wb / 2 + 0.3), y0b + blen * (i + 0.5) / 4, zf + h / 2 - 2), k.white, 0.4) for i in range(4)]
                    + [bx(f"Ul{i}", (1.2, 4, 2), (sx * (Wb / 2 + 1), y0b + blen * (i + 0.5) / 4, zf + h - 12), k.chrome, 0.4) for i in range(4)]))
        k.add(bx("UtilityBody_CargoFloor", (Wb - 44, blen, 3), (0, y0b + blen / 2, zf + 1.5), k.steel, 0.5))
        tail_lamps(k, L - 3, Wb / 2, zf + 4)
        k.add(bx("UtilityBody_RearBumper", (Wb - 6, 8, 6), (0, L - 4, zf - 6), k.steel, 0.8))
        if body == "bucket":
            bucket_boom(k, L - 36, zf + 4, s["boom"]["working_h_ft"] * 12 * 0.36, s)
            outriggers(k, L - 24, zf - 6, Wb)
            k.add(bx("Boom_Rest_Cab", (16, 8, 20), (0, y_cab1 + 2, zf + 54), k.white, 1.0))
        else:
            derrick(k, y_cab1 + 30, zf + 4, (L - y_cab1) * 0.9)
            outriggers(k, y_cab1 + 14, zf - 6, Wb, 1, "Front")
            outriggers(k, L - 22, zf - 6, Wb, 1, "Rear")
    mud_flaps(k, axles[-1]["x_ft"] * 12 + R + 6, Wb / 2, R)
    k.add(bx("Rear_Impact_Guard", (Wb - 10, 4, 5), (0, L - 6, LIM["rear_guard_max_h_in"] - 3), k.steel, 0.6))
    return {"kind": "straight_truck", "body": body}


def tractor(aid, k, s):
    y_end, zf, W = cab(k, s, aid)
    L = s["length_ft"] * 12
    R = 0
    for i, a in enumerate(s["axles"]):
        R = max(R, axle(k, f"A{i + 1}", a, a["x_ft"] * 12, s["width_in"]))
    frame_rails(k, 8, L - 2, zf)
    fy, fz = s["fifth_wheel_ft"] * 12, s["fifth_wheel_h_in"]
    k.add(bx("FifthWheel_Mount_Plate", (34, 30, 3), (0, fy, fz - 4.5), k.frame, 0.5))
    k.add(lz("FifthWheel_Top_Plate", [(0, 0), (17.5, 0), (18, 1.2), (17.5, 2.4), (0, 2.4)], k.frame, (0, fy, fz - 2.4), segs=48))
    k.add(bx("FifthWheel_Throat", (4.5, 16, 2.6), (0, fy + 10, fz - 1.1), k.black, 0.4))
    k.add(tube("FifthWheel_Release_Handle", [(18, fy, fz - 2), (26, fy - 2, fz - 4)], 0.5, k.yellow))
    k.add(bx("Deck_Plate_Grip", (36, 30, 1.5), (0, y_end + 18, zf + 1), k.alu, 0.3))
    coil_y = y_end + 8
    for nm, col, off in (("Service", k.T.cap, -3), ("Emergency", k.red, 3)):   # coiled air lines (blue/red) + 7-way (green)
        pts = [(off + 4 * math.cos(t), coil_y + 6 * math.sin(t) * 0.3 + t * 0.6, zf + 30 + 8 * math.sin(t)) for t in [i * 0.4 for i in range(60)]]
        k.add(tube(f"Air_Line_{nm}_Coil", pts, 0.45, col))
    pts = [(-8 + 4 * math.cos(t), coil_y + t * 0.6, zf + 30 + 8 * math.sin(t)) for t in [i * 0.4 for i in range(60)]]
    k.add(tube("Electrical_7Way_Coil", pts, 0.5, k.decal))
    k.add(bx("Pogo_Stick", (2, 2, 30), (0, y_end + 4, zf + 16), k.steel, 0.4))
    k.add(merge("Gladhand_Couplers", [lz(f"Gh{i}", cyl_prof(1.4, 1.2), col, (sx * 3, y_end + 6, zf + 46), segs=24) for i, (sx, col) in enumerate(((-1, k.T.cap), (1, k.red)))]))
    mud_flaps(k, s["axles"][-1]["x_ft"] * 12 + R + 6, s["width_in"] / 2, R)
    tail_lamps(k, L - 2, s["width_in"] / 2 - 10, R * 2 + 4)
    k.mark("Mount_FifthWheel", (0, fy, fz))
    k.mark("Port_Gladhand_Service", (-3, y_end + 6, zf + 46))
    k.mark("Port_Gladhand_Emergency", (3, y_end + 6, zf + 46))
    k.mark("Port_7Way", (-8, y_end + 6, zf + 44))
    return {"kind": "tractor", "fifth_wheel_in": [fy, fz]}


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
        R = max(R, axle(k, f"T{i + 1}", a, (a["x_ft"] - s["kingpin_ft"]) * 12, W))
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
        tail_lamps(k, y_rear + 0.5, W / 2, 36)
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
            clearance_lamps(k, y_rear + 1.6, W / 2 - 4, top - 2, "Y")
            clearance_lamps(k, y_front - 0.6, W / 2 - 4, top - 2, "-Y")
            for i in range(s.get("logistics_posts", 0) // 2):
                k.mark(f"Mount_ETrack_{i + 1}", ((-1) ** i * (W / 2 - 1.5), y_front + 30 + i * (L - 60) / max(1, s["logistics_posts"] // 2 - 1), zf + 50))
            k.mark("Mount_Cargo", (0, (y_front + y_rear) / 2, zf))
            k.mark("Mount_DockFace", (0, y_rear + 2, zf))
        else:                                                        # flatbed: oak deck, winches, stake pockets
            flat_deck(k, y_front, L, zf, W, "Flatbed_Deck")
            winches(k, y_front, L, zf, W, s.get("winches", 12) // 2)
            k.add(bx("Flatbed_Front_Bulkhead_Rack", (W - 8, 4, 36), (0, y_front + 4, zf + 18), k.alu, 1.0))
            k.add(merge("Flatbed_Front_Bulkhead_Louvers", [bx(f"Fl{i}", (W - 14, 1, 2.5), (0, y_front + 1.5, zf + 6 + i * 5), k.steel, 0.3) for i in range(6)]))
        tail_lamps(k, y_rear + 0.5, W / 2, zf - 8)
        rear_guard(k, y_rear - 6, W)
        conspicuity(k, y_front + 20, y_rear - 20, zf + (6 if body == "van" else -4), W, y_rear + (2.5 if body == "van" else 0), top)
        mud_flaps(k, ys[-1] + R + 6, W / 2, R)
        for sx in (-1, 1):
            k.add(lz(f"Gladhand_Trailer_{'L' if sx < 0 else 'R'}", cyl_prof(1.4, 1.2), k.T.cap if sx < 0 else k.red, (sx * 4, y_front - 0.5, zf + 30), segs=24))
        k.add(lz("Receptacle_7Way_J560", cyl_prof(1.6, 2.0), k.black, (-10, y_front - 1, zf + 34), segs=24))
    k.mark("Port_Gladhand_Service", (-4, y_front - 1, (zf if body != "lowboy" else 52) + 30))
    k.mark("Port_Gladhand_Emergency", (4, y_front - 1, (zf if body != "lowboy" else 52) + 30))
    k.mark("Port_7Way", (-10, y_front - 1, (zf if body != "lowboy" else 52) + 34))
    return {"kind": "semitrailer", "body": body, "kingpin_in": kp}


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
    k.add(disc("Beacon_Amber", (0, 186, 126), 3, 5, k.amber, "Z"))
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
    return {"kind": "paver", "screed_ft": s["screed_ft"]}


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
    k.add(disc("Beacon_Amber", (0, L / 2 - 17, top), 3, 5, k.amber, "Z"))
    k.add(lz("Exhaust_Stack", cyl_prof(2, 18), k.black, (W / 2 - 14, L / 2 + 30, df + 40), segs=24))
    k.mark("Mount_Operator", (0, L / 2 - 14, df + 66))
    for i, (x, y) in enumerate(((-dw / 2, yf), (dw / 2, yf), (-dw / 2, yr), (dw / 2, yr))):
        k.mark(f"Mount_Tiedown_{i + 1}", (x * 1.2, y, df / 2 + 8))
    return {"kind": "roller"}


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
