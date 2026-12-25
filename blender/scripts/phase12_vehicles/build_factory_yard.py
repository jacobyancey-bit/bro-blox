"""
Hearth & Beam - yard goods factory (demo wave 2 starter home, owner 2026-12-22; golden rule G1). Generic archetypes,
no makes or logos (L2). Sizes: assets/standards/yard_standards.json (IRC R507 decks, IRC R319 address numbers,
ASTM F1148 home playground, ASTM F2225 trampoline enclosures, ANSI Z21.58 grills, ANSI Z245 carts, ASTM F2264
scooters, trade sizes). Inch kit geometry; many-board parts use a light superellipse box (cuts=3) and are merged.

Everything rests on grade z = 0, front toward -Y. Below-grade parts (Footing_, Ground_Stake, Ground_Anchor_) go under
z = 0 and the rest of the product is lifted so its lowest above-grade point sits on z = 0. The porch swing hangs from the
porch ceiling (lifted to z = 0, ceiling_drop_in in the sheet); the address plaque mounts on the wall plane y = 0.

ID TABLE (script_declares_asset needs the literals):
  "yard_bird_bath" "yard_bird_feeder_pole" "yard_chalk_drawing" "yard_compost_bin" "yard_deck_16x12" "yard_flower_bed"
  "yard_grill_gas" "yard_hose_reel" "yard_house_numbers" "yard_patio_set" "yard_planter_porch" "yard_playhouse_6x8"
  "yard_porch_swing" "yard_rain_barrel" "yard_raised_bed_4x8" "yard_recycle_cart_96gal" "yard_trash_cart_96gal"
  "yard_sandbox_6x6" "yard_scooter_kids" "yard_shed_10x8" "yard_sign_lemonade" "yard_swing_set_slide"
  "yard_trampoline_12" "yard_wagon_red"
"""

import json
import math
import os
import re
import sys

import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to  # noqa: E402
from lathe import lathe  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
import inch_kit as IK  # noqa: E402
import street_geo as G  # noqa: E402

FACTORY = "yard"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
YS = json.load(open(os.path.join(ROOT, "assets/standards/yard_standards.json"), encoding="utf-8"))
ITEMS = YS["items"]
COL = YS["colors"]
IDS = list(ITEMS)
PRODUCTS = {a: a for a in IDS}
BELOW = re.compile(r"^(Footing_|Ground_Stake|Ground_Anchor_)")
_MATS = {}


def _m(name, rgb, r=0.6, metal=0.0, **kw):
    key = f"YD_{name}"
    if key not in _MATS:
        _MATS[key] = make_mat(key, (*rgb, 1), roughness=r, metallic=metal, **kw)
    return _MATS[key]


def _c(key, r=0.6, metal=0.0):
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


def rbc(name, size_in, at_in, mat, bevel=0.2, cuts=3):
    """Light superellipse board (192 tris) for parts that come in dozens (deck boards, slats, joists)."""
    return G.rbox(name, tuple(s * IN for s in size_in), tuple(a * IN for a in at_in), mat, bevel=bevel, cuts=cuts)


def turned(ob, rot=(0, 0, 0), loc=(0, 0, 0)):
    """Rotate a part built about the world origin, then move it (inches)."""
    ob.rotation_euler = rot
    ob.location = tuple(v * IN for v in loc)
    return ob


def circ(c, R, n=48, plane="XY", a0=0.0, a1=2 * math.pi):
    out = []
    for k in range(n + 1):
        t = a0 + (a1 - a0) * k / n
        u, v = R * math.cos(t), R * math.sin(t)
        out.append({"XZ": (c[0] + u, c[1], c[2] + v), "XY": (c[0] + u, c[1] + v, c[2]), "YZ": (c[0], c[1] + u, c[2] + v)}[plane])
    return out


def ball(name, r, at, mat, squash=1.0, rings=6):
    """Sphere (squashed in z) lathed from a true arc profile: already round, so no corner fillet pass (half the tris of IK.lz)."""
    prof = [(r * math.sin(math.pi * k / rings) * IN, r * squash * (1 - math.cos(math.pi * k / rings)) * IN) for k in range(rings + 1)]
    ob = lathe(name, prof, mat, segs=32)
    ob.location = tuple(a * IN for a in at)
    return ob


def wheel(name, at, r, w, mat, axis="X"):
    return IK.disc(name, (at[0] - w / 2 if axis == "X" else at[0], at[1], at[2]), r, w, mat, axis=axis, segs=40)


def timber(name, a, b, size, mat, bevel=0.2):
    """Square timber from point a to point b (inches): a board along its length, turned into place."""
    dx, dy, dz = (b[i] - a[i] for i in range(3))
    L = math.sqrt(dx * dx + dy * dy + dz * dz)
    ob = rbc(name, (size[0], size[1], L), (0, 0, 0), mat, bevel)
    yaw = math.atan2(dy, dx) - math.pi / 2 if (abs(dx) + abs(dy)) > 1e-6 else 0.0
    tilt = math.atan2(math.hypot(dx, dy), dz)
    return turned(ob, (tilt, 0, yaw + math.pi), tuple((a[i] + b[i]) / 2 for i in range(3)))


def gable_roof(p, w, d, z_eave, z_ridge, over, mat, pre="Roof"):
    half = d / 2 + over
    rise = (z_ridge - z_eave) * (half / (d / 2))
    ang = math.atan2(z_ridge - z_eave, d / 2)
    L = math.hypot(half, rise)
    for nm, sy in (("Front", -1), ("Back", 1)):
        plate = rbc(f"{pre}_Panel_{nm}", (w + 2 * over, L, 1.5), (0, 0, 0), mat, bevel=0.15, cuts=6)
        turned(plate, (ang * -sy, 0, 0), (0, sy * half / 2, z_ridge - rise / 2 + 0.75))
        p.add(plate)
    p.add(IK.tube(f"{pre}_Ridge_Cap", [(-w / 2 - over, 0, z_ridge + 1.2), (w / 2 + over, 0, z_ridge + 1.2)], 1.0, mat, segs=16))


def gable_end(name, w, z_eave, z_ridge, y, t, mat):
    ob = IK.prism(name, [(-w / 2, z_eave), (w / 2, z_eave), (0, z_ridge)], 0.0, t, mat, bevel=0.1)
    return turned(ob, (math.radians(90), 0, 0), (0, y, 0))


def wall_with_openings(p, name, x0, x1, y, t, z0, z1, holes, mat, along="X"):
    """A wall panel split into boards around rectangular openings (u0, u1, v0, v1) in wall coordinates."""
    pieces = []
    cuts_u = sorted({x0, x1} | {h[0] for h in holes} | {h[1] for h in holes})
    for ua, ub in zip(cuts_u, cuts_u[1:]):
        spans = [(z0, z1)]
        for h in holes:
            if h[0] <= ua and ub <= h[1]:
                spans = [(a, b) for (s0, s1) in spans for (a, b) in ((s0, min(s1, h[2])), (max(s0, h[3]), s1)) if b - a > 0.5]
        for a, b in spans:
            uc, vc = (ua + ub) / 2, (a + b) / 2
            at = (uc, y, vc) if along == "X" else (y, uc, vc)
            size = (ub - ua, t, b - a) if along == "X" else (t, ub - ua, b - a)
            pieces.append(rbc("w", size, at, mat, bevel=0.12, cuts=3))
    p.add(IK.merge(name, pieces))


# ------------------------------------------------------------------ garden + small yard props
def build_bird_bath(aid, p):
    s = ITEMS[aid]
    con = _c("concrete", 0.85)
    R = s["basin_dia_in"] / 2
    zt = s["height_in"] - 4.2
    p.add(IK.lz("Pedestal", [(0, 0), (6.0, 0), (6.0, 1.5), (3.2, 3.2), (2.4, zt - 4.0), (4.2, zt), (0, zt)], con, (0, 0, 0), segs=40))
    p.add(IK.lz("Basin", [(0, 0), (3.0, 0), (R, 3.2), (R, 4.2), (R - 0.7, 4.2), (2.8, 1.4), (0, 1.4)], con, (0, 0, zt), segs=48))
    p.add(IK.lz("Water", [(0, 0), (R - 1.3, 0), (R - 1.3, 0.1), (0, 0.1)], _m("Water", (0.42, 0.55, 0.6), 0.05), (0, 0, zt + 2.6), segs=48))
    return {"basin_dia_in": s["basin_dia_in"]}


