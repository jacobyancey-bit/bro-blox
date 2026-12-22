"""
Hearth & Beam - security factory (demo wave 2, owner 2026-12-22; golden rule G1). Door + window locking hardware, keys,
and a burglar-alarm kit. Fictional makes only (L2). Sizes: assets/standards/security_standards.json (BHMA A156.2 /
A156.36 / A156.40, IRC R311.2, ADA 309.4, UL 1023 / 634 / 639 / 464 / 217 + 2034). Reuses the electrical factory's Kit,
ebox and smoke/CO alarm builder (R1: one owner per part) and the shared inch kit.

Frames: door hardware - door centre plane at y = 0, outside -Y, lock edge +X, origin on the lock spindle (the game puts
Port_Door_Bore on the door's bore). Keys / key ring / decoy rock / patio bar / sash lock - rest on z = 0. Alarm devices
- wall plane at y = 0, face -Y, origin on the back centre (panel: bottom centre of the back).

ID TABLE (script_declares_asset needs the literals):
  "sec_lockset_entry_knob" "sec_lockset_lever_passage" "sec_lock_privacy_emergency_key"
  "sec_deadbolt_single" "sec_deadbolt_double" "sec_smart_lock_keypad" "sec_strike_plate"
  "sec_key_cut" "sec_key_ring" "sec_lockbox_key" "sec_spare_key_rock"
  "sec_patio_bar" "sec_window_sash_lock" "sec_storm_door_latch"
  "sec_alarm_panel" "sec_alarm_keypad" "sec_contact_door" "sec_contact_window" "sec_motion_pir" "sec_siren_indoor"
  "sec_smoke_co_combo"
"""

import json
import math
import os
import sys

import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))
sys.path.append(SCRIPT_DIR)

from hb_helpers import reset_scene, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
from lathe import lathe  # noqa: E402
import inch_kit as IK  # noqa: E402
import build_factory_electrical as E  # noqa: E402

FACTORY = "security"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
SEC = json.load(open(os.path.join(ROOT, "assets/standards/security_standards.json"), encoding="utf-8"))
ITEMS = SEC["items"]
COL = SEC["colors"]
DOOR = SEC["door"]

IDS = list(ITEMS)
PRODUCTS = {a: a for a in IDS}


def mat(key, r=0.35, metal=0.0, **kw):
    return make_mat(f"Sec_{key}", (*COL[key], 1), roughness=r, metallic=metal, **kw)


class Kit(E.Kit):
    def __init__(self, finish_key):
        super().__init__("white")
        metal = finish_key in ("satin_nickel", "brass", "oil_bronze", "key_brass", "key_nickel", "steel_zinc")
        self.fin = mat(finish_key, 0.3 if metal else 0.45, 0.9 if metal else 0.0)
        self.zinc = mat("steel_zinc", 0.35, 0.9)
        self.rubber = mat("rubber", 0.8)
        self.plastic = mat("panel_white", 0.4)
        self.agrey = mat("alarm_grey", 0.45)
        self.lcd = mat("lcd", 0.2, emission=(*COL["lcd"], 1), emission_strength=0.6)
        self.green = E._m("Elec_LED_Green", (0.1, 0.9, 0.2), 0.2, emission=(0.1, 0.9, 0.2, 1), emission_strength=1.5)


# ------------------------------------------------------------------ geometry helpers (inches)
def lf(name, prof, m, at=(0, 0, 0), segs=32):
    """Lathe about Y, growing toward -Y (outside of a door / out of a wall)."""
    ob = lathe(name, [(r * IN, z * IN) for r, z in IK.soft(prof, 0.12)], m, segs=segs)
    ob.rotation_euler = (math.radians(90), 0, 0)
    ob.location = tuple(a * IN for a in at)
    return ob


def lb(name, prof, m, at=(0, 0, 0), segs=32):
    """Lathe about Y, growing toward +Y (inside of a door)."""
    ob = lathe(name, [(r * IN, z * IN) for r, z in IK.soft(prof, 0.12)], m, segs=segs)
    ob.rotation_euler = (math.radians(-90), 0, 0)
    ob.location = tuple(a * IN for a in at)
    return ob


def lxr(name, r, x0, x1, m, y=0.0, z=0.0, segs=32, cap=0.06):
    """Rod / pin along +X from x0 to x1."""
    return IK.lx(name, IK.cyl_prof(r, x1 - x0, cap), m, (x0, y, z), segs=segs)


def prism(name, pts, z0, t, m, bevel=0.015):
    return IK.prism(name, pts, z0, t, m, bevel)      # shared eased prism (K1)


def screw_head(name, at, axis, m, r=0.14, segs=24):
    return IK.disc(name, at, r, 0.06, m, axis=axis, segs=segs)


def ring_mesh(name, R, w, m, at=(0, 0, 0), segs=40):
    """Torus about Z (split ring / shackle eye): circle of diameter w swept at radius R."""
    prof = [(R + w / 2 * math.cos(2 * math.pi * i / 10), w / 2 * math.sin(2 * math.pi * i / 10)) for i in range(10)]
    ob = lathe(name, [(r * IN, z * IN) for r, z in prof], m, segs=segs, closed=True)
    ob.location = tuple(a * IN for a in at)
    return ob


# ------------------------------------------------------------------ door-edge parts (shared by every bored lock)
def latch_and_strike(k, s, bolt="latch", dz=0.0):
    """Latch (or deadbolt) housing from the bore to the edge, bolt thrown into the strike on the jamb, faceplate + strike
    screws. The strike sits 1/8 in past the door edge (the latch gap)."""
    B = DOOR["backset_in"]
    fw, fh = s["faceplate_in"]
    sw, sh = s["strike_in"]
    if bolt == "latch":
        k.add(lxr("Latch_Housing", 0.42, 0.0, B, k.zinc, z=dz))
        k.add(IK.bx("Latch_Bolt", (s["latch_throw_in"], 0.42, 0.85), (B + s["latch_throw_in"] / 2, 0.08, dz), k.fin, 0.1))
        k.add(IK.bx("Latch_Deadlatch_Plunger", (0.2, 0.22, 0.6), (B + 0.1, -0.3, dz), k.fin, 0.05))
    else:
        r = s["bolt_dia_in"] / 2
        k.add(lxr("Bolt_Housing", r + 0.08, 0.0, B, k.zinc, z=dz))
        k.add(lxr("Deadbolt_Bolt", r, B, B + s["bolt_throw_in"], k.fin, z=dz))
    k.add(IK.bx("Latch_Faceplate", (0.09, fw, fh), (B, 0, dz), k.fin, 0.03))
    for i, z in enumerate((-fh / 2 + 0.3, fh / 2 - 0.3)):
        k.add(screw_head(f"Faceplate_Screw_{i}", (B + 0.04, 0, dz + z), "X", k.fin, 0.1))
    xs = B + 0.125
    k.add(IK.bx("Strike_Plate", (0.07, sw, sh), (xs + 0.035, 0, dz), k.fin, 0.03))
    k.add(IK.bx("Strike_Lip", (0.07, 0.6, sh * 0.8), (xs + 0.035, -sw / 2 - 0.25, dz), k.fin, 0.03))
    k.add(IK.bx("Strike_Box", (0.6, sw * 0.62, sh * 0.42), (xs + 0.37, 0, dz), k.zinc, 0.05))
    long_ = s.get("screw_len_in", 0.75)
    for i, z in enumerate((-sh / 2 + 0.35, sh / 2 - 0.35)):
        k.add(screw_head(f"Strike_Screw_{i}", (xs, 0, dz + z), "-X", k.fin, 0.11))
        k.add(lxr(f"Strike_Screw_Shank_{i}", 0.07, xs + 0.07, xs + 0.07 + long_, k.zinc, z=dz + z, segs=16))
    k.port("Edge_Bore" if dz == 0 else "Edge_Bore_Deadbolt", (B, 0, dz), "edge_bore", f'{DOOR["edge_bore_in"]} in')
    k.port("Strike" if dz == 0 else "Strike_Deadbolt", (xs, 0, dz), "strike_mortise", f"{sw} x {sh} in")


