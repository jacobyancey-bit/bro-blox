"""
Hearth & Beam - utility services factory (golden rule G1). Fictional make only (L2): "HB GRIDWORKS".
Every size comes from assets/standards/utility_standards.json (ANSI O5.1 poles, IEEE C57.12 transformers, NEC 310.16 /
Chapter 9 conductors, AWWA C151 / C900 water pipe, ASTM D3034 sewer pipe, ASTM D2513 PE gas pipe, Ten States manholes);
the UTILITY CODE audit (scripts/utility_code.py, src/engine/utilityCode.ts) checks each install with the same numbers.
Pipe and cable colours follow the APWA uniform colour code.

Frames: feet, +Z up, front -Y, origin bottom centre. Poles stand butt-down at z = 0 with Mark_Groundline at the setting
depth (10% + 2 ft) - the utility crew sets that mark at grade. Pipes lie along +X. Reels stand on their flanges.
Mesh parts never start with Mount_/Port_/Socket_/Anchor_ (reserved for empties).

ID TABLE (script_declares_asset needs the literals):
  "util_pole_wood_35_c5" "util_pole_wood_40_c4" "util_pole_wood_45_c3"
  "util_xfmr_pole_25kva" "util_xfmr_pole_50kva" "util_xfmr_pad_1ph_50kva" "util_xfmr_pad_3ph_500kva"
  "util_reel_thhn_12_black" "util_reel_thhn_10_red" "util_reel_thwn_6_white" "util_reel_xhhw_4_0_black" "util_reel_ser_4_0"
  "util_reel_urd_4_0_triplex" "util_reel_triplex_2" "util_reel_acsr_1_0"
  "util_pipe_di_8" "util_pipe_c900_8" "util_pipe_di_12" "util_pipe_sdr35_8" "util_pipe_sdr35_12" "util_pipe_pe_gas_4"
  "util_manhole_48" "util_valve_gate_8" "util_handhole_urd" "util_meter_set_gas" "util_meter_pit_water"
"""

import json
import math
import os
import sys

import bpy  # noqa: F401

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to, add_beveled_box  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
from lathe import lathe, sweep  # noqa: E402

FACTORY = "utility"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
U = json.load(open(os.path.join(ROOT, "assets/standards/utility_standards.json"), encoding="utf-8"))
SPEC = {**U["poles"], **U["transformers"], **U["reels"], **U["pipes"], **U["structures"]}
PRODUCTS = {a: a for a in SPEC}
COL = U["colors"]


class Kit:
    def __init__(self):
        m = make_mat
        self.wood = m("Util_PoleWood_Treated", (0.36, 0.25, 0.16, 1), roughness=0.85)
        self.steel = m("Util_GalvSteel", (0.62, 0.63, 0.64, 1), roughness=0.45, metallic=0.85)
        self.tank = m("Util_TankGray", (0.55, 0.58, 0.6, 1), roughness=0.5, metallic=0.4)
        self.pad_green = m("Util_PadGreen", (0.2, 0.32, 0.22, 1), roughness=0.5, metallic=0.3)
        self.porcelain = m("Util_Porcelain", (0.55, 0.36, 0.22, 1), roughness=0.15)
        self.poly = m("Util_PolymerGray", (0.6, 0.62, 0.6, 1), roughness=0.4)
        self.concrete = m("Util_Concrete", (0.62, 0.61, 0.58, 1), roughness=0.9)
        self.iron = m("Util_CastIron", (0.16, 0.16, 0.17, 1), roughness=0.6, metallic=0.6)
        self.di = m("Util_DuctileIron_Asphaltic", (0.08, 0.08, 0.09, 1), roughness=0.5, metallic=0.3)
        self.reel_wood = m("Util_ReelPlywood", (0.72, 0.58, 0.38, 1), roughness=0.8)
        self.copper = m("Util_Copper", (0.78, 0.45, 0.25, 1), roughness=0.3, metallic=1.0)
        self.alum = m("Util_Aluminium", (0.78, 0.79, 0.8, 1), roughness=0.35, metallic=1.0)
        self.label = m("Util_LabelWhite", (0.93, 0.93, 0.9, 1), roughness=0.5)
        self.warn = m("Util_WarningYellow", (0.95, 0.78, 0.1, 1), roughness=0.5)
        self.black = m("Util_Black", (0.04, 0.04, 0.04, 1), roughness=0.5)
        self.sys = {k: m(f"Util_APWA_{k}", (*v, 1), roughness=0.45) for k, v in COL.items()}
        self.ins = {c: m(f"Util_Insulation_{c}", rgb + (1,), roughness=0.4) for c, rgb in
                    {"black": (0.04, 0.04, 0.04), "red": (0.7, 0.06, 0.05), "white": (0.9, 0.9, 0.88), "gray": (0.55, 0.56, 0.57),
                     "bare": (0.78, 0.79, 0.8)}.items()}
        self.parts, self.marks = [], []

    def add(self, *obs):
        for o in obs:
            (self.parts.extend if isinstance(o, list) else self.parts.append)(o)
        return obs[0] if len(obs) == 1 else obs

    def mark(self, name, at, rot=(0, 0, 0)):
        self.marks.append(add_empty(name, at, rot))