def build_feeder_pole(aid, p):
    s = ITEMS[aid]
    blk = _c("black", 0.45, 0.6)
    H = s["height_in"]
    p.add(IK.tube("Ground_Stake", [(0, 0, -s["stake_in"]), (0, 0, 0.5)], 0.45, blk, segs=16))
    p.add(IK.tube("Pole", [(0, 0, 0), (0, 0, H - 4)], 0.5, blk, segs=16))
    p.add(IK.tube("Pole_Hook", [(0, 0, H - 4), (0, 0, H - 1), (1.5, 0, H), (6.0, 0, H), (8.0, 0, H - 1.5), (8.0, 0, H - 3.0)], 0.35, blk, segs=16))
    p.add(IK.lz("Squirrel_Baffle", [(0, 0), (8.0, 0), (8.0, 0.3), (1.0, 4.5), (0, 4.5)], blk, (0, 0, H * 0.55), segs=48))
    z = H - 3.0
    p.add(IK.tube("Feeder_Hanger", [(8.0, 0, z), (8.0, 0, z - 4.0)], 0.06, blk, segs=12))
    p.add(IK.rb("Feeder_Roof", (8.0, 8.0, 1.0), (8.0, 0, z - 4.5), _c("green", 0.5), bevel=0.3))
    p.add(IK.rb("Feeder_Hopper", (5.5, 5.5, 7.0), (8.0, 0, z - 8.5), _m("Hopper_Clear", (0.75, 0.82, 0.84), 0.1), bevel=0.2))
    p.add(IK.rb("Seed_Fill", (5.0, 5.0, 4.5), (8.0, 0, z - 9.6), _m("Seed", (0.62, 0.5, 0.3), 0.9), bevel=0.3))
    p.add(IK.rb("Feeder_Tray", (7.5, 7.5, 0.8), (8.0, 0, z - 12.4), _c("green", 0.5), bevel=0.3))
    for nm, sy in (("F", -1), ("B", 1)):
        p.add(IK.tube(f"Feeder_Perch_{nm}", [(5.0, sy * 4.2, z - 12.0), (11.0, sy * 4.2, z - 12.0)], 0.12, blk, segs=12))
    return {"height_in": H, "stake_in": s["stake_in"]}


def build_chalk(aid, p):
    s = ITEMS[aid]
    q = s["square_in"]
    cols = [_m(n, c, 0.95) for n, c in (("Chalk_White", (0.95, 0.95, 0.93)), ("Chalk_Pink", (0.95, 0.55, 0.7)),
                                        ("Chalk_Blue", (0.5, 0.7, 0.95)), ("Chalk_Yellow", (0.98, 0.9, 0.45)))]
    rows = [1, 1, 2, 1, 2, 1, 2]
    lines, n, y = [], 1, -42.0
    labels, seen = [], set()
    for r, k in enumerate(rows):
        xs = [0.0] if k == 1 else [-q / 2, q / 2]
        for x in xs:
            c = [(x - q / 2, y), (x + q / 2, y), (x + q / 2, y + q), (x - q / 2, y + q)]
            # one straight stroke per side (a swept closed square pinches at its 90 deg corners); shared sides drawn once
            for a0, a1 in zip(c, c[1:] + c[:1]):
                key = tuple(sorted((tuple(round(v, 2) for v in a0), tuple(round(v, 2) for v in a1))))
                if key in seen:
                    continue
                seen.add(key)
                lines.append(IK.tube("ln", [(a0[0], a0[1], 0.25), (a1[0], a1[1], 0.25)], 0.25, cols[r % 3], segs=24))
            labels.append((str(n), x, y + q / 2))
            n += 1
        y += q
    p.add(IK.merge("Chalk_Hopscotch_Lines", lines))
    for i, (txt, x, yy) in enumerate(labels):
        t = G.text(f"Chalk_Number_{i}", txt, 5.0, 0.0, cols[0])
        p.add(turned(t, (0, 0, 0), (x, yy, 0.05)))          # font mesh is drawn flat in XY: lay it on the square, reading from the start (-Y)
    sun = [IK.tube("sun", circ((30, 20, 0.3), 7.0, 64), 0.3, cols[3], segs=24)]
    sun += [IK.tube("ray", [(30 + 9 * math.cos(a), 20 + 9 * math.sin(a), 0.3), (30 + 14 * math.cos(a), 20 + 14 * math.sin(a), 0.3)], 0.3, cols[3], segs=24)
            for a in (2 * math.pi * k / 10 for k in range(10))]
    p.add(IK.merge("Chalk_Sun", sun))
    p.add(IK.lz("Chalk_Bucket", [(0, 0), (3.0, 0), (3.5, 5.0), (0, 5.0)], cols[2], (22, -20, 0), segs=40))
    for i, (x, y, a, c) in enumerate(((18, -28, 0.3, 1), (16, -26, 1.2, 2), (27, -30, 2.0, 3))):
        p.add(IK.tube(f"Chalk_Stick_{i}", [(x, y, 0.5), (x + 4 * math.cos(a), y + 4 * math.sin(a), 0.5)], 0.5, cols[c], segs=16))
    return {"squares": n - 1, "square_in": q}


def build_compost(aid, p):
    s = ITEMS[aid]
    w, d, h = s["size_in"]
    wood = _c("cedar", 0.7)
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        p.add(IK.bx(f"Bin_Post_{i}", (3.5, 3.5, h), (sx * (w / 2 - 1.75), sy * (d / 2 - 1.75), h / 2), wood, ease=0.3))
    rows = int(h / 6.25)
    for nm, (sx, sy, horiz) in (("Back", (0, 1, True)), ("Left", (-1, 0, False)), ("Right", (1, 0, False)), ("Front", (0, -1, True))):
        sl = []
        for k in range(rows if nm != "Front" else rows - 1):
            z = 3.0 + k * 6.25
            if horiz:
                sl.append(rbc("s", (w - 7.0, 0.75, 5.5), (0, sy * (d / 2 - 0.4), z), wood, cuts=6))
            else:
                sl.append(rbc("s", (0.75, d - 7.0, 5.5), (sx * (w / 2 - 0.4), 0, z), wood, cuts=6))
        p.add(IK.merge(f"Bin_Slats_{nm}", sl))
    p.add(IK.rb("Bin_Lid", (w + 1.0, d + 1.0, 1.0), (0, 0, h + 0.5), wood, bevel=0.2))
    for nm, x in (("L", -w / 3), ("R", w / 3)):
        p.add(IK.bx(f"Lid_Hinge_{nm}", (3.0, 0.3, 2.0), (x, d / 2 + 0.6, h), _c("steel", 0.4, 0.8), ease=0.1))
    R0 = w / 2 - 4
    mound = [(0, 0)] + [(R0 * math.cos(t), 19.0 * math.sin(t)) for t in (math.pi / 2 * k / 12 for k in range(13))]
    p.add(IK.lz("Compost_Pile", mound, _c("soil", 0.95), (0, 0, 0.2), segs=48))
    return {"size_in": s["size_in"]}


def build_flower_bed(aid, p):
    s = ITEMS[aid]
    L, W = s["size_in"]
    stone = _c("concrete", 0.85)
    st = []
    n = 30
    for k in range(n):
        a = 2 * math.pi * k / n
        x, y = (L / 2) * math.cos(a), (W / 2) * math.sin(a)
        b = IK.bx("st", (7.5, 3.0, 2.8), (0, 0, 0), stone, ease=0.5)
        turned(b, (0, 0, math.atan2((W / 2) * math.cos(a), -(L / 2) * math.sin(a))), (x, y, 1.4))
        st.append(b)
    p.add(IK.merge("Edging_Stones", st))
    p.add(rbc("Mulch_Bed", (L - 4.0, W - 4.0, 2.2), (0, 0, 1.1), _c("mulch", 0.95), bevel=0.45, cuts=6))
    stems, blooms, leaves = [], {}, []
    pal = {"Bloom_Red": (0.85, 0.15, 0.18), "Bloom_Yellow": (0.98, 0.82, 0.2), "Bloom_Purple": (0.55, 0.3, 0.75)}
    names = list(pal)
    k = 0
    for i in range(7):
        for j in range(3):
            x = -L / 2 + 10 + i * (L - 20) / 6 + (4 if j % 2 else 0)
            y = -W / 2 + 9 + j * (W - 18) / 2
            hgt = 9 + (k * 7) % 6
            stems.append(IK.tube("st", [(x, y, 2.0), (x + 0.6, y, hgt)], 0.15, _c("green", 0.6), segs=12))
            blooms.setdefault(names[k % 3], []).append(ball("bl", 1.3, (x + 0.6, y, hgt - 0.4), _m(names[k % 3], pal[names[k % 3]], 0.55), 0.8))
            leaves.append(ball("lf", 1.8, (x, y, 2.0), _c("green", 0.6), 0.45, rings=4))
            k += 1
    p.add(IK.merge("Flower_Stems", stems))
    for nm, obs in blooms.items():
        p.add(IK.merge(f"Flower_{nm}", obs))
    p.add(IK.merge("Flower_Leaves", leaves))
    for i, x in enumerate((-L / 2 + 6, L / 2 - 6)):
        p.add(ball(f"Shrub_{i}", 7.0, (x, 0, 1.0), _m("Shrub_Green", (0.16, 0.36, 0.18), 0.7), 0.9))
    return {"size_in": s["size_in"], "plants": k}


def build_planter(aid, p):
    s = ITEMS[aid]
    w, d, h = s["size_in"]
    box = _c("white", 0.45)
    walls = [rbc("w", (w, 1.0, h - 2.0), (0, sy * (d / 2 - 0.5), 2.0 + (h - 2.0) / 2), box, bevel=0.15) for sy in (-1, 1)]
    walls += [rbc("w", (1.0, d - 2.0, h - 2.0), (sx * (w / 2 - 0.5), 0, 2.0 + (h - 2.0) / 2), box, bevel=0.15) for sx in (-1, 1)]
    p.add(IK.merge("Planter_Walls", walls))
    p.add(IK.rb("Planter_Rim", (w + 1.0, d + 1.0, 0.8), (0, 0, h + 0.4), box, bevel=0.2))
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        p.add(IK.bx(f"Planter_Foot_{i}", (2.0, 2.0, 2.0), (sx * (w / 2 - 1.0), sy * (d / 2 - 1.0), 1.0), box, ease=0.3))
    p.add(rbc("Planter_Soil", (w - 2.2, d - 2.2, 1.0), (0, 0, h - 1.5), _c("soil", 0.95)))
    fol = [ball("f", 3.2, (x, y, h - 1.0 + zz), _m("Foliage", (0.2, 0.48, 0.22), 0.65), 0.9)
           for x, y, zz in ((0, 0, 3), (-3.5, 2, 0.5), (3.5, -2, 0.5), (2.5, 3.5, 1.5), (-3, -3, 1.0))]
    p.add(IK.merge("Plant_Foliage", fol))
    p.add(IK.merge("Plant_Blooms", [ball("b", 1.1, (x, y, h + 6.5), _m("Bloom_Pink", (0.95, 0.45, 0.6), 0.5)) for x, y in ((0, 0), (-2.5, 1.5), (2, -1.5))]))
    return {"size_in": s["size_in"]}