def rose(k, tag, s, side, dz=0.0, r=None):
    R = r or s["rose_dia_in"] / 2
    t = s.get("rose_t_in", 0.4)
    y = -DOOR["thickness_in"] / 2 if side < 0 else DOOR["thickness_in"] / 2
    fn = lf if side < 0 else lb
    k.add(fn(f"Rose_{tag}", [(0, 0), (R, 0), (R, t * 0.45), (R * 0.82, t), (0, t)], k.fin, (0, y, dz)))
    return y + side * t


def chassis(k, s, dz=0.0):
    T = DOOR["thickness_in"]
    k.add(IK.ly("Spindle_Chassis", IK.cyl_prof(DOOR["bore_in"] / 2 - 0.05, T, 0.08), k.zinc, (0, -T / 2, dz), segs=32))
    k.port("Door_Bore" if dz == 0 else "Door_Bore_Deadbolt", (0, 0, dz), "cross_bore", f'{DOOR["bore_in"]} in')


def knob(k, tag, s, y0, side):
    R = s["knob_dia_in"] / 2
    P = s["knob_proj_in"] - s["rose_t_in"]
    fn = lf if side < 0 else lb
    prof = [(0, 0), (0.42, 0), (0.42, P * 0.25), (R * 0.85, P * 0.55), (R, P * 0.75), (R * 0.8, P * 0.95), (0, P)]
    k.add(fn(f"Knob_{tag}", prof, k.fin, (0, y0, 0)))
    return y0 + side * P


def lever(k, tag, s, y0, side):
    P = s["lever_proj_in"] - s["rose_t_in"]
    L = s["lever_len_in"]
    fn = lf if side < 0 else lb
    k.add(fn(f"Lever_Hub_{tag}", [(0, 0), (0.45, 0), (0.45, P * 0.7), (0.55, P), (0, P)], k.fin, (0, y0, 0)))
    ye = y0 + side * (P - 0.3)
    k.add(IK.rb(f"Lever_Arm_{tag}", (L, 0.6, 0.55), (L / 2 - 0.2, ye, 0), k.fin, 0.2))
    k.add(IK.rb(f"Lever_Return_{tag}", (0.45, 0.6, 0.55), (L - 0.35, ye - side * 0.35, 0), k.fin, 0.2))   # ADA return to the door
    return ye


def keyway(k, tag, y_face, side, z=0.0, r=0.36):
    axis = "-Y" if side < 0 else "Y"
    k.add(IK.disc(f"Keyway_Cylinder_{tag}", (0, y_face, z), r, 0.06, k.fin, axis=axis, segs=32))
    k.add(IK.fx(f"Keyway_Slot_{tag}", (0.08, 0.04, r * 1.2), (0, y_face + side * 0.05, z - 0.05), k.dark))


# ------------------------------------------------------------------ door locks
def build_lockset(aid, k):
    """Bored cylindrical lockset (BHMA A156.2): roses both faces, knob or ADA lever handles, chassis in the 2-1/8 in bore,
    spring latch with deadlatch plunger to the edge, faceplate, strike with box. Entry: keyed outside, push/turn button
    inside. Passage: no lock. Privacy: inside push button, outside emergency release hole + the pin key."""
    s = ITEMS[aid]
    chassis(k, s)
    yo, yi = rose(k, "Exterior", s, -1), rose(k, "Interior", s, 1)
    if s["handle"] == "knob":
        fo, fi = knob(k, "Exterior", s, yo, -1), knob(k, "Interior", s, yi, 1)
    else:
        fo, fi = lever(k, "Exterior", s, yo, -1), lever(k, "Interior", s, yi, 1)
    if s["keyed"]:
        keyway(k, "Exterior", fo, -1)
    if s["function"] in ("entry", "privacy"):
        k.add(IK.bx("Turn_Button_Interior", (0.7, 0.25, 0.22), (0, fi + 0.1, 0), k.fin, 0.06))
    if s["function"] == "privacy":
        k.add(IK.disc("Emergency_Release_Hole", (0, fo - 0.02, 0), 0.07, 0.05, k.dark, axis="-Y", segs=24))
        L = s["emergency_key_len_in"]                       # pin key hung beside the door: an L rod
        k.add(IK.tube("Emergency_Key_Pin", [(3.0, -1.2, -3.0), (3.0, -1.2, -3.0 + L), (3.7, -1.2, -3.0 + L)], 0.05, k.zinc))
    for i, x in enumerate((-1.0, 1.0)):
        k.add(screw_head(f"Rose_Through_Bolt_{i}", (x, yi, 0.0), "Y", k.fin, 0.12))
    latch_and_strike(k, s)
    k.port("Handle_Exterior", (0, fo, 0), "hand_grip", s["handle"])
    return {"family": "lockset", "function": s["function"], "handle": s["handle"], "backset_in": DOOR["backset_in"],
            "keyed": s["keyed"], "ada_operable": s["handle"] == "lever", "standards_extra": SEC["_sources"][s["source"]]}


