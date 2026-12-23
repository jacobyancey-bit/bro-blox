"""
Hearth & Beam - appliances + HVAC equipment factory (demo wave 2 starter home, owner 2026-12-22; golden rule G1).
Generic archetypes, no makes, logos or model numbers (L2). Footprints: assets/standards/home_standards.items (house.py
plans with the same numbers); parts, ports and code limits: assets/standards/appliance_standards.json (UL 250 / 749 /
2157 / 2158 / 507, ANSI Z21.1 / Z21.47, AHRI 210/240, AHAM DH-1, IRC M1502 / M1503 / G2419.4). Inch kit geometry.

Floor units rest on z = 0, front toward -Y, origin at the footprint centre. Wall units mount on y = 0; ceiling units
(hood, bath fan) are lifted so their lowest face sits on z = 0 and carry their mount height in the product sheet.

ID TABLE (script_declares_asset needs the literals):
  "home_fridge_36" "home_range_30_gas" "home_dishwasher_24" "home_washer" "home_dryer" "home_dehumidifier"
  "hvac_furnace_96_60k" "hvac_evap_coil_3ton" "hvac_range_hood_ducted" "hvac_return_filter_grille_20x25"
  "hvac_thermostat_smart" "hvac_bath_fan_80"
"""

import json
import math
import os
import sys

import bmesh
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
import inch_kit as IK  # noqa: E402

FACTORY = "appliances"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
AS = json.load(open(os.path.join(ROOT, "assets/standards/appliance_standards.json"), encoding="utf-8"))
HOME = json.load(open(os.path.join(ROOT, "assets/standards/home_standards.json"), encoding="utf-8"))["items"]
ITEMS = AS["items"]
COL = AS["colors"]
IDS = list(ITEMS)
PRODUCTS = {a: a for a in IDS}
WALL = {"return_grille", "thermostat"}
CEILING = {"hood", "bath_fan"}


_MATS = {}


def _m(name, rgb, r=0.5, metal=0.0, **kw):
    """One material per name per product (reset with the scene in build())."""
    key = f"AP_{name}"
    if key not in _MATS:
        _MATS[key] = make_mat(key, (*rgb, 1), roughness=r, metallic=metal, **kw)
    return _MATS[key]


def _fin(key):
    return _m(key, COL[key], 0.28 if key == "stainless" else 0.4, 0.85 if key in ("stainless", "galv", "copper") else 0.0)


def dims(aid):
    h = HOME.get(aid)
    return (h["w"], h["d"], h["h"]) if h else tuple(ITEMS[aid]["size_in"])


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


def circ(c, R, n=48, plane="XZ", a0=0.0, a1=2 * math.pi):
    out = []
    for k in range(n + 1):
        t = a0 + (a1 - a0) * k / n
        u, v = R * math.cos(t), R * math.sin(t)
        out.append({"XZ": (c[0] + u, c[1], c[2] + v), "XY": (c[0] + u, c[1] + v, c[2]), "YZ": (c[0], c[1] + u, c[2] + v)}[plane])
    return out


def slots(name, centers, size, mat, at, normal="-Y"):
    """Tiny flat slot quads (grilles, louvers) in one mesh; normal -Y (front face) or -Z (underside)."""
    bm = bmesh.new()
    a, b = size[0] / 2 * IN, size[1] / 2 * IN
    for u, v in centers:
        u, v = u * IN, v * IN
        if normal == "-Y":
            q = [(u - a, at * IN, v - b), (u + a, at * IN, v - b), (u + a, at * IN, v + b), (u - a, at * IN, v + b)]
        else:
            q = [(u - a, v - b, at * IN), (u - a, v + b, at * IN), (u + a, v + b, at * IN), (u + a, v - b, at * IN)]
        bm.faces.new([bm.verts.new(c) for c in q])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def feet(p, w, d, h=1.0, inset=1.5, name="Leveling_Foot"):
    dark = _fin("black")
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        p.add(IK.lz(f"{name}_{i}", [(0, 0), (0.7, 0), (0.7, h * 0.5), (0.35, h * 0.6), (0.35, h), (0, h)], dark,
                    (sx * (w / 2 - inset), sy * (d / 2 - inset), 0), segs=32))


def cord(p, x, y, z, plug):
    """Appliance cord from a strain relief on the back, down to a plug lying on the floor; plug kind sets the head."""
    dark = _fin("black")
    brass = _m("Prong_Brass", (0.8, 0.65, 0.3), 0.3, 0.9)
    p.add(IK.bx("Cord_Strain_Relief", (1.2, 1.0, 1.2), (x, y + 0.5, z), dark, ease=0.3))
    p.add(IK.tube("Power_Cord", [(x, y + 1.0, z), (x + 1.0, y + 3.0, z - 3.0), (x + 2.5, y + 4.0, 0.6), (x + 8.0, y + 4.5, 0.6)],
                  0.3 if plug == "nema_14_30p" else 0.2, dark, segs=12))
    big = plug == "nema_14_30p"
    p.add(IK.bx("Power_Cord_Plug", (2.6 if big else 1.4, 2.0 if big else 1.2, 1.0 if big else 0.8), (x + 9.4, y + 4.5, 0.6), dark, ease=0.25))
    n = 4 if big else 3
    p.add(IK.merge("Plug_Prong", [IK.fx("pr", (0.08, 0.7, 0.25), (x + 10.6 + (0.8 if big else 0.2), y + 4.5 - 0.6 + 1.2 * k / max(1, n - 1), 0.6), brass)
                                  for k in range(n)]))
    p.port("Plug", (x + 9.4, y + 4.5, 0.6), plug, "cord-and-plug")


