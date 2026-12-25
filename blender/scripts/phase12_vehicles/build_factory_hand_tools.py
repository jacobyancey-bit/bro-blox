"""
Hearth & Beam - hand tools + pocket items factory (demo wave 2, owner 2026-12-22; golden rule G1). Fictional makes only
(L2). Sizes: assets/standards/tool_standards.json (Fed. spec GGG-S-326, OIML R35 Class II, ANSI/ISEA 105, phone class).
Shared inch kit (IK) geometry. Every item lies flat on z = 0, long axis along +Y, origin at the footprint centre
(the tool chest set stands on its casters instead, front toward -Y).

ID TABLE (script_declares_asset needs the literals):
  "tool_shovel_round_point" "tool_tape_measure_25" "tool_multitool" "tool_gloves_work" "tech_phone_smart" "tool_chest_set"
"""

import json
import math
import os
import sys

import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
import inch_kit as IK  # noqa: E402

FACTORY = "hand_tools"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
TS = json.load(open(os.path.join(ROOT, "assets/standards/tool_standards.json"), encoding="utf-8"))
ITEMS = TS["items"]
IDS = list(ITEMS)
PRODUCTS = {a: a for a in IDS}


_MATS = {}


def _m(name, rgb, r=0.5, metal=0.0, **kw):
    """One material per name per product (cache cleared in build(); repeated parts used to make duplicate materials)."""
    key = f"Tool_{name}"
    if key not in _MATS:
        _MATS[key] = make_mat(key, (*rgb, 1), roughness=r, metallic=metal, **kw)
    return _MATS[key]


class P:
    def __init__(self):
        self.parts, self.ports = [], []

    def add(self, *obs):
        for o in obs:
            self.parts += o if isinstance(o, list) else [o]
        return obs[0] if len(obs) == 1 else obs

    def port(self, name, at_in, kind, size=None):
        self.parts.append(add_mount(f"Port_{name}", tuple(v * IN for v in at_in)))
        self.ports.append({"name": name, "kind": kind, "size": size, "at_in": [round(v, 2) for v in at_in]})


def build_shovel(aid, p):
    """Round-point shovel (GGG-S-326 No. 2): dished steel blade with a point, turned step, socket + rivets, ash handle,
    ferrule, D-grip-free straight end with a hang hole. Lies flat, blade at -Y."""
    s = ITEMS[aid]
    bw, bl = s["blade_in"]
    steel = _m("Blade_Steel", (0.18, 0.2, 0.22), 0.45, 0.8)
    ash = _m("Ash_Handle", (0.72, 0.56, 0.36), 0.55)
    y0 = -s["overall_in"] / 2
    pts = [(0, y0)]                                            # blade outline: point at y0, shoulders, top edge
    for k in range(1, 8):
        a = math.pi / 2 * k / 8
        pts.append((bw / 2 * math.sin(a), y0 + bl * 0.45 * (1 - math.cos(a))))
    pts += [(bw / 2, y0 + bl), (-bw / 2, y0 + bl)]
    for k in range(7, 0, -1):
        a = math.pi / 2 * k / 8
        pts.append((-bw / 2 * math.sin(a), y0 + bl * 0.45 * (1 - math.cos(a))))
    blade = IK.prism("Blade_Round_Point", pts, 0.6, 0.12, steel, bevel=0.03)
    p.add(blade)
    p.add(IK.prism("Blade_Turned_Step_L", [(-bw / 2, y0 + bl - 0.9), (-0.9, y0 + bl - 0.9), (-0.9, y0 + bl), (-bw / 2, y0 + bl)], 0.72, 0.5, steel, bevel=0.06))
    p.add(IK.prism("Blade_Turned_Step_R", [(0.9, y0 + bl - 0.9), (bw / 2, y0 + bl - 0.9), (bw / 2, y0 + bl), (0.9, y0 + bl)], 0.72, 0.5, steel, bevel=0.06))
    p.add(IK.prism("Blade_Center_Rib", [(-0.35, y0 + 2.0), (0.35, y0 + 2.0), (0.5, y0 + bl), (-0.5, y0 + bl)], 0.72, 0.22, steel, bevel=0.05))
    r = s["handle_dia_in"] / 2
    ys = y0 + bl - 1.0
    p.add(IK.ly("Blade_Socket", [(0, 0), (0.95, 0), (0.8, 6.0), (0.72, 6.2), (0, 6.2)], steel, (0, ys, r + 0.1), segs=32))
    for i, u in enumerate((1.5, 4.0)):                         # rivet heads sit ON the tapered socket (0.95 -> 0.8 over 6 in)
        rad = 0.95 - 0.15 * u / 6.0
        p.add(IK.disc(f"Blade_Rivet_{i}", (0, ys + u, r + 0.1 + rad - 0.03), 0.16, 0.1, steel, axis="Z", segs=24))
    yh0, yh1 = ys + 5.5, y0 + s["overall_in"]
    p.add(IK.ly("Handle_Ash", IK.cyl_prof(r, yh1 - yh0, 0.3), ash, (0, yh0, r + 0.1), segs=32))
    p.add(IK.ly("Handle_Ferrule", [(r + 0.02, 0), (r + 0.08, 0.1), (r + 0.08, 1.4), (r + 0.02, 1.5)], steel, (0, yh0 - 0.2, r + 0.1), segs=32))
    p.add(IK.disc("Hang_Hole", (0, yh1 - 1.0, 2 * r + 0.11), 0.2, 0.02, _m("Hole_Dark", (0.03, 0.03, 0.03), 0.8), axis="Z", segs=24))
    p.port("Grip_Top", (0, yh1 - 4.0, r), "hand_grip", "1-1/4 in")
    p.port("Grip_Mid", (0, yh0 + 8.0, r), "hand_grip", "1-1/4 in")
    return {"family": "shovel", "mass_lb": s["mass_lb"], "overall_in": s["overall_in"], "chore": "dig / move soil + gravel"}