def build_deadbolt(aid, k):
    """Residential deadbolt (BHMA A156.40): keyed cylinder outside; thumb turn (single) or second keyed cylinder (double)
    inside; 1 in throw bolt; reinforced strike with 3 in screws into the stud. Double cylinder: not allowed on the
    required egress door (IRC R311.2) - the sheet says so and the house inspector reads it."""
    s = ITEMS[aid]
    chassis(k, s)
    yo, yi = rose(k, "Exterior", s, -1), rose(k, "Interior", s, 1)
    cr = s["cyl_dia_in"] / 2
    k.add(lf("Cylinder_Exterior", [(0, 0), (cr, 0), (cr, 0.45), (cr * 0.85, 0.6), (0, 0.6)], k.fin, (0, yo, 0)))
    keyway(k, "Exterior", yo - 0.6, -1, r=0.33)
    if s["cylinders"] == 2:
        k.add(lb("Cylinder_Interior", [(0, 0), (cr, 0), (cr, 0.45), (cr * 0.85, 0.6), (0, 0.6)], k.fin, (0, yi, 0)))
        keyway(k, "Interior", yi + 0.6, 1, r=0.33)
    else:
        k.add(lb("Thumb_Turn_Base", [(0, 0), (0.55, 0), (0.55, 0.3), (0, 0.3)], k.fin, (0, yi, 0)))
        k.add(IK.rb("Thumb_Turn", (0.5, 0.55, 1.5), (0, yi + 0.55, 0), k.fin, 0.25))
    for i, x in enumerate((-0.95, 0.95)):
        k.add(screw_head(f"Rose_Through_Bolt_{i}", (x, yi + 0.02, 0.0), "Y", k.fin, 0.11))
    latch_and_strike(k, s, bolt="deadbolt")
    return {"family": "deadbolt", "cylinders": s["cylinders"], "bolt_throw_in": s["bolt_throw_in"], "egress_ok": s["egress_ok"],
            "code_note": "not on the required egress door (IRC R311.2)" if not s["egress_ok"] else "egress ok (thumb turn)",
            "standards_extra": SEC["_sources"][s["source"]]}


def build_smart_lock(aid, k):
    """Keypad smart deadbolt (BHMA A156.40): exterior escutcheon with 10 backlit buttons + key override cylinder, interior
    motor unit with battery cover (4 x AA) and thumb turn, 1 in bolt, strike. Ports: bore, battery, radio to the hub."""
    s = ITEMS[aid]
    chassis(k, s)
    T = DOOR["thickness_in"]
    ow, od, oh = s["outside_in"]
    iw, idp, ih = s["inside_in"]
    yo, yi = -T / 2 - od / 2, T / 2 + idp / 2
    k.add(IK.rb("Escutcheon_Exterior", (ow, od, oh), (0, yo, 0.9), k.fin, 0.3))
    k.add(IK.bx("Keypad_Panel", (ow - 0.5, 0.06, 3.0), (0, yo - od / 2 - 0.02, 1.6), k.black, 0.03))
    keys = []
    for i in range(s["keys"]):
        c, r = i % 2, i // 2
        keys.append(IK.bx(f"KB{i}", (0.7, 0.08, 0.38), (-0.45 + c * 0.9, yo - od / 2 - 0.08, 2.8 - r * 0.55), k.agrey, 0.05))
    k.add(IK.merge("Keypad_Buttons", keys))
    k.add(IK.bx("Keypad_Backlight", (ow - 0.7, 0.03, 0.12), (0, yo - od / 2 - 0.06, 3.2), k.lcd, 0.01))
    keyway(k, "Override", yo - od / 2, -1, z=-0.9, r=0.33)
    k.add(IK.rb("Motor_Unit_Interior", (iw, idp, ih), (0, yi, 0.9), k.fin, 0.3))
    k.add(IK.bx("Battery_Cover", (iw - 0.5, 0.08, 2.6), (0, yi + idp / 2 + 0.02, 2.0), k.agrey, 0.04))
    k.add(lb("Thumb_Turn_Base", [(0, 0), (0.6, 0), (0.6, 0.25), (0, 0.25)], k.fin, (0, yi + idp / 2, -0.6)))
    k.add(IK.rb("Thumb_Turn", (0.5, 0.55, 1.5), (0, yi + idp / 2 + 0.45, -0.6), k.fin, 0.25))
    k.add(E.disc("LED_Status", (0, yi + idp / 2 + 0.02, -2.0), 0.08, 0.04, k.green, facing="y", segs=24))
    latch_and_strike(k, s, bolt="deadbolt")
    k.port("Battery", (0, yi + idp / 2, 2.0), "battery", s["batteries"])
    k.port("Radio", (0, yi, 0.9), "hub_radio", "mesh")
    return {"family": "smart_deadbolt", "keys": s["keys"], "power": s["batteries"], "manual_override": "key cylinder + thumb turn",
            "smart_home": "device_classes.lock", "standards_extra": SEC["_sources"][s["source"]]}


def build_strike(aid, k):
    """Reinforced strike kit: 1-1/4 x 4-7/8 in plate with a curl lip over the jamb, latch + deadbolt openings, steel box
    behind, 2 short + 2 long (3 in) screws reaching the jack stud. Jamb face at x = 0, the plate faces -X."""
    s = ITEMS[aid]
    pw, ph, pt = s["plate_in"]
    k.add(IK.bx("Strike_Plate", (pt, pw, ph), (-pt / 2, 0, 0), k.fin, 0.03))
    k.add(IK.bx("Strike_Lip", (pt, 0.55, ph * 0.5), (-pt / 2, -pw / 2 - 0.22, -0.4), k.fin, 0.03))
    for i, (z, h) in enumerate(((-0.8, 0.95), (1.2, 1.0))):
        k.add(IK.fx(f"Strike_Opening_{i}", (0.03, pw * 0.55, h), (-pt - 0.005, 0, z), k.dark))
    bw, bd, bh = s["box_in"]
    k.add(IK.bx("Strike_Box", (bw, bd, bh), (bw / 2, 0, 0.2), k.zinc, 0.05))
    zs = (-ph / 2 + 0.35, -0.05, 0.45, ph / 2 - 0.35)
    for i, z in enumerate(zs):
        k.add(screw_head(f"Strike_Screw_{i}", (-pt, 0, z), "-X", k.fin, 0.12))
        L = s["screw_len_in"] if i in (0, 3) else 0.75
        k.add(lxr(f"Strike_Screw_Shank_{i}", 0.07, -pt, -pt + L, k.zinc, z=z, segs=16))
    k.port("Jamb_Mortise", (0, 0, 0), "strike_mortise", f"{pw} x {ph} in")
    return {"family": "strike", "long_screws": s["long_screws"], "screw_len_in": s["screw_len_in"],
            "standards_extra": SEC["_sources"][s["source"]]}