def bx(name, size_in, at_in, mat, ease=0.125):
    """Eased box in inches (>= 0.5 in thick keeps the smooth-shading gate happy)."""
    return add_beveled_box(name, tuple(s * IN for s in size_in), tuple(a * IN for a in at_in), mat,
                           min(ease, min(size_in) * 0.25) * IN, 3)


def lz(name, prof_in, mat, at_in=(0, 0, 0), segs=48, closed=False):
    """Lathe an (r, z) inch profile about +Z."""
    ob = lathe(name, [(r * IN, z * IN) for r, z in prof_in], mat, segs=segs, closed=closed)
    ob.location = tuple(a * IN for a in at_in)
    return ob


def lx(name, prof_in, mat, at_in=(0, 0, 0), segs=48, closed=False):
    """Lathe an (r, x) inch profile about +X (pipes, reels, crossarm pins)."""
    ob = lathe(name, [(r * IN, x * IN) for r, x in prof_in], mat, segs=segs, closed=closed)
    ob.rotation_euler = (0, math.radians(90), 0)
    ob.location = tuple(a * IN for a in at_in)
    return ob


def tube(name, pts_in, r_in, mat, segs=12):
    return sweep(name, [tuple(v * IN for v in p) for p in pts_in], r_in * IN, mat, segs=max(12, segs))


def ribbed(r_core, r_skirt, h, n):
    """Insulator / bushing profile: core with n rain skirts (closed outline, inches)."""
    out = [(r_core, 0.0)]
    for i in range(n):
        z = h * (i + 0.2) / n
        out += [(r_core, z), (r_skirt, z + h * 0.08 / n * 3), (r_skirt * 0.92, z + h * 0.16 / n * 3), (r_core, z + h * 0.3 / n * 3)]
    out += [(r_core * 0.8, h), (0.0, h)]
    return out


# --------------------------------------------------------------------------- poles
def insulator(k, name, at):
    k.add(lz(name, [(0.0, 0.0)] + ribbed(1.2, 2.6, 5.5, 3)[1:], k.porcelain, at, segs=32))