def build_tape(aid, p):
    """25 ft tape measure (Class II): rubber-armored case, blade lock slider, belt clip, 1 in blade extended 6 in, true-zero
    hook, drop strap. Lies on its side."""
    s = ITEMS[aid]
    w, t, h = s["case_in"]
    case = _m("Tape_Case_Yellow", (0.95, 0.72, 0.08), 0.45)
    rub = _m("Tape_Rubber", (0.08, 0.08, 0.08), 0.75)
    steel = _m("Tape_Steel", (0.7, 0.71, 0.72), 0.35, 0.85)
    blade_m = _m("Tape_Blade", (0.95, 0.85, 0.2), 0.35, 0.3)
    k = 0.5
    p.add(IK.rb("Case_Shell", (w, h, t), (0, 0, t / 2), case, 0.45))
    p.add(IK.lz("Case_Rubber_Armor", [(0, 0), (h * 0.36, 0), (h * 0.36, t + 0.06), (0, t + 0.06)], rub, (-0.15, 0.1, -0.03), segs=40))
    p.add(IK.rb("Blade_Lock_Slider", (0.5, 1.0, 0.5), (w / 2 - 0.3, h / 2 - 0.55, t + 0.05), rub, 0.4))
    p.add(IK.rb("Belt_Clip", (0.6, 2.2, 0.12), (0, -0.1, -0.06 + 0.06), steel, 0.3))
    ext = 6.0
    p.add(IK.rb("Tape_Blade_Extended", (s["blade_w_in"], ext, 0.05), (0, -h / 2 - ext / 2 + 0.2, k), blade_m, 0.25))
    p.add(IK.merge("Blade_Graduation_Marks", [IK.fx(f"M{i}", (0.35 if i % 4 else 0.6, 0.02, 0.01), (-0.2, -h / 2 - 0.3 - i * 0.25, k + 0.03), rub) for i in range(22)]))
    p.add(IK.rb("End_Hook_True_Zero", (s["blade_w_in"] + 0.1, 0.12, s["hook_in"] * 0.35), (0, -h / 2 - ext + 0.25, k + 0.12), steel, 0.25))
    p.add(IK.tube("Drop_Strap", [(-w / 2 + 0.2, h / 2 - 0.2, t / 2), (-w / 2 - 0.6, h / 2 + 0.4, t / 2), (-w / 2 - 0.9, h / 2 + 1.3, t / 2)], 0.08, rub))
    p.port("Hook", (0, -h / 2 - ext, k), "tape_hook", f'{s["blade_ft"]} ft')
    return {"family": "tape", "blade_ft": s["blade_ft"], "mass_lb": s["mass_lb"], "accuracy": "Class II"}