def shell(p, pre, w, d, h, z0, y0, mat, t=0.8):
    """Open-front cabinet shell (back, sides, top, bottom) from y0 (front) to y0 + d."""
    yc = y0 + d / 2
    p.add(IK.rb(f"{pre}_Back", (w, t, h), (0, y0 + d - t / 2, z0 + h / 2), mat, bevel=0.1))
    for nm, sx in (("L", -1), ("R", 1)):
        p.add(IK.rb(f"{pre}_Side_{nm}", (t, d, h), (sx * (w / 2 - t / 2), yc, z0 + h / 2), mat, bevel=0.1))
    p.add(IK.rb(f"{pre}_Top", (w, d, t), (0, yc, z0 + h - t / 2), mat, bevel=0.1))
    p.add(IK.rb(f"{pre}_Bottom", (w, d, t), (0, yc, z0 + t / 2), mat, bevel=0.1))


# ------------------------------------------------------------------ kitchen
def build_fridge(aid, p):
    s = ITEMS[aid]
    w, d, h = dims(aid)
    fin, liner, dark = _fin(s["finish"]), _m("Liner_White", (0.95, 0.95, 0.94), 0.35), _fin("black")
    glass = _m("Shelf_Glass", (0.75, 0.85, 0.88), 0.05)
    z0, td = 1.0, 2.2
    yc0 = -d / 2 + td + 0.2                                      # cabinet front plane
    zf = z0 + (h - z0) * 0.33                                    # freezer / fresh-food divide
    shell(p, "Body_Cabinet", w, d - td - 0.2, h - z0, z0, yc0, fin)
    p.add(IK.rb("Divider_Mullion", (w - 1.6, d - td - 1.2, 1.6), (0, yc0 + (d - td - 1.2) / 2, zf), liner, bevel=0.15))
    for i in range(3):
        p.add(IK.rb(f"Shelf_Glass_{i}", (w - 2.0, d - td - 5.0, 0.3), (0, yc0 + 2.5 + (d - td - 5.0) / 2, zf + 14 + i * 10), glass, bevel=0.2))
    for nm, sx in (("L", -1), ("R", 1)):
        p.add(IK.rb(f"Crisper_Drawer_{nm}", (w / 2 - 1.6, d - td - 6.0, 8.0), (sx * w / 4, yc0 + 3.0 + (d - td - 6.0) / 2, zf + 5.0), glass, bevel=0.2))
    p.add(IK.rb("Freezer_Basket", (w - 2.4, d - td - 6.0, zf - z0 - 4.0), (0, yc0 + 3.0 + (d - td - 6.0) / 2, (z0 + zf) / 2), _fin("galv"), bevel=0.2))
    hu = h - zf - 0.4
    for nm, sx in (("L", -1), ("R", 1)):
        p.add(IK.rb(f"Door_French_{nm}", (w / 2 - 0.15, td, hu), (sx * (w / 4 + 0.03), -d / 2 + td / 2, zf + 0.2 + hu / 2), fin, bevel=0.12))
        for k in range(3):
            p.add(IK.rb(f"Door_Shelf_{nm}_{k}", (w / 2 - 4.0, 3.2, 3.5), (sx * w / 4, yc0 + 1.7, zf + 8 + k * 12), liner, bevel=0.2))
        p.add(IK.tube(f"Handle_{nm}", [(sx * 1.6, -d / 2 - 1.3, zf + 6), (sx * 1.6, -d / 2 - 1.3, h - 6)], 0.45, fin, segs=24))
        p.add(IK.merge(f"Handle_Standoff_{nm}", [IK.tube("so", [(sx * 1.6, -d / 2, z), (sx * 1.6, -d / 2 - 1.3, z)], 0.35, fin, segs=16) for z in (zf + 7, h - 7)]))
        p.add(IK.bx(f"Door_Hinge_Cover_{nm}", (3.0, 2.0, 0.8), (sx * (w / 2 - 2.0), -d / 2 + 1.0, h + 0.3), fin, ease=0.3))
    p.add(IK.rb("Freezer_Drawer", (w - 0.3, td, zf - z0 - 0.4), (0, -d / 2 + td / 2, (z0 + zf) / 2), fin, bevel=0.12))
    p.add(IK.tube("Handle_Freezer", [(-w / 2 + 6, -d / 2 - 1.3, zf - 3.5), (w / 2 - 6, -d / 2 - 1.3, zf - 3.5)], 0.45, fin, segs=24))
    p.add(IK.merge("Handle_Freezer_Standoff", [IK.tube("so", [(x, -d / 2, zf - 3.5), (x, -d / 2 - 1.3, zf - 3.5)], 0.35, fin, segs=16) for x in (-w / 2 + 7, w / 2 - 7)]))
    gs = []
    for (x0, x1, za, zb) in ((-w / 2 + 0.3, -0.3, zf + 0.6, h - 0.6), (0.3, w / 2 - 0.3, zf + 0.6, h - 0.6), (-w / 2 + 0.3, w / 2 - 0.3, z0 + 0.6, zf - 0.6)):
        gs += [IK.bx("g", (x1 - x0, 0.25, 0.6), ((x0 + x1) / 2, -d / 2 + td + 0.1, z), dark, ease=0.1) for z in (za, zb)]
        gs += [IK.bx("g", (0.6, 0.25, zb - za), (x, -d / 2 + td + 0.1, (za + zb) / 2), dark, ease=0.1) for x in (x0, x1)]
    p.add(IK.merge("Door_Gasket", gs))
    p.add(IK.rb("Dispenser_Recess", (7.0, 0.5, 11.0), (-w / 4, -d / 2 - 0.1, zf + 22), dark, bevel=0.2))
    p.add(IK.bx("Dispenser_Paddle", (2.0, 0.8, 3.0), (-w / 4, -d / 2 - 0.3, zf + 21), _fin("stainless"), ease=0.2))
    p.add(IK.rb("Toe_Grille", (w - 2.0, 0.5, 3.4), (0, yc0 + 0.3, z0 + 1.9), dark, bevel=0.15))
    feet(p, w, d - td, z0 + 0.1, 2.0)
    cord(p, w / 2 - 6, d / 2, 8.0, s["plug"])
    p.port("Water", (-w / 2 + 4, d / 2, 4.0), "1/4 in water line", "ice + dispenser")
    return {"style": s["style"], "plug": s["plug"], "w_in": w, "door_swing_clear_in": round(w / 2, 1)}