def build_pole(aid, k, s):
    L = s["length_ft"] * 12
    r_top, r_g = s["top_circ_in"] / (2 * math.pi), s["groundline_circ_in"] / (2 * math.pi)
    depth = s["length_ft"] * U["limits"]["pole_setting_depth"]["fraction"] + U["limits"]["pole_setting_depth"]["plus_ft"]
    zg = depth * 12
    prof = [(0, 0), (r_g * 1.06, 0), (r_g * 1.04, zg * 0.5), (r_g, zg)]
    prof += [(r_g + (r_top - r_g) * t, zg + (L - zg) * t) for t in (0.25, 0.5, 0.75, 1.0)] + [(r_top * 0.9, L + 0.6), (0, L + 0.8)]
    k.add(lz("Pole_Shaft_Wood", prof, k.wood, segs=32))
    k.add(lz("Pole_Brand_Tag", [(0, -0.2), (r_g * 1.02 + 0.05, -0.2), (r_g * 1.02 + 0.05, 0.2), (0, 0.2)], k.steel, (0, 0, 120), segs=32))
    k.add(bx("Pole_Brand_Plate", (3.0, 0.5, 4.0), (0, -(r_g + 0.3), 120), k.steel, 0.1))
    za = L - 18
    k.add(bx("Crossarm_Fiberglass_8ft", (96, 3.625, 4.625), (0, -(r_top + 2.0), za), k.wood, 0.3))
    for sx in (-1, 1):
        k.add(tube(f"Crossarm_Brace_{'L' if sx < 0 else 'R'}", [(sx * 2, -(r_top + 0.5), za - 26), (sx * 28, -(r_top + 2.0), za - 2)], 0.6, k.steel))
        k.add(lz(f"Pin_{'L' if sx < 0 else 'R'}", [(0, 0), (0.5, 0), (0.5, 4), (0, 4.2)], k.steel, (sx * 42, -(r_top + 2.0), za + 2.3), segs=16))
        insulator(k, f"Insulator_Pin_{'L' if sx < 0 else 'R'}", (sx * 42, -(r_top + 2.0), za + 6.0))
    k.add(lz("Pin_Top", [(0, 0), (0.5, 0), (0.5, 4), (0, 4.2)], k.steel, (0, 0, L + 0.6), segs=16))
    insulator(k, "Insulator_Pin_Top", (0, 0, L + 4.0))
    zr = za - 72                                                      # secondary rack: 3 spool insulators
    k.add(bx("Secondary_Rack", (1.2, 1.0, 26), (0, -(r_top + 1.4), zr), k.steel, 0.2))
    for i in range(3):
        k.add(lx(f"Insulator_Spool_{i}", [(0.0, 0), (1.3, 0), (1.6, 0.6), (1.1, 1.5), (1.6, 2.4), (1.3, 3.0), (0, 3.0)], k.porcelain,
                 (-1.5, -(r_top + 3.6), zr - 8 + 8 * i), segs=24))
    k.add(tube("Ground_Wire_Molding", [(0, -(r_top + 0.4), L - 2), (0, -(r_g * 0.95 + 0.4), zg + 24), (0, -(r_g + 0.4), zg - 6)], 0.35, k.copper))
    k.add(lz("Ground_Rod_Clamp", [(0, 0), (0.7, 0), (0.7, 1.5), (0, 1.5)], k.copper, (0, -(r_g + 0.9), zg - 8), segs=16))
    k.mark("Mark_Groundline", (0, 0, zg * IN))
    k.mark("Mount_Crossarm", (0, -(r_top + 2.0) * IN, za * IN))
    k.mark("Mount_Transformer", (0, (r_top + 1.0) * IN, (za - 40) * IN))
    k.mark("Port_ServiceDrop", (0, -(r_top + 4.5) * IN, zr * IN))
    return {"kind": "pole", "setting_depth_ft": round(depth, 1), "height_above_grade_ft": round(s["length_ft"] - depth, 1)}


# --------------------------------------------------------------------------- transformers
def bushing(k, name, at, h=8.0, r=1.4, mat=None):
    k.add(lz(name, [(0.0, 0.0)] + ribbed(r * 0.6, r, h, 3)[1:], mat or k.porcelain, at, segs=32))