def build_multitool(aid, p):
    """Folding multitool (stainless), shown open as pliers: needle-nose jaws with wire cutters, pivot, two channel handles
    with the folded blade/driver stack showing, lanyard ring. Lies flat."""
    s = ITEMS[aid]
    L, W, T = s["closed_in"]
    ss = _m("Stainless", (0.72, 0.73, 0.74), 0.3, 0.9)
    dark = _m("Tool_Stack_Dark", (0.35, 0.36, 0.37), 0.4, 0.8)
    for i, sgn in enumerate((-1, 1)):
        hd = IK.rb(f"Handle_Channel_{'L' if i == 0 else 'R'}", (W * 0.55, L, T), (0, 0, 0), ss, 0.3)
        hd.rotation_euler = (0, 0, sgn * math.radians(9))
        hd.location = (sgn * 0.55 * IN, (L / 2 + 0.3) * IN, T / 2 * IN)
        p.add(hd)
        stack = IK.rb(f"Folded_Tool_Stack_{i}", (W * 0.35, L * 0.85, T * 0.5), (0, 0, 0), dark, 0.25)
        stack.rotation_euler = (0, 0, sgn * math.radians(9))
        stack.location = (sgn * 0.55 * IN, (L / 2 + 0.3) * IN, (T + 0.02) * IN)
        p.add(stack)
    p.add(IK.lz("Pivot_Rivet", [(0, 0), (0.25, 0), (0.25, T + 0.15), (0, T + 0.2)], ss, (0, -0.05, 0), segs=32))
    jl = s["open_jaw_in"]
    for i, sgn in enumerate((-1, 1)):
        jaw = IK.prism(f"Jaw_Needle_Nose_{i}", [(0, 0), (sgn * 0.38, 0.0), (sgn * 0.16, -jl), (sgn * 0.02, -jl)][:: 1 if sgn < 0 else -1], 0.1, T * 0.42, ss, bevel=0.03)
        p.add(jaw)
    p.add(IK.bx("Wire_Cutter_Edge", (0.5, 0.15, T * 0.3), (0, -0.25, T * 0.5), dark, 0.04))
    p.add(IK.lz("Lanyard_Ring", [(0.18, 0), (0.28, 0), (0.28, 0.08), (0.18, 0.08)], ss, (0, L + 0.65, T * 0.35), segs=32))
    p.port("Grip", (0, L / 2, T / 2), "hand_grip", "pliers")
    return {"family": "multitool", "tools": s["tools"], "mass_lb": s["mass_lb"]}


def _glove_outline(L, W):
    """Flat glove outline (palm down, fingers toward +Y, thumb to +X), inches; cuff at the bottom."""
    c = L * 0.3
    pts = [(-W / 2, 0), (W / 2, 0), (W / 2, c)]
    pts += [(W / 2 + 0.9, c + 0.8), (W / 2 + 1.5, c + 2.2), (W / 2 + 1.2, c + 2.6), (W / 2 + 0.4, c + 1.9), (W / 2, c + 2.0)]   # thumb
    fx = [W / 2 - 0.45, W / 4 - 0.1, -0.05, -W / 4]
    fl = [2.6, 3.2, 3.4, 2.9]
    y_base = c + 2.6
    for i, (x, l) in enumerate(zip(fx, fl)):
        fw = 0.8
        pts += [(x, y_base + (0.2 if i == 0 else 0)), (x, y_base + l - 0.35), (x - fw * 0.5, y_base + l), (x - fw, y_base + l - 0.35), (x - fw, y_base + 0.1)]
    pts += [(-W / 2, y_base + 0.4), (-W / 2, c)]
    out = []
    for q in pts:
        if not out or (abs(q[0] - out[-1][0]) > 1e-3 or abs(q[1] - out[-1][1]) > 1e-3):
            out.append(q)
    return out