def build_range_gas(aid, p):
    s = ITEMS[aid]
    w, d, h = dims(aid)
    fin, dark, iron = _fin(s["finish"]), _fin("black"), _m("Cast_Iron", (0.08, 0.08, 0.09), 0.6, 0.4)
    glass = _m("Oven_Glass", (0.08, 0.09, 0.1), 0.08, 0.3)
    z0 = 0.9
    shell(p, "Body", w, d - 2.0, h - 1.0 - z0, z0, -d / 2 + 2.0, fin)
    p.add(IK.rb("Cooktop", (w, d - 2.0, 0.8), (0, 1.0, h - 0.5), fin, bevel=0.15))
    p.add(IK.rb("Control_Backguard", (w, 1.2, 3.0), (0, d / 2 - 0.6, h + 1.4), fin, bevel=0.15))
    p.add(IK.rb("Control_Panel", (w, 2.2, 4.0), (0, -d / 2 + 1.1, h - 2.4), fin, bevel=0.15))
    for i in range(s["burners"] + 1):
        x = -w / 2 + 3.0 + i * (w - 6.0) / s["burners"]
        p.add(IK.ly(f"Knob_{i}", [(0, 0), (0.9, 0), (0.95, 0.6), (0.6, 1.2), (0, 1.2)], dark, (x, -d / 2 - 1.1, h - 2.4), segs=32))
        p.add(IK.fx(f"Knob_Pointer_{i}", (0.12, 0.05, 0.6), (x, -d / 2 - 2.32, h - 2.1), fin))
    zb = h + 0.0
    for i, (x, y, r) in enumerate(((-w / 4, -d / 4 + 1, 1.8), (w / 4, -d / 4 + 1, 2.2), (-w / 4, d / 4 - 0.5, 1.6), (w / 4, d / 4 - 0.5, 1.8))[:s["burners"]]):
        p.add(IK.lz(f"Burner_Base_{i}", [(0, 0), (r + 0.4, 0), (r + 0.4, 0.4), (r, 0.6), (0, 0.6)], _fin("galv"), (x, y, zb), segs=32))
        p.add(IK.lz(f"Burner_Cap_{i}", [(0, 0), (r * 0.8, 0), (r * 0.8, 0.3), (0, 0.45)], dark, (x, y, zb + 0.6), segs=32))
    for nm, sx in (("L", -1), ("R", 1)):
        x0, x1 = (-w / 2 + 0.8, -0.3) if sx < 0 else (0.3, w / 2 - 0.8)
        y0, y1 = -d / 2 + 3.5, d / 2 - 2.2
        zg = h + 1.2
        bars = [IK.tube("g", [(x0, y0, zg), (x1, y0, zg), (x1, y1, zg), (x0, y1, zg), (x0, y0, zg)], 0.25, iron, segs=12)]
        bars += [IK.tube("g", [((x0 + x1) / 2, y0, zg), ((x0 + x1) / 2, y1, zg)], 0.25, iron, segs=12)]
        bars += [IK.tube("g", [(x0, (y0 + y1) / 2 + k * 3.5, zg), (x1, (y0 + y1) / 2 + k * 3.5, zg)], 0.22, iron, segs=12) for k in (-1, 1)]
        bars += [IK.tube("g", [(x, y, h), (x, y, zg)], 0.22, iron, segs=12) for x in (x0 + 0.6, x1 - 0.6) for y in (y0 + 0.6, y1 - 0.6)]
        p.add(IK.merge(f"Grate_{nm}", bars))
    zd0 = z0 + 6.0
    hd = h - 5.0 - zd0
    p.add(IK.rb("Oven_Door", (w - 0.4, 2.0, hd), (0, -d / 2 + 1.0, zd0 + hd / 2), fin, bevel=0.12))
    p.add(IK.rb("Oven_Window", (w - 9.0, 0.3, hd * 0.45), (0, -d / 2 - 0.05, zd0 + hd * 0.52), glass, bevel=0.2))
    p.add(IK.tube("Oven_Handle", [(-w / 2 + 3, -d / 2 - 1.6, zd0 + hd - 2.0), (w / 2 - 3, -d / 2 - 1.6, zd0 + hd - 2.0)], 0.5, fin, segs=24))
    p.add(IK.merge("Oven_Handle_Standoff", [IK.tube("so", [(x, -d / 2, zd0 + hd - 2.0), (x, -d / 2 - 1.6, zd0 + hd - 2.0)], 0.35, fin, segs=16) for x in (-w / 2 + 4, w / 2 - 4)]))
    for k, z in enumerate((zd0 + hd * 0.3, zd0 + hd * 0.6)):
        y0, y1, x0, x1 = -d / 2 + 4.0, d / 2 - 3.0, -w / 2 + 2.0, w / 2 - 2.0
        bars = [IK.tube("r", [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), (x0, y0, z)], 0.15, _fin("galv"), segs=12)]
        bars += [IK.tube("r", [(x0 + (x1 - x0) * j / 7, y0, z), (x0 + (x1 - x0) * j / 7, y1, z)], 0.12, _fin("galv"), segs=12) for j in range(1, 7)]
        p.add(IK.merge(f"Oven_Rack_{k}", bars))
    p.add(IK.rb("Storage_Drawer", (w - 0.4, 1.8, 5.0), (0, -d / 2 + 0.9, z0 + 3.0), fin, bevel=0.12))
    p.add(IK.rb("Toe_Kick", (w - 2.0, 0.4, z0 + 0.4), (0, -d / 2 + 2.5, (z0 + 0.4) / 2), dark, bevel=0.1))
    feet(p, w, d, z0 + 0.05, 1.5)
    p.add(IK.bx("Anti_Tip_Bracket", (3.0, 2.5, 2.0), (w / 2 - 2.5, d / 2 - 0.6, 1.0), _fin("galv"), ease=0.2))
    p.add(IK.tube("Gas_Inlet", [(-w / 2 + 5, d / 2 - 1.0, 4.0), (-w / 2 + 5, d / 2 + 1.5, 4.0)], s["gas_inlet_in"] / 2 + 0.1, _fin("gas_yellow"), segs=16))
    p.port("Gas", (-w / 2 + 5, d / 2 + 1.5, 4.0), "1/2 in gas", "natural gas, flexible connector + shutoff")
    cord(p, w / 2 - 7, d / 2, 6.0, s["plug"])
    return {"burners": s["burners"], "plug": s["plug"], "anti_tip": "ANSI Z21.1 anti-tip bracket engages the rear leveling leg"}