def build_xfmr_pole(aid, k, s):
    R, H = s["dia_in"] / 2, s["h_in"]
    k.add(lz("Tank_Body", [(0, 0), (R * 0.9, 0), (R, 1.0), (R, H - 2.5), (R * 1.04, H - 2.0), (R * 1.04, H - 1.2), (0, H - 1.2)], k.tank, segs=48))
    k.add(lz("Tank_Cover", [(0, H - 1.4), (R * 1.02, H - 1.4), (R * 0.98, H - 0.4), (R * 0.6, H + 0.6), (0, H + 0.8)], k.tank, segs=48))
    for sx in (-1, 1):
        bushing(k, f"Bushing_Primary_H{1 if sx < 0 else 2}", (sx * R * 0.35, 0, H + 0.4), 9.0, 1.6)
    for i, sx in enumerate((-1, 0, 1)):
        bushing(k, f"Bushing_Secondary_X{i + 1}", (sx * R * 0.45, -R * 0.95, H * 0.72), 3.0, 1.0, k.poly)
    for sz in (H * 0.75, H * 0.3):
        k.add(bx(f"Hanger_Bracket_{int(sz)}", (8.0, 3.0, 2.0), (0, R + 1.0, sz), k.steel, 0.25))
    k.add(lz("Arrester_Surge", [(0.0, 0.0)] + ribbed(0.8, 1.4, 7.0, 3)[1:], k.poly, (R * 0.8, R * 0.3, H - 4), segs=24))
    k.add(lz("Ground_Lug", [(0, 0), (0.5, 0), (0.5, 1.2), (0, 1.2)], k.copper, (0, -R * 0.98, H * 0.15), segs=16))
    k.add(bx("Label_KVA_Stencil", (6.0, 0.5, 3.5), (0, -R * 0.99, H * 0.45), k.label, 0.1))
    k.mark("Mount_PoleHanger", (0, (R + 2.5) * IN, H * 0.75 * IN))
    k.mark("Port_Primary", (0, 0, (H + 9.4) * IN))
    k.mark("Port_Secondary", (0, -(R + 3.0) * IN, H * 0.72 * IN))
    return {"kind": "transformer_pole"}


def build_xfmr_pad(aid, k, s):
    W, D, H = s["w_in"], s["d_in"], s["h_in"]
    k.add(bx("Pad_Concrete", (W + 10, D + 10, 6.0), (0, 0, 3.0), k.concrete, 0.5))
    k.add(bx("Cabinet_Body", (W, D, H - 2), (0, 0, 6 + (H - 2) / 2), k.pad_green, 1.0))
    k.add(bx("Cabinet_Roof", (W + 1, D + 1, 2.0), (0, 0, 6 + H - 1), k.pad_green, 0.6))
    for sx in (-1, 1):
        k.add(bx(f"Cabinet_Door_{'L' if sx < 0 else 'R'}", (W / 2 - 1.5, 0.6, H - 8), (sx * W / 4, -D / 2 - 0.3, 6 + H / 2 - 1), k.pad_green, 0.25))
        for hz in (0.25, 0.75):
            k.add(lz(f"Door_Hinge_{'L' if sx < 0 else 'R'}_{int(hz * 100)}", [(0, 0), (0.45, 0), (0.45, 3.0), (0, 3.0)], k.steel,
                     (sx * (W / 2 - 1.0), -D / 2 - 0.6, 6 + (H - 8) * hz + 2), segs=16))
    k.add(lz("Lock_PentaBolt", [(0, 0), (0.75, 0), (0.75, 0.8), (0.5, 1.4), (0, 1.4)], k.steel, (0, -D / 2 - 0.6, 6 + H * 0.55), segs=16))
    k.parts[-1].rotation_euler = (math.radians(90), 0, 0)
    k.add(bx("Label_Warning_HighVoltage", (10.0, 0.5, 6.0), (W / 4, -D / 2 - 0.65, 6 + H * 0.7), k.warn, 0.1))
    k.add(bx("Label_KVA_Stencil", (6.0, 0.5, 3.5), (-W / 4, -D / 2 - 0.65, 6 + H * 0.7), k.label, 0.1))
    for i in range(6 if s["phases"] == 3 else 2):                     # internal elbows (dead-front bushings) behind the doors
        bushing(k, f"Bushing_Elbow_H{i + 1}", (-W / 2 + 6 + i * 4.5, -D / 2 + 4, 6 + H * 0.45), 4.0, 1.0, k.poly)
    k.add(bx("Vent_Louver", (12.0, 0.5, 3.0), (0, D / 2 + 0.3, 6 + H - 8), k.iron, 0.1))
    k.mark("Port_PrimaryConduit", (-W / 4 * IN, 0, 0))
    k.mark("Port_SecondaryConduit", (W / 4 * IN, 0, 0))
    return {"kind": "transformer_pad"}