def build_storm_latch(aid, k):
    """Storm / screen door latch set (BHMA A156.36): outside pull with push button + keyed cylinder, inside latch with a
    lever and a slide deadlock, latch tongue to the edge, keeper on the jamb, 2 through bolts. Door 1 in thick."""
    s = ITEMS[aid]
    T = s["door_t_in"]
    ow, od, oh = s["outside_in"]
    iw, idp, ih = s["inside_in"]
    k.add(IK.rb("Pull_Handle_Exterior", (ow, od, oh), (0, -T / 2 - od / 2, 0), k.fin, 0.3))
    k.add(IK.disc("Push_Button", (0, -T / 2 - od, 0.9), 0.32, 0.25, k.fin, axis="-Y", segs=32))
    keyway(k, "Exterior", -T / 2 - od, -1, z=-1.6, r=0.3)
    k.add(IK.rb("Latch_Housing_Interior", (iw, idp, ih), (0, T / 2 + idp / 2, 0), k.fin, 0.3))
    k.add(IK.rb("Latch_Lever", (0.5, 0.5, 2.2), (0, T / 2 + idp + 0.2, 0.3), k.fin, 0.2))
    k.add(IK.bx("Deadlock_Slide", (0.55, 0.2, 0.35), (0, T / 2 + idp + 0.05, -1.4), k.agrey, 0.05))
    k.add(IK.bx("Latch_Tongue", (2.1, 0.4, 0.7), (1.05 + 0.4, T / 2 + 0.3, 0.3), k.fin, 0.08))
    k.add(IK.bx("Keeper_Jamb", s["keeper_in"], (2.3 + s["keeper_in"][0] / 2, T / 2 + 0.3, 0.3), k.fin, 0.08))
    k.add(IK.bx("Keeper_Shim", (0.1, 0.8, 2.5), (2.3 + s["keeper_in"][0] + 0.05, T / 2 + 0.3, 0.3), k.agrey, 0.03))
    for i, z in enumerate((-1.2, 1.6)):
        k.add(IK.ly(f"Through_Bolt_{i}", IK.cyl_prof(0.08, T + idp, 0.02), k.zinc, (0, -T / 2, z), segs=16))
        k.add(screw_head(f"Keeper_Screw_{i}", (2.3 + s["keeper_in"][0], T / 2 + 0.3, 0.3 + (z / 2)), "X", k.fin, 0.09))
    k.port("Door_Prep", (0, 0, 0), "storm_door_prep", f"{T} in door")
    k.port("Keeper", (2.3, T / 2 + 0.3, 0.3), "keeper", "surface")
    return {"family": "storm_latch", "door_t_in": T, "standards_extra": SEC["_sources"][s["source"]]}


# ------------------------------------------------------------------ keys and key holders
def key_parts(k, tag, x0=0.0, y0=0.0, z0=0.0, rot=0.0, s=None, m=None):
    """One cut pin-tumbler key lying flat (blade along +X): bow with ring hole, shoulder, blade with the bitting cut into
    its top edge, warding grooves. Returns one merged object `Key_<tag>`."""
    s = s or ITEMS["sec_key_cut"]
    m = m or k.fin
    L, H, t = s["len_in"], s["blade_h_in"], s["blade_t_in"]
    bw, bh = s["bow_in"]
    parts = []
    bow = lathe("Bow", [(r * IN, z * IN) for r, z in [(0.13, 0.0), (bw / 2, 0.0), (bw / 2 + 0.01, t / 2), (bw / 2, t), (0.13, t), (0.12, t / 2)]],
                m, segs=36, closed=True)
    bow.scale = (1.0, bh / bw, 1.0)
    bow.location = (bw / 2 * IN, 0, 0)
    parts.append(bow)
    xb = bw * 0.92                                     # blade starts under the bow edge
    sp = s["cut_space_in"]
    pts = [(xb, -H / 2), (xb, H / 2 + 0.06), (xb + 0.12, H / 2 + 0.06), (xb + 0.12, H / 2)]
    x = xb + 0.12 + 0.12
    for d in s["bitting"]:                             # MACS-style V cuts, 0.015 in per depth step
        pts += [(x - sp * 0.4, H / 2), (x, H / 2 - 0.025 * d), (x + sp * 0.4, H / 2)]
        x += sp
    tip = xb + L - bw * 0.92
    pts += [(tip - 0.12, H / 2), (tip, H / 2 - 0.12), (tip, -H / 2 + 0.04), (tip - 0.05, -H / 2)]
    parts.append(prism("Blade", pts, 0.0, t, m, bevel=0.008))
    parts.append(IK.fx("Groove_A", (L - bw - 0.15, 0.04, 0.012), (xb + (L - bw) / 2, -0.05, t + 0.002), k.dark))
    parts.append(IK.fx("Groove_B", (L - bw - 0.15, 0.04, 0.012), (xb + (L - bw) / 2, 0.06, -0.002), k.dark))
    ob = IK.merge(f"Key_{tag}", parts)
    ob.rotation_euler = (0, 0, rot)
    ob.location = (x0 * IN, y0 * IN, z0 * IN)
    return ob


def build_key(aid, k):
    """Cut house key (5-pin tumbler): brass bow with ring hole, shoulder stop, blade cut to the bitting, warding grooves.
    Lies flat on z = 0."""
    s = ITEMS[aid]
    k.add(key_parts(k, "House", s=s))
    k.port("Keyway", (s["len_in"], 0, s["blade_t_in"] / 2), "pin_tumbler_5", "-".join(map(str, s["bitting"])))
    return {"family": "key", "bitting": s["bitting"], "fits": ["sec_lockset_entry_knob", "sec_deadbolt_single", "sec_deadbolt_double",
                                                             "sec_smart_lock_keypad", "sec_storm_door_latch"],
            "standards_extra": SEC["_sources"][s["source"]]}


def build_key_ring(aid, k):
    """Split key ring with two house keys and a plastic ID tag. Lies flat on z = 0."""
    s = ITEMS[aid]
    R, w = s["ring_od_in"] / 2 - s["wire_in"] / 2, s["wire_in"]
    k.add(ring_mesh("Split_Ring", R, w, k.fin, (0, 0, w / 2)))
    k.add(ring_mesh("Split_Ring_Coil", R, w, k.fin, (0, 0, w * 1.5)))
    kb = ITEMS["sec_key_cut"]
    for i, a in enumerate((-0.35, 0.45)):              # the bow hole sits on the ring wire
        hx, hy = R * math.cos(a), R * math.sin(a)
        hc = kb["bow_in"][0] / 2                       # bow hole centre on the key's own x axis
        k.add(key_parts(k, f"Ring_{i}", hx - hc * math.cos(a), hy - hc * math.sin(a), w * 2.0 + i * 0.09, a, kb,
                        mat("key_brass" if i == 0 else "key_nickel", 0.3, 0.9)))
    tw, th, tt = s["tag_in"]
    tag = prism("Tag_Body", [(-tw / 2, -th / 2), (tw / 2 - 0.25, -th / 2), (tw / 2, 0), (tw / 2 - 0.25, th / 2), (-tw / 2, th / 2)], 0, tt,
                make_mat("Sec_Tag_Blue", (0.2, 0.45, 0.85, 1), roughness=0.4), bevel=0.012)
    tag.location = ((-R - tw / 2 + 0.15) * IN, 0, 0)
    k.add(tag)
    k.add(IK.fx("Tag_Label_Window", (tw * 0.55, th * 0.6, 0.01), (-R - tw / 2 + 0.05, 0, tt + 0.005), k.plastic))
    return {"family": "key_ring", "keys": s["keys"], "standards_extra": SEC["_sources"][s["source"]]}