def build_dishwasher(aid, p):
    s = ITEMS[aid]
    w, d, h = dims(aid)
    fin, dark, tub = _fin(s["finish"]), _fin("black"), _m("Tub_Stainless", (0.62, 0.63, 0.64), 0.35, 0.8)
    z0 = 4.0
    shell(p, "Body_Tub", w - 0.4, d - 2.0, h - z0 - 0.4, z0, -d / 2 + 2.0, tub)
    p.add(IK.rb("Door_Panel", (w, 1.8, h - z0 - 0.4), (0, -d / 2 + 0.9, z0 + (h - z0 - 0.4) / 2), fin, bevel=0.12))
    p.add(IK.rb("Control_Strip", (w - 0.8, 1.6, 0.4), (0, -d / 2 + 0.9, h - 0.2), dark, bevel=0.1))
    for i in range(5):
        p.add(IK.bx(f"Control_Button_{i}", (1.2, 0.6, 0.15), (-6.0 + i * 2.2, -d / 2 + 0.9, h + 0.05), _fin("galv"), ease=0.05))
    p.add(IK.tube("Door_Handle", [(-w / 2 + 4, -d / 2 - 1.4, h - 3.5), (w / 2 - 4, -d / 2 - 1.4, h - 3.5)], 0.45, fin, segs=24))
    p.add(IK.merge("Door_Handle_Standoff", [IK.tube("so", [(x, -d / 2, h - 3.5), (x, -d / 2 - 1.4, h - 3.5)], 0.32, fin, segs=16) for x in (-w / 2 + 5, w / 2 - 5)]))
    p.add(IK.rb("Toe_Kick", (w - 1.0, 0.5, z0 - 0.8), (0, -d / 2 + 2.5, (z0 - 0.8) / 2 + 0.4), dark, bevel=0.1))
    for nm, sx in (("L", -1), ("R", 1)):
        p.add(IK.bx(f"Counter_Bracket_{nm}", (1.2, 1.6, 0.25), (sx * (w / 2 - 1.5), -d / 2 + 2.6, h + 0.12), _fin("galv"), ease=0.05))
    feet(p, w - 2.0, d - 4.0, z0 - 0.4, 1.0, "Leveling_Leg")
    for k, z in enumerate((z0 + 4.0, z0 + 16.0)):
        y0, y1, x0, x1 = -d / 2 + 4.0, d / 2 - 2.5, -w / 2 + 1.8, w / 2 - 1.8
        bars = [IK.tube("r", [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), (x0, y0, z)], 0.18, _fin("galv"), segs=12)]
        bars += [IK.tube("r", [(x0 + (x1 - x0) * j / 8, y0, z), (x0 + (x1 - x0) * j / 8, y1, z + 4.0)], 0.12, _fin("galv"), segs=12) for j in range(1, 8)]
        p.add(IK.merge(f"Dish_Rack_{('Lower', 'Upper')[k]}", bars))
    p.add(IK.bx("Spray_Arm", (w - 6.0, 1.5, 0.6), (0, 0, z0 + 2.0), _fin("galv"), ease=0.25))
    p.port("Water_Inlet", (w / 2 - 3, -d / 2 + 3, 1.5), "3/8 in compression hot water", None)
    p.port("Drain", (-w / 2 + 3, d / 2, 8.0), "5/8 in drain hose (high loop)", None)
    cord(p, 0, d / 2 - 2.0, 2.5, s["plug"])
    return {"plug": s["plug"], "under_counter": True}


# ------------------------------------------------------------------ laundry + basement
def _front_loader(aid, p, kind):
    s = ITEMS[aid]
    w, d, h = dims(aid)
    fin, dark = _fin(s["finish"]), _fin("black")
    glass = _m("Door_Glass", (0.25, 0.3, 0.34), 0.05, 0.2)
    z0 = 1.0
    p.add(IK.rb("Body_Cabinet", (w, d - 1.0, h - z0), (0, 0.5, z0 + (h - z0) / 2), fin, bevel=0.1))
    p.add(IK.rb("Control_Console", (w, 2.0, 5.0), (0, -d / 2 + 1.5, h - 2.8), fin, bevel=0.15))
    p.add(IK.ly("Control_Knob", [(0, 0), (1.3, 0), (1.35, 0.8), (1.0, 1.3), (0, 1.3)], _fin("galv"), (w / 2 - 6.0, -d / 2 - 0.5, h - 2.8), segs=40))
    p.add(IK.rb("Display", (5.0, 0.3, 1.8), (2.0, -d / 2 + 0.45, h - 2.8), dark, bevel=0.2))
    zc = z0 + (h - z0 - 6.0) * 0.48
    R = 8.5
    p.add(IK.tube("Door_Ring", circ((0, -d / 2 - 0.3, zc), R, 64), 1.0, fin if kind == "dryer" else _fin("galv"), segs=16))
    p.add(IK.disc("Door_Glass", (0, -d / 2 + 0.5, zc), R - 0.8, 1.4, glass, axis="-Y", segs=48))
    p.add(IK.bx("Door_Hinge", (1.4, 1.6, 4.0), (-R - 0.8, -d / 2 - 0.2, zc), _fin("galv"), ease=0.3))
    p.add(IK.bx("Door_Latch", (1.0, 1.4, 2.0), (R + 0.6, -d / 2 - 0.3, zc), dark, ease=0.25))
    p.add(IK.ly("Drum", [(0, 0), (R + 0.6, 0), (R + 0.6, d - 8.0), (0, d - 8.0)], _m("Drum_Steel", (0.66, 0.67, 0.68), 0.35, 0.8), (0, -d / 2 + 3.0, zc), segs=48))
    feet(p, w, d - 1.0, z0 + 0.05, 1.8)
    return w, d, h, zc