def build_raised_bed(aid, p):
    s = ITEMS[aid]
    L, W, h = s["size_in"]
    wood = _c("cedar", 0.7)
    boards = []
    for row in (0, 1):
        z = 2.75 + row * 5.5
        boards += [rbc("b", (L, 1.5, 5.4), (0, sy * (W / 2 - 0.75), z), wood) for sy in (-1, 1)]
        boards += [rbc("b", (1.5, W - 3.0, 5.4), (sx * (L / 2 - 0.75), 0, z), wood) for sx in (-1, 1)]
    p.add(IK.merge("Bed_Boards", boards))
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        p.add(IK.bx(f"Corner_Post_{i}", (3.5, 3.5, h + 1.0), (sx * (L / 2 - 3.25), sy * (W / 2 - 3.25), (h + 1.0) / 2), wood, ease=0.3))
    p.add(rbc("Bed_Soil", (L - 3.4, W - 3.4, 9.0), (0, 0, 4.7), _c("soil", 0.95), bevel=0.3, cuts=6))
    p.add(IK.merge("Lettuce_Heads", [ball("l", 3.0, (x, y, 9.0), _m("Lettuce", (0.45, 0.72, 0.3), 0.7), 0.7)
                                     for x in (-36, -24, -12) for y in (-12, 0, 12)]))
    cage, plant = [], []
    for x in (14, 34):
        for z, r in ((14, 5.0), (26, 6.5), (38, 8.0)):
            cage.append(IK.tube("c", circ((x, 0, z), r, 32), 0.12, _c("steel", 0.4, 0.8), segs=12))
        cage += [IK.tube("c", [(x + 5 * math.cos(a), 5 * math.sin(a), 9.0), (x + 8 * math.cos(a), 8 * math.sin(a), 38.0)], 0.12, _c("steel", 0.4, 0.8), segs=12)
                 for a in (0, 2.1, 4.2)]
        plant += [ball("t", 4.5, (x + dx, dy, z), _m("Tomato_Leaf", (0.22, 0.45, 0.2), 0.7), 0.9) for dx, dy, z in ((0, 0, 14), (2, -2, 24), (-2, 2, 30))]
        plant += [ball("t", 1.2, (x + 3, -3, 22), _c("red", 0.4))]
    p.add(IK.merge("Tomato_Cages", cage))
    p.add(IK.merge("Tomato_Plants", plant))
    return {"size_in": s["size_in"]}


def build_rain_barrel(aid, p):
    s = ITEMS[aid]
    poly = _m("Barrel_Poly", (0.32, 0.24, 0.16), 0.55)
    block = _c("concrete", 0.85)
    for nm, x in (("L", -6.0), ("R", 6.0)):
        for k in range(2):
            p.add(IK.bx(f"Stand_Block_{nm}{k}", (7.6, 15.6, 7.6), (x, 0, 3.8 + k * 7.8), block, ease=0.3))
    z0 = 15.6
    p.add(IK.lz("Barrel_Body", [(0, 0), (10.5, 0), (11.4, 2.0), (12.0, 17.0), (11.4, 32.0), (10.5, 34.5), (0, 34.5)], poly, (0, 0, z0), segs=48))
    p.add(IK.lz("Barrel_Lid", [(0, 0), (10.6, 0), (10.6, 0.8), (0, 0.8)], poly, (0, 0, z0 + 34.5), segs=48))
    p.add(IK.lz("Lid_Screen", [(0, 0), (6.0, 0), (6.0, 0.12), (0, 0.12)], _c("black", 0.8), (0, 0, z0 + 35.32), segs=40))
    p.add(IK.tube("Spigot", [(0, -11.6, z0 + 4.0), (0, -14.0, z0 + 4.0), (0, -14.8, z0 + 3.0)], 0.4, _m("Brass", (0.8, 0.64, 0.3), 0.35, 0.9), segs=16))
    p.add(IK.bx("Spigot_Handle", (1.6, 0.4, 0.4), (0, -13.4, z0 + 4.6), _m("Brass", (0.8, 0.64, 0.3), 0.35, 0.9), ease=0.1))
    p.add(IK.tube("Overflow_Hose", [(11.6, 0, z0 + 31.0), (14.0, 0, z0 + 30.0), (14.5, 0, 6.0), (16.0, -6.0, 0.6)], 0.6, _c("black", 0.6), segs=16))
    p.add(IK.tube("Downspout_Diverter", [(0, 4.0, z0 + 35.5), (0, 4.0, z0 + 48.0)], 1.4, _c("white", 0.5), segs=16))
    p.port("Downspout", (0, 4.0, z0 + 48.0), "2x3 in downspout diverter", None)
    p.port("Spigot", (0, -14.8, z0 + 3.0), "3/4 in GHT", None)
    return {"gal": s["gal"]}


def build_cart(aid, p):
    s = ITEMS[aid]
    body, lid = _c(s["body"], 0.55), _c(s["lid"], 0.55)
    blk = _c("black", 0.6)
    p.add(IK.rb("Cart_Body", (24.5, 28.0, 40.0), (0, 0, 21.0), body, bevel=0.15))
    p.add(IK.rb("Cart_Lid", (27.5, 32.5, 2.0), (0, -1.0, 42.0), lid, bevel=0.25))
    p.add(IK.tube("Lid_Hinge_Bar", [(-12.5, 15.2, 41.0), (12.5, 15.2, 41.0)], 0.6, blk, segs=16))
    p.add(IK.tube("Cart_Handle", [(-10.0, 15.6, 39.0), (-10.0, 17.0, 43.5), (10.0, 17.0, 43.5), (10.0, 15.6, 39.0)], 0.7, lid, segs=16))
    p.add(IK.tube("Cart_Axle", [(-14.5, 12.0, 5.0), (14.5, 12.0, 5.0)], 0.5, _c("steel", 0.4, 0.8), segs=16))
    for nm, x in (("L", -15.5), ("R", 15.5)):
        p.add(wheel(f"Cart_Wheel_{nm}", (x, 12.0, 5.0), 5.0, 2.0, blk, "X" if x > 0 else "-X"))
    p.add(IK.tube("Lift_Bar", [(-9.0, -14.6, 33.0), (9.0, -14.6, 33.0)], 0.6, blk, segs=16))
    p.add(IK.rb("Cart_Foot", (16.0, 3.0, 2.0), (0, -11.0, 1.0), body, bevel=0.3))
    p.add(G.text("Cart_Legend", "RECYCLE" if "recycle" in aid else "TRASH", 2.6, -14.1, _c("white", 0.5), z_in=24.0))
    return {"gal": s["gal"], "rule": "ANSI Z245.60 front lift bar + 10 in wheels"}


def build_hose_reel(aid, p):
    s = ITEMS[aid]
    frame = _c("green", 0.5)
    hose = _m("Hose_Green", (0.25, 0.55, 0.25), 0.55)
    fr = []
    for sx in (-1, 1):
        x = sx * 10.0
        fr.append(IK.tube("f", [(x, -6.0, 0.8), (x, 0, 22.0), (x, 6.0, 4.0)], 0.5, frame, segs=16))
        fr.append(IK.tube("f", [(x, 0, 22.0), (x, 4.0, 36.0)], 0.5, frame, segs=16))
    fr.append(IK.tube("f", [(-10.0, 4.0, 36.0), (10.0, 4.0, 36.0)], 0.55, frame, segs=16))
    p.add(IK.merge("Cart_Frame", fr))
    p.add(IK.lx("Reel_Drum", [(0, -9.0), (4.0, -9.0), (4.0, 9.0), (0, 9.0)], frame, (0, 0, 22.0), segs=40))
    rings = [IK.tube("h", circ((x, 0, 22.0), r, 32, "YZ"), 0.4, hose, segs=12) for r in (4.6, 5.4, 6.2) for x in (-7.0, -5.0, -3.0, -1.0, 1.0, 3.0, 5.0, 7.0)]
    p.add(IK.merge("Hose_Coil", rings))
    p.add(IK.tube("Crank_Handle", [(10.5, 0, 22.0), (12.0, 0, 22.0), (12.0, 0, 16.0), (14.5, 0, 16.0)], 0.4, frame, segs=16))
    for nm, x in (("L", -12.0), ("R", 12.0)):
        p.add(wheel(f"Cart_Wheel_{nm}", (x, 6.0, 5.0), 5.0, 1.6, _c("black", 0.6), "X" if x > 0 else "-X"))
    p.add(IK.tube("Leader_Hose", [(-9.5, 0, 22.0), (-12.0, -3.0, 18.0), (-14.0, -10.0, 1.0)], 0.4, hose, segs=12))
    p.add(IK.lz("Hose_Inlet", [(0, 0), (0.7, 0), (0.7, 1.2), (0, 1.2)], _m("Brass", (0.8, 0.64, 0.3), 0.35, 0.9), (-14.0, -10.0, 0.0), segs=32))
    p.add(IK.bx("Nozzle_Holder", (2.0, 1.0, 3.0), (0, 4.6, 34.0), frame, ease=0.3))
    p.add(IK.lz("Spray_Nozzle", [(0, 0), (0.9, 0), (1.0, 3.5), (0.5, 5.0), (0, 5.0)], _c("black", 0.5), (0, 5.4, 29.5), segs=32))
    p.port("Inlet", (-14.0, -10.0, 0.6), "3/4 in GHT to the house spigot", None)
    return {"hose_ft": s["hose_ft"]}