def build_key_safe(aid, k):
    """Portable combination key safe: die-cast body, 4 numbered wheels in a window, hardened shackle over the door knob,
    release slide, drop-down key compartment, rubber back bumper. Hangs from the shackle (z top)."""
    s = ITEMS[aid]
    w, d, h = s["body_in"]
    k.add(IK.rb("Body_Case", (w, d, h), (0, 0, h / 2), k.fin, 0.3))
    k.add(IK.bx("Dial_Window", (w * 0.75, 0.05, 0.75), (0, -d / 2 - 0.01, h * 0.68), k.dark, 0.02))
    for i in range(s["dials"]):
        x = -w * 0.3 + i * (w * 0.6 / (s["dials"] - 1))
        k.add(lxr(f"Dial_Wheel_{i}", 0.32, x - 0.12, x + 0.12, k.agrey, y=-d / 2 + 0.25, z=h * 0.68, segs=32, cap=0.04))
    k.add(IK.bx("Release_Slide", (0.9, 0.18, 0.35), (0, -d / 2 - 0.05, h * 0.38), k.agrey, 0.05))
    k.add(IK.bx("Key_Compartment_Door", (w * 0.8, 0.08, h * 0.32), (0, -d / 2 - 0.02, h * 0.17), k.fin, 0.03))
    k.add(IK.bx("Rubber_Bumper", (w * 0.8, 0.1, h * 0.6), (0, d / 2 + 0.04, h * 0.5), k.rubber, 0.03))
    r, o = s["shackle_dia_in"] / 2, s["shackle_open_in"] / 2
    top = h + 2.6
    pts = [(-o, 0, h - 0.1), (-o, 0, top - o)] + [(-o * math.cos(t), 0, top - o + o * math.sin(t)) for t in [i * math.pi / 8 for i in range(1, 8)]] + \
          [(o, 0, top - o), (o, 0, h - 0.1)]
    k.add(IK.tube("Shackle", pts, r, k.zinc))
    k.port("Shackle", (0, 0, top), "hang_on_knob", f'{s["shackle_open_in"]} in')
    return {"family": "key_safe", "combination_wheels": s["dials"], "standards_extra": SEC["_sources"][s["source"]]}


def build_decoy_rock(aid, k):
    """Hide-a-key decoy rock: lumpy resin shell flat on its base, sliding compartment door underneath with a key inside.
    Sits on the ground at z = 0."""
    s = ITEMS[aid]
    w, d, h = s["body_in"]
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.5 * IN, location=(0, 0, 0))
    ob = bpy.context.active_object
    ob.name = "Body_Rock_Shell"
    for v in ob.data.vertices:
        x, y, z = v.co
        n = 1.0 + 0.08 * math.sin(7.1 * x / IN + 2.3 * y / IN) + 0.06 * math.cos(5.3 * y / IN - 3.1 * z / IN)
        v.co = (x * w * n, y * d * n, max(z, -0.32 * IN) * h * n)
    zmin = min(v.co.z for v in ob.data.vertices)
    for v in ob.data.vertices:
        v.co.z -= zmin
    for p in ob.data.polygons:
        p.use_smooth = True
    ob.data.materials.append(mat("rock", 0.85))
    k.add(ob)
    dw, dd, dt = s["door_in"]
    k.add(IK.bx("Compartment_Door", (dw, dd, dt), (0.2, 0, dt / 2), k.agrey, 0.03))
    k.add(IK.fx("Compartment_Finger_Grip", (0.4, 0.12, 0.02), (0.2 + dw / 2 - 0.3, 0, -0.005), k.dark))
    k.add(key_parts(k, "Hidden", -0.9, -0.2, dt + 0.02, 0.0))
    return {"family": "decoy", "holds": "1 key", "standards_extra": SEC["_sources"][s["source"]]}


# ------------------------------------------------------------------ auxiliary locks
def build_patio_bar(aid, k):
    """Sliding patio door security bar (BHMA A156.36): swivel bracket on the fixed jamb, telescoping outer + inner tubes
    (27-48 in), adjuster collar with lock pin, rubber saddle against the moving door, lift clip to swing it up.
    Lies in the door track along +X; bottom on z = 0."""
    s = ITEMS[aid]
    L, ro, ri = s["set_len_in"], s["outer_tube_in"] / 2, s["inner_tube_in"] / 2
    zc = 1.2
    k.add(IK.bx("Swivel_Bracket_Plate", (0.15, 1.6, 2.4), (0.075, 0, 1.2), k.fin, 0.05))
    k.add(IK.bx("Swivel_Bracket_Ears", (0.9, 1.2, 0.15), (0.5, 0, zc + ro + 0.1), k.fin, 0.04))
    k.add(IK.ly("Swivel_Pivot_Pin", IK.cyl_prof(0.12, 1.3, 0.03), k.zinc, (0.55, -0.65, zc), segs=16))
    for i, z in enumerate((0.45, 1.95)):
        k.add(screw_head(f"Bracket_Screw_{i}", (0.0, 0, z), "-X", k.zinc, 0.11))
    split = L * 0.55
    k.add(lxr("Tube_Outer", ro, 0.6, split, k.fin, z=zc, cap=0.08))
    k.add(lxr("Tube_Inner", ri, split - 4.0, L - 0.8, k.fin, z=zc, cap=0.06))
    k.add(lxr("Adjuster_Collar", ro + 0.1, split - 0.9, split, k.agrey, z=zc, cap=0.06))
    k.add(IK.ly("Lock_Pin", IK.cyl_prof(0.1, 2 * ro + 0.6, 0.03), k.zinc, (split - 0.45, -ro - 0.3, zc), segs=16))
    k.add(IK.tube("Lock_Pin_Ring", [(split - 0.45, -ro - 0.3, zc), (split - 0.45, -ro - 0.6, zc - 0.3), (split - 0.45, -ro - 0.3, zc - 0.6)], 0.04, k.zinc))
    k.add(IK.bx("Rubber_Saddle", (0.8, 1.6, 1.4), (L - 0.4, 0, zc), k.rubber, 0.2))
    k.add(IK.tube("Lift_Clip", [(3.0, 0.0, zc + ro), (3.0, 0, zc + ro + 0.7), (4.6, 0, zc + ro + 0.7)], 0.08, k.agrey))
    k.port("Jamb", (0, 0, 1.2), "jamb_screw", "2 screws")
    k.port("Door_Stile", (L, 0, zc), "door_stile", f'{s["len_min_in"]}-{s["len_max_in"]} in')
    return {"family": "patio_bar", "length_in": [s["len_min_in"], s["len_max_in"]], "standards_extra": SEC["_sources"][s["source"]]}