# --------------------------------------------------------------------------- reels
def build_reel(aid, k, s):
    t = U["conductors"]["types"][s["type"]]
    n = s.get("conductors", 1)
    od = U["conductors"]["thhn_od_in"].get(s["size"], 0.5) * (1.25 if t["jacket"] != "nylon" else 1.0)
    bundle = od * (2.15 if n == 3 else (2.4 if n == 4 else 1.0))
    if t["jacket"] == "bare":
        od = bundle = U["conductors"]["thhn_od_in"][s["size"]] * 0.85
    big = bundle > 0.6
    Rf, W, Rd = (18.0, 16.0, 7.0) if big else (12.0, 9.0, 4.5)
    for sy in (-1, 1):
        k.add(lx(f"Reel_Flange_{'L' if sy < 0 else 'R'}", [(2.0, 0), (Rf, 0), (Rf, 1.0), (2.0, 1.0)], k.reel_wood,
                 (sy * (W / 2 + 0.5) - 0.5, 0, Rf), segs=48, closed=True))
    k.add(lx("Reel_Drum_Arbor", [(1.5, 0), (Rd, 0), (Rd, W), (1.5, W)], k.reel_wood, (-W / 2, 0, Rf), segs=48, closed=True))
    Rw = Rd + (Rf - Rd) * 0.7                                          # outer wound layer radius
    mat = k.ins.get(s["color"], k.ins["black"])
    turns = int(W / bundle)
    if turns <= 90:                                                    # helix of the real cable on the outer layer
        pts = []
        for i in range(turns * 20 + 1):
            a = 2 * math.pi * i / 20
            pts.append((-W / 2 + bundle / 2 + bundle * i / 20, Rw * math.cos(a), Rf + Rw * math.sin(a)))
        k.add(tube("Cable_Wound_Layer", pts, bundle / 2, mat, segs=12))
    else:                                                              # fine wire: ridged wound surface, one ridge per turn
        prof = [(Rd, 0)]
        for i in range(turns * 2 + 1):
            prof.append((Rw + (od * 0.35 if i % 2 else 0.0), W * i / (turns * 2)))
        prof.append((Rd, W))
        k.add(lx("Cable_Wound_Layer", prof, mat, (-W / 2, 0, Rf), segs=64, closed=True))
    tail = [(W / 2 - bundle, -Rw * 0.2, Rf + Rw), (W / 2 + 3, -Rw * 0.6, Rf + Rw + 2), (W / 2 + 6, -Rw - 6, Rf + 3), (W / 2 + 7, -Rw - 14, bundle)]
    k.add(tube("Cable_Tail", tail, bundle / 2, mat, segs=12))
    ends = [k.copper if t["metal"] == "cu" else k.alum]
    k.add(lz("Cable_Conductor_End", [(0, 0), (od * 0.32, 0), (od * 0.32, 1.2), (0, 1.2)], ends[0],
             (W / 2 + 7, -Rw - 14.0 - 0.6, bundle), segs=16))
    k.parts[-1].rotation_euler = (math.radians(90), 0, 0)
    k.add(bx("Label_Reel_Tag", (0.5, 6.0, 4.0), (W / 2 + 1.25, 0, Rf + Rf * 0.55), k.label, 0.1))
    return {"kind": "reel", "cable": s, "od_in": round(od, 3), "metal": t["metal"], "temp_c": t["temp_c"],
            "ampacity_75c": U["conductors"]["ampacity"][t["metal"]].get(s["size"], [None, None])[1]}