def build_washer(aid, p):
    s = ITEMS[aid]
    w, d, h, zc = _front_loader(aid, p, "washer")
    p.add(IK.rb("Detergent_Drawer", (8.0, 2.0, 3.6), (-w / 2 + 5.0, -d / 2 + 1.2, h - 2.8), _fin("white"), bevel=0.2))
    for nm, x, col in (("Hot", -3.0, (0.8, 0.15, 0.1)), ("Cold", 3.0, (0.15, 0.35, 0.8))):
        p.add(IK.tube(f"Inlet_{nm}", [(x, d / 2, h - 6.0), (x, d / 2 + 1.5, h - 6.0)], 0.5, _m(f"Inlet_{nm}", col, 0.4), segs=16))
        p.port(f"Water_{nm}", (x, d / 2 + 1.5, h - 6.0), "3/4 in GHT hose", None)
    p.add(IK.tube("Drain_Hose", [(w / 2 - 4, d / 2, 6.0), (w / 2 - 4, d / 2 + 2.0, 10.0), (w / 2 - 4, d / 2 + 2.0, h + 4.0), (w / 2 - 4, d / 2 + 0.8, h + 6.0)], 0.6, _fin("black"), segs=16))
    p.port("Drain", (w / 2 - 4, d / 2 + 0.8, h + 6.0), "standpipe 1-1/2 in (IRC P2706)", None)
    cord(p, -w / 2 + 6, d / 2, 8.0, s["plug"])
    return {"plug": s["plug"], "type": "front-load"}


def build_dryer(aid, p):
    s = ITEMS[aid]
    w, d, h, zc = _front_loader(aid, p, "dryer")
    p.add(IK.rb("Lint_Screen", (7.0, 0.6, 1.4), (0, -d / 2 + 1.2, zc - 9.6), _fin("galv"), bevel=0.2))
    r = s["exhaust_in"] / 2
    p.add(IK.ly("Exhaust_Collar", [(0, 0), (r + 0.3, 0), (r + 0.3, 0.3), (r, 0.4), (r, 2.5), (0, 2.5)], _fin("galv"), (0, d / 2, 5.0), segs=40))
    p.port("Exhaust", (0, d / 2 + 2.5, 5.0), f"{s['exhaust_in']} in rigid metal duct (IRC M1502.4)", None)
    cord(p, w / 2 - 6, d / 2, 8.0, s["plug"])
    return {"plug": s["plug"], "exhaust_in": s["exhaust_in"], "rule": "NEC 250.140 4-wire 14-30 cord"}


def build_dehumidifier(aid, p):
    s = ITEMS[aid]
    w, d, h = dims(aid)
    fin, dark = _fin(s["finish"]), _fin("black")
    p.add(IK.rb("Body_Cabinet", (w, d, h - 1.6), (0, 0, 1.6 + (h - 1.6) / 2), fin, bevel=0.18))
    p.add(IK.rb("Water_Bucket", (w - 1.2, 1.2, h * 0.38), (0, -d / 2 - 0.3, 2.4 + h * 0.19), _m("Bucket_Gray", (0.6, 0.62, 0.65), 0.4), bevel=0.2))
    p.add(IK.tube("Bucket_Handle", [(-3.0, -d / 2 - 1.0, h * 0.5), (3.0, -d / 2 - 1.0, h * 0.5)], 0.35, dark, segs=16))
    p.add(IK.rb("Control_Panel", (w - 3.0, d * 0.4, 0.4), (0, -d / 2 + d * 0.25, h + 0.1), dark, bevel=0.2))
    p.add(IK.rb("Intake_Grille", (w - 2.0, 0.4, h * 0.45), (0, d / 2 + 0.1, h * 0.55), _fin("galv"), bevel=0.15))
    p.add(slots("Intake_Grille_Slots", [(x, z) for x in [-w / 2 + 2.0 + i * 1.0 for i in range(int(w - 3))] for z in (h * 0.42, h * 0.55, h * 0.68)], (0.4, 2.6), dark, d / 2 + 0.32))
    p.add(slots("Outlet_Louver", [(x, y) for x in [-w / 2 + 2.0 + i * 1.0 for i in range(int(w - 3))] for y in (d * 0.2,)], (0.4, d * 0.4), dark, h + 0.01, normal="-Z"))
    p.add(IK.tube("Carry_Handle", [(-3.0, d / 2 - 2.0, h - 0.2), (3.0, d / 2 - 2.0, h - 0.2)], 0.45, dark, segs=16))
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        p.add(IK.disc(f"Caster_{i}", (sx * (w / 2 - 1.8) - sx * 0.4, sy * (d / 2 - 1.8), 0.8), 0.8, 0.8, dark, axis="X", segs=32))
    p.add(IK.ly("Drain_Fitting", [(0, 0), (0.45, 0), (0.45, 1.0), (0, 1.0)], _fin("galv"), (w / 2 - 3.0, d / 2, 3.5), segs=32))
    p.port("Drain", (w / 2 - 3.0, d / 2 + 1.0, 3.5), "continuous drain (garden hose thread)", None)
    cord(p, -w / 2 + 3, d / 2, 6.0, s["plug"])
    return {"plug": s["plug"], "pints_day": s["pints_day"]}


