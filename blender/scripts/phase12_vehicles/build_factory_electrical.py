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
  "elec_smoke_co" "elec_night_light" "elec_garage_opener" "elec_tv_65"
  "garage_opener_rail_motor" "garage_opener_remote" "garage_keypad_exterior" "ev_charger_l2_pedestal"
  "elec_sensor_occupancy_ceiling" "elec_switch_fan_light_control" "elec_sensor_clap" "elec_timer_switch_bath_fan"
House controls (demo: devices house.py designs per room): ceiling PIR occupancy sensor (storage, pantry, closets), fan +
light control (bedrooms with a fan), plug-in clap switch (a kid's lamp), bath fan countdown timer. Sizes: mep_standards
.devices occupancy_ceiling / fan_light_control / clap_sensor / timer_switch.
Garage + EV (wave 2 demo): opener rail/motor (same build as elec_garage_opener), visor remote, exterior keypad (UL 325 5 ft),
Level 2 pedestal charger (NEC 625, J1772). Sizes: mep_standards.devices garage_remote / garage_keypad / ev_charger_l2_pedestal.
Home devices (wave 1 demo): smoke + CO alarm (ceiling, hangs from z = h), plug-in night light, ceiling garage door opener
(rail + photo eyes), 65 in TV (stand + VESA). Sizes: mep_standards.devices smoke_co / night_light / garage_opener / tv_65.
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
import inch_kit as IK  # noqa: E402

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
    "elec_smoke_co", "elec_night_light", "elec_garage_opener", "elec_tv_65",
    "elec_sensor_occupancy_ceiling", "elec_switch_fan_light_control", "elec_sensor_clap", "elec_timer_switch_bath_fan",
    "garage_opener_rail_motor", "garage_opener_remote", "garage_keypad_exterior", "ev_charger_l2_pedestal",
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
    if aid == "elec_switch_fan_light_control":
        fc = DV["fan_light_control"]
        k.add(bx("Body_Switch_Frame", (0, y0 - 0.06, 0), (fc["w"], 0.12, fc["h"]), mat, bevel=0.25))
        k.add(bx("Switch_Rocker_Light", (0, y0 - 0.2, 0.6), (1.05, 0.18, fc["rocker_h"]), mat, bevel=0.3))
        k.add(bx("Switch_Rocker_Split", (0, y0 - 0.21, 0.6), (1.06, 0.02, 0.04), k.dark, bevel=0.1))
        k.add(bx("Switch_Fan_Track", (0, y0 - 0.13, -0.65), (0.95, 0.04, 0.09), k.dark, bevel=0.2))
        k.add(bx("Switch_Fan_Slider", (-0.2, y0 - 0.2, -0.65), (0.22, 0.14, 0.34), mat, bevel=0.3))
        for i, x in enumerate((-0.42, 0.0, 0.42)):                       # speed ticks L / M / H
            k.add(bx(f"Accent_Speed_Tick_{i}", (x, y0 - 0.125, -0.95), (0.04, 0.02, 0.12), k.dark, bevel=0.1))
        screw(k, "Screw_Top", 0, 1.88, y0 - 0.02, k.face)
        screw(k, "Screw_Bot", 0, -1.88, y0 - 0.02, k.face)
        for i, nm in enumerate(("Line", "Light", "Fan", "Neutral")):
            k.port(f"Terminal_{nm}", (0.7 if i % 2 else -0.7, 0.6, 0.8 - i * 0.5), "wire_14awg")
        return {"type": "fan + light control: light rocker, 3-speed fan slider (UL 1917)", "standards_extra": fc["source"]}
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


# ------------------------------------------------------------------ home devices (wave 1 demo)
def _m(name, rgb, r=0.4, metal=0.0, **kw):
    return make_mat(name, (*rgb, 1), roughness=r, metallic=metal, **kw)


def build_smoke_co(aid, k):
    """Hardwired smoke + CO combination alarm (UL 217 / UL 2034, NFPA 72 29.8.3): ceiling twist-lock mounting plate on
    a 4 in box, domed body with a sounder grille, 24 smoke-chamber vent slots, test / silence button, power + alarm
    LEDs, side battery drawer (backup), 3-wire harness port (hot, neutral, red interconnect). Hangs from z = h (ceiling)."""
    s = DV["smoke_co"]
    R, H = s["dia_in"] / 2, s["h_in"]
    pr, pt = s["plate_dia_in"] / 2, s["plate_t_in"]
    k.add(IK.lz("Mounting_Plate", [(0, 0), (pr, 0), (pr, pt), (0, pt)], k.white, (0, 0, H - pt), segs=48))
    for i, a in enumerate((0, math.pi)):                      # box screws through the keyhole slots
        k.add(disc(f"Mount_Screw_{i}", (1.75 * math.cos(a), 1.75 * math.sin(a), H - pt - 0.02), 0.14, 0.06, k.steel, facing="-z", segs=24))
    hb = H - pt                                                 # body: flat top against the plate, domed face down
    k.add(IK.lz("Body_Alarm", [(0, 0.0), (R * 0.55, 0.05), (R * 0.85, 0.22), (R * 0.97, 0.5), (R, 0.9), (R, hb), (0, hb)], k.white, segs=64))
    k.add(IK.lz("Sounder_Grille", [(0, -0.04), (0.95, -0.04), (0.95, 0.06), (0, 0.06)], k.dark, (0, 0, 0.02), segs=40))
    k.add(IK.lz("Test_Button", [(0, -0.12), (s["test_button_dia_in"] / 2, -0.1), (s["test_button_dia_in"] / 2, 0.06), (0, 0.06)], k.white,
                (1.75, 0, 0.18), segs=40))
    k.add(disc("LED_Power_Green", (-1.5, 0.55, 0.14), 0.08, 0.05, _m("Elec_LED_Green", (0.1, 0.9, 0.2), 0.2, emission=(0.1, 0.9, 0.2, 1), emission_strength=1.5), facing="-z", segs=24))
    k.add(disc("LED_Alarm_Red", (-1.5, -0.55, 0.14), 0.08, 0.05, k.red, facing="-z", segs=24))
    vents = []
    for i in range(s["vents"]):                                 # smoke-chamber slots round the skirt
        a = 2 * math.pi * i / s["vents"]
        v = IK.fx(f"V{i}", (0.12, 0.55, 0.5), (0, 0, 0), k.dark)          # flat slot plate: 24 of them stay in budget
        v.rotation_euler = (0, 0, a)
        v.location = ((R - 0.02) * math.cos(a) * IN, (R - 0.02) * math.sin(a) * IN, 0.75 * IN)
        vents.append(v)
    k.add(IK.merge("Vent_Slots_Smoke_Chamber", vents))
    k.add(IK.bx("Vent_CO_Sensor", (1.2, 0.5, 0.05), (0.0, -1.2, 0.08), k.dark, 0.02))
    k.add(IK.bx("Battery_Drawer", (1.6, 0.25, 0.55), (0, R - 0.08, 0.95), k.white, 0.06))
    k.port("Harness", (0, 0, H), "alarm_harness_3w", "120V + interconnect")
    k.port("Ceiling_Box", (0, 0, H), "ceiling_box_4in")
    return {"mount": "ceiling, 4 in octagon box", "power": "120 V hardwired + 9 V / 10-yr backup", "interconnect": True,
            "sensors": ["photoelectric smoke", "electrochemical CO"], "standards_extra": s["source"]}


def build_night_light(aid, k):
    """Plug-in LED night light (UL 1786): polarized 1-15P blades on the back, frosted shade over a warm LED, dusk-to-dawn
    photocell window, on / auto slide switch. Lies on its back blades-out; origin bottom centre, face -Y."""
    s = DV["night_light"]
    W, D, Hh = s["w_in"], s["d_in"], s["h_in"]
    k.add(ebox("Body_Base", (0, D * 0.25, Hh / 2), (W, D * 0.5, Hh), k.white))
    warm = _m("Elec_LED_Warm", (1.0, 0.85, 0.6), 0.3, emission=(1.0, 0.8, 0.5, 1), emission_strength=1.2)
    frost = make_mat("Elec_Shade_Frosted", (0.97, 0.95, 0.9, 1), roughness=0.35, alpha=0.85)
    k.add(IK.rb("Shade_Lens", (W - 0.3, D * 0.55, Hh * 0.62), (0, -D * 0.22, Hh * 0.42), frost, 0.35))
    k.add(disc("LED_Warm", (0, -0.05, Hh * 0.42), 0.18, 0.12, warm, facing="-y", segs=24))
    k.add(disc("Photocell_Window", (0, -D * 0.12, Hh * 0.86), 0.16, 0.06, k.dark, facing="-y", segs=24))
    k.add(IK.bx("Switch_Slide_Auto", (0.35, 0.1, 0.18), (W / 2 - 0.45, -0.02, Hh * 0.88), k.grey, 0.03))
    zb = Hh * 0.62
    for o in K.plug("nema_1_15p", (0, D * 0.5 + 0.0, zb), "y", {"body": k.white, "metal": k.brass}):
        k.add(o)
    k.port("Plug", (0, D * 0.5 + 0.625, zb), "nema_1_15p")
    return {"plug": "NEMA 1-15P (polarized)", "lamp": "0.5 W warm LED", "control": "dusk-to-dawn photocell", "standards_extra": s["source"]}


def build_garage_opener(aid, k):
    """Ceiling-mount belt-drive garage door opener (UL 325 / 16 CFR 1211): power head with motor housing + light lens,
    10 ft T-rail on a header bracket, trolley + release, steel-reinforced belt over the drive sprocket and idler pulley,
    curved + straight door arm to the door bracket, perforated hanging angles to the joists, red emergency release
    T-handle on its cord, corded 5-15P to the ceiling receptacle, two safety-reversing photo eyes (6 in max, shipped on the
    rail end). Frame: rail along +Y from the header (y = 0) to the head; origin bottom centre of the hung unit; top = h."""
    s = DV["garage_opener"]
    hw, hd, hh = s["head_in"]
    L = s["rail_len_in"]
    H = 12.0                                                   # home_standards h: head top at the joists
    blue = _m("Elec_Opener_Grey", (0.55, 0.57, 0.6), 0.45)
    y0, y1 = -L / 2, L / 2 - hd                                # header end, power-head front face
    zr = H - hh / 2 - 0.5                                      # rail sits at the head's drive shaft height
    k.add(ebox("Power_Head_Motor_Housing", (0, y1 + hd / 2, H - hh / 2), (hw, hd, hh), blue))
    k.add(IK.bx("Light_Lens_Cover", (hw - 3.0, 4.0, hh * 0.55), (0, y1 + hd - 1.2, H - hh * 0.55), make_mat("Elec_Opener_Lens", (0.95, 0.95, 0.9, 1), roughness=0.3, alpha=0.75), 0.4))
    k.add(IK.bx("Power_Head_Vent_Grille", (hw * 0.6, 0.2, 2.0), (0, y1 + hd + 0.05, H - 3.0), k.dark, 0.08))
    k.add(IK.bx("Learn_Button_Panel", (2.0, 0.4, 1.0), (hw / 2 - 2.0, y1 + hd + 0.1, H - hh + 1.2), k.dark, 0.1))
    rail = [IK.bx("Rail_Top", (1.0, L - hd, 0.1), (0, (y0 + y1) / 2, zr + 0.5), k.steel, 0.03),
            IK.bx("Rail_Web", (0.1, L - hd, 1.0), (0, (y0 + y1) / 2, zr), k.steel, 0.03)]
    k.add(IK.merge("Rail_T_Section", rail))
    k.add(IK.bx("Header_Bracket", (6.0, 1.0, 4.0), (0, y0 - 0.5, zr + 1.0), k.steel, 0.12))
    k.add(IK.ly("Idler_Pulley", IK.cyl_prof(1.1, 0.6), k.steel, (0, y0 + 1.5, zr - 1.2), segs=32))
    k.add(IK.lz("Drive_Sprocket", IK.cyl_prof(1.2, 0.8), k.black, (0, y1 - 0.5, zr - 1.6), segs=32))
    belt = [(0, y0 + 1.5, zr - 0.2), (0, y1 - 0.5, zr - 0.2), (0, y1 + 0.5, zr - 1.2), (0, y1 - 0.5, zr - 2.4),
            (0, y0 + 1.5, zr - 2.4), (0, y0 + 0.5, zr - 1.2), (0, y0 + 1.5, zr - 0.2)]
    pts = []
    for (a, b) in zip(belt, belt[1:]):                         # dense belt path so it reads as a continuous band
        n = max(2, int(abs(b[1] - a[1]) / 1.0))
        pts += [tuple(a[i] + (b[i] - a[i]) * t / n for i in range(3)) for t in range(n)]
    k.add(sweep("Drive_Belt", [tuple(v * IN for v in p) for p in pts], 0.18 * IN, k.black, segs=12, flat=0.35))
    yt = y0 + 18                                                # trolley parked at the closed position
    k.add(IK.bx("Trolley_Carriage", (2.2, 5.0, 2.0), (0, yt, zr - 1.4), k.steel, 0.2))
    k.add(IK.bx("Trolley_Release_Lever", (0.4, 2.0, 1.2), (0, yt + 1.5, zr - 2.9), k.red, 0.1))
    red = _m("Elec_Release_Red", (0.85, 0.08, 0.06), 0.35)
    k.add(sweep("Release_Cord", [(0, (yt + 2.0) * IN, (zr - 3.4) * IN), (0, (yt + 2.0) * IN, 0.9 * IN)], 0.06 * IN, red, segs=12))
    k.add(IK.lz("Release_Handle_T", IK.cyl_prof(0.45, 0.9), red, (0, yt + 2.0, 0.0), segs=24))
    ax0, az0 = yt, zr - 2.6                                     # curved arm from the trolley to the straight arm
    arm = [(1.0, ax0, az0), (1.0, ax0 - 5, az0 - 1.4), (1.0, y0 + 7.0, 3.5)]
    k.add(sweep("Door_Arm_Curved", [tuple(v * IN for v in p) for p in arm], 0.35 * IN, k.steel, segs=12, flat=0.3))
    k.add(IK.bx("Door_Arm_Straight", (0.2, 1.2, 3.0), (1.0, y0 + 6.5, 2.0), k.steel, 0.05))
    k.add(IK.bx("Door_Bracket", (3.0, 0.4, 2.0), (1.0, y0 + 5.5, 1.0), k.steel, 0.1))
    k.parts.append(add_mount("Mount_Door_Bracket", (1.0 * IN, (y0 + 5.3) * IN, 1.0 * IN)))
    for i, yy in enumerate((y1 + 2.0, y1 + hd - 2.0)):          # perforated hanging angles up to the joists
        for sx in (-1, 1):
            ang = [IK.bx("A", (1.25, 1.25, 0.08), (sx * (hw / 2 + 0.6), yy, H - 0.04), k.steel, 0.02),
                   IK.bx("B", (0.08, 1.25, 4.0), (sx * (hw / 2 + 0.6), yy, H - 2.0), k.steel, 0.02)]
            k.add(IK.merge(f"Hanger_Angle_{i}_{'L' if sx < 0 else 'R'}", ang))
            k.parts.append(add_mount(f"Mount_Hanger_{i}_{'L' if sx < 0 else 'R'}", (sx * (hw / 2 + 0.6) * IN, yy * IN, H * IN)))
    k.add(IK.bx("Hanger_Rail_Strap", (0.08, 1.25, H - zr), (0, (y0 + y1) / 2, (H + zr) / 2), k.steel, 0.02))
    for sx in (-1, 1):                                          # safety-reversing sensors on their mounting brackets
        nm = "L" if sx < 0 else "R"
        k.add(IK.bx(f"Photo_Eye_{nm}_Housing", (1.0, 1.6, 1.4), (sx * 3.0, y0 + 2.0, 0.7), k.black, 0.2))
        k.add(IK.disc(f"Photo_Eye_{nm}_Lens", (sx * 3.0 - sx * 0.5, y0 + 2.0, 0.7), 0.3, 0.1, k.dark, axis="-X" if sx > 0 else "X", segs=24))
        k.add(IK.bx(f"Photo_Eye_{nm}_Bracket", (0.1, 2.0, 1.8), (sx * 3.6, y0 + 2.0, 0.9), k.steel, 0.03))
    cx, cy = -hw / 2 - 0.2, y1 + hd - 2.0                        # cord leaves the head side, runs up to the ceiling box
    bl = K.PLUGS["nema_5_15p"]["body_len_in"]
    k.add(K.strain_relief("Cord_StrainRelief", (cx, cy, H - hh + 1.0), "-x", "sjt_appliance", k.black))
    k.add(K.cord("Cord_Power", [(cx - 0.6, cy, H - hh + 1.0), (cx - 2.5, cy, H - hh + 3.0), (cx - 3.0, cy + 4, H - bl - 0.4)], "sjt_appliance", k.black, sag_in=0.6))
    for o in K.plug("nema_5_15p", (cx - 3.0, cy + 4, H - bl), "z", {"body": k.black, "metal": k.brass}):
        k.add(o)
    k.port("Plug", (cx - 3.0, cy + 4, H), "nema_5_15p")
    k.port("Photo_Eyes", (0, y0 + 2.0, 0.7), "low_voltage_2w", "6 in max above floor at install")
    k.port("Wall_Console", (hw / 2, y1 + hd / 2, H - hh / 2), "low_voltage_2w")
    return {"drive": s["drive"], "rail_len_in": L, "door": "7 ft sectional", "plug": "NEMA 5-15P", "safety": "UL 325 photo eyes + force reverse",
            "standards_extra": s["source"]}


def build_garage_remote(aid, k):
    """Visor garage door remote (UL 325 rolling-code transmitter): rounded body, 3 buttons, transmit LED, coin-cell door
    on the back, spring visor clip. Lies flat on its back; origin bottom centre, buttons up (+Z)."""
    s = DV["garage_remote"]
    w, t, h = s["body_in"]
    grey = _m("Elec_Remote_Grey", (0.2, 0.21, 0.23), 0.45)
    k.add(IK.rb("Body_Remote", (w, h, t), (0, 0, t / 2), grey, 0.35))
    for i in range(s["buttons"]):
        k.add(IK.rb(f"Button_{i}", (w * 0.62, 0.62, 0.14), (0, h / 2 - 0.75 - i * 0.82, t + 0.05), k.grey, 0.4))
    k.add(disc("LED_Transmit", (0, -h / 2 + 0.35, t), 0.07, 0.05, k.red, facing="z", segs=24))
    k.add(IK.rb("Battery_Door", (w * 0.6, 1.1, 0.08), (0, -0.4, 0.02), grey, 0.3))
    cl = s["clip_len_in"]
    k.add(IK.tube("Visor_Clip", [(-0.35, h / 2 - 0.3, -0.02), (-0.35, h / 2 - 0.3 - cl, -0.15), (0.35, h / 2 - 0.3 - cl, -0.15), (0.35, h / 2 - 0.3, -0.02)],
                  0.05, k.steel))
    k.port("Radio", (0, 0, t / 2), "garage_radio", s["radio"])
    return {"family": "garage_remote", "buttons": s["buttons"], "battery": s["battery"], "standards_extra": s["source"]}


def build_garage_keypad(aid, k):
    """Wireless exterior garage keypad (UL 325: 5 ft min above the floor): wall base on the door jamb, 12 backlit keys,
    enter bar, flip-up weather cover (shown open), 9 V battery drawer, 2 screws. Wall plane y = 0, face -Y, origin at the
    base centre (mount it at mount_aff_in)."""
    s = DV["garage_keypad"]
    w, d, h = s["body_in"]
    body = _m("Elec_Keypad_Bronze", (0.25, 0.22, 0.2), 0.45)
    k.add(ebox("Wall_Base", (0, -0.15, 0), (w - 0.2, 0.3, h - 0.2), body))
    k.add(IK.rb("Housing", (w, d - 0.3, h), (0, -0.3 - (d - 0.3) / 2, 0), body, 0.3))
    yf = -d
    keys = [G.rbox(f"K{i}", (0.62 * IN, 0.14 * IN, 0.42 * IN), ((-0.75 + (i % 3) * 0.75) * IN, (yf - 0.05) * IN, (1.3 - (i // 3) * 0.6) * IN), k.grey,
                   bevel=0.4, cuts=3) for i in range(s["keys"])]                # 3 cuts: 12 keys inside the 8k device budget
    k.add(IK.merge("Keypad_Keys", keys))
    k.add(IK.rb("Enter_Bar", (2.1, 0.14, 0.42), (0, yf - 0.05, -1.25), k.grey, 0.4))
    cov = IK.rb("Flip_Cover_Open", (w * 0.95, 0.25, h * 0.62), (0, 0, 0), body, 0.3)
    cov.rotation_euler = (math.radians(-100), 0, 0)
    cov.location = (0, (yf - h * 0.31 * 0.98) * IN, (h / 2 + 0.2) * IN)
    k.add(cov)
    k.add(IK.lx("Cover_Hinge_Pin", IK.cyl_prof(0.1, w * 0.9, 0.02), k.steel, (-w * 0.45, yf - 0.1, h / 2), segs=16))
    k.add(disc("LED_Backlight", (w / 2 - 0.4, yf, 1.9), 0.07, 0.05, _m("Elec_LED_Green", (0.1, 0.9, 0.2), 0.2, emission=(0.1, 0.9, 0.2, 1), emission_strength=1.5), facing="-y", segs=24))
    k.add(IK.rb("Battery_Drawer", (w * 0.7, 0.3, 0.9), (0, -0.6, -h / 2 + 0.3), body, 0.3))
    for i, z in enumerate((h / 2 - 0.5, -h / 2 + 0.5)):
        screw(k, f"Base_Screw_{i}", 0, z, -0.3, k.steel)
    k.port("Radio", (0, -d / 2, 0), "garage_radio", "rolling code")
    return {"family": "garage_keypad", "keys": s["keys"], "mount_aff_in": s["mount_aff_in"], "standards_extra": s["source"]}


def build_ev_pedestal(aid, k):
    """Level 2 EV charger on a pedestal (NEC 625, SAE J1772): concrete pad + anchor nuts, post with the charger head,
    status light bar + display, J1772 connector in its holster at 44 in (ADA reach), 18 ft cable on the hook, conduit
    stub from the pad. Origin on the ground at the post centre; screen faces -Y."""
    s = DV["ev_charger_l2_pedestal"]
    pw, pd, ph = s["post_in"]
    aw, ad, at = s["pad_in"]
    con = _m("Elec_Concrete", (0.68, 0.67, 0.64), 0.9)
    body = _m("Elec_EVSE_White", (0.92, 0.92, 0.9), 0.35)
    trim = _m("Elec_EVSE_Charcoal", (0.15, 0.16, 0.17), 0.45)
    k.add(IK.bx("Concrete_Pad", (aw, ad, at), (0, 0, at / 2), con, 0.4))
    for i, (x, y) in enumerate(((-pw / 2 - 1.5, -pd / 2 - 1.5), (pw / 2 + 1.5, -pd / 2 - 1.5), (-pw / 2 - 1.5, pd / 2 + 1.5), (pw / 2 + 1.5, pd / 2 + 1.5))):
        k.add(IK.lz(f"Pad_Anchor_Nut_{i}", [(0, 0), (0.45, 0), (0.45, 0.45), (0, 0.55)], k.steel, (x, y, at), segs=24))
    k.add(IK.bx("Post_Base_Plate", (pw + 4, pd + 4, 0.5), (0, 0, at + 0.25), trim, 0.12))
    k.add(IK.rb("Post", (pw, pd, ph), (0, 0, at + 0.5 + ph / 2), body, 0.3))
    zt = at + 0.5 + ph
    k.add(IK.rb("Charger_Head", (pw + 1.5, pd + 1.0, 16.0), (0, -0.3, zt - 8.0), body, 0.3))
    k.add(IK.rb("Display_Bezel", (pw - 2.5, 0.3, 4.0), (0, -pd / 2 - 0.85, zt - 5.5), trim, 0.25))
    k.add(IK.rb("Display_Screen", (pw - 3.5, 0.1, 3.0), (0, -pd / 2 - 1.02, zt - 5.5), _m("Elec_EVSE_LCD", (0.2, 0.45, 0.6), 0.2, emission=(0.2, 0.45, 0.6, 1), emission_strength=0.8), 0.2))
    k.add(IK.rb("Status_Light_Bar", (pw - 2.0, 0.25, 0.6), (0, -pd / 2 - 0.85, zt - 10.5), _m("Elec_EVSE_Ring", (0.1, 0.6, 0.95), 0.2, emission=(0.1, 0.6, 0.95, 1), emission_strength=2.0), 0.3))
    zh = s["holster_h_in"]
    k.add(IK.rb("Holster", (3.2, 3.0, 4.5), (pw / 2 + 1.0, -1.0, zh), trim, 0.3))
    k.add(IK.ly("Connector_J1772_Nozzle", [(0, 0), (1.1, 0), (1.1, 1.8), (0.95, 2.2), (0, 2.2)], trim, (pw / 2 + 1.0, -2.0, zh + 0.6), segs=32))
    k.add(IK.rb("Connector_J1772_Handle", (1.6, 2.2, 6.0), (pw / 2 + 1.0, -2.2, zh + 4.4), trim, 0.35))
    k.add(IK.bx("Connector_Latch_Button", (0.7, 0.5, 1.0), (pw / 2 + 1.0, -3.4, zh + 5.6), k.grey, 0.12))
    k.add(IK.rb("Cable_Hook", (2.0, 4.0, 1.2), (-pw / 2 - 1.0, -1.5, zt - 18.0), trim, 0.3))
    r = 0.35
    pts = [(pw / 2 + 1.0, -2.2, zh + 7.4), (pw / 2 + 2.5, -3.5, zh + 10)]
    for i in range(10):                                        # cable loops over the hook: two hanging coils
        a = 2 * math.pi * i / 9
        pts.append((-pw / 2 - 1.0 + 3.0 * math.sin(a) * 0.5, -3.0 - 2.5 * math.sin(a), zt - 18.6 - 12.0 * (1 - math.cos(a)) * 0.5))
    pts.append((-pw / 2 - 0.6, 0.0, zt - 20.0))
    k.add(IK.tube("Charging_Cable", pts, r, k.black, segs=12))
    k.add(IK.tube("Supply_Conduit_Stub", [(0, pd / 2 + 2.0, at + 3.0), (0, pd / 2 + 2.0, 1.0), (0, pd / 2 + 3.0, 0.3)], 0.6, k.grey, segs=12))
    k.port("Supply", (0, pd / 2 + 3.0, 0), "conduit", s["circuit"])
    k.port("Connector", (pw / 2 + 1.0, -2.0, zh + 0.6), "sae_j1772", f'{s["amps"]} A')
    return {"family": "evse", "amps": s["amps"], "circuit": s["circuit"], "connector": s["connector"], "cable_ft": s["cable_ft"],
            "holster_h_in": zh, "standards_extra": s["source"]}


def build_tv(aid, k):
    """65 in 16:9 flat-panel TV (CTA-2037 diagonal): thin bezel + glass screen, chassis with the thicker electronics hump,
    rear vent slots, VESA 400 x 300 M6 inserts (wall mount) and a centre pedestal stand (console), side input bay
    (3 HDMI, USB, Ethernet), IEC C7 AC inlet + corded 1-15P, IR window, power LED and joystick button under the logo
    strip. Origin bottom centre of the stand, front -Y."""
    s = DV["tv_65"]
    W, D, Hp = s["panel_in"]
    b = s["bezel_in"]
    sw, sd, sh = s["stand_in"]
    z0 = sh + 0.6                                               # panel bottom above the console top
    zc = z0 + Hp / 2
    k.add(ebox("Bezel_Frame", (0, -D / 2 + 0.2, zc), (W, 0.4, Hp), k.black))
    k.add(ebox("Screen_Glass", (0, -D / 2 + 0.05, zc), (W - 2 * b, 0.4, Hp - 2 * b - 0.4), make_mat("Elec_TV_Screen", (0.02, 0.025, 0.03, 1), roughness=0.08, metallic=0.2)))
    k.add(ebox("Chassis_Back", (0, -D / 2 + 0.4 + D * 0.175, zc), (W - 1.0, D * 0.35, Hp - 1.0), k.black))
    k.add(ebox("Chassis_Electronics_Hump", (0, D * 0.12, zc - Hp * 0.08), (W * 0.62, D * 0.55, Hp * 0.62), k.black))
    k.add(IK.bx("IR_Window", (1.2, 0.12, 0.25), (0, -D / 2 - 0.02, z0 + 0.22), k.dark, 0.04))
    k.add(disc("LED_Power", (0.9, -D / 2 - 0.02, z0 + 0.22), 0.05, 0.04, k.red, facing="-y", segs=24))
    k.add(IK.bx("Button_Joystick", (0.4, 0.4, 0.2), (0, -D / 2 + 0.6, z0 - 0.08), k.dark, 0.05))
    yb = D * 0.12 + D * 0.275                                   # back face of the hump
    k.add(IK.merge("Rear_Vent_Slots", [IK.bx(f"Rv{i}", (W * 0.5, 0.06, 0.18), (0, yb + 0.02, zc + Hp * 0.18 + i * 0.6), k.dark, 0.02) for i in range(6)]))
    vx, vz = s["vesa_mm"][0] / 25.4 / 2, s["vesa_mm"][1] / 25.4 / 2
    k.add(IK.merge("VESA_Mount_Inserts", [IK.ly(f"Vi{i}", IK.cyl_prof(0.32, 0.25), k.steel, (sx * vx, yb - 0.1, zc - 0.08 * Hp + sz * vz), segs=24)
                                           for i, (sx, sz) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1)))]))
    k.parts.append(add_mount("Mount_VESA", (0, yb * IN, (zc - 0.08 * Hp) * IN)))
    k.add(ebox("Stand_Pedestal_Base", (0, 0.6, 0.3), (sw, sd, 0.6), k.grey))
    k.add(IK.bx("Stand_Neck", (3.0, 1.0, z0 + 2.0 - 0.6), (0, yb - 1.2, 0.6 + (z0 + 2.0 - 0.6) / 2), k.grey, 0.2))
    bay_x = W * 0.31 - 3.0                                      # side input bay on the hump, ports face +X
    names = ("HDMI_1", "HDMI_2", "HDMI_3", "USB", "Ethernet")
    jacks = []
    for i, nm in enumerate(names):
        z = zc - Hp * 0.25 + i * 0.9
        jacks.append(IK.bx(f"J{i}", (0.1, 0.6 if "HDMI" in nm else 0.5, 0.25 if nm != "Ethernet" else 0.45), (bay_x + 0.02, D * 0.12, z), k.dark, 0.03))
        k.port(nm, (bay_x, D * 0.12, z), nm.split("_")[0].lower())
    k.add(IK.merge("Input_Jacks", jacks))
    ix, iz = -W * 0.22, zc - Hp * 0.2
    k.add(IK.bx("AC_Inlet_C7", (0.6, 0.12, 0.3), (ix, yb + 0.02, iz), k.dark, 0.05))
    k.port("Power_Inlet", (ix, yb, iz), "iec_c7")
    for o in K.corded((ix, yb + 0.1, iz), "y", "nema_1_15p", {"cord": k.black, "metal": k.brass, "plug": k.black},
                      run=[(ix, yb + 2.0, iz - 6), (ix + 3, yb + 2.5, 0.12), (ix + 10, yb + 4.0, 0.12)], floor_z=0.0):
        k.add(o)
    k.port("Plug", (ix + 10.9, yb + 4.0, 0.3), "nema_1_15p")
    return {"diag_in": s["diag_in"], "panel_in": [W, D, Hp], "vesa": "400x300 M6", "inputs": list(names), "plug": "NEMA 1-15P",
            "mounts": ["Mount_VESA (wall)", "stand (console)"], "standards_extra": s["source"]}


def build_occupancy_ceiling(aid, k):
    """Ceiling PIR occupancy sensor: mounting plate on a 4 in box, low dome body, faceted (ribbed) Fresnel lens, status
    LED and a time-delay dial under a cover. Hangs from z = h (ceiling)."""
    s = DV["occupancy_ceiling"]
    R, H = s["dia_in"] / 2, s["h_in"]
    k.add(IK.lz("Mounting_Plate", [(0, 0), (R * 0.92, 0), (R * 0.92, 0.15), (0, 0.15)], k.white, (0, 0, H - 0.15), segs=48))
    for i, a in enumerate((0, math.pi)):
        k.add(disc(f"Mount_Screw_{i}", (1.75 * math.cos(a), 1.75 * math.sin(a), H - 0.17), 0.13, 0.05, k.steel, facing="-z", segs=32))
    hb = H - 0.15
    k.add(IK.lz("Body_Sensor", [(R * 0.62, 0.55), (R * 0.85, 0.62), (R, 0.95), (R, hb), (0, hb), (0, 0.55)], k.white, segs=64))
    lr = s["lens_dia_in"] / 2
    prof = [(0, 0.0)]
    for j in range(1, 7):                                       # Fresnel facets: a ribbed dome
        a = math.pi / 2 * j / 7
        r = lr * math.sin(a)
        z = 0.62 - 0.62 * math.cos(a)
        prof += [(r * 0.97, z - 0.03), (r, z)]
    prof += [(lr, 0.62), (lr * 0.9, 0.66)]
    k.add(IK.lz("Lens_Fresnel_Dome", prof, make_mat("Elec_Lens_Milky", (0.93, 0.93, 0.9, 1), roughness=0.25), segs=40))
    k.add(disc("LED_Status", (R * 0.72, 0, 0.6), 0.08, 0.05, k.red, facing="-z", segs=32))
    k.add(IK.bx("Dial_Cover", (1.0, 0.6, 0.06), (-R * 0.7, 0, 0.6), k.white, 0.04))
    k.add(disc("Dial_Time_Delay", (-R * 0.7, 0, 0.56), 0.18, 0.05, k.grey, facing="-z", segs=32))
    k.port("Leads", (0, 0, H), "wire_14awg", "line, load, neutral")
    k.port("Ceiling_Box", (0, 0, H), "ceiling_box_4in")
    return {"mount": "ceiling, 4 in box", "range_ft": s["range_ft"], "fov_deg": s["fov_deg"], "timeout_s": s["timeout_s"], "standards_extra": s["source"]}


def build_clap_sensor(aid, k):
    """Plug-in sound-activated (clap) switch: body with a microphone grille, one face receptacle for the lamp, a
    sensitivity dial and LED; polarized 1-15P blades on the back. Origin bottom centre, face -Y."""
    s = DV["clap_sensor"]
    W, D, Hh = s["w_in"], s["d_in"], s["h_in"]
    k.add(ebox("Body_Base", (0, 0, Hh / 2), (W, D, Hh), k.white))
    holes = [disc(f"m{i}_{j}", (-0.3 + i * 0.2, -D / 2 - 0.01, Hh - 0.55 + j * 0.2), 0.05, 0.03, k.dark, segs=32) for i in range(4) for j in range(2)]
    k.add(IK.merge("Mic_Grille", holes))
    duplex_face(k, Hh * 0.42, -D / 2, k.white, slots="5_15", tag="Lamp")
    k.add(disc("Dial_Sensitivity", (W / 2 - 0.35, -D / 2, Hh - 0.4), 0.22, 0.12, k.grey, segs=32))
    k.add(disc("LED_Listen", (-W / 2 + 0.3, -D / 2, Hh - 0.35), 0.07, 0.05, k.red, segs=32))
    zb = Hh * 0.5
    for o in K.plug("nema_1_15p", (0, D / 2, zb), "y", {"body": k.white, "metal": k.brass}):
        k.add(o)
    k.port("Plug", (0, D / 2 + 0.625, zb), "nema_1_15p")
    return {"plug": "NEMA 1-15P", "outlets": s["outlets"], "control": "two claps toggle the lamp outlet", "standards_extra": s["source"]}


def build_timer_switch(aid, k):
    """Bath exhaust fan countdown timer: decorator frame with four preset buttons (5 / 10 / 20 / 30 min), an off bar
    and a run LED. Wall plane y = 0, face -Y, origin at the plate centre."""
    s = DV["timer_switch"]
    y0 = plate(k)
    k.add(bx("Body_Switch_Frame", (0, y0 - 0.06, 0), (s["w"], 0.12, s["h"]), k.face, bevel=0.25))
    n = len(s["buttons"])
    for i, mins in enumerate(s["buttons"]):
        z = 0.85 - i * 0.42
        k.add(bx(f"Switch_Button_{mins}min", (0, y0 - 0.17, z), (0.95, 0.12, 0.32), k.face, bevel=0.3))
    k.add(bx("Switch_Button_Off", (0, y0 - 0.17, 0.85 - n * 0.42), (0.95, 0.12, 0.22), k.grey, bevel=0.3))
    k.add(disc("LED_Run", (0.5, y0 - 0.13, 1.1), 0.05, 0.04, make_mat("Elec_LED_Green", (0.1, 0.9, 0.2, 1), roughness=0.2), segs=32))
    screw(k, "Screw_Top", 0, 1.88, y0 - 0.02, k.face)
    screw(k, "Screw_Bot", 0, -1.88, y0 - 0.02, k.face)
    for i, nm in enumerate(("Line", "Load", "Neutral")):
        k.port(f"Terminal_{nm}", (0.7 if i % 2 else -0.7, 0.6, 0.8 - i * 0.5), "wire_14awg")
    return {"type": "countdown timer, presets " + " / ".join(f"{m}" for m in s["buttons"]) + " min", "standards_extra": s["source"]}


def builder_for(aid):
    homedev = {"elec_smoke_co": ("alarm", build_smoke_co), "elec_night_light": ("night_light", build_night_light),
               "elec_garage_opener": ("garage_opener", build_garage_opener), "elec_tv_65": ("tv", build_tv),
               "garage_opener_rail_motor": ("garage_opener", build_garage_opener),        # R1: the same opener build
               "garage_opener_remote": ("garage_remote", build_garage_remote), "garage_keypad_exterior": ("garage_keypad", build_garage_keypad),
               "ev_charger_l2_pedestal": ("evse", build_ev_pedestal),
               "elec_sensor_occupancy_ceiling": ("occupancy_sensor", build_occupancy_ceiling), "elec_sensor_clap": ("clap_sensor", build_clap_sensor),
               "elec_timer_switch_bath_fan": ("switch", build_timer_switch)}
    if aid in homedev:
        return homedev[aid]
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