def build_gloves(aid, p):
    """Pair of leather work gloves (ANSI/ISEA 105): puffy leather hand with thumb + 4 fingers, reinforced palm patch,
    knit cuff, pull tab; the pair lies flat side by side (one mirrored)."""
    s = ITEMS[aid]
    L, W, t = s["len_in"], s["palm_w_in"], s["t_in"]
    leather = _m("Glove_Leather", (0.78, 0.62, 0.38), 0.75)
    patch = _m("Glove_Palm_Patch", (0.6, 0.45, 0.25), 0.8)
    knit = _m("Glove_Knit_Cuff", (0.25, 0.4, 0.6), 0.9)
    for g, (dx, mirror) in enumerate(((-W * 0.85, False), (W * 0.85 + 1.0, True))):
        out = _glove_outline(L, W)
        if mirror:
            out = [(-x, y) for x, y in out][::-1]
        o = IK.prism(f"Glove_Hand_{g}", [(x + dx, y - L / 2) for x, y in out], 0.0, t, leather, bevel=0.18)
        p.add(o)
        c = L * 0.3
        p.add(IK.rb(f"Palm_Reinforcement_{g}", (W * 0.85, 2.4, 0.12), (dx, c + 1.0 - L / 2, t + 0.02), patch, 0.3))
        p.add(IK.rb(f"Knit_Cuff_{g}", (W + 0.3, s["cuff_in"], t * 0.9), (dx, s["cuff_in"] / 2 - 0.2 - L / 2, t * 0.45), knit, 0.4))
        p.add(IK.rb(f"Pull_Tab_{g}", (0.8, 0.5, 0.1), (dx, -L / 2 - 0.1, t * 0.6), patch, 0.3))
    p.port("Wear", (0, 0, t / 2), "hand_wear", "teen M")
    return {"family": "gloves", "pair": True, "mass_lb": s["mass_lb"], "protects": "blisters + splinters (chores)"}


def build_phone(aid, p):
    """6.1 in class smartphone: rounded slab body with glass front + black screen, camera module (2 lenses + flash),
    volume + power buttons, USB-C port + speaker holes. Lies screen up."""
    s = ITEMS[aid]
    w, l, t = s["body_in"]
    frame = _m("Phone_Frame", (0.35, 0.37, 0.42), 0.35, 0.8)
    glass = _m("Phone_Screen", (0.03, 0.04, 0.06), 0.08, emission=(0.05, 0.08, 0.12, 1), emission_strength=0.2)
    back = _m("Phone_Back_Glass", (0.62, 0.7, 0.8), 0.15)
    dark = _m("Phone_Dark", (0.02, 0.02, 0.02), 0.6)
    p.add(IK.rb("Body_Frame", (w, l, t), (0, 0, t / 2), frame, 0.35))
    p.add(IK.rb("Back_Glass", (w - 0.06, l - 0.06, 0.04), (0, 0, 0.03), back, 0.35))
    p.add(IK.rb("Screen_Glass", (w - 0.08, l - 0.08, 0.05), (0, 0, t - 0.01), glass, 0.35))
    p.add(IK.rb("Screen_Notch_Camera", (0.9, 0.22, 0.02), (0, l / 2 - 0.25, t + 0.015), dark, 0.4))
    cw, cl, ct = s["camera_in"]
    p.add(IK.rb("Camera_Module", (cw, cl, ct), (-w / 2 + cw / 2 + 0.15, l / 2 - cl / 2 - 0.15, -ct / 2 + 0.02), back, 0.35))
    for i, (x, y) in enumerate(((-w / 2 + 0.5, l / 2 - 0.5), (-w / 2 + 0.5, l / 2 - 1.05))):
        p.add(IK.disc(f"Camera_Lens_{i}", (x, y, -ct + 0.02), 0.22, 0.05, dark, axis="Z", segs=32))
    p.add(IK.disc("Camera_Flash", (-w / 2 + 1.05, l / 2 - 0.5, -ct + 0.02), 0.08, 0.04, _m("Flash_White", (0.95, 0.92, 0.8), 0.3), axis="Z", segs=24))
    p.add(IK.rb("Button_Power", (0.06, 0.65, 0.12), (w / 2 + 0.02, l / 2 - 1.6, t / 2), frame, 0.4))
    p.add(IK.rb("Button_Volume_Up", (0.06, 0.45, 0.12), (-w / 2 - 0.02, l / 2 - 1.3, t / 2), frame, 0.4))
    p.add(IK.rb("Button_Volume_Down", (0.06, 0.45, 0.12), (-w / 2 - 0.02, l / 2 - 1.9, t / 2), frame, 0.4))
    p.add(IK.rb("USB_C_Port", (0.35, 0.06, 0.1), (0, -l / 2 - 0.01, t / 2), dark, 0.45))
    p.add(IK.merge("Speaker_Holes", [IK.disc(f"H{i}", (0.4 + i * 0.1, -l / 2 - 0.005, t / 2), 0.025, 0.02, dark, axis="-Y", segs=32) for i in range(4)]))
    p.port("USB_C", (0, -l / 2, t / 2), "usb_c", "charge + data")
    return {"family": "phone", "screen_in": s["screen_in"], "mass_lb": s["mass_lb"], "uses": "map, messages, calls, camera (game UI)"}


