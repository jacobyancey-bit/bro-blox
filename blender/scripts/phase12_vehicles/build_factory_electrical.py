"""
Hearth & Beam - electrical factory (wiring devices, protection, era devices, cord sets; golden rule G1). Fictional makes
only (L2). Sizes: assets/standards/mep_standards.json "devices" (NEMA WD 6 faces, plates, breakers, panels, era fuse box),
"plugs" + "cords" (via the shared cord kit _shared/cords.py). Era devices follow era_standards.json device_swaps.

Frames: wall devices - origin on the wall plane at the plate centre, the device faces -Y (+Z up). Breakers / panels -
origin at the bottom centre of the back, front -Y. Cord sets / chargers - lie on the floor, origin bottom centre.
Every product sheet records its connection ports (kind + size) so the game joins plugs to receptacles, breakers to
panels and cords to products; the depth cards (depth_cards.json) check the plug -> receptacle match.

ID TABLE (script_declares_asset needs the literals):
  "elec_receptacle_duplex_15" "elec_receptacle_duplex_20" "elec_receptacle_gfci" "elec_receptacle_usb" "elec_receptacle_240_dryer"
  "elec_receptacle_240_range" "elec_receptacle_weatherproof_cover" "elec_charger_usb_brick"
  "elec_switch_single_pole" "elec_switch_3way" "elec_switch_4way" "elec_switch_dimmer"
  "elec_breaker_1p_15" "elec_breaker_1p_20" "elec_breaker_2p_30" "elec_breaker_afci" "elec_breaker_gfci" "elec_breaker_dual_function"
  "elec_panel_200a" "elec_panel_100a"
  "elec_receptacle_2prong_e1920" "elec_receptacle_2prong_e1950" "elec_switch_pushbutton_e1920" "elec_switch_toggle_e1950"
  "elec_fuse_box_e1950" "elec_receptacle_cover_flip_e1950"
  "elec_cord_lamp_spt2" "elec_cord_appliance_5_15" "elec_cord_dryer_14_30" "elec_cord_range_14_50" "elec_cable_usb_c" "elec_cable_usb_a_c"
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
import street_geo as G  # noqa: E402
import cords as K  # noqa: E402

FACTORY = "electrical"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
MEP = json.load(open(os.path.join(ROOT, "assets/standards/mep_standards.json"), encoding="utf-8"))
DV = MEP["devices"]
COL = DV["colors"]

IDS = [
    "elec_receptacle_duplex_15", "elec_receptacle_duplex_20", "elec_receptacle_gfci", "elec_receptacle_usb", "elec_receptacle_240_dryer",
    "elec_receptacle_240_range", "elec_receptacle_weatherproof_cover", "elec_charger_usb_brick",
    "elec_switch_single_pole", "elec_switch_3way", "elec_switch_4way", "elec_switch_dimmer",
    "elec_breaker_1p_15", "elec_breaker_1p_20", "elec_breaker_2p_30", "elec_breaker_afci", "elec_breaker_gfci", "elec_breaker_dual_function",
    "elec_panel_200a", "elec_panel_100a",
    "elec_receptacle_2prong_e1920", "elec_receptacle_2prong_e1950", "elec_switch_pushbutton_e1920", "elec_switch_toggle_e1950",
    "elec_fuse_box_e1950", "elec_receptacle_cover_flip_e1950",
    "elec_cord_lamp_spt2", "elec_cord_appliance_5_15", "elec_cord_dryer_14_30", "elec_cord_range_14_50", "elec_cable_usb_c", "elec_cable_usb_a_c",
]
PRODUCTS = {a: a for a in IDS}


class Kit:
    def __init__(self, face="white"):
        c = lambda k, r=0.35, m=0.0: make_mat(f"Elec_{k}", (*COL[k], 1), roughness=r, metallic=m)  # noqa: E731
        self.face = c(face, 0.3)
        self.white, self.ivory, self.bakelite = c("white", 0.3), c("ivory", 0.3), c("bakelite", 0.25)
        self.brass, self.steel, self.black = c("brass", 0.3, 0.9), c("steel", 0.35, 0.9), c("black", 0.5)
        self.grey, self.pearl = c("panel_grey", 0.45, 0.6), c("pearl", 0.15)
        self.dark = make_mat("Elec_SlotShadow", (0.02, 0.02, 0.02, 1), roughness=0.9)
        self.glass = make_mat("Elec_ClearLid", (0.85, 0.9, 0.92, 1), roughness=0.05, alpha=0.35)
        self.red = make_mat("Elec_TestRed", (0.75, 0.1, 0.1, 1), roughness=0.4)
        self.copper = make_mat("Elec_Copper", (0.72, 0.42, 0.25, 1), roughness=0.35, metallic=0.9)
        self.parts, self.ports = [], []

    def add(self, *obs):
        for o in obs:
            if isinstance(o, list):
                self.parts += o
            else:
                self.parts.append(o)
        return obs[0] if len(obs) == 1 else obs

    def port(self, name, at_in, kind, size=None):
        self.parts.append(add_mount(f"Port_{name}", tuple(v * IN for v in at_in)))
        self.ports.append({"name": name, "kind": kind, "size": size, "at_in": [round(v, 3) for v in at_in]})


def bx(name, c, s, mat, bevel=0.2):
    return G.rbox(name, tuple(v * IN for v in s), tuple(v * IN for v in c), mat, bevel=bevel)


def ebox(name, c, s, mat):
    # 1/8 in eased edges (home_standards edge_ease_in): smaller eases collapse on GLB re-import and read flat-shaded
    return add_beveled_box(name, tuple(v * IN for v in s), tuple(v * IN for v in c), mat, min(0.125, min(s) * 0.25) * IN, 3)


def disc(name, c, r, t, mat, facing="-y", segs=48):
    ob = lathe(name, [(0, 0), (r * IN, 0), (r * IN, t * 0.7 * IN), (r * 0.85 * IN, t * IN), (0, t * IN)], mat, segs=segs)
    ob.rotation_euler = {"-y": (math.pi / 2, 0, 0), "y": (-math.pi / 2, 0, 0), "z": (0, 0, 0), "-z": (math.pi, 0, 0)}[facing]
    ob.location = tuple(v * IN for v in c)
    return ob


def screw(k, name, x, z, y0, mat):
    k.add(disc(f"Hardware_{name}", (x, y0, z), 0.135, 0.07, mat))
    k.add(bx(f"Hardware_{name}_Slot", (x, y0 - 0.075, z), (0.2, 0.02, 0.03), k.dark, bevel=0.1))


def plate(k, gangs=1, opening="duplex", mat=None):
    p = DV["plate"]
    w = p["w"] + (gangs - 1) * 1.81
    k.add(ebox("Trim_Wallplate", (0, -p["t"] / 2, 0), (w, p["t"], p["h"]), mat or k.face))
    return -p["t"]


# ------------------------------------------------------------------ receptacle faces
def duplex_face(k, z, y0, mat, slots="5_15", tag="T", round_face=False):
    d = DV["duplex"]
    yf = y0 - d["proud"]
    if round_face:
        k.add(disc(f"Body_Receptacle_{tag}", (0, y0, z), d["face_w"] / 2 + 0.05, d["proud"], mat))
    else:
        k.add(bx(f"Body_Receptacle_{tag}", (0, y0 - d["proud"] / 2, z), (d["face_w"], d["proud"], d["face_h"]), mat, bevel=0.45))
    zs = z + (0.1 if slots != "2slot" else 0)
    hot_h, neu_h = d["hot_h"], d["neutral_h"] if slots != "2slot" else d["hot_h"]
    k.add(bx(f"Accent_Slot_Hot_{tag}", (-d["slot_gap"] / 2, yf + 0.01, zs), (d["slot_t"], 0.05, hot_h), k.dark, bevel=0.1))
    k.add(bx(f"Accent_Slot_Neutral_{tag}", (d["slot_gap"] / 2, yf + 0.01, zs), (d["slot_t"], 0.05, neu_h), k.dark, bevel=0.1))
    if slots == "5_20":
        k.add(bx(f"Accent_Slot_Neutral20_{tag}", (d["slot_gap"] / 2 - 0.06, yf + 0.01, zs), (0.14, 0.05, d["slot_t"]), k.dark, bevel=0.1))
    if slots != "2slot":
        k.add(disc(f"Accent_Ground_{tag}", (0, yf + 0.03, zs - d["ground_drop"]), d["ground_dia"] / 2, 0.04, k.dark, segs=32))
    k.port(f"Receptacle_{tag}", (0, yf, zs), f"nema_{slots}r" if slots != "2slot" else "nema_1_15r_np")


def build_receptacle(aid, k):
    p = DV["plate"]
    d = DV["duplex"]
    era = aid.endswith(("_e1920", "_e1950"))
    if era:
        mat = k.bakelite
        y0 = plate(k, mat=k.bakelite if aid.endswith("e1920") else k.ivory)
    else:
        mat = k.face
        y0 = plate(k)
    info = {}
    if aid in ("elec_receptacle_duplex_15", "elec_receptacle_duplex_20") or era:
        slots = "5_20" if aid.endswith("_20") else ("2slot" if era else "5_15")
        for tag, z in (("Top", d["pitch"] / 2), ("Bot", -d["pitch"] / 2)):
            duplex_face(k, z, y0, mat, slots, tag, round_face=aid.endswith("e1920"))
        k.add(bx("Hardware_Strap", (0, y0 + 0.05, 0), (1.31, 0.05, 4.0), k.steel, bevel=0.1))
        screw(k, "Screw_Center", 0, 0, y0 - 0.02, k.brass if era else k.face)
        info = {"amps": 20 if slots == "5_20" else 15, "config": f"NEMA {slots.replace('_', '-')}R" if slots != "2slot" else "2-slot non-grounded"}
    elif aid in ("elec_receptacle_gfci", "elec_receptacle_usb"):
        dc = DV["decora"]
        k.add(bx("Body_Receptacle_Decora", (0, y0 - dc["proud"] / 2, 0), (dc["w"], dc["proud"], dc["h"]), mat, bevel=0.25))
        yf = y0 - dc["proud"]
        if aid == "elec_receptacle_gfci":
            for tag, z in (("Top", 0.85), ("Bot", -0.85)):
                k.add(bx(f"Accent_Slot_Hot_{tag}", (-0.25, yf + 0.01, z + 0.08), (0.07, 0.05, 0.25), k.dark, bevel=0.1))
                k.add(bx(f"Accent_Slot_Neutral_{tag}", (0.25, yf + 0.01, z + 0.08), (0.07, 0.05, 0.31), k.dark, bevel=0.1))
                k.add(disc(f"Accent_Ground_{tag}", (0, yf + 0.03, z - 0.25), 0.095, 0.04, k.dark, segs=32))
                k.port(f"Receptacle_{tag}", (0, yf, z), "nema_5_15r")
            k.add(bx("Hardware_Button_Test", (0, yf - 0.03, 0.18), (0.55, 0.08, 0.22), k.black, bevel=0.3))
            k.add(bx("Hardware_Button_Reset", (0, yf - 0.03, -0.18), (0.55, 0.08, 0.22), k.red, bevel=0.3))
            info = {"amps": 15, "config": "NEMA 5-15R GFCI (UL 943)", "protect": "gfci"}
        else:
            z = 0.62
            k.add(bx("Accent_Slot_Hot_Top", (-0.25, yf + 0.01, z + 0.08), (0.07, 0.05, 0.25), k.dark, bevel=0.1))
            k.add(bx("Accent_Slot_Neutral_Top", (0.25, yf + 0.01, z + 0.08), (0.07, 0.05, 0.31), k.dark, bevel=0.1))
            k.add(disc("Accent_Ground_Top", (0, yf + 0.03, z - 0.25), 0.095, 0.04, k.dark, segs=32))
            k.port("Receptacle_Top", (0, yf, z), "nema_5_15r")
            for nm, (w, h), x in (("A", DV["usb_port"]["a"], -0.3), ("C", DV["usb_port"]["c"], 0.32)):
                k.add(bx(f"Accent_Slot_USB_{nm}", (x, yf + 0.01, -0.55), (w, 0.06, h), k.dark, bevel=0.15 if nm == "A" else 0.45))
                k.add(bx(f"Hardware_USB_{nm}_Tongue", (x, yf + 0.0, -0.55), (w * 0.7, 0.03, h * 0.3), k.white, bevel=0.1))
                k.port(f"USB_{nm}", (x, yf, -0.55), f"usb_{nm.lower()}")
            info = {"amps": 15, "config": "NEMA 5-15R + USB-A + USB-C (UL 498 / 1310)", "usb_w": 30}
        screw(k, "Screw_Top", 0, 1.88, y0 - 0.02, k.face)
        screw(k, "Screw_Bot", 0, -1.88, y0 - 0.02, k.face)
    elif aid in ("elec_receptacle_240_dryer", "elec_receptacle_240_range"):
        r = DV["round_240"]
        k.add(disc("Body_Receptacle_Round", (0, y0, 0), r["dia"] / 2, r["proud"], k.black))
        yf = y0 - r["proud"]
        kind = "14_30" if aid.endswith("dryer") else "14_50"
        hx = 0.5 if kind == "14_30" else 0.55
        for nm, x, z, w, h in (("X", -hx, 0.15, 0.07, 0.3), ("Y", hx, 0.15, 0.07, 0.3),
                               ("Neutral", 0, 0.58, 0.31 if kind == "14_30" else 0.5, 0.07)):
            k.add(bx(f"Accent_Slot_{nm}", (x, yf + 0.01, z), (w, 0.05, h), k.dark, bevel=0.1))
        if kind == "14_30":
            k.add(bx("Accent_Slot_Neutral_L", (0.14, yf + 0.01, 0.48), (0.07, 0.05, 0.2), k.dark, bevel=0.1))
        k.add(disc("Accent_Ground", (0, yf + 0.03, -0.55), 0.13, 0.04, k.dark, segs=32))
        screw(k, "Screw_Top", 0, 1.88, y0 - 0.02, k.face)
        screw(k, "Screw_Bot", 0, -1.88, y0 - 0.02, k.face)
        k.port("Receptacle", (0, yf, 0), f"nema_{kind}r")
        info = {"amps": 30 if kind == "14_30" else 50, "volts": "120/240", "config": f"NEMA {kind.replace('_', '-')}R"}
    return info


def build_cover(aid, k):
    era = aid.endswith("e1950")
    if era:                                                       # two spring flip lids over a duplex (die-cast)
        y0 = plate(k, mat=k.steel)
        for tag, z in (("Top", 0.75), ("Bot", -0.75)):
            k.add(bx(f"Body_Lid_{tag}", (0, y0 - 0.2, z), (2.2, 0.18, 1.35), k.steel, bevel=0.25))
            k.add(sweep(f"Hardware_Hinge_{tag}", [(-1.0 * IN, (y0 - 0.12) * IN, (z + 0.7) * IN), (1.0 * IN, (y0 - 0.12) * IN, (z + 0.7) * IN)],
                        0.06 * IN, k.steel, segs=16))
            k.add(bx(f"Hardware_Spring_{tag}", (0.85, y0 - 0.32, z + 0.6), (0.18, 0.12, 0.08), k.steel, bevel=0.2))
        screw(k, "Screw_Top", 0, 1.95, y0 - 0.02, k.steel)
        screw(k, "Screw_Bot", 0, -1.95, y0 - 0.02, k.steel)
        k.add(bx("Hardware_Gasket", (0, y0 + 0.02, 0), (2.7, 0.04, 4.4), k.black, bevel=0.1))
        return {"type": "flip-lid weatherproof plate (wet only while closed)"}
    w = DV["plate_weatherproof"]
    k.add(ebox("Trim_Wallplate", (0, -0.15, 0), (w["w"], 0.3, w["h"]), k.grey))
    k.add(bx("Body_Bubble_Lid", (0, -0.3 - (w["t"] - 0.3) / 2, -0.1), (w["w"] - 0.3, w["t"] - 0.3, w["h"] - 0.5), k.glass, bevel=0.45))
    k.add(sweep("Hardware_Hinge", [(-1.5 * IN, -0.35 * IN, 2.55 * IN), (1.5 * IN, -0.35 * IN, 2.55 * IN)], 0.08 * IN, k.grey, segs=16))
    k.add(bx("Hardware_Cord_Notch", (0, -1.4, -2.6), (1.1, 0.5, 0.25), k.dark, bevel=0.3))
    k.add(bx("Hardware_Latch", (0, -w["t"], -2.3), (0.6, 0.2, 0.35), k.grey, bevel=0.3))
    k.add(bx("Hardware_Gasket", (0, 0.02, 0), (w["w"] - 0.2, 0.04, w["h"] - 0.2), k.black, bevel=0.1))
    return {"type": "extra-duty in-use cover (NEC 406.9(B)(1))", "depth_in": w["t"]}


def build_charger(aid, k):
    k.add(bx("Body_Charger", (0, 0, 0.85), (1.7, 1.1, 1.7), k.white, bevel=0.35))
    for nm, x, w in (("Hot", -0.25, 0.25), ("Neutral", 0.25, 0.31)):
        k.add(bx(f"Plug_Blade_{nm}", (x, 0.55 + 0.31, 1.15), (0.06, 0.62, w), k.steel, bevel=0.08))
    k.add(bx("Accent_Slot_USB_C", (0, -0.56, 0.85), (0.36, 0.06, 0.13), k.dark, bevel=0.45))
    k.add(disc("Accent_LED", (0.55, -0.55, 1.4), 0.05, 0.03, k.dark, segs=32))
    k.port("Plug", (0, 1.17, 1.15), "nema_1_15p")
    k.port("USB_C", (0, -0.56, 0.85), "usb_c")
    return {"output_w": 30, "plug": "NEMA 1-15P (folding blades)", "port": "USB-C PD"}


# ------------------------------------------------------------------ switches
def build_switch(aid, k):
    era = aid.endswith(("_e1920", "_e1950"))
    if aid == "elec_switch_pushbutton_e1920":
        y0 = plate(k, mat=k.brass)
        for tag, z, mat in (("On", 0.42, k.pearl), ("Off", -0.42, k.black)):
            k.add(disc(f"Switch_Button_{tag}_Collar", (0, y0, z), 0.32, 0.06, k.brass))
            k.add(lathe(f"Switch_Button_{tag}", [(0, 0), (0.22 * IN, 0), (0.22 * IN, 0.12 * IN), (0.18 * IN, 0.2 * IN), (0, 0.22 * IN)], mat,
                        segs=32, location=(0, (y0 - 0.06) * IN, z * IN)))
            k.parts[-1].rotation_euler = (math.pi / 2, 0, 0)
        screw(k, "Screw_Top", 0, 1.88, y0 - 0.02, k.brass)
        screw(k, "Screw_Bot", 0, -1.88, y0 - 0.02, k.brass)
        k.port("Line", (0, 0.5, 0), "wire_14awg")
        return {"type": "push-button single pole (pearl ON, black OFF)", "era": 1920}
    mat = k.bakelite if era else k.face
    y0 = plate(k, mat=k.bakelite if era else None)
    t = DV["toggle"]
    if aid == "elec_switch_dimmer":
        dc = DV["decora"]
        k.add(bx("Body_Switch_Frame", (0, y0 - 0.06, 0), (dc["w"], 0.12, dc["h"]), mat, bevel=0.25))
        k.add(bx("Switch_Paddle", (-0.12, y0 - 0.2, 0), (0.95, 0.16, 2.4), mat, bevel=0.3))
        k.add(bx("Switch_Slider_Track", (0.5, y0 - 0.13, 0), (0.08, 0.04, 1.9), k.dark, bevel=0.2))
        k.add(bx("Switch_Slider", (0.5, y0 - 0.2, 0.35), (0.16, 0.12, 0.3), mat, bevel=0.3))
        info = {"type": "slide dimmer, LED/incandescent 150/600 W"}
    else:
        k.add(bx("Body_Switch_Collar", (0, y0 - 0.06, 0), (t["collar_w"], 0.12, t["collar_h"]), mat, bevel=0.35))
        lev = lathe("Switch_Toggle", [(0, 0), (0.12 * IN, 0), (0.1 * IN, 0.6 * t["l"] * IN), (0.15 * IN, t["l"] * IN), (0, t["l"] * IN)], mat, segs=32)
        lev.rotation_euler = (math.radians(70), 0, 0)
        lev.location = (0, (y0 - 0.1) * IN, 0)
        k.add(lev)
        info = {"type": {"elec_switch_single_pole": "single pole (marked ON/OFF)", "elec_switch_3way": "3-way (no ON/OFF marks)",
                         "elec_switch_4way": "4-way (no ON/OFF marks)", "elec_switch_toggle_e1950": "bakelite toggle, single pole"}[aid]}
    screw(k, "Screw_Top", 0, 1.88 if aid != "elec_switch_dimmer" else 1.88, y0 - 0.02, k.brass if era else k.face)
    screw(k, "Screw_Bot", 0, -1.88, y0 - 0.02, k.brass if era else k.face)
    terminals = {"elec_switch_3way": 3, "elec_switch_4way": 4}.get(aid, 2)
    for i in range(terminals):
        k.port(f"Terminal_{i}", (0.7 if i % 2 else -0.7, 0.6, 0.8 - i * 0.5), "wire_14awg")
    return info


# ------------------------------------------------------------------ protection
def build_breaker(aid, k):
    b = DV["breaker"]
    poles = 2 if aid == "elec_breaker_2p_30" else 1
    w = b["w"] * poles
    k.add(ebox("Body_Breaker", (0, b["d"] / 2, b["h"] / 2), (w, b["d"], b["h"]), k.black))
    k.add(ebox("Body_Breaker_Face", (0, -0.15, b["h"] / 2), (w * 0.9, 0.3, 1.6), k.black))
    hw, hh, hd = b["handle"]
    for p in range(poles):
        x = (p - (poles - 1) / 2) * b["w"]
        k.add(bx(f"Switch_Handle_{p}", (x, -0.3 - hd / 2, b["h"] / 2 + 0.12), (hw, hd, hh), k.black, bevel=0.3))
    if poles == 2:
        k.add(bx("Hardware_Handle_Tie", (0, -0.55, b["h"] / 2 + 0.12), (b["w"] + 0.2, 0.08, 0.12), k.steel, bevel=0.2))
    amps = {"elec_breaker_1p_15": 15, "elec_breaker_1p_20": 20, "elec_breaker_2p_30": 30}.get(aid, 15)
    k.add(bx("Accent_Rating", (0, -0.31, b["h"] / 2 - 0.6), (w * 0.6, 0.02, 0.25), k.white if amps != 20 else k.red, bevel=0.2))
    k.add(bx("Hardware_Clip", (0, b["d"] + 0.1, 0.6), (w * 0.6, 0.25, 0.8), k.steel, bevel=0.2))
    info = {"amps": amps, "poles": poles}
    if aid in ("elec_breaker_afci", "elec_breaker_gfci", "elec_breaker_dual_function"):
        k.add(bx("Hardware_Button_Test", (0, -0.31, b["h"] / 2 - 0.45), (0.3, 0.06, 0.2), k.white, bevel=0.3))
        pig = [(0, b["d"] * 0.6, b["h"]), (0.1, b["d"] * 0.6, b["h"] + 1.2), (0.6, b["d"] * 0.6, b["h"] + 2.0), (1.4, b["d"] * 0.6, b["h"] + 2.2)]
        k.add(sweep("Wire_Pigtail_Neutral", [tuple(v * IN for v in p) for p in K.catenary(pig[0], pig[-1], -0.6, 16)], 0.08 * IN, k.white, segs=16))
        info["protect"] = {"elec_breaker_afci": "afci (UL 1699)", "elec_breaker_gfci": "gfci (UL 943)", "elec_breaker_dual_function": "afci+gfci"}[aid]
    k.port("Bus", (0, b["d"], b["h"] * 0.25), "panel_stab")
    k.port("Load", (0, b["d"] * 0.5, b["h"]), "wire_14awg" if amps == 15 else ("wire_12awg" if amps == 20 else "wire_10awg"))
    return info


def build_panel(aid, k):
    pn = DV["panel"]["200a" if aid.endswith("200a") else "100a"]
    W, H, D = pn["w"], pn["h"], pn["d"]
    k.add(ebox("Body_Tub", (0, D / 2, H / 2), (W, D, H), k.grey))
    k.add(ebox("Trim_DeadFront", (0, -0.25, H / 2), (W + 1.0, 0.5, H + 1.0), k.grey))   # formed 1/2 in return flange
    rows = pn["spaces"] // 2
    pitch = (H - 9) / rows
    for side in (-1, 1):
        for r in range(rows):
            z = 3 + r * pitch + pitch / 2
            k.add(ebox(f"Switch_Breaker_{'L' if side < 0 else 'R'}{r:02d}", (side * 1.6, -0.65, z), (2.4, 0.3, pitch * 0.85), k.black))
            k.add(ebox(f"Switch_Handle_{'L' if side < 0 else 'R'}{r:02d}", (side * 1.6, -0.9, z), (0.5, 0.25, pitch * 0.4), k.black))
    k.add(bx("Switch_Main", (0, -0.7, H - 3.2), (3.6, 0.4, 2.6), k.black, bevel=0.2))
    k.add(bx("Accent_Main_Label", (0, -0.91, H - 2.2), (1.6, 0.02, 0.35), k.red, bevel=0.2))
    door = ebox("Body_Door", (0, 0, 0), (W - 1.0, 0.5, H - 4.0), k.grey)            # door pan with 1/2 in hemmed return
    door.location = ((-W / 2 + 0.5 - (W - 1.0) / 2 * math.cos(math.radians(110))) * IN, (-0.75 - (W - 1.0) / 2 * math.sin(math.radians(110))) * IN, (H / 2 - 0.5) * IN)
    door.rotation_euler = (0, 0, math.radians(-110 + 180))
    k.add(door)
    k.add(bx("Hardware_Latch", (W / 2 - 0.2, -0.7, H / 2), (0.3, 0.4, 1.2), k.steel, bevel=0.3))
    for i, x in enumerate((-4, -1.5, 1.5, 4)):
        k.add(disc(f"Hardware_Knockout_{i}", (x, D / 2, H + 0.01), 0.55 if i % 2 else 0.7, 0.04, k.steel, facing="z"))
    k.port("Service", (0, D / 2, H), "service_entrance", "200A" if aid.endswith("200a") else "100A")
    for r in range(rows):
        k.port(f"Space_{r:02d}", (0, D * 0.5, 3 + r * pitch), "panel_stab")
    return {"amps": 200 if aid.endswith("200a") else 100, "spaces": pn["spaces"], "tub_in": [W, D, H]}


def build_fuse_box(aid, k):
    f = DV["fuse_box"]
    W, H, D = f["w"], f["h"], f["d"]
    k.add(ebox("Body_Box", (0, D / 2, H / 2), (W, D, H), k.grey))
    k.add(ebox("Trim_Insulator_Block", (0, -0.25, H * 0.42), (W - 1.5, 0.5, H * 0.55), k.bakelite))
    for i in range(f["plug_fuses"]):
        x, z = (-1.5 if i % 2 == 0 else 1.5), H * 0.3 + (i // 2) * 2.6
        k.add(disc(f"Hardware_Fuse_Socket_{i}", (x, -0.5, z), f["fuse_dia"] / 2 + 0.15, 0.1, k.brass))
        k.add(lathe(f"Hardware_Plug_Fuse_{i}", [(0, 0), (f["fuse_dia"] / 2 * IN, 0), (f["fuse_dia"] / 2 * IN, 0.55 * IN), (0.35 * IN, 0.7 * IN), (0, 0.72 * IN)],
                    k.ivory, segs=40, location=(x * IN, -0.6 * IN, z * IN)))
        k.parts[-1].rotation_euler = (math.pi / 2, 0, 0)
        k.add(disc(f"Accent_Fuse_Window_{i}", (x, -1.3, z), 0.3, 0.04, k.glass, segs=32))
        k.port(f"Circuit_{i}", (x, 0, z), "wire_14awg", "15A plug fuse")
    k.add(bx("Switch_Main_Pullout", (0, -0.7, H - 2.4), (4.2, 0.9, 1.8), k.black, bevel=0.2))
    k.add(sweep("Hardware_Pullout_Handle", [(-1.2 * IN, -1.15 * IN, (H - 2.4) * IN), (-1.2 * IN, -1.6 * IN, (H - 2.4) * IN),
                                             (1.2 * IN, -1.6 * IN, (H - 2.4) * IN), (1.2 * IN, -1.15 * IN, (H - 2.4) * IN)], 0.1 * IN, k.steel, segs=16))
    k.add(bx("Accent_Main_Label", (0, -1.16, H - 1.7), (1.4, 0.02, 0.3), k.white, bevel=0.2))
    cover = ebox("Body_Cover_Open", (0, 0, 0), (W, 0.1, H), k.grey)
    cover.location = ((-W / 2 - (W / 2) * math.cos(math.radians(100))) * IN, (-(W / 2) * math.sin(math.radians(100))) * IN, (H / 2) * IN)
    cover.rotation_euler = (0, 0, math.radians(80))
    k.add(cover)
    k.add(disc("Hardware_Knockout_Top", (0, D / 2, H + 0.01), 0.55, 0.04, k.steel, facing="z"))
    k.port("Service", (0, D / 2, H), "service_entrance", "60A")
    return {"amps": 60, "fuses": f["plug_fuses"], "era": 1950, "type": "Edison-base plug fuses + pull-out main"}


# ------------------------------------------------------------------ cord sets
def build_cordset(aid, k):
    mats = {"cord": k.black if "dryer" in aid or "range" in aid else (k.white if "usb" in aid else k.ivory), "metal": k.steel, "plug": k.black}
    if aid.startswith("elec_cable_usb"):
        mats = {"cord": k.white, "metal": k.steel, "plug": k.white}
    kind = {"elec_cord_lamp_spt2": ("nema_1_15p", "spt2_lamp"), "elec_cord_appliance_5_15": ("nema_5_15p", "sjt_appliance"),
            "elec_cord_dryer_14_30": ("nema_14_30p", "srdt_dryer"), "elec_cord_range_14_50": ("nema_14_50p", "srdt_range"),
            "elec_cable_usb_c": ("usb_c", "usb"), "elec_cable_usb_a_c": ("usb_a", "usb")}[aid]
    plug_kind, ck = kind
    d = K.CORDS[ck]["dia_in"]
    z = d / 2
    loops = []                                                     # loose coil on the floor: 3 loops, radius 5 in
    for i in range(3 * 24 + 1):
        a = i / 24 * 2 * math.pi
        r = 5 - i * 0.012
        loops.append((r * math.cos(a), r * math.sin(a), z + (i / (3 * 24)) * d * 2.2))
    k.add(sweep("Cord_Power", [tuple(v * IN for v in p) for p in loops], d / 2 * IN, mats["cord"], segs=16, flat=K.CORDS[ck].get("flat", 1.0)))
    tail = [loops[-1], (8, 3, z), (12, 4, z)]
    k.add(K.cord("Cord_Lead", tail, ck, mats["cord"], sag_in=0.0))
    bl = K.PLUGS[plug_kind]["body_len_in"]
    lift = (K.PLUGS[plug_kind].get("body_dia_in") or K.PLUGS[plug_kind].get("body_t_in", 0.5)) / 2
    k.add(K.plug(plug_kind, (12 + bl, 4, lift), "x", {"body": mats["plug"], "metal": mats["metal"]}))
    k.port("Plug", (12 + bl, 4, lift), plug_kind)
    head = [loops[0], (-7, -3, z), (-11, -4, z)]
    k.add(K.cord("Cord_Lead_B", head, ck, mats["cord"], sag_in=0.0))
    if aid.startswith("elec_cable_usb"):
        k.add(K.plug("usb_c", (-11 - 0.9, -4, 0.125), "-x", {"body": mats["plug"], "metal": mats["metal"]}))
        k.port("Device", (-11.9, -4, 0.125), "usb_c")
    elif "dryer" in aid or "range" in aid:
        for i, nm in enumerate(("X", "Neutral", "Y", "Ground")):     # ring terminals for the appliance terminal block
            y = -4 + (i - 1.5) * 0.4
            k.add(sweep(f"Wire_{nm}", [(-11 * IN, -4 * IN, z * IN), (-12.5 * IN, y * IN, z * IN), (-13.5 * IN, y * IN, z * IN)], 0.07 * IN,
                        {0: k.black, 1: k.white, 2: k.red, 3: k.copper}[i], segs=12))
            k.add(disc(f"Hardware_Ring_Terminal_{nm}", (-13.8, y, z - 0.03), 0.15, 0.04, k.copper, facing="z", segs=32))
        k.add(bx("Hardware_Strain_Relief_Clamp", (-10.6, -4, z), (0.5, 1.0, 0.7), k.steel, bevel=0.25))
        k.port("Appliance", (-13.8, -4, z), "terminal_block_4w")
    else:
        k.add(bx("Hardware_Strain_Relief", (-11.3, -4, z), (0.6, d * 1.6, d * 1.6), mats["plug"], bevel=0.35))
        k.port("Appliance", (-11.6, -4, z), "hardwire_leads")
    return {"plug": plug_kind, "cord": ck, "length_ft": 6 if "lamp" in aid or "usb" in aid else (4 if "dryer" in aid or "range" in aid else 6)}


def builder_for(aid):
    if aid.startswith("elec_receptacle_") and "cover" not in aid:
        return "receptacle", build_receptacle
    if "cover" in aid:
        return "cover", build_cover
    if aid == "elec_charger_usb_brick":
        return "charger", build_charger
    if aid.startswith("elec_switch_"):
        return "switch", build_switch
    if aid.startswith("elec_breaker_"):
        return "breaker", build_breaker
    if aid.startswith("elec_panel_"):
        return "panel", build_panel
    if aid == "elec_fuse_box_e1950":
        return "panel", build_fuse_box
    return "cordset", build_cordset


def build(aid):
    reset_scene()
    era = aid.endswith("_e1920")
    k = Kit("ivory" if aid.endswith("_e1950") else ("bakelite" if era else "white"))
    root = add_empty(aid, (0, 0, 0))
    fam, fn = builder_for(aid)
    info = fn(aid, k) or {}
    k.parts.append(add_mount("Anchor_Mount", (0, 0, 0)))
    for o in k.parts:
        parent_to(o, root)
    bpy.context.view_layer.update()
    from mathutils import Vector
    pts = [o.matrix_world @ Vector(c) for o in k.parts if o.type == "MESH" for c in o.bound_box]
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    finish(root, aid, tuple(hi[i] - lo[i] for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    sheet = {"factory": FACTORY, "family": fam, "ports": k.ports, "front": "-Y",
             "origin": "wall plane, plate centre" if fam in ("receptacle", "cover", "switch") else "bottom centre",
             "standards": ["mep_standards.devices / plugs / cords", "NEMA WD 6", "UL 498 / 943 / 1699", "era_standards.device_swaps"]}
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
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} electrical products.")


if __name__ == "__main__":
    main()