def build_house_numbers(aid, p):
    s = ITEMS[aid]
    blk, wht = _c("black", 0.5), _c("white", 0.4)
    n = len(s["digits"])
    w = n * s["digit_in"] * 0.8 + 4.0
    h = s["digit_in"] + 3.0
    p.add(IK.rb("Address_Plaque", (w, 1.0, h), (0, -0.5, h / 2), blk, bevel=0.2))
    p.add(G.text("House_Number_Digits", s["digits"], s["digit_in"], -1.06, wht, z_in=h / 2, max_w_in=w - 3.0))
    for nm, x in (("L", -w / 2 + 1.0), ("R", w / 2 - 1.0)):
        p.add(IK.disc(f"Plaque_Screw_{nm}", (x, -1.0, h / 2), 0.25, 0.1, _c("steel", 0.3, 0.9), axis="-Y", segs=32))
    return {"digits": s["digits"], "digit_in": s["digit_in"], "rule": "IRC R319.1: 4 in min, contrasting, street-visible"}


def build_aframe_sign(aid, p):
    s = ITEMS[aid]
    bw, bh = s["board_in"]
    yel, red = _c("yellow", 0.6), _c("red", 0.5)
    tilt = math.radians(14)
    for nm, sy in (("Front", -1), ("Back", 1)):
        b = IK.rb(f"Sign_Board_{nm}", (bw, 0.75, bh), (0, 0, -bh / 2), yel, bevel=0.2)
        p.add(turned(b, (tilt * -sy, 0, 0), (0, 0, bh * math.cos(tilt))))
    for i, line in enumerate(s["legend"]):
        t = G.text(f"Sign_Legend_{i}", line, 3.2 if i == 0 else 4.5, -0.45, red, z_in=-8.0 - i * 8.0, max_w_in=bw - 3.0)
        p.add(turned(t, (tilt, 0, 0), (0, 0, bh * math.cos(tilt))))
    for nm, x in (("L", -bw / 2 + 2.0), ("R", bw / 2 - 2.0)):
        p.add(IK.bx(f"Sign_Hinge_{nm}", (2.0, 1.2, 1.0), (x, 0, bh * math.cos(tilt) - 0.2), _c("steel", 0.4, 0.8), ease=0.15))
    yb = (bh * 0.6) * math.sin(tilt)
    p.add(IK.tube("Sign_Spreader_Rope", [(0, -yb, bh * 0.4), (0, yb, bh * 0.4)], 0.12, _m("Rope", (0.85, 0.8, 0.65), 0.9), segs=12))
    return {"legend": s["legend"]}


# ------------------------------------------------------------------ cooking + seating
def build_grill(aid, p):
    s = ITEMS[aid]
    blk, steel = _c("black", 0.45, 0.5), _c("steel", 0.3, 0.85)
    p.add(IK.rb("Cart_Cabinet", (30.0, 19.0, 26.0), (0, 0, 7.0 + 13.0), blk, bevel=0.12))
    for nm, x in (("L", -7.4), ("R", 7.4)):
        p.add(IK.rb(f"Cabinet_Door_{nm}", (14.4, 0.8, 22.0), (x, -9.8, 20.0), steel, bevel=0.15))
        p.add(IK.tube(f"Door_Handle_{nm}", [(x + (5.0 if x < 0 else -5.0), -10.8, 16.0), (x + (5.0 if x < 0 else -5.0), -10.8, 24.0)], 0.3, steel, segs=16))
    p.add(IK.rb("Firebox", (30.0, 20.0, 9.0), (0, 0, 33.0 + 4.5), blk, bevel=0.15))
    p.add(IK.rb("Lid", (30.0, 19.0, 9.0), (0, 0.5, 42.0 + 4.5), steel, bevel=0.5))
    p.add(IK.tube("Lid_Handle", [(-10.0, -12.0, 46.0), (10.0, -12.0, 46.0)], 0.5, steel, segs=16))
    p.add(IK.merge("Lid_Handle_Standoff", [IK.tube("so", [(x, -9.5, 46.0), (x, -12.0, 46.0)], 0.35, steel, segs=16) for x in (-9.0, 9.0)]))
    p.add(IK.disc("Lid_Thermometer", (0, -9.4, 49.5), 1.2, 0.4, _c("white", 0.3), axis="-Y", segs=32))
    p.add(IK.rb("Control_Panel", (30.0, 1.6, 4.0), (0, -10.6, 35.5), steel, bevel=0.15))
    for i in range(s["burners"]):
        p.add(IK.ly(f"Burner_Knob_{i}", [(0, 0), (1.1, 0), (1.15, 0.8), (0.8, 1.4), (0, 1.4)], blk, (-9.0 + i * 9.0, -11.4, 35.5), segs=32))
    p.add(IK.lz("Igniter_Button", [(0, 0), (0.45, 0), (0.45, 0.5), (0, 0.6)], _c("red", 0.4), (12.5, -11.4, 35.5), segs=32))
    gr = [IK.tube("g", [(-13.5, y, 41.6), (13.5, y, 41.6)], 0.2, steel, segs=12) for y in [-7.5 + k * 1.5 for k in range(11)]]
    p.add(IK.merge("Cooking_Grate", gr))
    for nm, sx in (("L", -1), ("R", 1)):
        p.add(IK.rb(f"Side_Shelf_{nm}", (11.0, 18.0, 1.0), (sx * 20.5, 0, 36.0), steel, bevel=0.2))
    p.add(IK.rb("Grease_Tray", (8.0, 10.0, 1.2), (0, 4.0, 32.0), steel, bevel=0.2))
    zt = 0.0
    p.add(IK.lz("Propane_Tank", [(0, 0), (5.2, 0), (6.1, 1.5), (6.1, 13.5), (4.8, 16.0), (2.0, 17.0), (0, 17.0)], _c("white", 0.45), (-21.0, 0, zt + 1.0), segs=40))
    p.add(IK.lz("Tank_Foot_Ring", [(0, 0), (5.4, 0), (5.4, 1.0), (0, 1.0)], _c("white", 0.45), (-21.0, 0, zt), segs=40))
    p.add(IK.lz("Tank_Collar", [(0, 0), (3.6, 0), (3.6, 4.0), (0, 4.0)], _c("white", 0.45), (-21.0, 0, zt + 17.5), segs=40))
    p.add(IK.lz("OPD_Valve", [(0, 0), (0.9, 0), (0.9, 1.6), (1.4, 1.8), (1.4, 2.4), (0, 2.4)], _m("Brass", (0.8, 0.64, 0.3), 0.35, 0.9), (-21.0, 0, zt + 18.0), segs=32))
    p.add(IK.tube("Regulator_Hose", [(-21.0, 0, zt + 20.5), (-18.0, -2.0, zt + 24.0), (-15.0, -2.0, 31.0)], 0.3, blk, segs=12))
    for nm, x in (("L", -15.5), ("R", 15.5)):
        p.add(wheel(f"Wheel_{nm}", (x, 6.0, 4.0), 4.0, 1.6, blk, "X" if x > 0 else "-X"))
    for i, x in enumerate((-13.0, 13.0)):
        p.add(IK.lz(f"Caster_{i}", [(0, 0), (1.6, 0), (1.6, 3.2), (0.6, 3.6), (0.6, 7.0), (0, 7.0)], blk, (x, -7.0, 0), segs=32))
    return {"burners": s["burners"], "tank_lb": s["tank_lb"], "rule": "ANSI Z21.58: 20 lb DOT 4BA cylinder, OPD valve"}