# --------------------------------------------------------------------------- pipes
def build_pipe(aid, k, s):
    R, w, L = s["od_in"] / 2, s["wall_in"], s["length_ft"] * 12
    mat = {"ductile_iron": k.di, "pvc_c900_dr18": k.sys["water"], "pvc_sdr35": k.sys["sewer"], "pe_sdr11": k.sys["gas"]}[s["material"]]
    bell = s["joint"] != "butt fusion"
    rb = R + w + 0.6 if bell else R
    prof = [(R - w, 0.3), (R - 0.15, 0), (R, 0.4), (R, L - (5.0 if bell else 0.4))]
    if bell:
        prof += [(rb, L - 3.8), (rb, L), (R + 0.12, L), (R + 0.12, L - 3.6), (R - w, L - 4.2)]
    else:
        prof += [(R, L), (R - w, L)]
    k.add(lx("Pipe_Barrel", prof, mat, (-L / 2, 0, rb), segs=48, closed=True))
    if bell:
        k.add(lx("Gasket_Ring", [(R + 0.02, 0), (R + 0.3, 0), (R + 0.3, 0.6), (R + 0.02, 0.6)], k.black, (L / 2 - 2.0, 0, rb), segs=48, closed=True))
    stripe = {"ductile_iron": k.sys["water"], "pvc_c900_dr18": k.label, "pvc_sdr35": k.label, "pe_sdr11": k.black}[s["material"]]
    k.add(bx("Pipe_Marking_Stripe", (L * 0.7, 0.5, 0.5), (0, -R + 0.05, rb), stripe, 0.1))
    k.parts[-1].location.y = -(R + 0.15) * IN
    k.mark("Port_Spigot", (-L / 2 * IN, 0, rb * IN), (0, math.radians(-90), 0))
    k.mark("Port_Bell", (L / 2 * IN, 0, rb * IN), (0, math.radians(90), 0))
    return {"kind": "pipe", "system": s["system"], "apwa_color": s["system"]}


# --------------------------------------------------------------------------- structures
def build_manhole(aid, k, s):
    R = s["dia_in"] / 2
    wall = 5.0
    Hd = s["depth_ft"] * 12
    k.add(lz("Manhole_Base_Riser", [(R - wall, 6), (R + wall, 6), (R + wall, Hd - 36), (R - wall, Hd - 36)], k.concrete, segs=48, closed=True))
    k.add(lz("Manhole_Base_Slab", [(0, 0), (R + wall, 0), (R + wall, 6), (0, 6)], k.concrete, segs=48))
    cone = lz("Manhole_Cone_Eccentric", [(R - wall, 0), (R + wall, 0), (13.0 + wall, 30), (13.0, 30)], k.concrete, (0, 0, Hd - 36), segs=48, closed=True)
    k.add(cone)
    k.add(lz("Manhole_Frame", [(12.0, 0), (17.0, 0), (17.0, 1.2), (13.5, 1.5), (13.5, 6.0), (12.0, 6.0)], k.iron, (0, 0, Hd - 6), segs=48, closed=True))
    k.add(lz("Manhole_Cover_Sewer", [(0, 0), (12.6, 0), (12.6, 1.5), (0, 1.6)], k.iron, (0, 0, Hd - 1.5), segs=48))
    for i in range(8):                                                 # raised waffle pattern + SEWER lettering band
        a = i * math.pi / 4
        k.add(bx(f"Cover_Rib_{i}", (20.0, 0.6, 0.5), (0, 0, Hd + 0.2), k.iron, 0.1))
        k.parts[-1].rotation_euler.z = a
    for i in range(int((Hd - 48) / 12)):                               # cast-in steps
        k.add(tube(f"Manhole_Step_{i}", [(-6, -(R - wall), 18 + 12 * i), (-6, -(R - wall) + 5, 18 + 12 * i), (6, -(R - wall) + 5, 18 + 12 * i), (6, -(R - wall), 18 + 12 * i)], 0.5, k.poly))
    k.add(lx("Pipe_Inlet_Boot", [(4.6, 0), (6.0, 0), (6.0, 3.0), (4.6, 3.0)], k.black, (-(R + wall), 0, 10), segs=32, closed=True))
    k.add(lx("Pipe_Outlet_Boot", [(4.6, 0), (6.0, 0), (6.0, 3.0), (4.6, 3.0)], k.black, (R + wall - 3.0, 0, 9), segs=32, closed=True))
    k.mark("Port_Inlet_8in", (-(R + wall) * IN, 0, 10 * IN))
    k.mark("Port_Outlet_8in", ((R + wall) * IN, 0, 9 * IN))
    k.mark("Mark_Rim", (0, 0, (Hd + 0.2) * IN))
    return {"kind": "manhole", "rim_to_invert_ft": s["depth_ft"]}