def build_tool_chest(aid, p):
    """Roller cabinet on 5 in casters + top chest with lift lid. Drawer fronts stack bottom-up from the standards list."""
    s = ITEMS[aid]
    W, D, _ = s["size_in"]
    paint = _m("Chest_Paint", tuple(s["paint"]), 0.4)
    alu = _m("Pull_Aluminum", (0.78, 0.8, 0.83), 0.3, 0.9)
    blk = _m("Rubber_Black", (0.08, 0.08, 0.09), 0.7)
    zinc = _m("Caster_Zinc", (0.7, 0.71, 0.73), 0.35, 0.85)
    rc = s["caster_dia_in"] / 2
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        x, y = sx * (W / 2 - 3.0), sy * (D / 2 - 2.5)
        p.add(IK.disc(f"Caster_Wheel_{i}", (x - 0.75, y, rc), rc, 1.5, blk, axis="X", segs=40))
        p.add(IK.bx(f"Caster_Fork_{i}", (2.2, 2.6, 2.6), (x, y + 0.4, 2 * rc - 1.0), zinc, ease=0.3))
        p.add(IK.bx(f"Caster_Plate_{i}", (3.0, 3.0, 0.3), (x, y + 0.4, 2 * rc + 0.45), zinc, ease=0.1))
        if sy < 0:                                             # front pair swivel with toe brakes
            p.add(IK.bx(f"Caster_Brake_{i}", (1.2, 1.4, 0.5), (x, y - 1.6, 2 * rc - 0.2), _m("Brake_Red", (0.8, 0.15, 0.12), 0.45), ease=0.15))
    z0 = 2 * rc + 0.6
    fronts = s["cabinet_drawers_in"]
    hc = sum(fronts) + 0.25 * (len(fronts) + 1) + 1.0
    p.add(IK.rb("Cabinet_Body", (W, D, hc), (0, 0, z0 + hc / 2), paint, bevel=0.2))
    z = z0 + 0.25
    for i, h in enumerate(fronts):
        p.add(IK.rb(f"Drawer_0{i}", (W - 2.0, 0.8, h), (0, -D / 2 - 0.4, z + h / 2), paint, bevel=0.25))
        p.add(IK.tube(f"Drawer_Pull_0{i}", [(-W / 2 + 3.0, -D / 2 - 1.15, z + h - 0.9), (W / 2 - 3.0, -D / 2 - 1.15, z + h - 0.9)], 0.35, alu, segs=16))
        z += h + 0.25
    p.add(IK.disc("Cabinet_Lock", (W / 2 - 3.0, -D / 2, z0 + hc - 0.5), 0.4, 0.3, alu, axis="-Y", segs=32))
    p.add(IK.tube("Push_Handle", [(W / 2, -D / 2 + 3.0, z0 + hc - 3.0), (W / 2 + 2.5, -D / 2 + 3.0, z0 + hc - 3.0),
                                  (W / 2 + 2.5, D / 2 - 3.0, z0 + hc - 3.0), (W / 2, D / 2 - 3.0, z0 + hc - 3.0)], 0.55, alu, segs=20))
    zt = z0 + hc
    p.add(IK.rb("Cabinet_Top_Mat", (W - 1.0, D - 1.0, 0.2), (0, 0, zt + 0.1), blk, bevel=0.3))
    # top chest
    dc = D - 2.0
    cf = s["chest_drawers_in"]
    hb = sum(cf) + 0.25 * (len(cf) + 1) + 0.5
    zc = zt + 0.2
    p.add(IK.rb("Chest_Body", (W - 1.0, dc, hb), (0, 1.0, zc + hb / 2), paint, bevel=0.2))
    z = zc + 0.25
    for i, h in enumerate(cf):
        p.add(IK.rb(f"Drawer_Chest_{i}", (W - 3.0, 0.8, h), (0, 1.0 - dc / 2 - 0.4, z + h / 2), paint, bevel=0.25))
        p.add(IK.tube(f"Drawer_Pull_Chest_{i}", [(-W / 2 + 4.0, 1.0 - dc / 2 - 1.15, z + h - 0.8), (W / 2 - 4.0, 1.0 - dc / 2 - 1.15, z + h - 0.8)], 0.3, alu, segs=16))
        z += h + 0.25
    zl = zc + hb
    p.add(IK.rb("Chest_Lid", (W - 0.6, dc + 0.4, 3.4), (0, 1.0, zl + 1.7), paint, bevel=0.25))
    p.add(IK.tube("Chest_Lid_Hinge", [(-W / 2 + 1.0, 1.0 + dc / 2 + 0.25, zl), (W / 2 - 1.0, 1.0 + dc / 2 + 0.25, zl)], 0.25, zinc, segs=16))
    p.add(IK.tube("Chest_Lid_Handle", [(-8.0, 1.0 - dc / 2 - 0.2, zl + 2.4), (-8.0, 1.0 - dc / 2 - 1.2, zl + 2.4), (8.0, 1.0 - dc / 2 - 1.2, zl + 2.4), (8.0, 1.0 - dc / 2 - 0.2, zl + 2.4)], 0.35, alu, segs=16))
    p.add(IK.disc("Chest_Lock", (W / 2 - 4.0, 1.0 - dc / 2 - 0.2, zl + 1.7), 0.35, 0.3, alu, axis="-Y", segs=32))
    for nm, sx in (("L", -1), ("R", 1)):
        x = sx * (W / 2 - 0.5)
        p.add(IK.tube(f"Chest_Side_Handle_{nm}", [(x, -3.0, zc + hb - 2.0), (x + sx * 1.4, -3.0, zc + hb - 2.0), (x + sx * 1.4, 5.0, zc + hb - 2.0), (x, 5.0, zc + hb - 2.0)], 0.3, alu, segs=16))
    return {"size_in": s["size_in"], "drawers": len(fronts) + len(cf), "casters": "2 swivel with brakes (front), 2 rigid (back)"}