def build_patio_set(aid, p):
    s = ITEMS[aid]
    alu = _m("Patio_Bronze", (0.25, 0.2, 0.16), 0.45, 0.6)
    canvas = _m("Umbrella_Canvas", (0.75, 0.62, 0.42), 0.85)
    R = s["table_dia_in"] / 2
    p.add(IK.lz("Table_Top", [(0, 0), (R, 0), (R, 0.8), (0, 0.8)], _m("Table_Glass", (0.6, 0.7, 0.72), 0.08), (0, 0, 28.0), segs=64))
    p.add(IK.tube("Table_Rim", circ((0, 0, 28.4), R, 64), 0.6, alu, segs=12))
    p.add(IK.merge("Table_Legs", [IK.tube("lg", [(R * 0.9 * math.cos(a), R * 0.9 * math.sin(a), 28.0), (R * 0.8 * math.cos(a), R * 0.8 * math.sin(a), 12.0),
                                                  (R * 0.9 * math.cos(a), R * 0.9 * math.sin(a), 0.6)], 0.6, alu, segs=12) for a in (0.4, 2.0, 3.5, 5.1)]))
    H = s["umbrella_ft"] * 12
    p.add(IK.lz("Umbrella_Base", [(0, 0), (9.0, 0), (9.0, 1.5), (3.0, 3.5), (0, 3.5)], _c("black", 0.5), (0, 0, 0), segs=48))
    p.add(IK.tube("Umbrella_Pole", [(0, 0, 3.0), (0, 0, H - 4.0)], 0.75, alu, segs=16))
    Ru = H * 0.55 / 2 * 1.0 + 24
    p.add(IK.lz("Umbrella_Canopy", [(0, 12.0), (Ru * 0.5, 8.0), (Ru, 1.0), (Ru, 0.0), (Ru * 0.5, 7.0), (0, 11.0)], canvas, (0, 0, H - 16.0), segs=48))
    p.add(IK.merge("Umbrella_Ribs", [IK.tube("rb", [(0, 0, H - 5.0), (Ru * 0.5 * math.cos(a), Ru * 0.5 * math.sin(a), H - 9.2), (Ru * 0.98 * math.cos(a), Ru * 0.98 * math.sin(a), H - 15.2)],
                                              0.2, alu, segs=12) for a in (2 * math.pi * k / 8 for k in range(8))]))
    p.add(IK.lz("Umbrella_Finial", [(0, 0), (0.8, 0), (0.9, 1.0), (0, 2.0)], alu, (0, 0, H - 4.2), segs=32))
    p.add(IK.bx("Umbrella_Crank", (1.0, 3.0, 1.2), (0, -1.6, 40.0), alu, ease=0.3))
    for i in range(s["chairs"]):
        a = math.pi / 4 + 2 * math.pi * i / s["chairs"]
        fr = [IK.tube("c", [(x, -9.0, 0.6), (x, -9.0, 17.0), (x, 9.0, 17.0), (x, 10.5, 0.6)], 0.5, alu, segs=12) for x in (-10.0, 10.0)]
        fr += [IK.tube("c", [(x, 9.0, 17.0), (x, 11.0, 34.0)], 0.5, alu, segs=12) for x in (-10.0, 10.0)]
        fr += [IK.tube("c", [(x, -8.0, 25.0), (x, 9.6, 25.0)], 0.45, alu, segs=12) for x in (-10.0, 10.0)]
        fr += [IK.tube("c", [(x, -8.0, 17.0), (x, -8.0, 25.0)], 0.45, alu, segs=12) for x in (-10.0, 10.0)]
        frame = IK.merge(f"Chair_Frame_{i}", fr)
        seat = IK.merge(f"Chair_Seat_{i}", [rbc("sl", (19.0, 3.0, 0.8), (0, -7.5 + k * 3.6, 17.6), alu) for k in range(5)] +
                        [turned(rbc("bk", (19.0, 0.8, 3.0), (0, 0, 0), alu), (math.radians(-6), 0, 0), (0, 9.8 + k * 0.3, 21.0 + k * 3.4)) for k in range(4)])
        for ob in (frame, seat):
            turned(ob, (0, 0, a + math.pi / 2), (0, 0, 0))
            ob.location = ((R + 12.0) * math.cos(a) * IN, (R + 12.0) * math.sin(a) * IN, 0)
            p.add(ob)
    return {"table_dia_in": s["table_dia_in"], "chairs": s["chairs"], "umbrella_ft": s["umbrella_ft"]}


def build_porch_swing(aid, p):
    s = ITEMS[aid]
    W = s["width_in"]
    wood = _c("white", 0.5)
    steel = _c("steel", 0.35, 0.85)
    top = s["seat_aff_in"] + s["chain_in"] + 4.0
    for nm, sx in (("L", -1), ("R", 1)):
        x = sx * (W / 2 + 1.0)
        p.add(IK.tube(f"Ceiling_Hook_{nm}", [(x, 0, top), (x, 0, top - 2.5), (x, -1.2, top - 3.5), (x, -1.8, top - 2.6)], 0.3, steel, segs=12))
        links = []
        za, zb = top - 3.4, s["seat_aff_in"] + 10.0
        n = int((za - zb) / 1.4)
        for k in range(n):
            z = za - k * 1.4 - 0.7
            pts = [(x + 0.32 * math.cos(t), 0, z + 0.7 * math.sin(t)) for t in (2 * math.pi * j / 16 for j in range(17))]
            if k % 2:
                pts = [(x, 0.32 * math.cos(t), z + 0.7 * math.sin(t)) for t in (2 * math.pi * j / 16 for j in range(17))]
            links.append(IK.tube("lk", pts, 0.09, steel, segs=12))
        p.add(IK.merge(f"Swing_Chain_{nm}", links))
        p.add(IK.tube(f"Chain_Ring_{nm}", circ((x, 0, zb), 0.9, 24, "XZ"), 0.15, steel, segs=12))
        for y in (-9.0, 9.0):
            p.add(IK.tube(f"Chain_Leg_{nm}_{'F' if y < 0 else 'B'}", [(x, 0, zb - 0.6), (x, y, s["seat_aff_in"] + 1.0)], 0.12, steel, segs=12))
    zs = s["seat_aff_in"]
    p.add(IK.merge("Seat_Slats", [rbc("sl", (W, 2.6, 0.9), (0, -8.5 + k * 3.0, zs), wood) for k in range(6)]))
    p.add(IK.merge("Back_Slats", [turned(rbc("bk", (W, 0.9, 2.8), (0, 0, 0), wood), (math.radians(-12), 0, 0), (0, 9.2 + k * 0.7, zs + 3.0 + k * 3.3)) for k in range(5)]))
    p.add(IK.merge("Seat_Frame", [rbc("f", (1.5, 20.0, 3.0), (sx * (W / 2 - 0.75), 0, zs - 1.8), wood) for sx in (-1, 1)]))
    for nm, sx in (("L", -1), ("R", 1)):
        p.add(IK.rb(f"Arm_Rest_{nm}", (3.0, 20.0, 1.0), (sx * (W / 2 - 1.0), -1.0, zs + 9.5), wood, bevel=0.25))
        p.add(IK.bx(f"Arm_Post_{nm}", (1.5, 1.5, 9.0), (sx * (W / 2 - 1.0), -9.5, zs + 4.5), wood, ease=0.3))
    return {"width_in": W, "seat_aff_in": zs, "ceiling_drop_in": round(top - zs + 2.0, 1), "rule": "hooks into a ceiling joist (rated 250 lb min)"}


# ------------------------------------------------------------------ outbuildings + big play
def build_deck(aid, p):
    s = ITEMS[aid]
    W, D = s["size_in"]
    H = s["height_in"]
    pt = _c("pt_green", 0.7)
    deck_m = _c("cedar", 0.65)
    con = _c("concrete", 0.85)
    galv = _c("steel", 0.4, 0.8)
    zj_top, zj_bot = H - 1.0, H - 8.25
    zb_bot = zj_bot - 9.25
    yb = -D / 2 + 12.0
    for i, x in enumerate((-W / 2 + 6, -W / 6, W / 6, W / 2 - 6)):
        p.add(IK.lz(f"Footing_{i}", [(0, 0), (6.0, 0), (6.0, 32.0), (0, 32.0)], con, (x, yb, -30.0), segs=32))
        p.add(IK.bx(f"Post_{i}", (5.5, 5.5, zb_bot - 2.0), (x, yb, 2.0 + (zb_bot - 2.0) / 2), pt, ease=0.3))
        p.add(IK.bx(f"Post_Base_{i}", (6.0, 6.0, 1.0), (x, yb, 2.0), galv, ease=0.15))
    p.add(rbc("Beam_2ply", (W, 3.0, 9.25), (0, yb, zb_bot + 4.625), pt, cuts=6))
    p.add(rbc("Ledger", (W, 1.5, 7.25), (0, D / 2 - 0.75, (zj_top + zj_bot) / 2), pt, cuts=6))
    p.add(rbc("Ledger_Flashing", (W, 2.5, 0.4), (0, D / 2 - 1.2, zj_top + 0.3), galv, bevel=0.3, cuts=6))
    lags = [IK.disc("lg", (-W / 2 + 8 + k * 16, D / 2 - 1.5, zj_bot + (2.0 if k % 2 else 5.2)), 0.45, 0.25, galv, axis="-Y", segs=32) for k in range(int((W - 16) / 16) + 1)]
    p.add(IK.merge("Ledger_Lag_Bolts", lags))
    n = int(W / s["joist_oc_in"]) + 1
    xs = [-W / 2 + 0.75 + k * (W - 1.5) / (n - 1) for k in range(n)]
    p.add(IK.merge("Joists", [rbc("j", (1.5, D - 3.0, 7.25), (x, 0, (zj_top + zj_bot) / 2), pt) for x in xs]))
    p.add(rbc("Rim_Joist", (W, 1.5, 7.25), (0, -D / 2 + 0.75, (zj_top + zj_bot) / 2), pt, cuts=6))
    p.add(IK.merge("Joist_Hangers", [IK.bx("h", (3.2, 1.6, 6.0), (x, D / 2 - 2.3, zj_bot + 3.4), galv, ease=0.1) for x in xs[1:-1]]))
    bw, bt = s["board_in"]
    nb = int(D / (bw + 0.25))
    p.add(IK.merge("Deck_Boards", [rbc("db", (W + 1.0, bw, bt), (0, -D / 2 + 0.25 + bw / 2 + k * (bw + 0.25), H - bt / 2), deck_m, bevel=0.25, cuts=6) for k in range(nb)]))
    r = s["risers"]
    rise, run, sw = H / r, 10.5, 48.0
    p.add(rbc("Stair_Landing_Pad", (sw + 12, 36.0, 4.0), (0, -D / 2 - run * (r - 1) - 18.0, 0.0), con, bevel=0.3, cuts=6))
    for i, x in enumerate((-sw / 2 + 1, 0.0, sw / 2 - 1)):
        p.add(timber(f"Stair_Stringer_{i}", (x, -D / 2 - run * (r - 1) - 4.0, 1.0), (x, -D / 2, H - 4.0), (1.5, 9.25), pt))
    for k in range(r - 1):
        p.add(rbc(f"Stair_Tread_{k}", (sw, run + 0.5, 1.0), (0, -D / 2 - run * (k + 0.5), H - rise * (k + 1) - 0.5), deck_m, bevel=0.25))
    rail = []
    for i, sx in enumerate((-1, 1)):
        x = sx * (sw / 2 + 1.5)
        y0, y1 = -D / 2 - run * (r - 1), -D / 2
        p.add(IK.bx(f"Stair_Rail_Post_{i}", (3.5, 3.5, 38.0), (x, y0 - 2.0, 2.0 + 19.0), pt, ease=0.3))          # on the landing pad
        p.add(IK.bx(f"Stair_Rail_Post_Top_{i}", (3.5, 3.5, 38.0), (x, y1 + 2.0, H + 19.0), pt, ease=0.3))       # on the deck edge
        rail.append(IK.tube(f"Stair_Handrail_{'L' if sx < 0 else 'R'}", [(x, y0 - 2.0, 37.0), (x, y1 + 2.0, H + 35.0)], 0.85, pt, segs=24))
    p.add(rail)
    return {"size_in": s["size_in"], "height_in": H, "risers": r, "rise_in": round(rise, 2), "run_in": run, "joist_oc_in": s["joist_oc_in"],
            "rule": "IRC R507; guard not required under 30 in, handrail on 4+ risers (R311.7.8)"}