def build_sash_lock(aid, k):
    """Double-hung window sash lock (BHMA A156.36): cam housing + rotor + lever on the lower sash meeting rail, hook keeper
    on the upper sash rail (outside, -Y), 4 screws. Rails' top at z = 0 (the lock sits on it)."""
    s = ITEMS[aid]
    bw, bd, bh = s["base_in"]
    kw, kd, kh = s["keeper_in"]
    yb, yk = bd / 2 + 0.05, -kd / 2 - 0.05
    k.add(IK.rb("Cam_Base", (bw, bd, bh), (0, yb, bh / 2), k.fin, 0.25))
    k.add(IK.lz("Cam_Rotor", [(0, 0), (0.55, 0), (0.55, 0.18), (0, 0.18)], k.fin, (0, yb - 0.05, bh), segs=32))
    L = s["lever_len_in"]
    k.add(IK.rb("Lever_Handle", (L, 0.32, 0.18), (L / 2, yb + 0.1, bh + 0.2), k.fin, 0.2))
    k.add(IK.lz("Lever_Knob", [(0, 0), (0.18, 0), (0.18, 0.3), (0, 0.3)], k.fin, (L - 0.1, yb + 0.1, bh + 0.15), segs=32))
    k.add(IK.rb("Keeper_Body", (kw, kd, kh), (0, yk, kh / 2), k.fin, 0.25))
    hook = prism("Keeper_Hook", [(-0.6, -0.1), (0.6, -0.1), (0.6, 0.3), (0.45, 0.3), (0.45, 0.05), (-0.6, 0.05)], kh - 0.05, 0.12, k.fin)
    hook.location = (0, yk * IN, 0)
    k.add(hook)
    for i, (x, y) in enumerate(((-bw / 2 + 0.3, yb), (bw / 2 - 0.3, yb), (-kw / 2 + 0.25, yk), (kw / 2 - 0.25, yk))):
        z = bh if y == yb else kh
        k.add(screw_head(f"Sash_Screw_{i}", (x, y, z), "Z", k.fin, 0.09))
    k.port("Lower_Sash", (0, yb, 0), "meeting_rail", "lower sash")
    k.port("Upper_Sash", (0, yk, 0), "meeting_rail", "upper sash")
    return {"family": "sash_lock", "standards_extra": SEC["_sources"][s["source"]]}


# ------------------------------------------------------------------ alarm system
def build_alarm_panel(aid, k):
    """Burglar-alarm control panel (UL 1023 / UL 985): lockable steel cabinet (door open) with knockouts, circuit board on
    standoffs, zone terminal strip, tamper switch, 12 V 7 Ah standby battery, plug-in Class 2 transformer on its lead.
    Ports: zones, keypad bus, siren, AC, network. Wall plane y = 0; origin bottom centre of the back."""
    s = ITEMS[aid]
    W, D, H = s["cabinet_in"]
    k.add(E.ebox("Cabinet_Backbox", (0, -D / 2, H / 2), (W, D, H), k.plastic))
    a = math.radians(-105)
    door = E.ebox("Cabinet_Door", (0, 0, 0), (W, 0.12, H), k.plastic)
    door.rotation_euler = (0, 0, a)
    door.location = ((-W / 2 + W / 2 * math.cos(a)) * IN, (-D + W / 2 * math.sin(a)) * IN, H / 2 * IN)
    k.add(door)
    for i, z in enumerate((1.5, H - 1.5)):
        k.add(IK.lz(f"Door_Hinge_{i}", IK.cyl_prof(0.15, 1.2, 0.03), k.zinc, (-W / 2, -D, z - 0.6), segs=16))
    k.add(IK.disc("Door_Lock_Cam", (W / 2 - 0.8, -D, H / 2), 0.35, 0.12, k.zinc, axis="-Y", segs=32))
    k.add(IK.bx("Circuit_Board", (6.5, 0.08, 5.0), (0.5, -0.65, H * 0.62), make_mat("Sec_PCB", (0.08, 0.35, 0.15, 1), roughness=0.5), 0.02))
    for i, (x, z) in enumerate(((-2.6, H * 0.62 - 2.3), (3.6, H * 0.62 - 2.3), (-2.6, H * 0.62 + 2.3), (3.6, H * 0.62 + 2.3))):
        k.add(IK.bx(f"Board_Standoff_{i}", (0.25, 0.5, 0.25), (x, -0.37, z), k.zinc, 0.04))     # hex standoff (a lathe costs 32 segs each)
    k.add(IK.bx("Terminal_Strip_Zones", (5.9, 0.4, 0.45), (0.3, -0.9, H * 0.62 - 2.0), k.black, 0.04))      # one block, 16 screw slots
    k.add(IK.merge("Terminal_Screw_Slots", [IK.fx(f"TS{i}", (0.18, 0.03, 0.18), (-2.4 + i * 0.36, -1.11, H * 0.62 - 2.0), k.zinc) for i in range(16)]))
    chips = [IK.bx(f"IC{i}", (0.8 if i else 1.4, 0.12, 0.6 if i else 1.4), (-1.0 + i * 1.2, -0.75, H * 0.62 + 0.8), k.black, 0.03) for i in range(4)]
    k.add(IK.merge("Board_Components", chips))
    k.add(IK.bx("Tamper_Switch", (0.6, 0.6, 0.5), (W / 2 - 1.0, -D + 0.4, H / 2), k.black, 0.06))
    bw, bd, bh = s["battery_in"]
    k.add(IK.bx("Battery_12V_7Ah", (bw, bd, bh), (-1.5, -bd / 2 - 0.2, 0.6 + bh / 2), k.black, 0.12))
    k.add(IK.bx("Battery_Terminal_Pos", (0.25, 0.3, 0.12), (-1.5 + bw / 2 - 0.5, -bd / 2 - 0.2, 0.6 + bh + 0.06), k.red, 0.03))
    k.add(IK.bx("Battery_Terminal_Neg", (0.25, 0.3, 0.12), (-1.5 + bw / 2 - 1.1, -bd / 2 - 0.2, 0.6 + bh + 0.06), k.black, 0.03))
    for i, x in enumerate((-3.5, -1.5, 1.5, 3.5)):
        k.add(IK.disc(f"Knockout_Top_{i}", (x, -D / 2, H), 0.44, 0.03, k.agrey, axis="Z", segs=24))
        k.add(IK.disc(f"Knockout_Bottom_{i}", (x, -D / 2, -0.03), 0.44, 0.03, k.agrey, axis="Z", segs=24))
    k.add(IK.tube("Transformer_Lead", [(3.5, -D / 2, 0.0), (3.5, -D / 2, -3.0), (5.5, -D / 2, -6.0), (8.0, -1.4, -10.0)], 0.1, k.black))
    k.add(IK.rb("Transformer_Plug_In", (2.3, 1.8, 2.8), (8.0, -1.0, -11.4), k.agrey, 0.2))
    for i, z in enumerate((1.2, H - 1.2)):
        k.add(screw_head(f"Backbox_Mounting_Screw_{i}", (0, -0.14, z), "-Y", k.zinc, 0.14))
    k.port("Zones", (-2.4, -0.9, H * 0.62 - 2.0), "alarm_zone_loops", f'{s["zones"]} zones')
    k.port("Keypad_Bus", (0.6, -0.9, H * 0.62 - 2.0), "alarm_keypad_bus", "4-wire")
    k.port("Siren_Out", (2.0, -0.9, H * 0.62 - 2.0), "alarm_siren", "12 V")
    k.port("AC", (8.0, -1.0, -11.4), "nema_1_15r", s["transformer"])
    k.port("Network", (3.5, -D / 2, H), "rj45", "IP communicator")
    return {"family": "alarm_panel", "zones": s["zones"], "standby": "12 V 7 Ah", "ac": s["transformer"],
            "standards_extra": SEC["_sources"][s["source"]]}