def build_furnace(aid, p):
    s = ITEMS[aid]
    w, d, h = dims(aid)
    fin, dark, pvc, iron = _fin(s["finish"]), _fin("black"), _fin("pvc"), _m("Black_Iron", (0.12, 0.12, 0.12), 0.5, 0.6)
    p.add(IK.rb("Furnace_Cabinet", (w, d, h), (0, 0, h / 2), fin, bevel=0.08))
    p.add(IK.rb("Burner_Door", (w - 1.0, 0.6, h * 0.42), (0, -d / 2 - 0.25, h * 0.75), fin, bevel=0.1))
    p.add(IK.rb("Blower_Door", (w - 1.0, 0.6, h * 0.45), (0, -d / 2 - 0.25, h * 0.27), fin, bevel=0.1))
    p.add(slots("Blower_Door_Louver", [(x, z) for x in [-w / 2 + 2.0 + i * 1.2 for i in range(int((w - 4) / 1.2) + 1)] for z in (h * 0.36,)], (0.5, 3.0), dark, -d / 2 - 0.56))
    p.add(IK.merge("Door_Handle", [IK.bx("dh", (2.6, 0.5, 0.8), (0, -d / 2 - 0.7, z), dark, ease=0.2) for z in (h * 0.75 - 6.0, h * 0.27 + 6.0)]))
    p.add(IK.bx("Door_Safety_Switch", (1.0, 1.4, 1.6), (w / 2 - 2.0, -d / 2 + 1.2, h * 0.5), dark, ease=0.2))
    p.add(IK.rb("Rating_Plate", (5.0, 0.1, 3.0), (-w / 2 + 4.0, -d / 2 - 0.6, h * 0.92), _fin("white"), bevel=0.1))
    vr = s["vent_in"] / 2 + 0.19                                  # 2 in Sch 40 PVC OD 2.375
    for nm, sx in (("Vent_Pipe", -1), ("Intake_Pipe", 1)):    # 2 in PVC up each side of the cabinet to the roof / wall
        xs = sx * (w / 2 + 1.4)
        p.add(IK.tube(nm, [(sx * w / 2, d / 2 - 6.0, h * 0.6), (xs, d / 2 - 6.0, h * 0.6), (xs, d / 2 - 6.0, h + 14.0)], vr, pvc, segs=24))
        p.port(nm.replace("_Pipe", ""), (xs, d / 2 - 6.0, h + 14.0), "2 in PVC (Sch 40)", None)
    p.add(IK.tube("Condensate_Trap", [(-w / 2 - 0.2, -d / 2 + 6.0, h * 0.45), (-w / 2 - 1.6, -d / 2 + 6.0, h * 0.45), (-w / 2 - 1.6, -d / 2 + 6.0, h * 0.32),
                                       (-w / 2 - 1.6, -d / 2 + 9.0, h * 0.32), (-w / 2 - 1.6, -d / 2 + 9.0, 1.0)], 0.45, pvc, segs=16))
    p.port("Condensate", (-w / 2 - 1.6, -d / 2 + 9.0, 1.0), "3/4 in condensate to drain (IRC M1411.3)", None)
    gy = -d / 2 + 8.0
    gz = h * 0.72
    p.add(IK.tube("Gas_Pipe", [(w / 2, gy, gz), (w / 2 + 4.0, gy, gz), (w / 2 + 4.0, gy, h + 10.0)], 0.42, iron, segs=16))
    p.add(IK.bx("Gas_Shutoff", (1.4, 1.4, 2.0), (w / 2 + 4.0, gy, gz + 6.0), _fin("gas_yellow"), ease=0.3))
    p.add(IK.bx("Gas_Shutoff_Handle", (0.4, 3.0, 0.5), (w / 2 + 4.0, gy - 1.6, gz + 6.0), _fin("gas_yellow"), ease=0.15))
    p.add(IK.tube("Sediment_Trap", [(w / 2 + 4.0, gy, gz), (w / 2 + 4.0, gy, gz - 4.0)], 0.42, iron, segs=16))
    p.add(IK.lz("Sediment_Trap_Cap", [(0, 0), (0.55, 0), (0.55, 0.8), (0, 0.8)], iron, (w / 2 + 4.0, gy, gz - 4.8), segs=32))
    p.port("Gas", (w / 2 + 4.0, gy, h + 10.0), "1/2 in black iron + sediment trap (IRC G2419.4)", None)
    p.add(IK.bx("Junction_Box", (2.2, 2.0, 4.0), (w / 2 + 1.0, gy + 6.0, h * 0.55), _fin("galv"), ease=0.2))
    p.add(IK.bx("Service_Switch", (2.6, 1.6, 4.2), (w / 2 + 1.0, gy + 10.0, h * 0.55), _fin("galv"), ease=0.2))
    p.add(IK.bx("Service_Switch_Toggle", (0.4, 0.6, 1.0), (w / 2 + 2.6, gy + 10.0, h * 0.57), dark, ease=0.1))
    p.add(IK.rb("Filter_Rack", (1.4, d - 2.0, 18.0), (-w / 2 - 0.7, 0, 10.0), fin, bevel=0.1))
    p.add(IK.rb("Filter_Media", (0.6, d - 4.0, 16.0), (-w / 2 - 1.0, 0, 10.0), _m("Filter_Pleat", (0.92, 0.92, 0.88), 0.9), bevel=0.15))
    p.port("Supply_Plenum", (0, 0, h), "17.5 x 21 in supply to the cased coil", None)
    p.port("Return", (-w / 2 - 1.4, 0, 10.0), "side return through the filter rack", None)
    return {"btu": s["btu"], "afue": s["afue"], "vent": "2 in PVC direct vent", "disconnect": "service switch within sight (NEC 422.31)"}