BUILDERS = {"shovel": build_shovel, "tape": build_tape, "multitool": build_multitool, "gloves": build_gloves, "phone": build_phone, "tool_chest": build_tool_chest}


def build(aid):
    reset_scene()
    _MATS.clear()
    s = ITEMS[aid]
    p = P()
    root = add_empty(aid, (0, 0, 0))
    info = BUILDERS[s["family"]](aid, p) or {}
    p.parts.append(add_mount("Anchor_Mount", (0, 0, 0)))
    for o in p.parts:
        parent_to(o, root)
    bpy.context.view_layer.update()
    from mathutils import Vector
    pts = [o.matrix_world @ Vector(c) for o in p.parts if o.type == "MESH" for c in o.bound_box]
    lo = [min(q[i] for q in pts) for i in range(3)]
    hi = [max(q[i] for q in pts) for i in range(3)]
    root.location.z = -lo[2]                                   # rests on z = 0
    hi[2] -= lo[2]
    lo[2] = 0.0
    finish(root, aid, tuple(hi[i] - lo[i] for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    sheet = {"factory": FACTORY, "family": s["family"], "ports": p.ports, "origin": "rests on z = 0", "standards": ["tool_standards.items", TS["_sources"][s["source"]]]}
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
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} hand tools.")


if __name__ == "__main__":
    main()