def build_valve(aid, k, s):
    k.add(lz("Valve_Body", [(0, 0), (5.5, 0), (6.0, 6), (5.0, 12), (0, 12)], k.di, (0, 0, 6), segs=40))
    for sx in (-1, 1):
        k.add(lx(f"Valve_End_MJ_{'L' if sx < 0 else 'R'}", [(4.6, 0), (7.2, 0), (7.2, 3.0), (5.8, 3.0), (5.8, 5.0), (4.6, 5.0)], k.di,
                 (sx * 7.0 - (5.0 if sx < 0 else 0.0), 0, 7.3), segs=40, closed=True))
        for b in range(6):
            a = b * math.pi / 3
            k.add(lx(f"MJ_TeeBolt_{'L' if sx < 0 else 'R'}_{b}", [(0, 0), (0.35, 0), (0.35, 4.5), (0, 4.5)], k.steel,
                     (sx * 7.0 - (4.0 if sx < 0 else -0.5), 6.5 * math.cos(a), 7.3 + 6.5 * math.sin(a)), segs=12))
    k.add(lz("Valve_Bonnet", [(0, 0), (4.0, 0), (4.0, 2.0), (2.5, 8.0), (0, 8.0)], k.di, (0, 0, 18), segs=32))
    k.add(bx("Valve_Operating_Nut_2in", (2.0, 2.0, 2.0), (0, 0, 27.0), k.di, 0.15))
    k.mark("Port_Main_A", (-12 * IN, 0, 7.3 * IN))
    k.mark("Port_Main_B", (12 * IN, 0, 7.3 * IN))
    k.mark("Port_Operator", (0, 0, 28 * IN))
    return {"kind": "valve", "turns_to_close": 25, "operating_nut_in": 2}


def build_handhole(aid, k, s):
    W, D, H = s["w_in"], s["d_in"], s["h_in"]
    t = 1.0
    for nm, sz, c in (("Box_Wall_Front", (W, t, H), (0, -D / 2 + t / 2, H / 2)), ("Box_Wall_Back", (W, t, H), (0, D / 2 - t / 2, H / 2)),
                      ("Box_Wall_Left", (t, D - 2 * t, H), (-W / 2 + t / 2, 0, H / 2)), ("Box_Wall_Right", (t, D - 2 * t, H), (W / 2 - t / 2, 0, H / 2))):
        k.add(bx(nm, sz, c, k.concrete, 0.2))
    k.add(bx("Lid_PolymerConcrete", (W - 0.4, D - 0.4, 2.0), (0, 0, H - 1.0), k.poly, 0.3))
    k.add(bx("Lid_Label_ELECTRIC", (8.0, 3.0, 0.5), (0, 0, H + 0.2), k.sys["electric"], 0.1))
    for sx in (-1, 1):
        k.add(lz(f"Lid_Bolt_Penta_{'L' if sx < 0 else 'R'}", [(0, 0), (0.6, 0), (0.6, 0.5), (0, 0.6)], k.steel, (sx * (W / 2 - 2.5), 0, H), segs=16))
    k.mark("Port_ConduitIn", (0, -D / 2 * IN, 4 * IN))
    k.mark("Port_ConduitOut", (0, D / 2 * IN, 4 * IN))
    return {"kind": "handhole"}