def build_coil(aid, p):
    s = ITEMS[aid]
    w, d, h = dims(aid)
    fin, cu, pvc, dark = _fin(s["finish"]), _fin("copper"), _fin("pvc"), _fin("black")
    p.add(IK.rb("Coil_Casing", (w, d, h), (0, 0, h / 2), fin, bevel=0.08))
    p.add(IK.rb("Access_Panel", (w - 1.6, 0.4, h - 3.0), (0, -d / 2 - 0.15, h / 2 + 0.5), fin, bevel=0.1))
    p.add(IK.merge("Panel_Screws", [IK.disc("sc", (x, -d / 2 - 0.35, z), 0.2, 0.1, dark, axis="-Y", segs=32) for x in (-w / 2 + 1.5, w / 2 - 1.5) for z in (2.5, h - 1.5)]))
    p.add(IK.tube("Suction_Line_Stub", [(-2.0, -d / 2, h * 0.55), (-2.0, -d / 2 - 4.0, h * 0.55)], s["suction_od_in"] / 2, cu, segs=24))
    p.add(IK.tube("Liquid_Line_Stub", [(2.0, -d / 2, h * 0.45), (2.0, -d / 2 - 4.0, h * 0.45)], s["liquid_od_in"] / 2, cu, segs=16))
    p.add(IK.lz("Liquid_Line_Flare", [(0, 0), (0.35, 0), (0.35, 0.8), (0, 0.8)], _m("Brass", (0.8, 0.65, 0.3), 0.35, 0.9), (2.0, -d / 2 - 4.0, h * 0.45 - 0.4), segs=32))
    for nm, x in (("Primary", -w / 2 + 3.0), ("Secondary", w / 2 - 3.0)):
        p.add(IK.tube(f"Condensate_Drain_{nm}", [(x, -d / 2, 2.0), (x, -d / 2 - 2.5, 2.0)], 0.53, pvc, segs=16))
        p.port(f"Condensate_{nm}", (x, -d / 2 - 2.5, 2.0), "3/4 in PVC", None)
    p.add(IK.rb("Drain_Pan", (w - 1.6, d - 1.6, 1.6), (0, 0, 1.6), dark, bevel=0.15))
    for nm, sx in (("L", -1), ("R", 1)):
        slab = IK.rb(f"Coil_Slab_{nm}", (1.2, d - 3.0, h - 4.0), (sx * 3.0, 0, h / 2 + 0.8), cu, bevel=0.1)
        slab.rotation_euler = (0, math.radians(-22 * sx), 0)
        p.add(slab)
    p.port("Suction", (-2.0, -d / 2 - 4.0, h * 0.55), f"{s['suction_od_in']} in OD copper", None)
    p.port("Liquid", (2.0, -d / 2 - 4.0, h * 0.45), f"{s['liquid_od_in']} in OD copper", None)
    p.port("Furnace", (0, 0, 0), "sits on the furnace supply opening", None)
    return {"tons": s["tons"]}


# ------------------------------------------------------------------ wall + ceiling devices
def build_hood(aid, p):
    s = ITEMS[aid]
    w, d, t = s["size_in"]
    fin, dark = _fin(s["finish"]), _fin("black")
    p.add(IK.rb("Hood_Canopy", (w, d, t), (0, 0, t / 2), fin, bevel=0.1))
    p.add(IK.rb("Hood_Front_Lip", (w, 1.2, 2.2), (0, -d / 2 + 0.4, 1.1), fin, bevel=0.15))
    for nm, sx in (("L", -1), ("R", 1)):
        p.add(IK.rb(f"Baffle_Filter_{nm}", (w / 2 - 2.5, d - 7.0, 0.4), (sx * (w / 4 - 0.25), 1.5, -0.1), _fin("galv"), bevel=0.15))
        p.add(IK.disc(f"Hood_Light_{nm}", (sx * (w / 2 - 3.0), -d / 2 + 3.5, -0.15), 1.2, 0.3, _m("Lens", (1, 0.97, 0.88), 0.1, emission=(1, 0.95, 0.85, 1), emission_strength=1.5),
                      axis="Z", segs=32))
    for i in range(4):
        p.add(IK.bx(f"Control_Button_{i}", (1.0, 0.3, 0.6), (w / 2 - 8.0 + i * 1.6, -d / 2 - 0.25, 1.1), dark, ease=0.08))
    r = s["duct_in"] / 2
    p.add(IK.lz("Duct_Collar", [(0, 0), (r + 0.4, 0), (r + 0.4, 0.3), (r, 0.4), (r, 3.0), (0, 3.0)], _fin("galv"), (0, d / 2 - r - 2.0, t), segs=40))
    p.add(IK.lz("Backdraft_Damper", [(0, 0), (r - 0.1, 0), (r - 0.1, 0.08), (0, 0.08)], _fin("galv"), (0, d / 2 - r - 2.0, t + 3.05), segs=40))
    p.add(IK.merge("Cabinet_Screws", [IK.disc("sc", (x, y, t), 0.25, 0.1, _fin("galv"), axis="Z", segs=32) for x in (-w / 2 + 2, w / 2 - 2) for y in (-d / 2 + 3, d / 2 - 3)]))
    p.add(IK.bx("Wiring_Box", (3.0, 2.5, 1.5), (w / 2 - 5.0, d / 2 - 4.0, t + 0.75), _fin("galv"), ease=0.2))
    p.port("Duct", (0, d / 2 - r - 2.0, t + 3.0), f"{s['duct_in']} in round duct to outside (IRC M1503)", None)
    p.port("Power", (w / 2 - 5.0, d / 2 - 4.0, t + 1.5), "120 V hard-wired", None)
    return {"cfm": s["cfm"], "above_cooktop_in": s["above_cooktop_in"], "mount": "under the 30 in wall cabinet"}