def build_playhouse(aid, p):
    s = ITEMS[aid]
    W, D = s["size_in"]
    zw, zr = s["wall_in"] + 4.0, s["ridge_in"] + 4.0
    siding, trim, roof = _c("siding", 0.65), _c("white", 0.5), _c("shingle", 0.85)
    for i, y in enumerate((-D / 2 + 6, 0, D / 2 - 6)):
        p.add(IK.bx(f"Floor_Skid_{i}", (W, 3.5, 2.0), (0, y, 1.0), _c("pt_green", 0.7), ease=0.3))
    p.add(IK.rb("Floor_Deck", (W, D, 2.0), (0, 0, 3.0), _c("cedar", 0.7), bevel=0.15))
    t = 1.5
    wall_with_openings(p, "Wall_Front", -W / 2, W / 2, -D / 2 + t / 2, t, 4.0, zw, [(-12.0, 12.0, 4.0, 48.0), (22.0, 40.0, 24.0, 40.0)], siding)
    wall_with_openings(p, "Wall_Back", -W / 2, W / 2, D / 2 - t / 2, t, 4.0, zw, [], siding)
    for nm, sx in (("Left", -1), ("Right", 1)):
        wall_with_openings(p, f"Wall_{nm}", -D / 2 + t, D / 2 - t, sx * (W / 2 - t / 2), t, 4.0, zw, [(-9.0, 9.0, 24.0, 40.0)], siding, along="Y")
    p.add(gable_end("Gable_Front", W, zw, zr, -D / 2 + t, t, siding), gable_end("Gable_Back", W, zw, zr, D / 2, t, siding))
    gable_roof(p, W, D, zw, zr, 4.0, roof)
    door = IK.rb("Door_Panel", (23.0, 1.2, 43.0), (11.5, 0, 0), _c("red", 0.5), bevel=0.2)
    p.add(turned(door, (0, 0, math.radians(-35)), (-12.0, -D / 2 - 0.6, 4.0 + 21.5)))
    p.add(IK.lz("Door_Knob", [(0, 0), (0.6, 0), (0.7, 0.6), (0, 1.0)], _c("steel", 0.3, 0.9), (-12.0 + 20.0 * math.cos(math.radians(35)), -D / 2 - 0.6 - 20.0 * math.sin(math.radians(35)) - 1.0, 26.0), segs=32))
    frames = [IK.tube("wf", [(22, -D / 2 - 0.6, 24), (40, -D / 2 - 0.6, 24), (40, -D / 2 - 0.6, 40), (22, -D / 2 - 0.6, 40), (22, -D / 2 - 0.6, 24)], 0.7, trim, segs=12)]
    for sx in (-1, 1):
        x = sx * (W / 2 + 0.6)
        frames.append(IK.tube("wf", [(x, -9, 24), (x, 9, 24), (x, 9, 40), (x, -9, 40), (x, -9, 24)], 0.7, trim, segs=12))
    p.add(IK.merge("Window_Frames", frames))
    p.add(IK.merge("Trim_Corners", [IK.bx("tc", (3.0, 3.0, zw - 4.0), (sx * (W / 2 - 0.5), sy * (D / 2 - 0.5), 4.0 + (zw - 4.0) / 2), trim, ease=0.3) for sx in (-1, 1) for sy in (-1, 1)]))
    p.add(IK.rb("Window_Box", (20.0, 5.0, 5.0), (31.0, -D / 2 - 3.2, 21.0), trim, bevel=0.2))
    p.add(IK.merge("Window_Box_Flowers", [ball("fl", 1.6, (24.0 + k * 2.4, -D / 2 - 3.2, 22.5), _m("Bloom_Red", (0.85, 0.2, 0.2), 0.55)) for k in range(6)]))
    return {"size_in": s["size_in"], "rule": "ASTM F1148 / CPSC home playground: 6 ft use zone around"}


def build_shed(aid, p):
    s = ITEMS[aid]
    W, D = s["size_in"]
    zw, zr = s["wall_in"] + 6.0, s["ridge_in"] + 6.0
    siding, trim, roof = _c("siding", 0.65), _c("white", 0.5), _c("shingle", 0.85)
    for i, x in enumerate((-W / 2 + 6, 0, W / 2 - 6)):
        p.add(IK.bx(f"Floor_Skid_{i}", (3.5, D, 3.5), (x, 0, 1.75), _c("pt_green", 0.7), ease=0.3))
    p.add(IK.rb("Shed_Floor", (W, D, 2.5), (0, 0, 4.75), _c("cedar", 0.7), bevel=0.15))
    t = 1.5
    wall_with_openings(p, "Wall_Front", -W / 2, W / 2, -D / 2 + t / 2, t, 6.0, zw, [(-25.0, 25.0, 6.0, 74.0)], siding)
    wall_with_openings(p, "Wall_Back", -W / 2, W / 2, D / 2 - t / 2, t, 6.0, zw, [], siding)
    wall_with_openings(p, "Wall_Left", -D / 2 + t, D / 2 - t, -W / 2 + t / 2, t, 6.0, zw, [(-12.0, 12.0, 40.0, 60.0)], siding, along="Y")
    wall_with_openings(p, "Wall_Right", -D / 2 + t, D / 2 - t, W / 2 - t / 2, t, 6.0, zw, [], siding, along="Y")
    p.add(gable_end("Gable_Front", W, zw, zr, -D / 2 + t, t, siding), gable_end("Gable_Back", W, zw, zr, D / 2, t, siding))
    gable_roof(p, W, D, zw, zr, 6.0, roof)
    for nm, sx in (("L", -1), ("R", 1)):
        door = IK.rb(f"Door_{nm}", (24.6, 1.4, 67.0), (sx * 12.35, -D / 2 - 0.7, 6.5 + 33.5), trim, bevel=0.15)
        p.add(door)
        p.add(IK.merge(f"Door_Z_Brace_{nm}", [rbc("zb", (22.0, 0.9, 4.0), (sx * 12.35, -D / 2 - 1.8, z), trim) for z in (14.0, 66.0)]
                       + [turned(rbc("zb", (4.0, 0.9, 56.0), (0, 0, 0), trim), (0, math.radians(-21 * sx), 0), (sx * 12.35, -D / 2 - 1.8, 40.0))]))
    p.add(IK.tube("Door_Handle", [(4.0, -D / 2 - 2.8, 38.0), (4.0, -D / 2 - 2.8, 46.0)], 0.4, _c("black", 0.4, 0.6), segs=16))
    p.add(IK.bx("Door_Hasp", (4.0, 0.5, 1.5), (0, -D / 2 - 1.6, 44.0), _c("black", 0.4, 0.6), ease=0.1))
    p.add(IK.tube("Shed_Window_Frame", [(-W / 2 - 0.6, -12, 40), (-W / 2 - 0.6, 12, 40), (-W / 2 - 0.6, 12, 60), (-W / 2 - 0.6, -12, 60), (-W / 2 - 0.6, -12, 40)], 0.7, trim, segs=12))
    p.add(IK.merge("Trim_Corners", [IK.bx("tc", (3.0, 3.0, zw - 6.0), (sx * (W / 2 - 0.5), sy * (D / 2 - 0.5), 6.0 + (zw - 6.0) / 2), trim, ease=0.3) for sx in (-1, 1) for sy in (-1, 1)]))
    p.add(IK.rb("Ridge_Vent", (W - 12.0, 8.0, 1.6), (0, 0, zr + 2.6), roof, bevel=0.3))
    ramp = rbc("Entry_Ramp", (50.0, 18.0, 1.5), (0, 0, 0), _c("pt_green", 0.7), cuts=6)
    p.add(turned(ramp, (math.radians(-16), 0, 0), (0, -D / 2 - 8.5, 2.6)))
    return {"size_in": s["size_in"], "door_in": [50, 68]}