def build_alarm_keypad(aid, k):
    """Alarm LCD keypad (UL 1023): wall backplate, sloped housing, backlit LCD, 16-key pad, 3 panic keys, ready / armed
    LEDs, sounder grille. Mount 48 in AFF by the entry door (ADA reach). Wall plane y = 0."""
    s = ITEMS[aid]
    w, d, h = s["body_in"]
    k.add(E.ebox("Wall_Backplate", (0, -0.1, 0), (w - 0.3, 0.2, h - 0.3), k.plastic))
    k.add(IK.rb("Housing", (w, d - 0.2, h), (0, -0.2 - (d - 0.2) / 2, 0), k.plastic, 0.25))
    yf = -d
    lw, lh = s["lcd_in"]
    k.add(IK.bx("LCD_Bezel", (lw + 0.3, 0.06, lh + 0.25), (-0.9, yf - 0.01, 1.2), k.black, 0.03))
    k.add(IK.fx("LCD_Screen", (lw, 0.02, lh), (-0.9, yf - 0.05, 1.2), k.lcd))
    keys = []
    for i in range(12):
        c, r = i % 3, i // 3
        keys.append(IK.bx(f"K{i}", (0.55, 0.1, 0.35), (-1.8 + c * 0.7, yf - 0.05, 0.25 - r * 0.48), k.agrey, 0.05))
    for i in range(4):
        keys.append(IK.bx(f"F{i}", (0.55, 0.1, 0.35), (0.5, yf - 0.05, 0.25 - i * 0.48), k.agrey, 0.05))
    k.add(IK.merge("Keypad_Keys", keys))
    k.add(IK.merge("Panic_Keys", [IK.bx(f"P{i}", (0.45, 0.1, 0.3), (1.5, yf - 0.05, 0.25 - i * 0.55), k.red, 0.05) for i in range(3)]))
    k.add(E.disc("LED_Ready", (1.4, yf, 1.5), 0.08, 0.05, k.green, facing="-y", segs=24))
    k.add(E.disc("LED_Armed", (1.8, yf, 1.5), 0.08, 0.05, k.red, facing="-y", segs=24))
    k.add(IK.merge("Sounder_Grille", [IK.fx(f"G{i}", (0.08, 0.03, 0.5), (1.2 + i * 0.16, yf - 0.01, 0.9), k.dark) for i in range(5)]))
    k.port("Bus", (0, 0, 0), "alarm_keypad_bus", "4-wire")
    return {"family": "alarm_keypad", "mount_aff_in": s["mount_aff_in"], "standards_extra": SEC["_sources"][s["source"]]}


def build_contact(aid, k):
    """Surface magnetic reed contact (UL 634): switch on the frame, magnet on the door / sash with its spacer, mounting
    screws under snap covers, 2-wire pigtail to the zone loop. Gap per spec (door 3/4 in, window 1/2 in). Wall plane y = 0."""
    s = ITEMS[aid]
    sw, sd, sh = s["switch_in"]
    mw, md, mh = s["magnet_in"]
    g = s["gap_in"]
    xs, xm = -(g / 2 + sw / 2), g / 2 + mw / 2
    k.add(E.ebox("Switch_Base", (xs, -0.04, 0), (sw, 0.08, sh), k.plastic))
    k.add(IK.rb("Switch_Body", (sw, sd, sh), (xs, -sd / 2 - 0.08, 0), k.plastic, 0.25))
    k.add(E.ebox("Magnet_Spacer", (xm, -0.06, 0), (mw, 0.12, mh), k.plastic))
    k.add(IK.rb("Magnet_Body", (mw, md, mh), (xm, -md / 2 - 0.12, 0), k.plastic, 0.25))
    for i, (x, tag) in enumerate(((xs - sw * 0.33, "S0"), (xs + sw * 0.33, "S1"), (xm - mw * 0.33, "M0"), (xm + mw * 0.33, "M1"))):
        y = -sd - 0.08 if tag[0] == "S" else -md - 0.12
        k.add(IK.disc(f"Screw_Cover_{tag}", (x, y, 0), 0.1, 0.03, k.plastic, axis="-Y", segs=24))
    if "window" in aid:
        k.add(IK.fx("Adhesive_Pad", (mw, 0.03, mh), (xm, -0.015, 0), make_mat("Sec_Foam", (0.85, 0.85, 0.82, 1), roughness=0.9)))
    for i, c in enumerate((k.red, k.white)):
        k.add(IK.tube(f"Lead_Wire_{i}", [(xs - sw / 2, -0.2, 0.06 - i * 0.12), (xs - sw / 2 - 1.5, -0.2, 0.06 - i * 0.12),
                                         (xs - sw / 2 - 3.0, -0.1, -0.8 - i * 0.12)], 0.035, c))
    k.port("Zone_Loop", (xs - sw / 2 - 3.0, -0.1, -0.8), "alarm_zone_loop", "N.C. reed")
    return {"family": "contact", "gap_in": g, "standards_extra": SEC["_sources"][s["source"]]}


