"""
Hearth & Beam - portable lights factory (golden rule G1). Fictional make only (L2): the plant's own "HB BEACON" line.
Every size, rating and mount comes from assets/standards/light_standards.json (ANSI/PLATO FL1 ratings, IEC 60529 IPX,
IEC 60825-1 / FDA laser classes - pointers are class 2 or 3R only), so the game (src/engine/lightRules.ts) lights each
product with the same numbers its product sheet records.

Frames: hand lights (flashlights, pointers) lie on the ground with the beam toward +X and the switch up; upright lights
(lanterns, torches, candles, spotlight, work light) stand on z = 0 with the beam / face toward -Y. Origin bottom centre.
Mesh parts never start with Mount_ (the audit reserves that prefix for attach empties). Every product carries Port_Beam (light origin, +axis = beam direction) and one Mount_<kind> empty per standards mount
(clip, lanyard, magnet, hook, headband, holster, molle_clip, tripod_1_4_20, stand, bracket) so the carry system
(src/engine/carryInventory.ts) can clip, hang, holster or pocket it; USB-C lights add Port_USB_C (fits elec_cable_usb_c).

ID TABLE (script_declares_asset needs the literals):
  "light_torch_makeshift_stick" "light_torch_pitch" "light_candle_chamberstick" "light_lantern_candle_tin_e1900"
  "light_lantern_hurricane_kerosene" "light_lantern_mantle_propane" "light_flashlight_2d_incandescent_e1970"
  "light_flashlight_keychain_led" "light_flashlight_penlight_aaa" "light_flashlight_aa_edc" "light_flashlight_tactical_18650"
  "light_flashlight_21700_high_output" "light_flashlight_rechargeable_usbc" "light_flashlight_crank_dynamo"
  "light_flashlight_right_angle_molle" "light_headlamp_aaa" "light_spotlight_handheld_6v" "light_lantern_led_camping"
  "light_worklight_magnetic_usbc" "light_laser_pointer_red_class2" "light_laser_pointer_green_class3r"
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

FACTORY = "lights"
MM = 1 / 304.8
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
STD = json.load(open(os.path.join(ROOT, "assets/standards/light_standards.json"), encoding="utf-8"))
P = STD["products"]
IDS = list(P)
PRODUCTS = {a: a for a in IDS}


class Kit:
    def __init__(self, spec):
        m = make_mat
        self.black = m("Light_AnodizedBlack", (0.04, 0.04, 0.045, 1), roughness=0.35, metallic=0.8)
        self.alu = m("Light_Aluminium", (0.72, 0.73, 0.75, 1), roughness=0.3, metallic=0.95)
        self.chrome = m("Light_Reflector", (0.92, 0.92, 0.94, 1), roughness=0.05, metallic=1.0)
        self.rubber = m("Light_Rubber", (0.05, 0.05, 0.05, 1), roughness=0.85)
        self.plastic = m("Light_Plastic", (0.12, 0.13, 0.14, 1), roughness=0.5)
        self.yellow = m("Light_YellowShell", (0.95, 0.7, 0.08, 1), roughness=0.45)
        self.red = m("Light_RedShell", (0.7, 0.1, 0.08, 1), roughness=0.4)
        self.green = m("Light_GreenBody", (0.12, 0.3, 0.18, 1), roughness=0.45)
        self.glass = m("Light_Lens", (0.9, 0.95, 1.0, 1), roughness=0.02, alpha=0.3)
        self.frost = m("Light_FrostGlobe", (0.95, 0.95, 0.92, 1), roughness=0.4, alpha=0.75, emission=(1.0, 0.95, 0.85, 1), emission_strength=0.4)
        self.led = m("Light_LED", (1, 1, 1, 1), roughness=0.3, emission=(0.92, 0.95, 1.0, 1), emission_strength=4.0)
        self.bulb = m("Light_Bulb", (1, 0.95, 0.8, 1), roughness=0.1, alpha=0.6, emission=(1.0, 0.8, 0.45, 1), emission_strength=2.0)
        self.flame = m("Light_Flame", (1.0, 0.55, 0.12, 1), roughness=0.5, emission=(1.0, 0.5, 0.1, 1), emission_strength=6.0)
        self.flame_core = m("Light_FlameCore", (1.0, 0.9, 0.5, 1), roughness=0.5, emission=(1.0, 0.85, 0.45, 1), emission_strength=8.0)
        self.wood = m("Light_Wood", (0.42, 0.27, 0.14, 1), roughness=0.75)
        self.bark = m("Light_Bark", (0.3, 0.22, 0.15, 1), roughness=0.9)
        self.rag = m("Light_OilRag", (0.35, 0.3, 0.22, 1), roughness=0.95)
        self.char = m("Light_Char", (0.06, 0.05, 0.04, 1), roughness=0.95)
        self.brass = m("Light_Brass", (0.78, 0.6, 0.3, 1), roughness=0.3, metallic=0.9)
        self.tin = m("Light_Tin", (0.6, 0.6, 0.58, 1), roughness=0.45, metallic=0.85)
        self.steel = m("Light_Steel", (0.5, 0.5, 0.52, 1), roughness=0.4, metallic=0.9)
        self.wax = m("Light_Wax", (0.95, 0.93, 0.86, 1), roughness=0.4)
        self.propane = m("Light_PropaneGreen", (0.15, 0.4, 0.25, 1), roughness=0.35, metallic=0.6)
        self.mantle = m("Light_Mantle", (1, 0.98, 0.9, 1), roughness=0.6, emission=(1.0, 0.95, 0.8, 1), emission_strength=6.0)
        self.laser_red = m("Light_LaserRed", (1, 0.1, 0.05, 1), roughness=0.3, emission=(1, 0.05, 0.02, 1), emission_strength=6.0)
        self.laser_green = m("Light_LaserGreen", (0.2, 1, 0.2, 1), roughness=0.3, emission=(0.1, 1, 0.1, 1), emission_strength=6.0)
        self.band = m("Light_Elastic", (0.15, 0.25, 0.55, 1), roughness=0.8)
        self.parts, self.marks = [], []
        self.spec = spec

    def add(self, *obs):
        for o in obs:
            (self.parts.extend if isinstance(o, list) else self.parts.append)(o)
        return obs[0] if len(obs) == 1 else obs

    def mark(self, name, at, rot=(0, 0, 0)):
        self.marks.append(add_empty(name, at, rot))


# --------------------------------------------------------------------------- geometry helpers
def shell(prof, t):
    """Open (r, axial) profile -> closed wall `t` mm thick (an open lathe profile would be capped to the axis)."""
    return list(prof) + [(max(0.2, r - t), a) for r, a in reversed(prof)]


def lathe_x(name, prof_mm, mat, z_axis_mm, x0_mm=0.0, segs=48, y=0.0, closed=False):
    """Lathe a (r, x) mm profile around an axis along +X at height z_axis_mm (closed=True for rings/shells)."""
    ob = lathe(name, [(r * MM, x * MM) for r, x in prof_mm], mat, segs=segs, closed=closed)
    ob.rotation_euler = (0, math.radians(90), 0)
    ob.location = (x0_mm * MM, y * MM, z_axis_mm * MM)
    return ob


def lathe_z(name, prof_mm, mat, at=(0, 0, 0), segs=48, closed=False):
    ob = lathe(name, [(r * MM, z * MM) for r, z in prof_mm], mat, segs=segs, closed=closed)
    ob.location = tuple(v * MM for v in at)
    return ob


def knurl(r, x0, x1, amp=0.22, period=3.0):
    """Gentle sinusoidal knurl rings (stays under the coarse-curvature gate). 3 mm pitch x 6 samples reads as knurling
    at game scale and keeps a full-size body tube near 17k tris (depth D5 hand_light budget 30k)."""
    n = max(2, int((x1 - x0) / period * 6))
    return [(r - amp * (0.5 - 0.5 * math.cos(2 * math.pi * (x1 - x0) * i / n / period)), x0 + (x1 - x0) * i / n) for i in range(n + 1)]


def bx(name, size_mm, at_mm, mat, ease=0.6):
    return add_beveled_box(name, tuple(s * MM for s in size_mm), tuple(a * MM for a in at_mm), mat, min(ease, min(size_mm) * 0.25) * MM, 3)


def tube(name, pts_mm, r_mm, mat, segs=16, flat=1.0):
    segs = max(12, segs)   # round tube facets must turn < 40 deg (QA max_coarse_ratio)
    return sweep(name, [tuple(v * MM for v in p) for p in pts_mm], r_mm * MM, mat, segs=segs, flat=flat)


def flame(k, at_mm, h_mm, r_mm):
    x, y, z = at_mm
    k.add(lathe_z("Flame_Outer", [(0, 0), (r_mm, h_mm * 0.25), (r_mm * 0.8, h_mm * 0.55), (r_mm * 0.3, h_mm * 0.85), (0, h_mm)], k.flame, (x, y, z), segs=32))
    k.add(lathe_z("Flame_Core", [(0, 0), (r_mm * 0.5, h_mm * 0.2), (r_mm * 0.35, h_mm * 0.45), (0, h_mm * 0.6)], k.flame_core, (x, y, z + h_mm * 0.05), segs=32))


def clip(k, x0, x1, z_top, r_body, mat=None):
    """Pocket clip: a flat spring strip along the body with a curled tip."""
    pts = [(x0, 0, z_top + 0.6), (x0 + 4, 0, z_top + 2.2), (x1 - 4, 0, z_top + 1.6), (x1 - 1, 0, z_top + 0.9), (x1, 0, z_top + 1.8)]
    k.add(tube("Clip_Strip", pts, 2.2, mat or k.steel, segs=12, flat=0.25))
    k.add(lathe_x("Clip_Collar", [(r_body, 0), (r_body + 0.6, 0), (r_body + 0.6, 5), (r_body, 5.2)], mat or k.steel, z_top - r_body, x0 - 1, segs=32, closed=True))


# --------------------------------------------------------------------------- families
def build_flashlight(aid, k):
    s = k.spec
    L, D, H = s["len_mm"], s["dia_mm"], s.get("head_mm", s["dia_mm"])
    r, rh = D / 2, H / 2
    zc = rh + 0.5                                         # axis height: rests on the head
    body_mat = {"light_flashlight_2d_incandescent_e1970": k.red, "light_flashlight_crank_dynamo": k.yellow,
                "light_flashlight_right_angle_molle": k.green}.get(aid, k.black)
    tail_len, head_len = min(18, L * 0.14), min(40, L * 0.28)
    xb0, xb1 = tail_len, L - head_len
    # tail cap -> knurled body -> head bell -> bezel
    tail = [(0, 0), (r * 0.82, 0), (r * 0.98, 1.5), (r * 0.98, tail_len - 1), (r * 0.92, tail_len)]
    k.add(lathe_x("TailCap", tail, body_mat, zc))
    if "knurl" in s.get("label", "") or aid in ("light_flashlight_aa_edc", "light_flashlight_tactical_18650", "light_flashlight_21700_high_output"):
        prof = [(r * 0.92, xb0)] + knurl(r, xb0 + 2, xb1 - 2) + [(r * 0.95, xb1)]
    else:
        prof = [(r * 0.92, xb0), (r, xb0 + 2), (r, xb1 - 2), (r * 0.95, xb1)]
    k.add(lathe_x("Body_Tube", prof, body_mat, zc))
    bell = [(r * 0.95, xb1), (r * 1.02, xb1 + 3)]
    if aid == "light_flashlight_21700_high_output":           # cooling fins on the head
        for i in range(10):
            x = xb1 + 4 + i * (head_len * 0.55) / 10
            bell += [(rh * 0.82, x), (rh * 0.97, x + head_len * 0.55 / 20)]
    bell += [(rh * 0.97, L - 6), (rh, L - 4), (rh, L)]
    k.add(lathe_x("Head_Bell", shell(bell, 1.2), body_mat, zc, closed=True))
    k.add(lathe_x("Bezel_Ring", [(rh * 0.86, L - 3), (rh * 1.01, L - 3), (rh * 1.01, L + 1.5), (rh * 0.86, L + 1.5)], k.alu if body_mat is k.black else k.chrome, zc, closed=True))
    if aid == "light_flashlight_tactical_18650":               # crenellated strike bezel
        for i in range(6):
            a = i * math.pi / 3
            k.add(bx(f"Bezel_Crenel_{i}", (3, 3.2, 3.2), (L + 3, rh * 0.93 * math.cos(a), zc + rh * 0.93 * math.sin(a)), k.alu, 0.6))
    # reflector cone, emitter, lens
    k.add(lathe_x("Reflector", shell([(rh * 0.84, L - 1), (rh * 0.35, L - head_len * 0.6), (rh * 0.12, L - head_len * 0.7)], 0.6), k.chrome, zc, closed=True))
    if s["source"] == "incandescent":
        k.add(lathe_x("Bulb_Glass", [(0, L - head_len * 0.72), (3.2, L - head_len * 0.66), (3.2, L - head_len * 0.55), (0, L - head_len * 0.5)], k.bulb, zc, segs=32))
    else:
        k.add(bx("LED_Emitter", (1.2, 3.5, 3.5), (L - head_len * 0.68, 0, zc), k.led, 0.3))
    k.add(lathe_x("Lens", [(0, L + 0.2), (rh * 0.86, L + 0.2), (rh * 0.86, L + 1.0), (0, L + 1.0)], k.glass, zc))
    # switch
    sw = s.get("switch", "tail_click")
    if sw == "tail_click":
        k.add(lathe_x("Switch_TailButton", [(0, -1.8), (r * 0.5, -1.6), (r * 0.6, -0.4), (r * 0.6, 0.6)], k.rubber, zc, segs=32))
    elif sw == "twist":
        k.add(lathe_x("Switch_TwistRing", [(rh * 1.0, L - head_len - 1), (rh * 1.06, L - head_len), (rh * 1.06, L - head_len + 5), (rh, L - head_len + 6)], k.rubber, zc, closed=True))
    else:                                                     # side / slide button on top
        k.add(bx("Switch_Side", (9 if sw == "slide" else 6, 6, 2.4), (xb1 - 12, 0, zc + r + 0.6), k.rubber, 0.8))
    if s.get("usb_c"):                                        # charge port with rubber cover + indicator
        k.add(bx("Charge_Port", (9.5, 1.2, 3.6), (xb1 - 30, 0, zc + r * 0.96), k.plastic, 0.4))
        k.add(bx("Charge_Port_Cover", (12, 2.5, 6), (xb1 - 30, 0, zc + r + 0.4), k.rubber, 0.8))
        k.add(bx("Charge_Indicator", (2.5, 2.5, 0.8), (xb1 - 18, 0, zc + r + 0.3), k.led, 0.3))
        k.mark("Port_USB_C", ((xb1 - 30) * MM, 0, (zc + r) * MM))
    mounts = s["mounts"]
    if "clip" in mounts:
        clip(k, xb0 + 2, xb0 + min(55, (xb1 - xb0) * 0.8), zc + r, r)
    if "lanyard" in mounts or aid == "light_flashlight_keychain_led":
        k.add(tube("Lanyard_Ring", [(-2 - 5 * (1 - math.cos(a)), 5 * math.sin(a), zc) for a in [i * math.pi / 8 for i in range(17)]], 0.8, k.steel, segs=8))
    if "magnet" in mounts:
        k.add(lathe_x("Magnet_Tail", [(0, -3.5), (r * 0.9, -3.5), (r * 0.9, -0.5)], k.steel, zc, segs=32))
    if aid == "light_flashlight_crank_dynamo":                # fold-out crank arm + knob
        k.add(tube("Crank_Arm", [(xb0 + 20, 0, zc + r), (xb0 + 22, -14, zc + r + 3), (xb0 + 45, -16, zc + r + 3)], 2.2, k.plastic, segs=12, flat=0.5))
        k.add(lathe_z("Crank_Knob", [(0, 0), (4, 0), (4, 12), (0, 12)], k.rubber, (xb0 + 45, -16, zc + r + 2), segs=32))
    return {"axis": "+X", "beam_origin_mm": L + 1, "zc": zc}


def build_right_angle(aid, k):
    s = k.spec
    L, D, H = s["len_mm"], s["dia_mm"], s["head_mm"]
    k.add(lathe_z("Body_Tube", [(0, 0), (D / 2 * 0.9, 0), (D / 2, 2)] + [(rr, zz) for rr, zz in knurl(D / 2, 3, L - 30)] + [(D / 2, L - 28), (0, L - 28)], k.green, (0, 0, 0)))
    k.add(bx("Head_Bell", (H, H * 1.1, H), (0, -H * 0.1, L - 28 + H / 2), k.green, 2.0))
    k.add(lathe_x("Bezel_Ring", [(H * 0.42, 0), (H * 0.47, 0), (H * 0.47, 3), (H * 0.42, 3)], k.black, L - 28 + H / 2, -H / 2 - 2.5, segs=48, closed=True))
    k.add(lathe_x("Reflector", shell([(H * 0.4, 0), (H * 0.12, -10)], 0.6), k.chrome, L - 28 + H / 2, -H / 2 + 8, segs=48, closed=True))
    k.add(lathe_x("Lens", [(0, 0), (H * 0.42, 0), (H * 0.42, 0.8), (0, 0.8)], k.glass, L - 28 + H / 2, -H / 2 - 2.0))
    for o in k.parts[-3:]:                                      # beam faces -Y (front)
        o.rotation_euler = (0, math.radians(90), math.radians(-90))
        o.location = (0, -H * 0.6 * MM, o.location.z)
    k.add(bx("LED_Emitter", (3.5, 1.2, 3.5), (0, -H * 0.45, L - 28 + H / 2), k.led, 0.3))
    k.add(bx("Switch_Side", (6, 6, 2.5), (D / 2 + 1, 0, L - 40), k.rubber, 0.8))
    k.add(tube("Clip_Molle", [(0, D / 2, L - 10), (0, D / 2 + 4, L - 8), (0, D / 2 + 4, 15), (0, D / 2 + 1, 10)], 2.5, k.black, segs=12, flat=0.3))
    return {"axis": "-Y", "beam_origin_mm": H}


def build_headlamp(aid, k):
    s = k.spec
    W, Hh = 60, 40
    k.add(bx("Head_Housing", (W, 28, Hh), (0, -14, 30), k.plastic, 4))
    k.add(lathe_x("Bezel_Ring", [(15, 0), (17, 0), (17, 3), (15, 3)], k.black, 30, 0, segs=48, closed=True))
    k.add(lathe_x("Lens", [(0, 0), (15, 0), (15, 1), (0, 1)], k.glass, 30, 0))
    k.add(lathe_x("Reflector", shell([(14.5, 0), (4, -9)], 0.6), k.chrome, 30, 0, closed=True))
    for o in k.parts[-3:]:
        o.rotation_euler = (0, math.radians(90), math.radians(-90))
        o.location = (0, -28 * MM, 30 * MM)
    k.add(bx("LED_Emitter", (3.5, 1, 3.5), (0, -27, 30), k.led, 0.3))
    k.add(bx("Switch_Top", (10, 8, 3), (0, -14, 30 + Hh / 2 + 1), k.rubber, 1))
    k.add(bx("Tilt_Bracket", (W * 0.8, 6, Hh * 0.8), (0, 3, 30), k.plastic, 2))
    k.add(bx("Battery_Pack", (W * 0.9, 10, Hh * 0.9), (0, 10, 30), k.plastic, 3))
    ring = [(85 * math.sin(a), 15 + 95 - 95 * math.cos(a), 30) for a in [i * 2 * math.pi / 32 for i in range(33)]]
    k.add(tube("Headband", ring, 12, k.band, segs=10, flat=0.15))
    return {"axis": "-Y", "beam_origin_mm": 28}


def build_spotlight(aid, k):
    s = k.spec
    H = s["head_mm"]
    zc = 150
    k.add(lathe_x("Head_Bell", shell([(30, 0), (H * 0.5, 50), (H * 0.52, 95), (H * 0.5, 100)], 2.0), k.yellow, zc, -40, closed=True))
    k.add(lathe_x("Bezel_Ring", [(H * 0.44, 97), (H * 0.53, 97), (H * 0.53, 104), (H * 0.44, 104)], k.black, zc, -40, closed=True))
    k.add(lathe_x("Reflector", shell([(H * 0.45, 100), (12, 45)], 0.6), k.chrome, zc, -40, closed=True))
    k.add(lathe_x("Lens", [(0, 102), (H * 0.45, 102), (H * 0.45, 103), (0, 103)], k.glass, zc, -40))
    k.add(bx("LED_Emitter", (2, 5, 5), (6, 0, zc), k.led, 0.4))
    for o in k.parts:                                           # face -Y
        o.rotation_euler = (0, math.radians(90), math.radians(-90))
        o.location = (0, -(o.location.x / MM) * MM, o.location.z)
    k.add(bx("Battery_Housing", (90, 120, 110), (0, 70, zc - 10), k.yellow, 8))
    k.add(bx("Grip_Pistol", (32, 40, 110), (0, 70, zc - 115), k.rubber, 8))
    k.add(bx("Switch_Trigger", (10, 14, 26), (0, 42, zc - 80), k.black, 2))
    k.add(bx("Base_Foot", (90, 140, 14), (0, 60, 7), k.rubber, 4))
    k.add(tube("Lanyard_Ring", [(0, 130, zc + 20), (0, 140, zc + 30), (0, 130, zc + 40)], 2, k.steel, segs=8))
    return {"axis": "-Y", "beam_origin_mm": 65}


def build_worklight(aid, k):
    s = k.spec
    L = s["len_mm"]
    k.add(bx("Body_Housing", (45, 22, L), (0, 0, L / 2 + 12), k.plastic, 5))
    k.add(bx("Flood_Panel", (34, 2, L * 0.7), (0, -11.5, L / 2 + 20), k.led, 0.6))
    k.add(bx("Lens", (38, 2, L * 0.74), (0, -12.5, L / 2 + 20), k.glass, 0.6))
    k.add(lathe_z("Magnet_Base", [(0, 0), (24, 0), (24, 9), (20, 12), (0, 12)], k.steel, (0, 0, 0)))
    k.add(tube("Hook_Swivel", [(0, 0, L + 12), (0, 0, L + 30), (0, -10, L + 40), (0, -20, L + 30)], 2.2, k.steel, segs=10))
    k.add(bx("Switch_Side", (8, 4, 12), (23, 0, L * 0.3), k.rubber, 1.0))
    k.add(bx("Charge_Port", (9.5, 3.6, 1.2), (0, 0, 13), k.plastic, 0.4))
    k.mark("Port_USB_C", (0, 0, 13 * MM))
    return {"axis": "-Y", "beam_origin_mm": 13}


def build_lantern_led(aid, k):
    k.add(lathe_z("Base_Housing", [(0, 0), (52, 0), (55, 4), (55, 60), (48, 66), (0, 66)], k.green))
    k.add(lathe_z("Globe_Frosted", shell([(42, 64), (46, 100), (46, 170), (42, 190)], 1.5), k.frost, closed=True))
    k.add(lathe_z("LED_Column", [(0, 70), (10, 70), (10, 180), (0, 180)], k.led))
    k.add(lathe_z("Top_Cap", [(44, 188), (50, 192), (48, 206), (20, 214), (0, 214)], k.green))
    k.add(lathe_z("Switch_Dial", [(0, 214), (12, 214), (12, 222), (0, 222)], k.rubber, segs=32))
    bail = [(-48 * math.cos(a), 0, 205 + 70 * math.sin(a)) for a in [i * math.pi / 16 for i in range(17)]]
    k.add(tube("Handle_Bail", bail, 2.2, k.steel, segs=10))
    return {"axis": "omni", "beam_origin_mm": 125}


def build_hurricane(aid, k):
    k.add(lathe_z("Fuel_Fount", [(0, 0), (72, 0), (78, 12), (76, 34), (55, 50), (22, 54), (0, 54)], k.red))
    k.add(lathe_z("Burner_Collar", [(0, 54), (26, 54), (26, 68), (18, 72), (0, 72)], k.brass, segs=32))
    k.add(bx("Wick_Flat", (14, 1.5, 10), (0, 0, 76), k.char, 0.3))
    flame(k, (0, 0, 80), 34, 8)
    k.add(lathe_z("Globe_Glass", shell([(30, 70), (55, 110), (58, 140), (42, 185), (28, 205)], 1.5), k.glass, segs=48, closed=True))
    for s in (-1, 1):                                       # side air tubes
        k.add(tube(f"Frame_AirTube_{'L' if s < 0 else 'R'}", [(s * 78, 0, 30), (s * 80, 0, 150), (s * 70, 0, 215), (s * 30, 0, 230)], 6, k.red, segs=16))
    k.add(lathe_z("Hood_Top", [(0, 240), (34, 238), (40, 226), (28, 216), (0, 216)], k.red))
    for i in range(4):                                     # wire globe guard
        a = i * math.pi / 2 + math.pi / 4
        k.add(tube(f"Frame_Guard_{i}", [(60 * math.cos(a), 60 * math.sin(a), 70), (66 * math.cos(a), 66 * math.sin(a), 140), (45 * math.cos(a), 45 * math.sin(a), 205)], 1.4, k.steel, segs=8))
    bail = [(-80 * math.cos(a), 0, 235 + 50 * math.sin(a)) for a in [i * math.pi / 16 for i in range(17)]]
    k.add(tube("Handle_Bail", bail, 2.0, k.steel, segs=10))
    k.add(lathe_z("Wick_Knob", [(0, 0), (9, 0), (9, 5), (0, 5)], k.brass, (30, -20, 58), segs=24))
    return {"axis": "omni", "beam_origin_mm": 95}


def build_mantle(aid, k):
    k.add(lathe_z("Propane_Cylinder", [(0, 0), (48, 0), (52, 6), (52, 150), (40, 180), (14, 192), (0, 192)], k.propane))
    k.add(lathe_z("Valve_Body", [(0, 190), (18, 190), (18, 215), (32, 222), (32, 230), (0, 230)], k.brass, segs=32))
    k.add(lathe_z("Base_Collar", [(0, 228), (50, 228), (56, 236), (50, 244), (0, 244)], k.steel))
    k.add(lathe_z("Globe_Glass", shell([(46, 244), (50, 270), (50, 320), (46, 340)], 1.5), k.glass, closed=True))
    for i, x in enumerate((-12, 12)):
        k.add(lathe_z(f"Mantle_{i}", [(0, 0), (8, 6), (9, 18), (5, 26), (0, 28)], k.mantle, (x, 0, 280), segs=32))
    k.add(lathe_z("Hood_Vented", [(0, 368), (30, 366), (54, 348), (54, 340), (0, 340)], k.steel))
    for i in range(8):
        a = i * math.pi / 4
        k.add(bx(f"Hood_Vent_{i}", (8, 3, 5), (40 * math.cos(a), 40 * math.sin(a), 356), k.char, 0.5))
    bail = [(-56 * math.cos(a), 0, 350 + 60 * math.sin(a)) for a in [i * math.pi / 16 for i in range(17)]]
    k.add(tube("Handle_Bail", bail, 2.2, k.steel, segs=10))
    k.add(lathe_z("Valve_Knob", [(0, 0), (10, 0), (10, 8), (0, 8)], k.black, (30, -20, 214), segs=24))
    return {"axis": "omni", "beam_origin_mm": 295}


def build_tin_lantern(aid, k):
    R, Hc = 62, 200
    k.add(lathe_z("Base_Pan", [(0, 0), (R + 4, 0), (R + 4, 8), (R, 10), (0, 10)], k.tin))
    k.add(lathe_z("Body_PunchedTin", shell([(R, 10), (R, Hc)], 1.0), k.tin, segs=64, closed=True))
    for row in range(9):                                    # punched light holes (glowing)
        z = 30 + row * 18
        n = 22
        for i in range(n):
            a = i * 2 * math.pi / n + (row % 2) * math.pi / n
            if row % 3 == 1 and i % 2:
                continue
            k.add(bx(f"Holes_{row:02d}_{i:02d}", (3, 3, 3), ((R + 0.2) * math.cos(a), (R + 0.2) * math.sin(a), z), k.flame_core, 0.6))
    k.add(lathe_z("Roof_Cone", [(R + 6, Hc), (R + 2, Hc + 6), (18, Hc + 70), (0, Hc + 74)], k.tin))
    k.add(tube("Handle_Ring", [(18 * math.cos(a), 0, Hc + 92 + 18 * math.sin(a)) for a in [i * 2 * math.pi / 20 for i in range(21)]], 2.2, k.tin, segs=10))
    k.add(bx("Door_Hinge", (4, 4, Hc - 20), (0, -R - 1, Hc / 2 + 10), k.tin, 1))
    k.add(lathe_z("Candle", [(0, 10), (12, 10), (12, 70), (0, 72)], k.wax, segs=32))
    flame(k, (0, 0, 72), 26, 6)
    return {"axis": "omni", "beam_origin_mm": 90}


def build_chamberstick(aid, k):
    k.add(lathe_z("Base_Saucer", [(0, 0), (52, 0), (55, 6), (52, 10), (40, 8), (0, 8)], k.brass))
    k.add(lathe_z("Candle_Socket", [(0, 8), (14, 8), (14, 40), (17, 44), (11, 44), (0, 44)], k.brass, segs=32))
    k.add(tube("Handle_FingerLoop", [(50, 0, 6), (68, 0, 10), (72, 0, 28), (58, 0, 34), (48, 0, 22)], 3, k.brass, segs=12))
    k.add(lathe_z("Candle", [(0, 40), (10.5, 40), (10.5, 185), (8, 190), (0, 191)], k.wax, segs=32))
    for i in range(3):                                      # wax drips
        a = i * 2.1
        k.add(tube(f"Candle_Drip_{i}", [(10.5 * math.cos(a), 10.5 * math.sin(a), 188), (11 * math.cos(a), 11 * math.sin(a), 175 - 8 * i)], 1.6, k.wax, segs=8))
    k.add(bx("Wick", (1, 1, 6), (0, 0, 193), k.char, 0.2))
    flame(k, (0, 0, 194), 30, 6)
    return {"axis": "omni", "beam_origin_mm": 205}


def build_torch(aid, k):
    s = k.spec
    L, R, Hd = s["len_mm"], s["dia_mm"] / 2, s["head_mm"] / 2
    pitch = aid == "light_torch_pitch"
    if pitch:
        k.add(lathe_z("Handle_Turned", [(0, 0), (R * 0.8, 0), (R, 20), (R * 0.85, L * 0.4), (R, L * 0.7), (R * 1.1, L * 0.78)], k.wood))
        k.add(lathe_z("Head_Cup", shell([(R * 1.1, L * 0.76), (Hd * 1.05, L * 0.82), (Hd * 1.1, L * 0.88)], 1.5), k.steel, closed=True))
        k.add(lathe_z("Head_Wrap", [(Hd * 0.9, L * 0.82), (Hd, L * 0.86), (Hd * 0.95, L * 0.95), (Hd * 0.6, L), (0, L + 4)], k.char))
    else:
        path = [(0, 0, 0), (3, 1, L * 0.3), (-2, 2, L * 0.6), (1, 0, L * 0.82)]
        k.add(tube("Handle_Branch", path, R, k.bark, segs=12))
        k.add(tube("Handle_BranchStub", [(1, 1, L * 0.4), (14, 2, L * 0.46)], R * 0.35, k.bark, segs=8))
        k.add(lathe_z("Head_Wrap", [(R * 0.9, L * 0.72), (Hd, L * 0.76), (Hd * 1.05, L * 0.86), (Hd * 0.8, L * 0.95), (Hd * 0.4, L), (0, L + 3)], k.rag))
        for i in range(3):                                  # wire / twine bindings
            z = L * 0.74 + i * L * 0.08
            k.add(tube(f"Head_Binding_{i}", [((Hd + 1) * math.cos(a), (Hd + 1) * math.sin(a), z + a * 0.6) for a in [j * math.pi / 8 for j in range(17)]], 1.2, k.steel, segs=6))
    flame(k, (0, 0, L - 6), 150 if pitch else 120, Hd * 0.8)
    return {"axis": "omni", "beam_origin_mm": L + 40}


def build_laser(aid, k):
    s = k.spec
    L, r = s["len_mm"], s["dia_mm"] / 2
    zc = r + 0.5
    green = s.get("nm") == 532
    k.add(lathe_x("Body_Tube", [(0, 0), (r * 0.85, 0), (r, 3), (r, L - 14), (r * 0.8, L - 4), (r * 0.5, L)], k.alu if green else k.black, zc))
    k.add(lathe_x("Aperture", [(0, L - 0.5), (r * 0.35, L - 0.5), (r * 0.35, L + 0.4), (0, L + 0.4)], k.laser_green if green else k.laser_red, zc, segs=24))
    k.add(bx("Switch_Momentary", (8, 5, 2.2), (L * 0.6, 0, zc + r + 0.5), k.rubber, 0.8))
    k.add(bx("Label_ClassWarning", (14, 0.4, 5), (L * 0.35, -r - 0.1, zc), k.yellow, 0.15))
    clip(k, 6, 50, zc + r, r)
    return {"axis": "+X", "beam_origin_mm": L + 0.4}


def builder_for(aid):
    if aid.startswith("light_laser"):
        return build_laser
    if aid == "light_flashlight_right_angle_molle":
        return build_right_angle
    if aid.startswith("light_flashlight"):
        return build_flashlight
    return {"light_headlamp_aaa": build_headlamp, "light_spotlight_handheld_6v": build_spotlight,
            "light_worklight_magnetic_usbc": build_worklight, "light_lantern_led_camping": build_lantern_led,
            "light_lantern_hurricane_kerosene": build_hurricane, "light_lantern_mantle_propane": build_mantle,
            "light_lantern_candle_tin_e1900": build_tin_lantern, "light_candle_chamberstick": build_chamberstick,
            "light_torch_makeshift_stick": build_torch, "light_torch_pitch": build_torch}[aid]


def build(aid):
    reset_scene()
    s = P[aid]
    k = Kit(s)
    info = builder_for(aid)(aid, k)
    root = add_empty(f"{aid}_root", (0, 0, 0))
    for o in k.parts:
        parent_to(o, root)
    bpy.context.view_layer.update()
    from mathutils import Vector
    pts = [o.matrix_world @ Vector(c) for o in k.parts if o.type == "MESH" for c in o.bound_box]
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    root.location.z = -lo[2]                                # rest on z = 0
    # beam port + one mount empty per standard mount kind
    axis = info["axis"]
    bo = info["beam_origin_mm"] * MM
    beam_at, beam_rot = {"+X": ((bo, 0, info.get("zc", 0) * MM), (0, math.radians(90), 0)),
                         "-Y": ((0, -bo, (hi[2] + lo[2]) / 2), (math.radians(90), 0, 0)),
                         "omni": ((0, 0, bo), (0, 0, 0))}[axis]
    k.mark("Port_Beam", beam_at, beam_rot)
    for i, mnt in enumerate(s["mounts"]):
        k.mark(f"Mount_{mnt}", ((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, hi[2] if mnt in ("hook", "bracket") else lo[2] + (hi[2] - lo[2]) * 0.5))
    for e in k.marks:
        parent_to(e, root)
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in k.parts if o.type == "MESH" for c in o.bound_box]
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    finish(root, aid, tuple(hi[i] - lo[i] for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    beam = None
    if s["source"] != "laser" and s.get("candela") and not s.get("omni"):
        beam = round(2 * math.sqrt(s["candela"]), 1)
    sheet = {"factory": FACTORY, "family": aid.split("_")[1], "brand": STD["brand"], "axis": axis,
             "ports": [{"name": "Port_Beam", "kind": s["source"]}] + ([{"name": "Port_USB_C", "kind": "usb_c", "accepts": "elec_cable_usb_c"}] if s.get("usb_c") else []),
             "mounts": s["mounts"], "beam_distance_m": beam, "rating": "ANSI/PLATO FL1" if s["source"] in ("led", "incandescent") else None,
             "dims_in": [round((hi[i] - lo[i]) * 12, 2) for i in range(3)],
             "standards": ["light_standards.json", "ANSI/PLATO FL1-2019", "IEC 60529", "IEC 60825-1 / 21 CFR 1040" if s["source"] == "laser" else "-"]}
    sheet.update({k2: v for k2, v in s.items() if k2 not in ("mounts",)})
    write_product_sheet(aid, sheet)


def _builder(aid):
    fn = lambda: build(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} portable lights.")


if __name__ == "__main__":
    main()