def build_return_grille(aid, p):
    s = ITEMS[aid]
    fw, fh, ft = s["filter_in"]
    fin, dark = _fin(s["finish"]), _fin("black")
    W, H = fh + 2.5, fw + 2.5                                     # 25 wide x 20 tall opening + 1.25 in flange
    p.add(IK.rb("Grille_Frame", (W, 0.8, H), (0, -0.4, H / 2), fin, bevel=0.12))
    p.add(IK.rb("Grille_Door", (W - 2.4, 0.5, H - 2.4), (0, -0.95, H / 2), fin, bevel=0.12))
    for i in range(12):
        lv = IK.rb(f"Louver_{i}", (W - 3.4, 0.12, 1.3), (0, -1.3, 2.2 + i * (H - 4.4) / 11), fin, bevel=0.2)
        lv.rotation_euler = (math.radians(40), 0, 0)
        p.add(lv)
    p.add(IK.bx("Door_Hinge", (W - 6.0, 0.4, 0.4), (0, -1.0, 1.4), fin, ease=0.1))
    for nm, sx in (("L", -1), ("R", 1)):
        p.add(IK.disc(f"Door_Latch_{nm}", (sx * (W / 2 - 3.0), -1.2, H - 1.6), 0.45, 0.25, dark, axis="-Y", segs=32))
    p.add(IK.rb("Filter_Media", (fh - 0.6, ft, fw - 0.6), (0, ft / 2 + 0.2, H / 2), _m("Filter_Pleat", (0.92, 0.92, 0.88), 0.9), bevel=0.15))
    p.add(IK.rb("Filter_Frame", (fh, ft + 0.1, fw), (0, ft / 2 + 0.2, H / 2), _m("Filter_Board", (0.72, 0.6, 0.42), 0.8), bevel=0.05))
    p.add(IK.merge("Frame_Screws", [IK.disc("sc", (x, -0.85, z), 0.2, 0.08, _fin("galv"), axis="-Y", segs=32) for x in (-W / 2 + 0.6, W / 2 - 0.6) for z in (0.6, H - 0.6)]))
    p.port("Return_Duct", (0, ft + 0.5, H / 2), "return boot behind the grille", None)
    return {"filter_in": s["filter_in"], "mount": "wall or ceiling, hinged face down"}


def build_thermostat(aid, p):
    s = ITEMS[aid]
    w, t, h = s["size_in"]
    fin, glass = _fin(s["finish"]), _m("Display_Glass", (0.06, 0.08, 0.1), 0.05, 0.2)
    p.add(IK.rb("Wall_Plate", (w + 0.6, 0.25, h + 0.6), (0, -0.125, h / 2 + 0.3), _fin("white"), bevel=0.25))
    p.add(IK.rb("Thermostat_Body", (w, t - 0.25, h), (0, -0.25 - (t - 0.25) / 2, h / 2 + 0.3), fin, bevel=0.3))
    p.add(IK.rb("Display", (w - 0.8, 0.08, h - 0.8), (0, -t - 0.02, h / 2 + 0.3), glass, bevel=0.3))
    for i, term in enumerate(s["terminals"]):
        p.add(IK.bx(f"Terminal_{term}", (0.35, 0.2, 0.3), (-0.9 + i * 0.45, -0.35, h * 0.35), _m("Term", (0.85, 0.85, 0.85), 0.3, 0.9), ease=0.05))
    p.add(IK.merge("Plate_Screws", [IK.disc("sc", (0, -0.25, z), 0.12, 0.06, _fin("galv"), axis="-Y", segs=32) for z in (0.55, h + 0.05)]))
    p.port("Wires", (0, 0, h * 0.35), "18/5 thermostat cable (R C W Y G)", None)
    return {"aff_in": s["aff_in"], "terminals": s["terminals"]}


def build_bath_fan(aid, p):
    s = ITEMS[aid]
    gw, gd = s["grille_in"]
    fin, galv = _fin(s["finish"]), _fin("galv")
    hz = 0.8
    p.add(IK.rb("Fan_Grille", (gw, gd, 0.8), (0, 0, 0.4), fin, bevel=0.2))
    p.add(IK.merge("Grille_Louvers", [IK.bx("lv", (gw - 2.0, 0.25, 0.3), (0, -gd / 2 + 1.4 + i * (gd - 2.8) / 8, -0.05), fin, ease=0.08) for i in range(9)]))
    p.add(IK.rb("Fan_Housing", (8.0, 8.0, 6.0), (0, 0, hz + 3.0), galv, bevel=0.08))
    p.add(IK.lz("Blower_Wheel", [(0, 0), (2.4, 0), (2.4, 2.4), (0, 2.4)], _fin("black"), (0, 0, hz + 1.2), segs=32))
    r = s["duct_in"] / 2
    p.add(IK.lx("Duct_Collar", [(0, 0), (r + 0.3, 0), (r, 0.3), (r, 2.5), (0, 2.5)], galv, (4.0, 0, hz + 3.0), segs=40))
    p.add(IK.lx("Backdraft_Damper", [(0, 0), (r - 0.1, 0), (r - 0.1, 0.08), (0, 0.08)], galv, (6.45, 0, hz + 3.0), segs=40))
    for nm, sy in (("F", -1), ("B", 1)):
        p.add(IK.bx(f"Joist_Bracket_{nm}", (14.5, 0.08, 1.4), (0, sy * 4.05, hz + 5.0), galv, ease=0.03))
    p.add(IK.merge("Grille_Spring", [IK.tube("sp", [(x, 0, 0.8), (x, 0, hz + 2.0)], 0.06, galv, segs=12) for x in (-2.0, 2.0)]))
    p.port("Duct", (6.5, 0, hz + 3.0), f"{s['duct_in']} in duct to outside (IRC M1505)", None)
    p.port("Power", (-4.0, 0, hz + 3.0), "120 V on a timer switch", None)
    return {"cfm": s["cfm"], "rule": "IRC M1505.4 50 CFM intermittent min; 80 CFM listed"}


BUILDERS = {"fridge": build_fridge, "range_gas": build_range_gas, "dishwasher": build_dishwasher, "washer": build_washer, "dryer": build_dryer,
            "dehumidifier": build_dehumidifier, "furnace": build_furnace, "coil": build_coil, "hood": build_hood,
            "return_grille": build_return_grille, "thermostat": build_thermostat, "bath_fan": build_bath_fan}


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
    root.location.z = -lo[2]
    hi[2] -= lo[2]
    lo[2] = 0.0
    finish(root, aid, tuple(hi[i] - lo[i] for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    fam = s["family"]
    sheet = {"factory": FACTORY, "family": fam, "ports": p.ports,
             "origin": "wall plane y = 0, front -Y" if fam in WALL else ("ceiling device, lowest face on z = 0" if fam in CEILING else "rests on z = 0, front -Y"),
             "standards": ["appliance_standards.items", AS["_sources"][s["source"]]]}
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
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} appliances.")


if __name__ == "__main__":
    main()