def build_motion(aid, k):
    """Passive infrared motion detector (UL 639): corner swivel bracket, housing, faceted Fresnel lens (wide-angle
    curtains), walk-test LED, tamper. Mount 7.5 ft AFF; covers 35 x 40 ft. Wall plane y = 0."""
    s = ITEMS[aid]
    w, d, h = s["body_in"]
    k.add(E.ebox("Swivel_Bracket", (0, -0.15, 0.4), (1.4, 0.3, 1.8), k.plastic))
    k.add(IK.lz("Swivel_Ball", [(0, 0), (0.35, 0), (0.35, 0.5), (0, 0.5)], k.plastic, (0, -0.55, 0.15), segs=32))
    k.add(IK.rb("Housing", (w, d, h), (0, -0.4 - d / 2, 0), k.plastic, 0.35))
    facets = []
    fres = make_mat("Sec_Fresnel", (0.88, 0.88, 0.86, 1), roughness=0.3, alpha=0.9)      # one material for all facets
    for i in range(7):
        a = math.radians(-45 + i * 15)
        f = IK.bx(f"L{i}", (0.42, 0.08, h * 0.4), (0, 0, 0), fres, 0.02)
        f.rotation_euler = (0, 0, a)
        f.location = (math.sin(a) * w * 0.38 * IN, (-0.4 - d / 2 - math.cos(a) * d * 0.52) * IN, -0.3 * IN)
        facets.append(f)
    k.add(IK.merge("Fresnel_Lens", facets))
    k.add(E.disc("LED_Walk_Test", (0, -0.4 - d, h * 0.32), 0.08, 0.04, k.red, facing="-y", segs=24))
    k.add(IK.bx("Tamper_Switch", (0.3, 0.25, 0.3), (0, -0.45, -h / 2 + 0.5), k.black, 0.04))
    k.port("Zone_Loop", (0, -0.2, -0.6), "alarm_zone_loop", "N.C. + tamper")
    return {"family": "motion", "mount_aff_in": s["mount_aff_in"], "range_ft": s["range_ft"], "standards_extra": SEC["_sources"][s["source"]]}


def build_siren(aid, k):
    """Indoor alarm siren / sounder (UL 464): wall base, square housing, sounder grille slots, 4 screws, 2-wire lead to
    the panel siren output. 95 dB at 10 ft. Wall plane y = 0."""
    s = ITEMS[aid]
    w, d, h = s["body_in"]
    k.add(E.ebox("Wall_Base", (0, -0.1, 0), (w - 0.2, 0.2, h - 0.2), k.plastic))
    k.add(IK.rb("Housing", (w, d - 0.2, h), (0, -0.2 - (d - 0.2) / 2, 0), k.plastic, 0.4))
    k.add(IK.merge("Sounder_Grille", [IK.fx(f"G{i}", (2.6, 0.04, 0.12), (0, -d - 0.005, -1.2 + i * 0.3), k.dark) for i in range(9)]))
    k.add(IK.disc("Sounder_Centre", (0, -d, 0), 0.7, 0.08, k.agrey, axis="-Y", segs=40))
    for i, (x, z) in enumerate(((-1.6, -1.6), (1.6, -1.6), (-1.6, 1.6), (1.6, 1.6))):
        k.add(screw_head(f"Base_Mounting_Screw_{i}", (x, -0.21, z), "-Y", k.zinc, 0.1))
    k.port("Siren_In", (0, 0, 0), "alarm_siren", "12 V")
    return {"family": "siren", "db_at_10ft": s["db_at_10ft"], "standards_extra": SEC["_sources"][s["source"]]}


def build_smoke_combo(aid, k):
    """Wireless smoke + CO combo for the alarm panel (UL 217 / 2034): the electrical factory's alarm (R1, one owner),
    with a sealed 10-year battery instead of the AC harness and a radio zone to the panel."""
    s = ITEMS[aid]
    info = E.build_smoke_co(aid, k)
    for o in [o for o in k.parts if o.name.startswith("Port_Harness")]:
        k.parts.remove(o)
        bpy.data.objects.remove(o, do_unlink=True)
    k.ports = [p for p in k.ports if p["name"] != "Harness"]
    H = E.DV["smoke_co"]["h_in"]
    k.add(IK.bx("Radio_Module", (0.9, 0.5, 0.25), (-0.6, 1.3, 0.55), k.agrey, 0.05))
    k.port("Zone_Wireless", (0, 0, H), "alarm_zone_wireless", "supervised RF")
    info.update({"power": s["battery"], "interconnect": "panel RF", "standards_extra": SEC["_sources"][s["source"]]})
    return info


BUILDERS = {"lockset": build_lockset, "deadbolt": build_deadbolt, "smart_deadbolt": build_smart_lock, "strike": build_strike,
            "storm_latch": build_storm_latch, "key": build_key, "key_ring": build_key_ring, "key_safe": build_key_safe,
            "decoy": build_decoy_rock, "patio_bar": build_patio_bar, "sash_lock": build_sash_lock,
            "alarm_panel": build_alarm_panel, "alarm_keypad": build_alarm_keypad, "contact": build_contact,
            "motion": build_motion, "siren": build_siren, "smoke_co": build_smoke_combo}
RESTS = {"key", "key_ring", "decoy", "patio_bar", "sash_lock"}


def build(aid):
    reset_scene()
    s = ITEMS[aid]
    fam = s["family"]
    k = Kit(s["finish"])
    root = add_empty(aid, (0, 0, 0))
    info = BUILDERS[fam](aid, k) or {}
    k.parts.append(add_mount("Anchor_Mount", (0, 0, 0)))
    for o in k.parts:
        parent_to(o, root)
    bpy.context.view_layer.update()
    from mathutils import Vector
    pts = [o.matrix_world @ Vector(c) for o in k.parts if o.type == "MESH" for c in o.bound_box]
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    if fam in RESTS:                                   # resting items: lowest point on z = 0
        root.location.z = -lo[2]
        lo[2], hi[2] = 0.0, hi[2] - lo[2]
    finish(root, aid, tuple(hi[i] - lo[i] for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    sheet = {"factory": FACTORY, "family": fam, "ports": k.ports, "front": "-Y", "finish": s["finish"],
             "origin": "rests on z = 0" if fam in RESTS else ("lock spindle, door centre plane" if fam in ("lockset", "deadbolt", "smart_deadbolt", "storm_latch")
                                                            else "wall / jamb plane"),
             "standards": ["security_standards.items", SEC["_sources"][s["source"]]]}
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
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} security products.")


if __name__ == "__main__":
    main()
