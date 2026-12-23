"""
Hearth & Beam - household goods factory (demo wave 2 starter home, owner 2026-12-22; golden rule G1). Generic archetypes,
no makes or logos (L2). Sizes: assets/standards/household_standards.json (ADA 604.7 / 603.3 / 308, NFPA 10, UL 1017,
trade sizes for cleaning, laundry, storage, books and mats). Shared inch kit (IK) geometry, inches -> feet.

Wall items: back on the wall plane y = 0, front toward -Y (mount height lives in the product sheet). Floor / surface items
rest on z = 0. Every product is lifted so its lowest point sits on z = 0, origin at the footprint centre.

ID TABLE (script_declares_asset needs the literals):
  "bath_towel_bar" "bath_towel_ring" "bath_tp_holder" "home_bath_accessory_set" "home_mirror_vanity_20" "home_bath_mat"
  "home_mat_welcome" "clean_broom" "clean_dustpan" "clean_mop_bucket" "clean_caddy" "clean_vacuum_upright" "home_hamper"
  "home_laundry_basket" "home_ironing_board" "home_storage_bin_set" "home_toy_bin_set" "home_shoe_rack" "home_coat_hooks"
  "home_closet_rod_shelf" "home_pegboard_tools" "home_trash_recycle_pullout" "home_books_row" "home_centerpiece_bowl"
  "home_fire_extinguisher" "home_rug_9x12" "home_curtain_set" "home_shower_curtain_set" "home_kitchen_counter_set"
  "home_smart_hub" "home_toy_floor_set"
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
import cords  # noqa: E402
from lathe import lathe  # noqa: E402  (shared cord + plug kit: one fix lands on every corded product)
sys.path.append(SCRIPT_DIR)
import build_factory_linen as LIN  # noqa: E402  (R1: rug + curtain shapes come from the linen line)

FACTORY = "household"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
HS = json.load(open(os.path.join(ROOT, "assets/standards/household_standards.json"), encoding="utf-8"))
ITEMS = HS["items"]
COL = HS["colors"]
IDS = list(ITEMS)
PRODUCTS = {a: a for a in IDS}
WALL = {"curtains", "shower_curtain", "towel_bar", "towel_ring", "tp_holder", "vanity_mirror", "coat_hooks", "closet", "pegboard", "extinguisher"}


_MATS = {}


def _m(name, rgb, r=0.5, metal=0.0, **kw):
    """One material per name per product (reset with the scene in build())."""
    key = f"HH_{name}"
    if key not in _MATS:
        _MATS[key] = make_mat(key, (*rgb, 1), roughness=r, metallic=metal, **kw)
    return _MATS[key]


def _c(key, r=0.5, metal=0.0):
    return _m(key, COL[key], r, metal)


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

    def socket(self, name, at_in):
        self.parts.append(add_empty(f"Socket_{name}", tuple(v * IN for v in at_in)))


def circ(c, R, n=48, plane="XZ", a0=0.0, a1=2 * math.pi):
    """Points on a circle / arc (inches) in a principal plane, centre c."""
    out = []
    for k in range(n + 1):
        t = a0 + (a1 - a0) * k / n
        u, v = R * math.cos(t), R * math.sin(t)
        out.append({"XZ": (c[0] + u, c[1], c[2] + v), "XY": (c[0] + u, c[1] + v, c[2]), "YZ": (c[0], c[1] + u, c[2] + v)}[plane])
    return out


def quads(name, centers, size, mat, y):
    """Many tiny flat quads facing -Y in one mesh (pegboard holes, vent slots): 2 tris each, area is tiny."""
    bm = bmesh.new()
    hx, hz = size[0] / 2 * IN, size[1] / 2 * IN
    for x, z in centers:
        x, z = x * IN, z * IN
        vs = [bm.verts.new((x - hx, y * IN, z - hz)), bm.verts.new((x + hx, y * IN, z - hz)),
              bm.verts.new((x + hx, y * IN, z + hz)), bm.verts.new((x - hx, y * IN, z + hz))]
        bm.faces.new(vs)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def dimples(name, centers, r, depth, mat, y):
    """Holes as shallow recessed fans (6 tris each) facing -Y: the centre sits back by depth, so vertex normals tilt and
    the part shades smooth (flat single quads re-import as flat faces and fail the smooth gate)."""
    bm = bmesh.new()
    for x, z in centers:
        c = bm.verts.new((x * IN, (y + depth) * IN, z * IN))
        ring = [bm.verts.new(((x + r * math.cos(a)) * IN, y * IN, (z + r * math.sin(a)) * IN)) for a in (2 * math.pi * k / 6 for k in range(6))]
        for k in range(6):
            bm.faces.new((c, ring[(k + 1) % 6], ring[k]))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def ball(name, r, at, mat, squash=1.0, rings=8):
    """Sphere (squashed in z) lathed from a true arc profile: already round, so no corner fillet pass (about half the tris)."""
    from lathe import lathe as _lathe
    prof = [(r * math.sin(math.pi * k / rings) * IN, r * squash * (1 - math.cos(math.pi * k / rings)) * IN) for k in range(rings + 1)]
    ob = _lathe(name, prof, mat, segs=32)
    ob.location = tuple(a * IN for a in at)
    return ob


# ------------------------------------------------------------------ bath hardware
def build_towel_bar(aid, p):
    s = ITEMS[aid]
    fin = _c(s["finish"], 0.3, 0.9)
    L, r, pj = s["length_in"], s["bar_dia_in"] / 2, s["projection_in"]
    zc = 1.4
    for nm, x in (("L", -L / 2), ("R", L / 2)):
        p.add(IK.disc(f"Flange_{nm}", (x, 0, zc), 1.35, 0.55, fin, axis="-Y", segs=40))
        p.add(IK.tube(f"Post_{nm}", [(x, -0.5, zc), (x, -pj, zc)], 0.42, fin, segs=24))
        p.add(IK.disc(f"Set_Screw_{nm}", (x, -0.3, zc - 1.38), 0.09, 0.08, _c("black"), axis="Z", segs=32))
    p.add(IK.tube("Towel_Bar", [(-L / 2, -pj + 0.1, zc), (L / 2, -pj + 0.1, zc)], r, fin, segs=24))
    return {"mount_aff_in": s["mount_aff_in"], "length_in": L}


def build_towel_ring(aid, p):
    s = ITEMS[aid]
    fin = _c(s["finish"], 0.3, 0.9)
    R = s["ring_dia_in"] / 2
    zc = 2 * R + 1.6
    p.add(IK.disc("Flange", (0, 0, zc), 1.2, 0.55, fin, axis="-Y", segs=40))
    p.add(IK.tube("Ring_Arm", [(0, -0.5, zc), (0, -1.9, zc)], 0.32, fin, segs=24))
    p.add(IK.bx("Ring_Hinge", (0.9, 0.7, 0.9), (0, -2.0, zc - 0.5), fin, ease=0.2))
    p.add(IK.disc("Set_Screw", (0, -0.3, zc - 1.23), 0.09, 0.08, _c("black"), axis="Z", segs=32))
    p.add(IK.tube("Towel_Ring", circ((0, -2.0, zc - 0.95 - R), R, 48), 0.28, fin, segs=16))
    return {"mount_aff_in": s["mount_aff_in"]}


def build_tp_holder(aid, p):
    s = ITEMS[aid]
    fin = _c(s["finish"], 0.3, 0.9)
    paper = _m("Paper_White", (0.96, 0.96, 0.94), 0.9)
    core = _m("Paper_Core", (0.62, 0.48, 0.32), 0.85)
    rr, rw = s["roll_dia_in"] / 2, s["roll_w_in"]
    yc, zc = -(rr + 1.0), rr + 0.2
    for nm, x in (("L", -(rw / 2 + 0.55)), ("R", rw / 2 + 0.55)):
        p.add(IK.disc(f"Flange_{nm}", (x, 0, zc), 1.1, 0.5, fin, axis="-Y", segs=40))
        p.add(IK.tube(f"Arm_{nm}", [(x, -0.45, zc), (x, yc, zc)], 0.3, fin, segs=24))
    p.add(IK.tube("Spring_Roller", [(-(rw / 2 + 0.55), yc, zc), (rw / 2 + 0.55, yc, zc)], 0.32, fin, segs=24))
    p.add(IK.lx("Paper_Roll", [(0, -rw / 2), (rr, -rw / 2), (rr, rw / 2), (0, rw / 2)], paper, (0, yc, zc), segs=48))
    p.add(IK.disc("Paper_Core_L", (-rw / 2 - 0.01, yc, zc), 0.82, 0.04, core, axis="-X", segs=32))
    p.add(IK.disc("Paper_Core_R", (rw / 2 + 0.01, yc, zc), 0.82, 0.04, core, axis="X", segs=32))
    return {"mount_aff_in": s["mount_aff_in"], "front_of_wc_in": s["front_of_wc_in"], "rule": "ADA 604.7 7-9 in in front of the WC"}


def build_bath_set(aid, p):
    s = ITEMS[aid]
    cer = _c("white", 0.25)
    fin = _c("chrome", 0.2, 0.95)
    tw, td = s["tray_in"]
    p.add(IK.rb("Tray", (tw, td, 0.6), (0, 0, 0.3), cer, bevel=0.2))
    p.add(IK.lz("Soap_Dispenser", [(0, 0), (1.35, 0), (1.45, 4.6), (1.0, 5.4), (0.45, 5.6), (0, 5.6)], cer, (-3.8, 0, 0.6), segs=40))
    p.add(IK.lz("Pump_Neck", [(0, 0), (0.42, 0), (0.42, 1.0), (0.6, 1.1), (0.6, 1.5), (0, 1.5)], fin, (-3.8, 0, 6.15), segs=32))
    p.add(IK.tube("Pump_Spout", [(-3.8, 0, 7.4), (-3.8, -1.2, 7.4), (-3.8, -1.5, 7.1)], 0.16, fin, segs=16))
    p.add(IK.lz("Toothbrush_Holder", [(0, 0), (1.3, 0), (1.45, 3.8), (1.25, 4.0), (0, 4.0)], cer, (0, 0, 0.6), segs=40))
    for i, dx in enumerate((-0.45, 0.45)):
        p.add(IK.tube(f"Toothbrush_{i}", [(dx, 0, 3.5), (dx * 1.6, 0.2, 10.5)], 0.22, _m(f"Brush_{i}", ((0.3, 0.6, 0.9), (0.9, 0.5, 0.6))[i], 0.4), segs=16))
    p.add(IK.lz("Tumbler", [(0, 0), (1.25, 0), (1.5, 4.0), (0, 4.0)], cer, (3.8, 0, 0.6), segs=40))
    p.socket("ItemPlace", (0, 0, 0.6))
    return {"pieces": ["tray", "soap dispenser", "toothbrush holder", "tumbler"]}


def build_vanity_mirror(aid, p):
    s = ITEMS[aid]
    w, h = s["size_in"]
    glass = _m("Mirror_Glass", (0.9, 0.93, 0.95), 0.04, 0.96)
    fin = _c("chrome", 0.2, 0.95)
    p.add(IK.rb("Mirror_Glass", (w, s["glass_in"], h), (0, -0.25, h / 2 + 0.4), glass, bevel=0.12))
    for i, (x, z, nm) in enumerate(((-w / 4, 0.2, "Bottom"), (w / 4, 0.2, "Bottom"), (-w / 4, h + 0.6, "Top"), (w / 4, h + 0.6, "Top"))):
        p.add(IK.bx(f"Mirror_Clip_{nm}_{i}", (1.2, 0.6, 0.55), (x, -0.25, z), fin, ease=0.15))
    bottom = s["mount_aff_in"] - h / 2
    return {"mount_aff_in": s["mount_aff_in"], "glass_bottom_aff_in": bottom, "rule": f"ADA 603.3 bottom <= {s['bottom_max_aff_in']} in"
            if bottom <= s["bottom_max_aff_in"] else "decorative (not the accessible mirror)"}


def build_mat(aid, p):
    s = ITEMS[aid]
    w, l = s["size_in"]
    t = s["pile_in"]
    body = _c(s["color"], 0.95)
    rub = _c("black", 0.8)
    p.add(IK.rb("Backing_NonSlip", (l, w, 0.12), (0, 0, 0.06), rub, bevel=0.3))
    p.add(IK.rb("Body_Mat", (l - 0.6, w - 0.6, t), (0, 0, 0.1 + t / 2), body, bevel=0.35))
    edge = []
    for (sx, sy, x, y) in ((l, 0.6, 0, -w / 2 + 0.3), (l, 0.6, 0, w / 2 - 0.3), (0.6, w - 1.2, -l / 2 + 0.3, 0), (0.6, w - 1.2, l / 2 - 0.3, 0)):
        edge.append(IK.bx("e", (sx, sy, t * 0.8), (x, y, 0.1 + t * 0.4), rub if s["color"] == "coir" else body, ease=0.12))
    p.add(IK.merge("Edge_Binding", edge))
    return {"size_in": [w, l]}


# ------------------------------------------------------------------ cleaning
def build_broom(aid, p):
    s = ITEMS[aid]
    hw = s["head_w_in"]
    r = s["handle_dia_in"] / 2
    bristle = _m("Bristle_Poly", (0.75, 0.2, 0.15), 0.8)
    head = _c("poly_gray", 0.5)
    wood = _c("wood", 0.55)
    y0 = -s["overall_in"] / 2
    p.add(IK.prism("Bristles", [(-hw / 2, y0 + 6.5), (hw / 2, y0 + 6.5), (hw / 2, y0 + 1.5), (-hw / 2, y0)], 0.0, 1.6, bristle, bevel=0.15))
    p.add(IK.bx("Broom_Head", (hw + 0.4, 2.0, 2.2), (0, y0 + 7.4, 1.1), head, ease=0.35))
    p.add(IK.tube("Handle_Ferrule", [(0, y0 + 8.3, 1.1), (0, y0 + 10.5, 1.1)], r + 0.12, head, segs=24))
    p.add(IK.tube("Broom_Handle", [(0, y0 + 8.4, 1.1), (0, -y0 - 1.2, 1.1)], r, wood, segs=24))
    p.add(IK.ly("Hang_Cap", [(0, 0), (r + 0.1, 0), (r + 0.1, 0.9), (0, 1.3)], head, (0, -y0 - 1.3, 1.1), segs=32))
    return {"overall_in": s["overall_in"]}


def build_dustpan(aid, p):
    s = ITEMS[aid]
    w = s["width_in"]
    pan = _c("poly_gray", 0.5)
    rub = _c("black", 0.8)
    p.add(IK.rb("Pan_Floor", (w, 9.0, 0.16), (0, -4.5, 0.08), pan, bevel=0.15))
    p.add(IK.rb("Pan_Back", (w, 0.2, 3.6), (0, 0, 1.8), pan, bevel=0.15))
    for nm, x in (("L", -w / 2 + 0.1), ("R", w / 2 - 0.1)):
        p.add(IK.bx(f"Pan_Side_{nm}", (0.2, 9.0, 1.6), (x, -4.5, 0.8), pan, ease=0.08))
    p.add(IK.bx("Pan_Lip", (w - 0.2, 0.6, 0.12), (0, -9.25, 0.06), rub, ease=0.05))
    p.add(IK.tube("Dustpan_Handle", [(0, -0.2, 3.4), (0, -0.9, 12.0), (0, -1.8, s["handle_in"])], 0.45, pan, segs=24))
    p.add(IK.bx("Handle_Grip", (1.4, 1.0, 2.0), (0, -1.8, s["handle_in"] + 0.6), rub, ease=0.3))
    return {"width_in": w}


def build_mop_bucket(aid, p):
    s = ITEMS[aid]
    R, H = s["bucket_dia_in"] / 2, s["bucket_h_in"]
    poly = _c("poly_yellow", 0.45)
    steel = _c("chrome", 0.3, 0.9)
    water = _m("Water_Gray", (0.45, 0.5, 0.52), 0.1)
    p.add(IK.lz("Bucket_Shell", [(0, 0), (R - 0.9, 0), (R, H), (R + 0.3, H + 0.2), (R - 0.4, H + 0.2), (R - 1.4, 0.6), (0, 0.6)], poly, (0, 0, 0), segs=48))
    p.add(IK.lz("Water", [(0, 0), (R - 1.0, 0), (R - 1.0, 0.1), (0, 0.1)], water, (0, 0, H * 0.45), segs=40))
    p.add(IK.tube("Bucket_Bail", circ((0, 0, H - 1.5), R + 0.25, 32, "XZ", 0.0, math.pi), 0.16, steel, segs=12))
    p.add(IK.rb("Wringer_Basket", (6.0, 4.5, 5.0), (0, -R + 2.6, H + 1.6), _c("poly_gray", 0.5), bevel=0.15))
    p.add(IK.tube("Wringer_Lever", [(2.6, -R + 1.0, H + 3.8), (2.6, -R - 2.5, H + 6.5)], 0.3, steel, segs=16))
    p.add(IK.tube("Mop_Handle", [(0, 1.0, 2.5), (0, 6.0, s["mop_in"] - 2)], 0.47, steel, segs=24))
    p.add(IK.lz("Mop_Head", [(0, 0), (2.6, 0), (2.4, 3.5), (0.8, 4.5), (0, 4.5)], _m("Mop_Cotton", (0.9, 0.88, 0.82), 0.95), (0, 0.6, 0.7), segs=32))
    return {"bucket_qt": round(math.pi * R * R * H / 57.75), "mop_in": s["mop_in"]}


def build_caddy(aid, p):
    s = ITEMS[aid]
    w, d, h = s["size_in"]
    poly = _c("poly_blue", 0.45)
    p.add(IK.rb("Caddy_Floor", (w, d, 0.4), (0, 0, 0.2), poly, bevel=0.15))
    walls = [IK.bx("w", (w, 0.3, h), (0, sy * (d / 2 - 0.15), h / 2), poly, ease=0.1) for sy in (-1, 1)]
    walls += [IK.bx("w", (0.3, d - 0.6, h), (sx * (w / 2 - 0.15), 0, h / 2), poly, ease=0.1) for sx in (-1, 1)]
    p.add(IK.merge("Caddy_Walls", walls))
    p.add(IK.rb("Caddy_Divider", (w - 0.6, 0.35, s["handle_h_in"]), (0, 0, s["handle_h_in"] / 2), poly, bevel=0.12))
    p.add(IK.tube("Caddy_Handle", [(-w / 2 + 2.5, 0, s["handle_h_in"]), (w / 2 - 2.5, 0, s["handle_h_in"])], 0.55, poly, segs=24))
    for i, (x, col) in enumerate(((-4.0, (0.3, 0.75, 0.9)), (-0.6, (0.95, 0.85, 0.3)))):
        b = _m(f"Bottle_{i}", col, 0.3)
        p.add(IK.lz(f"Spray_Bottle_{i}", [(0, 0), (1.3, 0), (1.35, 6.0), (0.6, 7.2), (0.45, 7.8), (0, 7.8)], b, (x, -2.0, 0.4), segs=40))
        p.add(IK.bx(f"Trigger_Head_{i}", (1.0, 2.0, 1.4), (x, -2.4, 9.0), _c("white", 0.4), ease=0.25))
        p.add(IK.bx(f"Trigger_{i}", (0.4, 0.4, 1.3), (x, -3.0, 7.9), _c("white", 0.4), ease=0.1))
    p.add(IK.lz("Cleaner_Jug", [(0, 0), (1.7, 0), (1.75, 6.5), (0.7, 7.6), (0, 7.6)], _m("Jug_Green", (0.35, 0.7, 0.4), 0.35), (4.0, -2.0, 0.4), segs=40))
    p.add(IK.rb("Sponge", (4.0, 2.6, 1.5), (-3.0, 2.3, 1.15), _m("Sponge_Yellow", (0.95, 0.85, 0.35), 0.9), bevel=0.25))
    p.add(IK.rb("Scrub_Brush", (5.0, 2.0, 1.0), (3.0, 2.3, 1.7), _c("wood", 0.55), bevel=0.25))
    p.add(IK.rb("Scrub_Brush_Bristles", (4.6, 1.7, 0.9), (3.0, 2.3, 0.85), _m("Bristle_White", (0.9, 0.9, 0.86), 0.8), bevel=0.15))
    return {"size_in": s["size_in"]}


def build_vacuum(aid, p):
    s = ITEMS[aid]
    shell = _m("Vac_Shell", (0.45, 0.22, 0.6), 0.35)
    dark = _c("black", 0.5)
    clear = _m("Dust_Cup_Clear", (0.75, 0.82, 0.85), 0.08)
    nw = s["nozzle_w_in"]
    p.add(IK.rb("Nozzle_Head", (nw, 10.0, 3.2), (0, -4.0, 1.9), shell, bevel=0.22))
    p.add(IK.bx("Brushroll_Bumper", (nw + 0.2, 0.8, 1.6), (0, -9.2, 1.3), dark, ease=0.3))
    for nm, x in (("L", -5.2), ("R", 5.2)):
        p.add(IK.disc(f"Wheel_{nm}", (x + (-0.6 if x < 0 else 0.6), 2.0, 2.2), 2.2, 1.2, dark, axis="X" if x > 0 else "-X", segs=40))
    p.add(IK.rb("Motor_Body", (8.0, 7.0, 13.0), (0, 1.0, 9.5), shell, bevel=0.25))
    p.add(IK.lz("Dust_Cup", [(0, 0), (2.9, 0), (3.0, 9.0), (0, 9.0)], clear, (0, -3.2, 5.0), segs=40))
    p.add(IK.tube("Handle_Tube", [(0, 2.5, 16.0), (0, 3.6, s["height_in"] - 4.0)], 0.6, _c("chrome", 0.3, 0.9), segs=24))
    p.add(IK.tube("Handle_Grip", circ((0, 3.6, s["height_in"] - 2.0), 2.0, 24, "YZ", -math.pi / 2, math.pi * 1.5), 0.55, dark, segs=16))
    for nm, z in (("Upper", 30.0), ("Lower", 18.0)):
        p.add(IK.bx(f"Cord_Hook_{nm}", (1.6, 1.4, 0.6), (0, 4.6, z), dark, ease=0.2))
    p.add(IK.tube("Power_Cord", [(-0.5, 4.9, 18.4), (-0.5, 5.1, 29.6), (0.5, 5.1, 29.6), (0.5, 4.9, 18.4)], 0.22, dark, segs=12))
    p.add(IK.bx("Power_Cord_Plug", (1.1, 0.8, 1.4), (0.6, 5.4, 17.0), dark, ease=0.2))
    p.add(IK.merge("Plug_Prong", [IK.fx("pr", (0.06, 0.25, 0.6), (0.6 + dx, 5.4, 15.9), _c("chrome", 0.3, 0.9)) for dx in (-0.25, 0.25)]))
    p.port("Plug", (0.6, 5.4, 15.6), s["plug"], "120 V 15 A cord-and-plug")
    return {"height_in": s["height_in"], "plug": s["plug"], "cord_storage": "upper + lower cord hooks"}


# ------------------------------------------------------------------ laundry
def build_hamper(aid, p):
    s = ITEMS[aid]
    w, d, h = s["size_in"]
    weave = _m("Hamper_Weave", (0.72, 0.6, 0.42), 0.9)
    p.add(IK.rb("Hamper_Body", (w, d, h - 1.4), (0, 0, (h - 1.4) / 2), weave, bevel=0.18))
    p.add(IK.rb("Hamper_Lid", (w + 0.5, d + 0.5, 1.4), (0, 0, h - 0.7), weave, bevel=0.3))
    p.add(IK.lz("Lid_Knob", [(0, 0), (0.8, 0), (0.9, 0.6), (0.5, 1.0), (0, 1.0)], _c("wood", 0.5), (0, 0, h), segs=32))
    for nm, x in (("L", -w / 2 - 0.3), ("R", w / 2 + 0.3)):
        p.add(IK.tube(f"Hamper_Handle_{nm}", [(x, -3.0, h - 4.5), (x * 1.04, 0, h - 3.8), (x, 3.0, h - 4.5)], 0.3, _c("wood", 0.5), segs=16))
    p.add(IK.rb("Liner_Cuff", (w - 0.6, d - 0.6, 1.0), (0, 0, h - 1.9), _m("Liner_Cotton", (0.9, 0.88, 0.84), 0.95), bevel=0.2))
    return {"size_in": s["size_in"]}


def build_laundry_basket(aid, p):
    s = ITEMS[aid]
    w, d, h = s["size_in"]
    poly = _c(s["color"], 0.45)
    p.add(IK.rb("Basket_Floor", (w - 1.0, d - 1.0, 0.4), (0, 0, 0.2), poly, bevel=0.15))
    walls = [IK.rb("w", (w, 0.35, h), (0, sy * (d / 2 - 0.18), h / 2), poly, bevel=0.1) for sy in (-1, 1)]
    walls += [IK.rb("w", (0.35, d - 0.7, h), (sx * (w / 2 - 0.18), 0, h / 2), poly, bevel=0.1) for sx in (-1, 1)]
    p.add(IK.merge("Basket_Walls", walls))
    rim = [IK.bx("r", (w + 0.5, 0.8, 0.6), (0, sy * (d / 2), h - 0.3), poly, ease=0.2) for sy in (-1, 1)]
    rim += [IK.bx("r", (0.8, d - 0.6, 0.6), (sx * (w / 2), 0, h - 0.3), poly, ease=0.2) for sx in (-1, 1)]
    p.add(IK.merge("Basket_Rim", rim))
    for nm, sx in (("L", -1), ("R", 1)):
        p.add(IK.tube(f"Basket_Handle_{nm}", [(sx * (w / 2 + 0.3), -3.0, h - 1.6), (sx * (w / 2 + 0.3), 3.0, h - 1.6)], 0.4, poly, segs=16))
    dark = _m("Slot_Shadow", (0.25, 0.25, 0.27), 0.9)
    slots = [(x, z) for x in [(-w / 2 + 2.5) + i * 2.2 for i in range(int((w - 5) / 2.2) + 1)] for z in (3.0, 5.5, 8.0)]
    p.add(quads("Vent_Slot_Front", slots, (0.6, 1.6), dark, -d / 2 - 0.01))
    return {"size_in": s["size_in"]}


def build_ironing_board(aid, p):
    s = ITEMS[aid]
    L, W = s["board_in"]
    zt = s["work_h_in"]
    steel = _c("chrome", 0.35, 0.85)
    cover = _m("Cover_Cotton", (0.55, 0.7, 0.8), 0.9)
    rub = _c("black", 0.8)
    pts = [(W / 2, L / 2), (-W / 2, L / 2)]                      # square tail at +Y, rounded nose at -Y
    pts += [(-W / 2, -L / 2 + 14)]
    for k in range(1, 12):
        a = math.pi * k / 12
        pts.append((-W / 2 * math.cos(a), -L / 2 + 14 - 14 * math.sin(a)))
    pts += [(W / 2, -L / 2 + 14)]
    p.add(IK.prism("Board_Deck", pts, zt - 1.0, 0.5, steel, bevel=0.1))
    p.add(IK.prism("Cover_Pad", [(x * 0.98, y * 0.985) for x, y in pts], zt - 0.5, 0.5, cover, bevel=0.2))
    for i, (yf, yt) in enumerate(((-17.0, 9.0), (17.0, -7.0))):
        for sx in (-1, 1):
            x = sx * (W / 2 - 2.0 - i * 1.2)
            p.add(IK.tube(f"Leg_{i}_{'L' if sx < 0 else 'R'}", [(x, yf, 0.6), (x, yt, zt - 1.1)], 0.45, steel, segs=16))
        xf = W / 2 - 2.0 - i * 1.2
        p.add(IK.tube(f"Foot_Bar_{i}", [(-xf, yf, 0.6), (xf, yf, 0.6)], 0.45, steel, segs=16))
        for sx in (-1, 1):
            p.add(IK.lx(f"Foot_Cap_{i}_{'L' if sx < 0 else 'R'}", [(0, 0), (0.62, 0), (0.62, 1.2), (0, 1.4)], rub,
                        (sx * xf - (1.2 if sx > 0 else -1.2) * 0 + (0.0), yf, 0.62), segs=32))
    p.add(IK.disc("Leg_Pivot", (W / 2 - 1.2, 1.0, zt * 0.46), 0.5, 0.3, steel, axis="X", segs=32))
    p.add(IK.bx("Height_Lever", (1.2, 4.0, 0.5), (0, -6.0, zt - 1.5), rub, ease=0.15))
    p.add(IK.tube("Iron_Rest", [(-4.5, L / 2, zt - 0.8), (-4.5, L / 2 + 6.0, zt - 0.8), (4.5, L / 2 + 6.0, zt - 0.8), (4.5, L / 2, zt - 0.8)], 0.25, steel, segs=12))
    return {"board_in": s["board_in"], "work_h_in": zt}


# ------------------------------------------------------------------ storage
def build_bin_stack(aid, p):
    s = ITEMS[aid]
    bw, bd, bh = s["bin_in"]
    body = _m("Bin_Clear", (0.78, 0.82, 0.84), 0.15)
    lids = [_c(k, 0.45) for k in ("poly_blue", "poly_green", "poly_red")]
    z = 0.0
    for i in range(s["count"]):
        p.add(IK.rb(f"Bin_Body_{i}", (bw, bd, bh), (0, 0, z + bh / 2), body, bevel=0.15))
        p.add(IK.rb(f"Bin_Lid_{i}", (bw + 0.6, bd + 0.6, 0.9), (0, 0, z + bh + 0.45), lids[i % 3], bevel=0.25))
        for nm, sx in (("L", -1), ("R", 1)):
            p.add(IK.bx(f"Bin_Latch_{i}_{nm}", (0.5, 3.0, 2.0), (sx * (bw / 2 + 0.35), 0, z + bh - 0.6), lids[i % 3], ease=0.2))
        z += bh + 0.9
    return {"count": s["count"], "bin_in": s["bin_in"]}


def build_toy_organizer(aid, p):
    s = ITEMS[aid]
    fw, fd, fh = s["frame_in"]
    wood = _c("white", 0.5)
    for nm, sx in (("L", -1), ("R", 1)):
        p.add(IK.rb(f"Frame_Side_{nm}", (0.75, fd, fh), (sx * (fw / 2 - 0.375), 0, fh / 2), wood, bevel=0.12))
    p.add(IK.rb("Frame_Top", (fw, fd, 0.75), (0, 0, fh - 0.375), wood, bevel=0.12))
    rows = s["bins"] // 2
    cols = [_c(k, 0.45) for k in ("poly_red", "poly_blue", "poly_yellow", "poly_green")]
    k = 0
    for r in range(rows):
        z = 1.0 + r * (fh - 1.5) / rows
        p.add(IK.rb(f"Frame_Shelf_{r}", (fw - 1.5, fd, 0.5), (0, 0, z), wood, bevel=0.1))
        for c in (-1, 1):
            p.add(IK.rb(f"Toy_Bin_{k}", (fw / 2 - 1.6, fd - 1.0, 5.5), (c * (fw / 4 - 0.35), -0.3, z + 3.0), cols[k % 4], bevel=0.2))
            k += 1
    return {"bins": s["bins"], "frame_in": s["frame_in"]}


def build_shoe_rack(aid, p):
    s = ITEMS[aid]
    w, d, h = s["size_in"]
    steel = _c("black", 0.45, 0.6)
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.add(IK.tube(f"Frame_Post_{'L' if sx < 0 else 'R'}{'F' if sy < 0 else 'B'}", [(sx * w / 2, sy * d / 2, 0.6), (sx * w / 2, sy * d / 2, h)], 0.4, steel, segs=16))
            p.add(IK.lz(f"Foot_Cap_{'L' if sx < 0 else 'R'}{'F' if sy < 0 else 'B'}", [(0, 0), (0.55, 0), (0.55, 0.8), (0, 0.8)], _c("black", 0.8), (sx * w / 2, sy * d / 2, 0), segs=32))
    for t in range(s["tiers"]):
        z = 2.5 + t * (h - 3.0) / max(1, s["tiers"] - 1)
        for j in range(3):
            y = -d / 2 + 1.0 + j * (d - 2.0) / 2
            p.add(IK.tube(f"Tier_Rail_{t}_{j}", [(-w / 2, y, z + (0.0 if t else 1.2 * (1 - j / 2))), (w / 2, y, z + (0.0 if t else 1.2 * (1 - j / 2)))], 0.32, steel, segs=16))
    return {"tiers": s["tiers"]}


def build_coat_hooks(aid, p):
    s = ITEMS[aid]
    rw, rh = s["rail_in"]
    wood = _c("wood", 0.5)
    iron = _c("black", 0.4, 0.7)
    p.add(IK.rb("Hook_Rail", (rw, 0.75, rh), (0, -0.375, rh / 2), wood, bevel=0.15))
    n = s["hooks"]
    for i in range(n):
        x = -rw / 2 + rw * (i + 0.5) / n
        p.add(IK.tube(f"Coat_Hook_{i}", [(x, -0.7, rh / 2 + 0.6), (x, -2.4, rh / 2 - 0.4), (x, -3.2, rh / 2 + 0.3), (x, -3.0, rh / 2 + 1.0)], 0.22, iron, segs=16))
        p.add(IK.tube(f"Hat_Hook_{i}", [(x, -0.7, rh / 2 + 1.2), (x, -1.6, rh / 2 + 2.6)], 0.18, iron, segs=16))
    for nm, x in (("L", -rw / 2 + 1.2), ("R", rw / 2 - 1.2)):
        p.add(IK.disc(f"Rail_Screw_{nm}", (x, -0.75, rh / 2), 0.2, 0.08, iron, axis="-Y", segs=32))
    return {"mount_aff_in": s["mount_aff_in"], "hooks": n}


def build_closet(aid, p):
    s = ITEMS[aid]
    L, D = s["length_in"], s["shelf_d_in"]
    rr, ry = s["rod_dia_in"] / 2, -s["rod_from_wall_in"]
    wood = _c("white", 0.5)
    steel = _c("chrome", 0.3, 0.9)
    z_rod = 8.0
    z_shelf = z_rod + 3.0
    p.add(IK.bx("Shelf_Cleat", (L, 0.75, 3.5), (0, -0.375, z_shelf - 1.75), wood, ease=0.15))
    p.add(IK.rb("Closet_Shelf", (L, D, 0.75), (0, -D / 2, z_shelf + 0.375), wood, bevel=0.12))
    for nm, x in (("L", -L / 2 + 2.0), ("R", L / 2 - 2.0)):
        p.add(IK.bx(f"Shelf_Bracket_{nm}", (0.9, 0.3, 10.0), (x, -0.15, z_shelf - 5.0), steel, ease=0.1))
        p.add(IK.tube(f"Bracket_Brace_{nm}", [(x, -0.3, 0.8), (x, -D + 0.8, z_shelf - 0.2)], 0.25, steel, segs=16))
        p.add(IK.tube(f"Rod_Saddle_{nm}", circ((x, ry, z_rod), rr + 0.2, 16, "YZ", math.pi, 2 * math.pi), 0.12, steel, segs=12))
    p.add(IK.tube("Closet_Rod", [(-L / 2, ry, z_rod), (L / 2, ry, z_rod)], rr, steel, segs=24))
    return {"rod_aff_in": s["rod_aff_in"], "rod_from_wall_in": s["rod_from_wall_in"], "shelf_d_in": D}


def build_pegboard(aid, p):
    s = ITEMS[aid]
    bw, bh = s["board_in"]
    board = _m("Pegboard_Hardboard", (0.62, 0.48, 0.34), 0.75)
    steel = _c("chrome", 0.35, 0.85)
    for i, z in enumerate((1.0, bh / 2, bh - 1.0)):
        p.add(IK.bx(f"Furring_Strip_{i}", (bw, 0.75, 1.5), (0, -0.375, z), _c("wood", 0.6), ease=0.1))
    p.add(IK.rb("Pegboard_Panel", (bw, 0.25, bh), (0, -0.875, bh / 2), board, bevel=0.3))
    pitch = s["hole_pitch_in"]
    holes = [(-bw / 2 + pitch * (i + 0.5), pitch * (j + 0.5)) for i in range(int(bw / pitch)) for j in range(int(bh / pitch))]
    p.add(dimples("Pegboard_Holes", holes, 0.125, 0.04, _m("Hole_Shadow", (0.08, 0.06, 0.05), 0.95), -1.005))
    for nm, (x, z) in (("TL", (-bw / 2 + 1.5, bh - 1.5)), ("TR", (bw / 2 - 1.5, bh - 1.5)), ("BL", (-bw / 2 + 1.5, 1.5)), ("BR", (bw / 2 - 1.5, 1.5))):
        p.add(IK.disc(f"Panel_Screw_{nm}", (x, -1.0, z), 0.2, 0.08, steel, axis="-Y", segs=32))
    hooks = (-18.5, -10.5, -2.5, 5.5, 12.5, 19.5)
    for i, x in enumerate(hooks):
        p.add(IK.tube(f"Peg_Hook_{i}", [(x, -0.9, 16.5), (x, -1.3, 16.0), (x, -3.6, 16.0), (x, -3.9, 16.6)], 0.09, steel, segs=12))
    red, wood = _c("poly_red", 0.45), _c("wood", 0.5)
    p.add(IK.tube("Tool_Hammer_Handle", [(-18.5, -3.0, 15.6), (-18.5, -3.0, 4.0)], 0.5, wood, segs=24))
    p.add(IK.bx("Tool_Hammer_Head", (4.8, 1.0, 1.1), (-18.5, -3.0, 16.3), steel, ease=0.25))
    p.add(IK.lz("Tool_Screwdriver", [(0, 0), (0.12, 0), (0.12, 4.0), (0.55, 4.2), (0.62, 7.5), (0.4, 8.0), (0, 8.0)], red, (-10.5, -3.0, 6.8), segs=32))
    # flat tools: outline drawn in (x, height), extruded toward the front, then stood up into the board plane (+90 deg X)
    for nm, outline, t, mat in (("Tool_Wrench", [(-2.8, 15.2), (-2.2, 15.2), (-2.2, 5.0), (-2.8, 5.0)], 0.35, steel),
                                ("Tool_Pliers", [(5.2, 15.4), (5.8, 15.4), (6.6, 8.0), (6.2, 7.8), (5.5, 12.0), (4.8, 7.8), (4.4, 8.0)], 0.4, red)):
        ob = IK.prism(nm, outline, 3.1, t, mat, bevel=0.08)
        ob.rotation_euler = (math.radians(90), 0, 0)
        p.add(ob)
    p.add(IK.rb("Tool_Tape", (3.0, 1.8, 3.0), (12.5, -3.0, 14.2), _c("poly_yellow", 0.45), bevel=0.3))
    p.add(IK.bx("Tool_Level", (14.0, 0.9, 1.6), (9.0, -1.6, 21.5), _c("poly_green", 0.45), ease=0.2))
    return {"mount_aff_in": s["mount_aff_in"], "hole_pitch_in": pitch}


def build_pullout(aid, p):
    s = ITEMS[aid]
    cw = s["cabinet_w_in"]
    steel = _c("chrome", 0.35, 0.85)
    poly = _c("white", 0.45)
    bl = _c("poly_blue", 0.45)
    fw, fd = cw - 1.5, 21.0
    p.add(IK.rb("Pullout_Frame", (fw - 1.2, fd, 0.6), (0, 0, 2.0), steel, bevel=0.1))
    for nm, sx in (("L", -1), ("R", 1)):
        p.add(IK.bx(f"Slide_{nm}", (0.5, fd, 1.75), (sx * (fw / 2 - 0.25), 0, 0.9), steel, ease=0.1))
    p.add(IK.rb("Door_Mount_Bracket", (fw - 2.0, 0.4, 8.0), (0, -fd / 2 - 0.2, 5.0), steel, bevel=0.08))
    for i, (nm, mat) in enumerate((("Bin_Trash", poly), ("Bin_Recycle", bl))):
        y = -fd / 4 + i * fd / 2
        p.add(IK.rb(nm, (fw - 2.0, fd / 2 - 0.8, 17.0), (0, y, 2.3 + 8.5), mat, bevel=0.2))
        p.add(IK.tube(f"{nm}_Handle", [(-2.0, y - fd / 4 + 0.2, 18.8), (2.0, y - fd / 4 + 0.2, 18.8)], 0.3, mat, segs=16))
    return {"cabinet_w_in": cw, "bins": 2, "bin_qt": s["bin_qt"]}


# ------------------------------------------------------------------ small decor + safety
def build_books(aid, p):
    s = ITEMS[aid]
    steel = _c("black", 0.45, 0.6)
    cols = [(0.55, 0.12, 0.12), (0.12, 0.25, 0.45), (0.2, 0.4, 0.25), (0.85, 0.75, 0.55), (0.35, 0.22, 0.4), (0.9, 0.6, 0.2)]
    covers = [_m(f"Cover_{k}", c, 0.6) for k, c in enumerate(cols)]
    gilt = _m("Gilt", (0.8, 0.65, 0.3), 0.3, 0.8)
    x = 0.0
    for i in range(s["count"]):
        t = 0.8 + 0.35 * ((i * 7) % 4)
        h = 8.0 + 0.6 * ((i * 5) % 3)
        d = 5.5 + 0.5 * ((i * 3) % 2)
        p.add(IK.rb(f"Book_{i}", (t, d, h), (x + t / 2, 0, 0.12 + h / 2), covers[i % 6], bevel=0.3))
        p.add(IK.fx(f"Book_Spine_Band_{i}", (t * 0.9, 0.04, 0.3), (x + t / 2, -d / 2 - 0.02, 0.12 + h * 0.82), gilt))
        x += t + 0.05
    for nm, xe, sgn in (("L", -0.1, -1), ("R", x + 0.1, 1)):
        p.add(IK.rb(f"Bookend_{nm}_Upright", (0.12, 4.5, 6.0), (xe, 0, 0.12 + 3.0), steel, bevel=0.03))
        p.add(IK.rb(f"Bookend_{nm}_Base", (4.0, 4.5, 0.12), (xe - sgn * 2.0, 0, 0.06), steel, bevel=0.03))
    return {"count": s["count"]}


def build_bowl(aid, p):
    s = ITEMS[aid]
    R, H = s["dia_in"] / 2, s["height_in"]
    cer = _m("Bowl_Glaze", (0.25, 0.42, 0.5), 0.25)
    p.add(IK.lz("Bowl", [(0, 0), (2.6, 0), (2.8, 0.6), (R - 0.6, H - 0.8), (R, H), (R - 0.55, H), (2.5, 1.2), (0, 1.2)], cer, (0, 0, 0), segs=48))
    fruit = [("Fruit_Apple_0", 1.5, (-1.4, -1.0, 1.1), (0.75, 0.12, 0.1), 0.95), ("Fruit_Apple_1", 1.5, (1.6, 0.9, 1.1), (0.55, 0.7, 0.2), 0.95),
             ("Fruit_Orange_0", 1.5, (1.2, -1.8, 1.2), (0.95, 0.55, 0.1), 1.0), ("Fruit_Orange_1", 1.5, (-1.3, 1.6, 1.2), (0.95, 0.55, 0.1), 1.0),
             ("Fruit_Lemon_0", 1.25, (0.1, 0.1, 2.6), (0.98, 0.88, 0.25), 1.25)]
    for nm, r, at, col, sq in fruit:
        p.add(ball(nm, r, at, _m(nm.split("_")[1], col, 0.4), sq))
    p.add(IK.tube("Fruit_Apple_Stem", [(-1.4, -1.0, 3.9), (-1.3, -1.0, 4.5)], 0.08, _c("wood", 0.6), segs=12))
    p.socket("ItemPlace", (0, 0, 1.2))
    return {"dia_in": s["dia_in"]}


def build_extinguisher(aid, p):
    s = ITEMS[aid]
    r = s["cyl_dia_in"] / 2
    red = _m("Extinguisher_Red", (0.78, 0.08, 0.06), 0.3, 0.2)
    steel = _c("chrome", 0.3, 0.9)
    dark = _c("black", 0.5)
    yc = -(r + 0.7)
    hcyl = s["overall_in"] - 4.0
    p.add(IK.lz("Extinguisher_Cylinder", [(0, 0), (r - 0.3, 0), (r, 0.5), (r, hcyl - 1.4), (r * 0.55, hcyl), (0, hcyl)], red, (0, yc, 0), segs=48))
    p.add(IK.lz("Valve_Head", [(0, 0), (0.7, 0), (0.7, 1.4), (0.5, 1.6), (0, 1.6)], steel, (0, yc, hcyl), segs=32))
    p.add(IK.bx("Carry_Handle", (0.8, 5.0, 0.4), (0, yc + 1.4, hcyl + 1.6), steel, ease=0.15))
    p.add(IK.bx("Squeeze_Lever", (0.8, 5.0, 0.4), (0, yc + 1.2, hcyl + 2.7), steel, ease=0.15))
    p.add(IK.tube("Safety_Pin_Ring", circ((0.6, yc - 0.6, hcyl + 2.0), 0.45, 16, "YZ"), 0.06, steel, segs=12))
    p.add(IK.disc("Pressure_Gauge", (0, yc - 0.7, hcyl + 0.8), 0.6, 0.3, _c("white", 0.3), axis="-Y", segs=32))
    p.add(IK.tube("Discharge_Hose", [(0, yc - 0.7, hcyl + 0.4), (0, yc - r - 0.6, hcyl - 1.5), (0, yc - r - 0.7, hcyl * 0.55)], 0.3, dark, segs=16))
    p.add(IK.lz("Hose_Nozzle", [(0, 0), (0.35, 0), (0.42, 1.2), (0, 1.3)], dark, (0, yc - r - 0.7, hcyl * 0.45), segs=32))
    p.add(IK.rb("Instruction_Label", (r * 1.3, 0.05, 5.0), (0, yc - r + 0.02, hcyl * 0.5), _c("white", 0.4), bevel=0.1))
    p.add(IK.bx("Wall_Bracket", (2.2, 0.7, 6.0), (0, -0.35, hcyl * 0.6), dark, ease=0.15))
    p.add(IK.tube("Bracket_Strap", circ((0, yc, hcyl * 0.68), r + 0.08, 40, "XY", 0.0, math.pi), 0.12, dark, segs=12))
    return {"class": s["class"], "mass_lb": s["mass_lb"], "top_max_aff_in": s["top_max_aff_in"],
            "rule": "NFPA 10 6.1.3.8: top <= 5 ft AFF, bottom >= 4 in clear"}


def build_area_rug(aid, p):
    s = ITEMS[aid]
    w, l = s["size_in"]
    pile = s["pile_in"]
    field_m, bind_m = _m("Rug_Field", COL[s["color"]], 0.95), _m("Rug_Binding", COL["black"], 0.9)
    border = min(w, l) * 0.04
    field = LIN.rug_slab("Body_Field", l - 2 * border, w - 2 * border, pile, field_m, 9 * 12)
    field.location.z = 0.12 * IN
    p.add(field, LIN.rug_slab("Binding_Border", l, w, pile * 0.5, bind_m, 9 * 12))
    p.add(IK.rb("Rug_Pad", (l - 2.0, w - 2.0, 0.12), (0, 0, 0.06), _m("Rug_Pad_Felt", (0.45, 0.4, 0.36), 0.95), bevel=0.3))
    return {"size_in": [w, l], "pile_in": pile, "rule": "18 in of floor shows around a room rug (trade practice)"}


def _rod(p, name, span, r, z, y, fin):
    p.add(IK.tube(name, [(-span / 2, y, z), (span / 2, y, z)], r, fin, segs=24))
    for nm, sx in (("L", -1), ("R", 1)):
        p.add(IK.lx(f"{name}_Finial_{nm}", [(0, 0), (r + 0.25, 0), (r + 0.4, 0.8), (r * 0.6, 1.8), (0, 2.0)] if sx > 0 else
                    [(0, 0), (r + 0.25, 0), (r + 0.4, -0.8), (r * 0.6, -1.8), (0, -2.0)], fin, (sx * span / 2, y, z), segs=32))


def build_curtains(aid, p):
    s = ITEMS[aid]
    rod_w, drop = s["rod_in"], s["panel_in"][1]
    fin = _c("black", 0.4, 0.7)
    cloth = _m("Curtain_Cloth", COL[s["color"]], 0.9)
    zr = drop + 1.5
    _rod(p, "Curtain_Rod", rod_w, 0.5, zr, -3.5, fin)
    for nm, x in (("L", -rod_w / 2 + 6.0), ("R", rod_w / 2 - 6.0)):
        p.add(IK.bx(f"Rod_Bracket_{nm}", (1.0, 3.6, 1.0), (x, -1.8, zr), fin, ease=0.3))
        p.add(IK.disc(f"Rod_Bracket_Plate_{nm}", (x, 0, zr), 1.0, 0.3, fin, axis="-Y", segs=32))
    for nm, sx in (("L", -1), ("R", 1)):
        panel, span, depth = LIN.curtain_panel(f"Curtain_Panel_{nm}", s["panel_in"][0], drop, s["rod_pocket_in"], cloth)
        panel.location = (sx * (rod_w / 4 + 1.0) * IN, -3.5 * IN, zr * IN)
        p.add(panel)
        p.add(IK.tube(f"Tieback_{nm}", circ((sx * (rod_w / 2 - 6.0), -4.0, drop * 0.38), 2.2, 24, "XY"), 0.3, cloth, segs=12))
    return {"rod_in": rod_w, "panels": 2, "drop_in": drop, "rule": "rod 4-6 in above the window casing, panels to 1/2 in off the floor"}


def build_shower_curtain(aid, p):
    s = ITEMS[aid]
    w, drop = s["curtain_in"]
    fin = _c("chrome", 0.25, 0.95)
    cloth = _m("Shower_Cloth", COL[s["color"]], 0.85)
    liner = _m("Shower_Liner", (0.9, 0.92, 0.93), 0.2)
    span = s["rod_in"]
    zr = drop + 3.0
    p.add(IK.tube("Shower_Rod", [(-span / 2, -3.0, zr), (span / 2, -3.0, zr)], 0.5, fin, segs=24))
    for nm, sx in (("L", -1), ("R", 1)):
        p.add(IK.disc(f"Rod_Flange_{nm}", (sx * span / 2, -3.0, zr), 1.2, 0.4, fin, axis="X" if sx > 0 else "-X", segs=32))
    n = s["rings"]
    for i in range(n):
        x = -span / 2 + 3.0 + i * (span - 6.0) / (n - 1)
        p.add(IK.tube(f"Curtain_Ring_{i}", circ((x, -3.0, zr - 0.6), 1.0, 32, "YZ"), 0.1, fin, segs=12))
    panel, _, _ = LIN.curtain_panel("Shower_Curtain", w, drop, 1.0, cloth, pleats=7)
    panel.location = (0, -3.8 * IN, (zr - 1.8) * IN)
    lin, _, _ = LIN.curtain_panel("Curtain_Liner", w, drop - 2.0, 1.0, liner, pleats=7)
    lin.location = (0, -2.2 * IN, (zr - 1.8) * IN)
    p.add(panel, lin)
    return {"curtain_in": s["curtain_in"], "rings": n, "rod_in": span}


# ------------------------------------------------------------------ kitchen counter + smart home
def corded(p, pre, exit_at, axis, kind, run):
    """Shared-kit cord (strain relief, draped cord, plug resting on the surface), parts renamed per appliance."""
    mats = {"cord": _c("black", 0.55), "metal": _m("Prong_Brass", (0.8, 0.65, 0.3), 0.3, 0.9), "plug": _c("black", 0.5)}
    obs = cords.corded(exit_at, axis, kind, mats, run=run, floor_z=0.0)
    for o in obs:
        o.name = f"{pre}_{o.name}"
    p.add(obs)
    p.port(f"{pre}_Plug", run[-1], kind, "cord-and-plug")


def build_counter_set(aid, p):
    """Counter run along the backsplash (back y = +6), left to right: paper towels, drip coffee maker, 2-slice toaster,
    knife block, three graduated canisters. Everything clears the 18 in wall-cabinet gap."""
    s = ITEMS[aid]
    wood, cream = _c("wood", 0.55), _c("ceramic_cream", 0.3)
    blk, nick = _c("black", 0.45), _c("brushed_nickel", 0.35, 0.85)
    glass = _m("Carafe_Glass", COL["glass_smoke"], 0.08)
    # paper towel holder
    xt = -21.0
    p.add(IK.lz("Towel_Holder_Base", [(0, 0), (3.0, 0), (3.0, 0.5), (1.0, 0.8), (0, 0.8)], wood, (xt, 0.5, 0), segs=48))
    p.add(IK.tube("Towel_Holder_Rod", [(xt, 0.5, 0.8), (xt, 0.5, 12.6)], 0.45, nick, segs=16))
    p.add(IK.lz("Paper_Towel_Roll", [(0, 0), (2.6, 0), (2.6, 11.0), (0, 11.0)], _c("white", 0.85), (xt, 0.5, 0.9), segs=48))
    p.add(ball("Towel_Holder_Knob", 0.6, (xt, 0.5, 12.4), nick))
    # drip coffee maker
    x0 = -12.5
    cw, cd, ch = s["coffee_in"]
    p.add(IK.rb("Coffee_Base", (cw, cd, 1.6), (x0, 0, 0.8), blk, bevel=0.3))
    p.add(IK.rb("Coffee_Tower", (cw, 3.6, ch - 2.6), (x0, 2.7, 1.6 + (ch - 2.6) / 2), blk, bevel=0.3))
    p.add(IK.rb("Coffee_Brew_Head", (cw, 5.6, 2.4), (x0, -1.9, ch - 1.2), blk, bevel=0.3))
    p.add(IK.rb("Coffee_Water_Lid", (cw - 0.6, 3.2, 0.4), (x0, 2.7, ch - 0.8), _c("poly_gray", 0.4), bevel=0.3))
    p.add(IK.lz("Coffee_Warming_Plate", [(0, 0), (2.6, 0), (2.6, 0.2), (0, 0.2)], nick, (x0, -1.6, 1.6), segs=48))
    p.add(IK.lz("Coffee_Carafe", [(0, 0), (2.4, 0), (2.7, 1.5), (2.6, 4.0), (2.0, 5.6), (1.9, 6.6), (2.2, 7.0), (0, 7.0)], glass, (x0, -1.6, 1.8), segs=48))
    p.add(IK.lz("Coffee_Carafe_Lid", [(0, 0), (2.3, 0), (2.3, 0.5), (1.2, 0.9), (0, 0.9)], blk, (x0, -1.6, 8.8), segs=48))
    p.add(IK.tube("Coffee_Carafe_Handle", [(x0 - 2.3, -1.6, 7.6), (x0 - 3.9, -1.6, 7.0), (x0 - 3.9, -1.6, 3.4), (x0 - 2.6, -1.6, 2.8)], 0.35, blk, segs=16))
    p.add(IK.rb("Coffee_Switch", (1.2, 0.4, 0.6), (x0 + 2.4, -cd / 2 - 0.1, 0.8), _c("poly_red", 0.35), bevel=0.3))
    corded(p, "Coffee", (x0 + 2.0, 4.5, 2.0), "y", s["plug"], [(x0 + 2.5, 5.7, 0.2), (x0 + 5.5, 5.7, 0.2)])
    # 2-slice toaster
    x1, y1 = -1.0, -1.5
    tw, td, th = s["toaster_in"]
    p.add(IK.rb("Toaster_Base", (tw + 0.2, td + 0.2, 0.6), (x1, y1, 0.3), blk, bevel=0.3))
    p.add(IK.rb("Toaster_Body", (tw, td, th - 0.5), (x1, y1, 0.5 + (th - 0.5) / 2), nick, bevel=0.35))
    for i, dy in enumerate((-1.4, 1.4)):
        p.add(IK.rb(f"Toaster_Slot_{i}", (tw - 5.4, 1.2, 0.5), (x1, y1 + dy, th - 0.2), blk, bevel=0.3))
    p.add(IK.rb("Toaster_Lever_Slot", (0.2, 0.6, 4.0), (x1 + tw / 2 + 0.05, y1, 4.0), blk, bevel=0.3))
    p.add(IK.rb("Toaster_Lever", (1.4, 1.6, 0.6), (x1 + tw / 2 + 0.7, y1, 5.6), blk, bevel=0.3))
    p.add(IK.disc("Toaster_Knob", (x1 + tw / 2, y1 - 2.0, 2.4), 0.7, 0.6, blk, axis="X", segs=32))
    p.add(IK.rb("Toaster_Crumb_Tray", (tw - 3.0, 0.3, 0.6), (x1, y1 - td / 2 - 0.1, 1.0), blk, bevel=0.3))
    corded(p, "Toaster", (x1 - 3.0, y1 + td / 2, 1.2), "y", s["plug"], [(x1 - 2.5, 4.2, 0.2), (x1 + 1.0, 5.7, 0.2), (x1 + 3.5, 5.7, 0.2)])
    # knife block
    x2 = 8.5
    p.add(IK.rb("Knife_Block_Foot", (4.6, 6.4, 0.4), (x2, 0.5, 0.2), blk, bevel=0.3))
    p.add(IK.rb("Knife_Block", (4.2, 6.0, 8.0), (x2, 0.5, 0.4 + 4.0), wood, bevel=0.3))
    for i, (dx, dy, ln) in enumerate(((-1.2, -1.8, 4.0), (0.0, -1.8, 4.0), (1.2, -1.8, 4.0), (-0.6, 0.2, 3.4), (0.6, 0.2, 3.4))):
        p.add(IK.tube(f"Knife_Handle_{i}", [(x2 + dx, 0.5 + dy, 8.0), (x2 + dx, 0.5 + dy - 0.8, 8.0 + ln)], 0.38, blk, segs=16))
    # graduated canisters
    for i, (x, dia, h) in enumerate(zip((13.5, 18.6, 22.8), s["canister_dia_in"], s["canister_h_in"])):
        r = dia / 2
        p.add(IK.lz(f"Canister_Body_{i}", [(0, 0), (r, 0), (r, h), (0, h)], cream, (x, 0.5, 0), segs=48))
        p.add(IK.lz(f"Canister_Lid_{i}", [(0, 0), (r + 0.15, 0), (r + 0.15, 0.5), (r * 0.6, 0.9), (0, 0.9)], wood, (x, 0.5, h), segs=48))
        p.add(ball(f"Canister_Knob_{i}", 0.55, (x, 0.5, h + 0.8), wood))
    p.socket("ItemPlace", (0, 0, 0))
    return {"pieces": ["paper towel holder", "drip coffee maker", "2-slice toaster", "knife block", "3 canisters"],
            "under_cabinet_clear_in": s["under_cabinet_clear_in"], "circuit": "NEC 210.52(B)(1) 20 A small-appliance circuit"}


def build_smart_hub(aid, p):
    """Round hub puck: rubber foot ring, body, status light ring, top button, USB-C power on the back."""
    s = ITEMS[aid]
    R, H = s["dia_in"] / 2, s["height_in"]
    shell = _c("white", 0.45)
    p.add(IK.lz("Hub_Foot_Ring", [(0, 0), (R - 0.5, 0), (R - 0.5, 0.12), (0, 0.12)], _c("black", 0.8), (0, 0, 0), segs=48))
    p.add(IK.lz("Hub_Body", [(0, 0), (R - 0.2, 0), (R, 0.3), (R, H * 0.62), (R - 0.3, H * 0.84), (R * 0.4, H - 0.12), (0, H - 0.1)], shell, (0, 0, 0.12), segs=64))
    p.add(IK.tube("Hub_Light_Ring", circ((0, 0, 0.12 + H * 0.66), R - 0.06, 64, "XY"), 0.07,
                  _m("Hub_Status_Light", (0.35, 0.75, 1.0), 0.3, emission=(0.35, 0.75, 1.0, 1), emission_strength=2.0), segs=12))
    p.add(IK.lz("Hub_Button", [(0, 0), (0.45, 0), (0.45, 0.06), (0, 0.1)], _c("poly_gray", 0.4), (0, 0, H), segs=40))
    p.add(IK.rb("Hub_USB_C_Port", (0.4, 0.3, 0.16), (0, R - 0.1, 0.6), _c("black", 0.4), bevel=0.3))
    p.port("Power", (0, R, 0.6), "usb_c", "5 V")
    corded(p, "Hub", (0, R + 0.1, 0.6), "y", s["plug"], [(0, R + 1.6, 0.1), (1.5, R + 3.0, 0.1)])
    p.socket("ItemPlace", (0, 0, 0))
    return {"dia_in": s["dia_in"], "mesh": "smart_home_standards.hub (central, <= 35 ft hops)"}


def torus(name, R, r, at, mat):
    """Stacking ring: a closed circular profile lathed around Z (inches)."""
    prof = [((R + r * math.cos(t)) * IN, (r + r * math.sin(t)) * IN) for t in (2 * math.pi * k / 12 for k in range(12))]
    ob = lathe(name, prof, mat, segs=32, closed=True)
    ob.location = tuple(a * IN for a in at)
    return ob


def build_toy_floor(aid, p):
    """Toddler play scatter for the rug: block tower + loose blocks, stacking rings, toy car, play ball, pull-along
    xylophone, shape sorter. Every loose piece is bigger than the small-parts cylinder."""
    s = ITEMS[aid]
    b = s["block_in"]
    pal = [("Toy_Red", (0.85, 0.2, 0.18)), ("Toy_Blue", (0.2, 0.45, 0.85)), ("Toy_Yellow", (0.98, 0.8, 0.2)), ("Toy_Green", (0.3, 0.7, 0.35))]
    cols = [_m(n, c, 0.45) for n, c in pal]
    wood = _c("wood", 0.55)
    k = 0
    for i in range(4):                                         # tower
        o = p.add(IK.rb(f"Toy_Block_{k}", (b, b, b), (-3.0, 9.0, b / 2 + i * b), cols[i % 4], bevel=0.3))
        o.rotation_euler = (0, 0, math.radians(7 * (i % 2)))
        k += 1
    for x, y, a in ((2.0, 4.0, 20), (5.5, 1.5, 55), (-6.5, 2.0, 35), (-0.5, -1.5, 70), (8.5, -1.0, 10), (-9.0, 13.0, 40)):
        o = p.add(IK.rb(f"Toy_Block_{k}", (b, b, b), (0, 0, b / 2), cols[k % 4], bevel=0.3))
        o.rotation_euler = (0, 0, math.radians(a))
        o.location = (x * IN, y * IN, b / 2 * IN)
        k += 1
    # stacking rings
    xs, ys = 13.0, -8.0
    p.add(IK.lz("Stack_Base", [(0, 0), (3.0, 0), (3.0, 0.8), (0, 0.8)], wood, (xs, ys, 0), segs=48))
    p.add(IK.tube("Stack_Post", [(xs, ys, 0.8), (xs, ys, 6.0)], 0.45, wood, segs=16))
    z = 0.8
    for i, R in enumerate((2.3, 1.95, 1.6, 1.25)):
        p.add(torus(f"Stack_Ring_{i}", R, 0.38, (xs, ys, z), cols[i]))
        z += 0.76
    p.add(ball("Stack_Cap", 0.8, (xs, ys, 6.0), cols[0]))
    # toy car
    xc, yc = -12.0, -9.0
    p.add(IK.rb("Toy_Car_Body", (3.0, 6.0, 1.6), (xc, yc, 1.7), cols[1], bevel=0.35))
    p.add(IK.rb("Toy_Car_Cabin", (2.6, 3.0, 1.3), (xc, yc + 0.4, 3.1), cols[2], bevel=0.35))
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        p.add(IK.disc(f"Toy_Car_Wheel_{i}", (xc + sx * 1.5 - (0.7 if sx > 0 else 0), yc + sy * 1.9, 0.9), 0.9, 0.7, _c("black", 0.6), axis="X", segs=32))
    # play ball with an equator stripe
    R = s["ball_dia_in"] / 2
    p.add(ball("Toy_Ball", R, (11.0, 8.0, 0), _m("Ball_Red", (0.88, 0.25, 0.25), 0.4)))
    p.add(IK.tube("Toy_Ball_Stripe", [(11.0 + R * math.cos(t), 8.0 + R * math.sin(t), R) for t in (2 * math.pi * j / 48 for j in range(49))], 0.25, cols[2], segs=12))
    # pull-along xylophone
    xx, yx = 0.0, -9.0
    p.add(IK.rb("Xylo_Base", (10.0, 4.4, 1.2), (xx, yx, 1.6), wood, bevel=0.3))
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        p.add(IK.disc(f"Xylo_Wheel_{i}", (xx + sx * 4.0 - (0.5 if sx > 0 else 0), yx + sy * 2.4, 1.0), 1.0, 0.5, cols[3], axis="X", segs=32))
    n = s["xylo_bars"]
    for i in range(n):
        L = 4.0 - i * 0.25
        p.add(IK.rb(f"Xylo_Bar_{i}", (0.9, L, 0.35), (xx - 3.8 + i * 1.08, yx, 2.4), cols[i % 4], bevel=0.3))
    p.add(IK.tube("Xylo_Mallet_Handle", [(xx - 3.0, yx - 4.5, 0.35), (xx + 3.0, yx - 4.0, 0.35)], 0.3, wood, segs=16))
    p.add(ball("Xylo_Mallet_Head", 0.6, (xx + 3.5, yx - 4.0, 0), cols[0]))
    p.add(IK.tube("Xylo_Pull_String", [(xx - 5.0, yx, 1.6), (xx - 7.5, yx - 1.0, 0.15), (xx - 11.0, yx + 1.0, 0.15)], 0.08, _c("linen_natural", 0.8), segs=12))
    p.add(ball("Xylo_Pull_Bead", 0.7, (xx - 11.5, yx + 1.0, 0), cols[2]))
    # shape sorter
    xs2, ys2 = -12.0, 8.0
    p.add(IK.rb("Sorter_Box", (6.0, 6.0, 5.4), (xs2, ys2, 2.7), _c("wood", 0.55), bevel=0.25))
    p.add(IK.rb("Sorter_Lid", (6.2, 6.2, 0.6), (xs2, ys2, 5.7), cols[1], bevel=0.3))
    p.add(IK.lz("Sorter_Shape_Circle", [(0, 0), (1.0, 0), (1.0, 1.0), (0, 1.0)], cols[0], (xs2 + 5.0, ys2 - 4.5, 0), segs=40))
    tri = [(xs2 - 1.0, ys2 - 5.5), (xs2 + 1.2, ys2 - 5.5), (xs2 + 0.1, ys2 - 3.6)]
    p.add(IK.prism("Sorter_Shape_Triangle", tri, 0.0, 1.0, cols[2], bevel=0.2))
    star = [(xs2 - 4.5 + (1.3 if j % 2 == 0 else 0.6) * math.cos(math.pi / 2 + j * math.pi / 5), ys2 - 2.0 + (1.3 if j % 2 == 0 else 0.6) * math.sin(math.pi / 2 + j * math.pi / 5)) for j in range(10)]
    p.add(IK.prism("Sorter_Shape_Star", star, 0.0, 1.0, cols[3], bevel=0.2))
    # interlocking foam play mat: every toy rests on it (one connected set, the way a toddler play corner is laid out)
    t = s["mat_in"]
    for o in p.parts:
        o.location.z += t * IN
    W, D, _ = s["size_in"]
    mats = [_m("Mat_Foam_A", (0.55, 0.78, 0.86), 0.85), _m("Mat_Foam_B", (0.96, 0.86, 0.55), 0.85)]
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        p.add(IK.rb(f"Play_Mat_Tile_{i}", (W / 2, D / 2, t), (sx * W / 4, sy * D / 4, t / 2), mats[(i + (i > 1)) % 2], bevel=0.35))
    return {"pieces": ["foam play mat", "blocks", "stacking rings", "toy car", "play ball", "pull-along xylophone", "shape sorter"], "blocks": k,
            "rule": "ASTM F963 / 16 CFR 1501: no loose piece fits the small-parts cylinder"}


BUILDERS = {"area_rug": build_area_rug, "curtains": build_curtains, "shower_curtain": build_shower_curtain, "towel_bar": build_towel_bar, "towel_ring": build_towel_ring, "tp_holder": build_tp_holder, "bath_set": build_bath_set,
            "vanity_mirror": build_vanity_mirror, "mat": build_mat, "broom": build_broom, "dustpan": build_dustpan,
            "mop_bucket": build_mop_bucket, "caddy": build_caddy, "vacuum": build_vacuum, "hamper": build_hamper,
            "laundry_basket": build_laundry_basket, "ironing_board": build_ironing_board, "bin_stack": build_bin_stack,
            "toy_organizer": build_toy_organizer, "shoe_rack": build_shoe_rack, "coat_hooks": build_coat_hooks,
            "closet": build_closet, "pegboard": build_pegboard, "pullout": build_pullout, "books": build_books,
            "bowl": build_bowl, "extinguisher": build_extinguisher, "counter_set": build_counter_set, "smart_hub": build_smart_hub,
            "toy_floor": build_toy_floor}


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
    root.location.z = -lo[2]                                   # lowest point on z = 0
    hi[2] -= lo[2]
    lo[2] = 0.0
    finish(root, aid, tuple(hi[i] - lo[i] for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    sheet = {"factory": FACTORY, "family": s["family"], "ports": p.ports,
             "origin": "wall plane y = 0, front -Y" if s["family"] in WALL else "rests on z = 0",
             "standards": ["household_standards.items", HS["_sources"][s["source"]]]}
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
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} household goods.")


if __name__ == "__main__":
    main()