def build_gas_meter(aid, k, s):
    y = s.get("y", 0)
    k.add(tube("Riser_Anodeless_PE", [(0, 0, 0), (0, 0, 30), (0, 2, 34), (0, 6, 34)], 0.6, k.steel))
    k.add(lz("Valve_ServiceCock", [(0, 0), (1.1, 0), (1.1, 2.5), (0, 2.5)], k.steel, (0, 0, 20), segs=24))
    k.add(bx("Valve_Lock_Wing", (3.0, 0.5, 0.6), (0, 0, 22.8), k.warn, 0.1))
    k.add(lz("Regulator_Body", [(0, 0), (3.5, 0), (3.8, 1.5), (3.5, 3.0), (0, 3.2)], k.sys["gas"], (0, 6, 34), segs=32))
    k.add(tube("Regulator_Vent", [(0, 6, 37.2), (0, 6, 40), (0, 3, 41)], 0.5, k.steel))
    k.add(bx("Meter_Diaphragm_Case", (12.0, 9.0, 14.0), (0, 10.5, 30), k.alum, 0.6))
    k.add(bx("Meter_Index_Window", (5.0, 0.5, 3.5), (0, 5.8, 32), k.label, 0.1))
    k.add(tube("Meter_Outlet_HouseLine", [(4, 10.5, 37), (4, 10.5, 44), (4, 16, 44)], 0.6, k.steel))
    k.mark("Port_ServiceInlet", (0, 0, 0))
    k.mark("Port_HouseLine", (4 * IN, 16 * IN, 44 * IN))
    return {"kind": "meter_set_gas"}


def build_water_pit(aid, k, s):
    R, H = s["dia_in"] / 2, s["depth_in"]
    k.add(lz("Pit_Barrel", [(R - 0.5, 0), (R, 0), (R, H), (R - 0.5, H)], k.poly, segs=48, closed=True))
    k.add(lz("Pit_Lid_CastIron", [(0, 0), (R + 0.5, 0), (R + 0.5, 1.0), (0, 1.2)], k.iron, (0, 0, H), segs=48))
    k.add(bx("Lid_Reader_Port", (2.0, 2.0, 0.6), (R * 0.4, 0, H + 1.2), k.black, 0.15))
    k.add(lx("Meter_Body_5_8in", [(0, 0), (1.8, 0), (2.0, 4.0), (1.8, 7.0), (0, 7.0)], k.copper, (-3.5, 0, 8), segs=24))
    k.add(lz("Meter_Register", [(0, 0), (1.8, 0), (1.8, 1.0), (0, 1.0)], k.label, (0, 0, 10), segs=24))
    k.add(tube("Service_Line_In", [(-R - 2, 0, 8), (-3.5, 0, 8)], 0.45, k.copper))
    k.add(tube("Service_Line_Out", [(3.5, 0, 8), (R + 2, 0, 8)], 0.45, k.copper))
    k.add(lz("Valve_CurbStop", [(0, 0), (1.0, 0), (1.0, 2.0), (0, 2.0)], k.copper, (-6, 0, 7), segs=16))
    k.mark("Port_ServiceIn", (-(R + 2) * IN, 0, 8 * IN))
    k.mark("Port_ServiceOut", ((R + 2) * IN, 0, 8 * IN))
    return {"kind": "meter_pit_water"}


def builder_for(aid):
    if aid.startswith("util_pole"):
        return build_pole
    if aid.startswith("util_xfmr_pole"):
        return build_xfmr_pole
    if aid.startswith("util_xfmr_pad"):
        return build_xfmr_pad
    if aid.startswith("util_reel"):
        return build_reel
    if aid.startswith("util_pipe"):
        return build_pipe
    return {"util_manhole_48": build_manhole, "util_valve_gate_8": build_valve, "util_handhole_urd": build_handhole,
            "util_meter_set_gas": build_gas_meter, "util_meter_pit_water": build_water_pit}[aid]


def build(aid):
    from mathutils import Vector
    reset_scene()
    s = SPEC[aid]
    k = Kit()
    info = builder_for(aid)(aid, k, s)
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
    sheet = {"factory": FACTORY, "brand": U["brand"], "installer": "utility", "spec": s,
             "dims_in": [round((hi[i] - lo[i]) * 12, 2) for i in range(3)],
             "standards": ["utility_standards.json"] + [v for v in U["_sources"].values()][:3]}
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
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} utility products.")


if __name__ == "__main__":
    main()