def build_sandbox(aid, p):
    s = ITEMS[aid]
    L, W, h = s["size_in"]
    wood = _c("cedar", 0.7)
    fr = [rbc("f", (L, 1.5, h), (0, sy * (W / 2 - 0.75), h / 2), wood, cuts=6) for sy in (-1, 1)]
    fr += [rbc("f", (1.5, W - 3.0, h), (sx * (L / 2 - 0.75), 0, h / 2), wood, cuts=6) for sx in (-1, 1)]
    p.add(IK.merge("Sandbox_Frame", fr))
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        x0, y0 = sx * (L / 2), sy * (W / 2)
        tri = [(x0, y0), (x0 - sx * 14.0, y0), (x0, y0 - sy * 14.0)]
        p.add(IK.prism(f"Corner_Seat_{i}", tri if sx * sy > 0 else tri[::-1], h, 1.5, wood, bevel=0.2))
    p.add(rbc("Sand_Fill", (L - 3.2, W - 3.2, h - 3.0), (0, 0, (h - 3.0) / 2 + 0.2), _c("sand", 0.95), bevel=0.4, cuts=6))
    p.add(IK.lz("Toy_Bucket", [(0, 0), (2.6, 0), (3.2, 5.0), (0, 5.0)], _c("red", 0.45), (-12.0, 8.0, h - 3.0), segs=40))
    p.add(IK.tube("Toy_Bucket_Bail", circ((-12.0, 8.0, h + 2.0), 3.2, 32, "XZ", 0, math.pi), 0.12, _c("yellow", 0.45), segs=16))
    p.add(IK.tube("Toy_Shovel_Handle", [(6.0, -6.0, h - 2.4), (6.0, 4.0, h - 2.4)], 0.4, _c("blue", 0.45), segs=12))
    p.add(IK.rb("Toy_Shovel_Blade", (3.5, 4.0, 0.4), (6.0, -8.0, h - 2.6), _c("blue", 0.45), bevel=0.3))
    p.add(IK.lz("Sand_Castle", [(0, 0), (4.0, 0), (3.2, 3.0), (3.2, 4.2), (1.8, 4.2), (1.8, 6.0), (0, 6.0)], _c("sand", 0.95), (14.0, 10.0, h - 3.0), segs=32))
    return {"size_in": s["size_in"]}


def build_swing_set(aid, p):
    s = ITEMS[aid]
    B, Hb = s["beam_in"], s["beam_h_in"]
    wood = _c("cedar", 0.65)
    steel = _c("steel", 0.35, 0.85)
    green = _c("green", 0.5)
    p.add(rbc("Top_Beam", (B + 8.0, 3.5, 5.5), (0, 0, Hb + 2.75), wood, cuts=6))
    spread = 34.0
    k = 0
    for sx in (-1, 1):
        x = sx * (B / 2)
        for sy in (-1, 1):
            p.add(timber(f"A_Frame_Leg_{k}", (x, sy * spread, 0.0), (x, sy * 1.5, Hb), (3.5, 3.5), wood))
            p.add(IK.tube(f"Ground_Anchor_{k}", [(x, sy * spread, -14.0), (x, sy * spread, 1.5)], 0.35, steel, segs=12))
            k += 1
        p.add(rbc(f"A_Frame_Brace_{'L' if sx < 0 else 'R'}", (1.5, spread * 1.2, 3.5), (x, 0, Hb * 0.4), wood))
    n = s["swings"]
    for i in range(n):
        xc = -B / 4 + i * (B / 2) / max(1, n - 1) if n > 1 else 0.0
        for nm, dx in (("L", -9.0), ("R", 9.0)):
            p.add(IK.bx(f"Swing_Hanger_{i}{nm}", (2.0, 2.0, 1.2), (xc + dx, 0, Hb - 0.6), steel, ease=0.2))
            p.add(IK.tube(f"Swing_Chain_{i}{nm}", [(xc + dx, 0, Hb - 1.2), (xc + dx * 0.92, 0, 17.5)], 0.28, _c("black", 0.6), segs=12))
        seat = rbc(f"Swing_Seat_{i}", (20.0, 6.0, 0.6), (xc, 0, 16.5), _c("black", 0.7), bevel=0.4, cuts=6)
        p.add(seat)
    zt, tw = s["deck_h_in"], 44.0
    xt = B / 2 + 6.0 + tw / 2
    for j, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        p.add(IK.bx(f"Tower_Post_{j}", (3.5, 3.5, zt + 36.0), (xt + sx * (tw / 2 - 1.75), sy * (tw / 2 - 1.75), (zt + 36.0) / 2), wood, ease=0.3))
    p.add(IK.merge("Tower_Deck", [rbc("td", (tw - 4.0, 5.2, 1.0), (xt, -tw / 2 + 4.0 + q * 5.6, zt), wood) for q in range(7)]))
    p.add(IK.merge("Tower_Guard_Rail", [IK.tube("gr", [(xt - tw / 2 + 2, sy * (tw / 2 - 2), zt + 29.0), (xt + tw / 2 - 2, sy * (tw / 2 - 2), zt + 29.0)], 0.8, wood, segs=12)
                                        for sy in (-1, 1)] + [IK.tube("gr", [(xt + tw / 2 - 2, -tw / 2 + 2, zt + 29.0), (xt + tw / 2 - 2, tw / 2 - 2, zt + 29.0)], 0.8, wood, segs=12)]))
    lx = xt - tw / 2 + 4.0
    p.add(IK.merge("Ladder_Rails", [timber("lr", (lx + dx, -tw / 2 - 18.0, 0.0), (lx + dx, -tw / 2, zt), (1.5, 3.5), wood) for dx in (0.0, 16.0)]))
    p.add(IK.merge("Ladder_Rungs", [IK.tube("rg", [(lx, -tw / 2 - 18.0 * (1 - f), zt * f), (lx + 16.0, -tw / 2 - 18.0 * (1 - f), zt * f)], 0.6, wood, segs=12)
                                    for f in (0.2, 0.4, 0.6, 0.8)]))
    sl_len = math.hypot(zt - 6.0, 70.0)
    ang = math.atan2(zt - 6.0, 70.0)
    bed = rbc("Slide_Bed", (sl_len, 18.0, 0.8), (0, 0, 0), green, bevel=0.3, cuts=6)
    p.add(turned(bed, (0, ang, 0), (xt + tw / 2 + 35.0, 0, (zt + 6.0) / 2)))
    p.add(rbc("Slide_Exit", (14.0, 18.0, 0.8), (xt + tw / 2 + 77.0, 0, 6.0), green, bevel=0.3, cuts=6))
    for nm, sy in (("L", -1), ("R", 1)):
        p.add(IK.tube(f"Slide_Rail_{nm}", [(xt + tw / 2, sy * 9.4, zt + 4.0), (xt + tw / 2 + 70.0, sy * 9.4, 10.0), (xt + tw / 2 + 84.0, sy * 9.4, 10.0)], 0.6, green, segs=12))
        p.add(IK.tube(f"Slide_Leg_{nm}", [(xt + tw / 2 + 80.0, sy * 9.0, 6.0), (xt + tw / 2 + 80.0, sy * 9.0, 0.5)], 0.6, steel, segs=12))
    return {"beam_in": B, "beam_h_in": Hb, "swings": n, "deck_h_in": zt, "rule": "ASTM F1148: anchored, 8 in between swing chains, 6 ft use zone"}


def build_trampoline(aid, p):
    s = ITEMS[aid]
    R = s["dia_in"] / 2
    zf = s["frame_h_in"]
    steel = _c("steel", 0.35, 0.85)
    blk = _c("black", 0.7)
    pad = _c("blue", 0.6)
    p.add(IK.tube("Frame_Ring", circ((0, 0, zf), R, 96), 0.85, steel, segs=12))
    for i in range(6):
        a0, a1 = 2 * math.pi * i / 6 - 0.12, 2 * math.pi * i / 6 + 0.12
        pa = (R * math.cos(a0), R * math.sin(a0))
        pb = (R * math.cos(a1), R * math.sin(a1))
        p.add(IK.tube(f"Frame_Leg_{i}", [(pa[0], pa[1], zf), (pa[0], pa[1], 0.85), (pb[0], pb[1], 0.85), (pb[0], pb[1], zf)], 0.8, steel, segs=12))
    rm = R - 8.0
    ns = s["springs"]
    p.add(IK.merge("Springs", [IK.tube("sp", [(R * math.cos(a), R * math.sin(a), zf), (rm * math.cos(a), rm * math.sin(a), zf - 0.6)], 0.3, steel, segs=12)
                               for a in (2 * math.pi * k / ns for k in range(ns))]))
    p.add(IK.lz("Jump_Mat", [(0, 0), (rm, 0), (rm, 0.15), (0, 0.15)], blk, (0, 0, zf - 0.8), segs=96))
    segs = []
    for k in range(24):
        a = 2 * math.pi * (k + 0.5) / 24
        seg = rbc("pd", (2 * (R - 2) * math.sin(math.pi / 24) + 0.8, 12.0, 1.5), (0, 0, 0), pad, bevel=0.35)
        segs.append(turned(seg, (0, 0, a - math.pi / 2), ((R - 2.0) * math.cos(a), (R - 2.0) * math.sin(a), zf + 1.4)))
    p.add(IK.merge("Frame_Pad", segs))
    zt = zf + s["net_h_in"]
    poles, foam = [], []
    for i in range(6):
        a = 2 * math.pi * i / 6 + 0.3
        x, y = (R + 1.2) * math.cos(a), (R + 1.2) * math.sin(a)
        poles.append(IK.tube("np", [(x, y, zf - 6.0), (x, y, zt)], 0.6, steel, segs=12))
        foam.append(IK.tube("nf", [(x, y, zf + 2.0), (x, y, zt - 2.0)], 1.2, _c("black", 0.8), segs=12))
    p.add(IK.merge("Net_Poles", poles))
    p.add(IK.merge("Net_Pole_Foam", foam))
    p.add(IK.tube("Net_Top_Ring", circ((0, 0, zt), R + 1.2, 96), 0.5, _c("black", 0.6), segs=12))
    net = [IK.tube("n", [((R - 0.5) * math.cos(a), (R - 0.5) * math.sin(a), zf + 1.0), ((R + 1.0) * math.cos(a), (R + 1.0) * math.sin(a), zt)], 0.06, blk, segs=12)
           for a in (2 * math.pi * k / 72 for k in range(72))]
    net += [IK.tube("n", circ((0, 0, zf + 1.0 + f * (zt - zf - 1.0)), R - 0.5 + 1.5 * f, 96), 0.06, blk, segs=12) for f in (0.2, 0.4, 0.6, 0.8)]
    p.add(IK.merge("Enclosure_Net", net))
    p.add(IK.merge("Entry_Ladder", [timber("ld", (R + 6.0, sy * 9.0, 0.0), (R + 1.5, sy * 9.0, zf - 1.0), (1.2, 2.5), steel) for sy in (-1, 1)]
                   + [IK.tube("rg", [(R + 6.0 - 4.5 * f, -9.0, zf * f), (R + 6.0 - 4.5 * f, 9.0, zf * f)], 0.6, steel, segs=12) for f in (0.35, 0.7)]))
    return {"dia_in": s["dia_in"], "springs": ns, "rule": "ASTM F2225: padded frame + net enclosure"}


def build_scooter(aid, p):
    s = ITEMS[aid]
    r = s["wheel_mm"] / 25.4 / 2
    alu = _c("steel", 0.3, 0.85)
    blk = _c("black", 0.6)
    pu = _m("Wheel_PU", (0.3, 0.75, 0.9), 0.4)
    p.add(IK.rb("Deck", (4.5, 18.0, 1.0), (0, 0, r + 0.2), alu, bevel=0.3))
    p.add(IK.rb("Deck_Grip_Tape", (4.2, 16.0, 0.08), (0, 0, r + 0.74), blk, bevel=0.3))
    p.add(wheel("Wheel_Front", (0, -11.5, r), r, 1.0, pu))
    p.add(wheel("Wheel_Rear", (0, 10.5, r), r, 1.0, pu))
    p.add(IK.rb("Rear_Brake_Fender", (1.6, 4.0, 0.4), (0, 10.5, 2 * r + 0.4), alu, bevel=0.3))
    p.add(IK.merge("Fork", [IK.tube("fk", [(sx * 0.9, -11.5, r), (sx * 0.9, -12.0, r + 4.0)], 0.3, alu, segs=12) for sx in (-1, 1)]))
    p.add(IK.bx("Folding_Clamp", (1.8, 2.0, 2.0), (0, -9.6, r + 1.4), alu, ease=0.3))
    p.add(IK.tube("Steering_Column", [(0, -12.0, r + 4.0), (0, -12.5, s["bar_in"])], 0.55, alu, segs=16))
    p.add(IK.tube("T_Bar", [(-7.0, -12.5, s["bar_in"]), (7.0, -12.5, s["bar_in"])], 0.45, alu, segs=16))
    for nm, sx in (("L", -1), ("R", 1)):
        p.add(IK.tube(f"Grip_{nm}", [(sx * 4.0, -12.5, s["bar_in"]), (sx * 7.6, -12.5, s["bar_in"])], 0.6, blk, segs=16))
    p.add(IK.tube("Kickstand", [(2.2, 2.0, r + 0.1), (4.5, 4.0, 0.15)], 0.15, alu, segs=12))
    return {"wheel_mm": s["wheel_mm"], "bar_in": s["bar_in"], "rule": "ASTM F2264 rear fender brake"}


def build_wagon(aid, p):
    s = ITEMS[aid]
    L, W, h = s["bed_in"]
    r = s["wheel_dia_in"] / 2
    red, blk, steel = _c("red", 0.35, 0.4), _c("black", 0.6), _c("steel", 0.35, 0.85)
    zb = 2 * r - 1.0
    p.add(IK.rb("Bed_Floor", (L, W, 0.6), (0, 0, zb), red, bevel=0.25))
    sides = [rbc("sd", (L, 0.5, h), (0, sy * (W / 2 - 0.25), zb + h / 2), red, bevel=0.2) for sy in (-1, 1)]
    sides += [rbc("sd", (0.5, W - 1.0, h), (sx * (L / 2 - 0.25), 0, zb + h / 2), red, bevel=0.2) for sx in (-1, 1)]
    p.add(IK.merge("Bed_Sides", sides))
    p.add(IK.tube("Bed_Rolled_Lip", [(-L / 2, -W / 2, zb + h), (L / 2, -W / 2, zb + h), (L / 2, W / 2, zb + h), (-L / 2, W / 2, zb + h), (-L / 2, -W / 2, zb + h)], 0.35, red, segs=12))
    for nm, x in (("Front", -L / 2 + 5.0), ("Rear", L / 2 - 5.0)):
        p.add(IK.tube(f"Axle_{nm}", [(x, -W / 2 - 1.0, r), (x, W / 2 + 1.0, r)], 0.3, steel, segs=12))
        for sy in (-1, 1):
            p.add(IK.disc(f"Wheel_{nm}_{'L' if sy < 0 else 'R'}", (x, sy * (W / 2 + 1.2) - (1.0 if sy > 0 else -1.0) * 0, r), r, 1.8, blk, axis="Y" if sy > 0 else "-Y", segs=40))
            p.add(IK.disc(f"Hub_Cap_{nm}_{'L' if sy < 0 else 'R'}", (x, sy * (W / 2 + 3.0), r), 1.4, 0.4, steel, axis="Y" if sy > 0 else "-Y", segs=32))
        if nm == "Front":
            p.add(IK.lz("Fifth_Wheel", [(0, 0), (3.5, 0), (3.5, 0.6), (0, 0.6)], steel, (x, 0, r + 0.4), segs=40))
            p.add(IK.merge("Axle_Struts", [IK.tube("as", [(x, sy * (W / 2 - 1.0), r), (x, sy * 2.0, zb - 0.4)], 0.25, steel, segs=12) for sy in (-1, 1)]))
    xf = -L / 2 + 5.0
    p.add(IK.tube("Handle_Tube", [(xf - 2.0, 0, r), (xf - 14.0, 0, r + 6.0), (xf - 26.0, 0, r + 14.0)], 0.4, blk, segs=12))
    p.add(IK.tube("Handle_Grip", circ((xf - 28.0, 0, r + 15.0), 2.2, 24, "XZ"), 0.4, blk, segs=12))
    return {"bed_in": s["bed_in"], "wheel_dia_in": s["wheel_dia_in"]}


BUILDERS = {"bird_bath": build_bird_bath, "feeder_pole": build_feeder_pole, "chalk": build_chalk, "compost": build_compost, "deck": build_deck,
            "flower_bed": build_flower_bed, "grill": build_grill, "hose_reel": build_hose_reel, "house_numbers": build_house_numbers,
            "patio_set": build_patio_set, "planter": build_planter, "playhouse": build_playhouse, "porch_swing": build_porch_swing,
            "rain_barrel": build_rain_barrel, "raised_bed": build_raised_bed, "cart": build_cart, "sandbox": build_sandbox,
            "scooter": build_scooter, "shed": build_shed, "aframe_sign": build_aframe_sign, "swing_set": build_swing_set,
            "trampoline": build_trampoline, "wagon": build_wagon}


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
    above = [o for o in p.parts if o.type == "MESH" and not BELOW.match(o.name)]
    pts = [o.matrix_world @ Vector(c) for o in above for c in o.bound_box]
    lo = [min(q[i] for q in pts) for i in range(3)]
    hi = [max(q[i] for q in pts) for i in range(3)]
    root.location.z = -lo[2]                                   # lowest above-grade point on z = 0
    hi[2] -= lo[2]
    lo[2] = 0.0
    finish(root, aid, tuple(hi[i] - lo[i] for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    origin = {"porch_swing": "hangs from the porch ceiling (lifted to z = 0)", "house_numbers": "wall plane y = 0, front -Y"}.get(s["family"], "rests on grade z = 0, front -Y")
    sheet = {"factory": FACTORY, "family": s["family"], "ports": p.ports, "origin": origin,
             "standards": ["yard_standards.items", YS["_sources"][s["source"]]]}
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
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} yard goods.")


if __name__ == "__main__":
    main()
