"""
Hearth & Beam - home furniture factory (residential line; golden rule G1). Fictional makes only (L2).

Every product is sized by assets/standards/home_standards.json: items.<id> (w, d, h in inches, seat/mattress heights,
drawer counts, wood + fabric finish) and construction (top/case/shelf thickness, reveals, leg diameters, cushion
depths, bunk guard rules). Families:
  upholstered  sofa, L sectional, armchair, ottoman, bed bench, bean bag
  tables       coffee, end, console, dining, game, folding, kid desk
  chairs       dining chair, counter stool, kid desk chair
  beds         queen, full, twin, bunk (ASTM F1427 guard rails: top >= 5 in over the mattress, gaps < 3.5 in)
  casegoods    nightstands, dressers, chest, sideboard, media consoles, bookcases, toy chest, vanities, island, shoe bench
  storage      wire shelving, pantry shelving
Game frame: feet, +Z up, the front faces -Y, origin on the floor at the centre of the footprint. A product sheet records
size, mass (part volumes x density), finishes and seat / sleep / work surfaces for the game.

ID TABLE (script_declares_asset needs the literals):
  "home_sofa_3seat" "home_sectional_l" "home_armchair" "home_ottoman" "home_bench_bed" "home_beanbag"
  "home_table_coffee" "home_table_end" "home_table_console_48" "home_table_dining_72" "home_table_game" "home_table_folding" "home_desk_kid"
  "home_chair_dining" "home_stool_counter" "home_chair_desk_kid"
  "home_bed_queen" "home_bed_full" "home_bed_twin" "home_bed_bunk_twin"
  "home_nightstand" "home_nightstand_kid" "home_dresser_6drawer" "home_dresser_4drawer" "home_chest_5drawer" "home_sideboard_60"
  "home_media_console_72" "home_media_console_60" "home_bookcase_36" "home_bookcase_kid" "home_toy_chest"
  "home_vanity_24" "home_vanity_36" "home_vanity_60_double" "home_kitchen_island_4" "home_bench_shoe"
  "home_shelving_wire_48" "home_pantry_shelving"
"""

import json
import math
import os
import sys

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

FACTORY = "furniture"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
HS = json.load(open(os.path.join(ROOT, "assets/standards/home_standards.json"), encoding="utf-8"))
C = HS["construction"]
DENS = HS["density_lb_ft3"]

FAMILY_OF = {
    "upholstered": ["home_sofa_3seat", "home_sectional_l", "home_armchair", "home_ottoman", "home_bench_bed", "home_beanbag"],
    "tables": ["home_table_coffee", "home_table_end", "home_table_console_48", "home_table_dining_72", "home_table_game", "home_table_folding", "home_desk_kid"],
    "chairs": ["home_chair_dining", "home_stool_counter", "home_chair_desk_kid"],
    "beds": ["home_bed_queen", "home_bed_full", "home_bed_twin", "home_bed_bunk_twin"],
    "casegoods": ["home_nightstand", "home_nightstand_kid", "home_dresser_6drawer", "home_dresser_4drawer", "home_chest_5drawer", "home_sideboard_60",
                  "home_media_console_72", "home_media_console_60", "home_bookcase_36", "home_bookcase_kid", "home_toy_chest",
                  "home_vanity_24", "home_vanity_36", "home_vanity_60_double", "home_kitchen_island_4", "home_bench_shoe"],
    "storage": ["home_shelving_wire_48", "home_pantry_shelving"],
}
PRODUCTS = {aid: fam for fam, ids in FAMILY_OF.items() for aid in ids}


# ------------------------------------------------------------------ materials + mass ledger
class Kit:
    """Materials for one product, and a ledger of part volumes for the mass estimate."""

    def __init__(self, it):
        M = HS["materials"]
        wood = it.get("wood", "oak_natural")
        fab = it.get("fabric", "oat_linen")
        metal = wood in ("black_steel", "chrome")
        wrgb = M["wood"][wood]
        self.wood = make_mat(f"Wood_{wood}", (*wrgb, 1), roughness=0.25 if wood == "chrome" else (0.4 if "paint" in wood else 0.55),
                             metallic=0.9 if metal else 0.0)
        self.wood_kind = "steel" if metal else ("painted_wood" if "paint" in wood else "hardwood")
        self.fabric = make_mat(f"Fabric_{fab}", (*M["fabric"][fab], 1), roughness=0.92)
        self.dark = make_mat("Shadow_Recess", (0.06, 0.05, 0.05, 1), roughness=0.9)
        self.metal = make_mat("Hardware_SatinNickel", (0.72, 0.72, 0.7, 1), roughness=0.3, metallic=0.9)
        self.white = make_mat("Bedding_White", (0.95, 0.95, 0.93, 1), roughness=0.95)
        self.stone = make_mat(f"Stone_{it.get('top', 'quartz_white')}", (*M["stone"][it.get("top", "quartz_white")], 1), roughness=0.2)
        self.mass = 0.0
        self.parts = []

    def add(self, ob, vol_ft3=0.0, kind=None):
        self.parts.append(ob)
        self.mass += vol_ft3 * DENS[kind or self.wood_kind]
        return ob


def box(k, name, x0, x1, y0, y1, z0, z1, mat, bevel=0.12, kind=None, fill=1.0):
    """Box between bounds in inches (converted to feet). Hard pieces (bevel < 0.25: case panels, tops, rails, fronts)
    use the shared eased-edge box (construction.edge_ease_in real bevel + weighted normals, R-rule reuse) so flat panels
    stay honestly flat and smooth-shaded; soft pieces (cushions, pads) keep the superellipsoid pillow."""
    sx, sy, sz = (x1 - x0) * IN, (y1 - y0) * IN, (z1 - z0) * IN
    c = ((x0 + x1) / 2 * IN, (y0 + y1) / 2 * IN, (z0 + z1) / 2 * IN)
    if bevel < 0.25:
        ob = add_beveled_box(name, (sx, sy, sz), c, mat, C.get("edge_ease_in", 0.125) * IN, 3)
    else:
        ob = G.rbox(name, (sx, sy, sz), c, mat, bevel=bevel)
    return k.add(ob, sx * sy * sz * fill, kind)


def leg(k, name, x, y, z0, z1, dia, mat, taper=0.7, kind=None):
    """Turned, tapered leg (inches)."""
    r, h = dia / 2, z1 - z0
    prof = [(0.0, 0.0), (r * taper, 0.0), (r * taper, 0.3), (r * (taper + (1 - taper) * 0.5), h * 0.5), (r, h * 0.92), (r * 0.96, h), (0.0, h)]
    ob = lathe(name, [(a * IN, b * IN) for a, b in prof], mat, segs=32)
    ob.location = (x * IN, y * IN, z0 * IN)
    return k.add(ob, math.pi * (r * IN) ** 2 * h * IN * 0.8, kind)


def knob(k, name, x, y, z, mat):
    """Mushroom knob on a drawer face (front faces -Y)."""
    r = C["pull_dia_in"] / 2
    p = C["pull_proud_in"]
    ob = lathe(name, [(0, 0), (r * 0.35 * IN, 0), (r * 0.3 * IN, p * 0.5 * IN), (r * IN, p * 0.75 * IN), (r * 0.8 * IN, p * IN), (0, p * IN)], mat, segs=32)
    ob.rotation_euler = (math.pi / 2, 0, 0)
    ob.location = (x * IN, y * IN, z * IN)
    return k.add(ob, 0.0)


def bar_pull(k, name, x, y, z, length, mat):
    return k.add(sweep(name, [((x - length / 2) * IN, y * IN, z * IN), ((x - length / 2) * IN, (y - 1.0) * IN, z * IN),
                              ((x + length / 2) * IN, (y - 1.0) * IN, z * IN), ((x + length / 2) * IN, y * IN, z * IN)], 0.22 * IN, mat, segs=24))


def rod(k, name, p0, p1, dia, mat, kind=None):
    ob = sweep(name, [tuple(v * IN for v in p0), tuple(v * IN for v in p1)], dia / 2 * IN, mat, segs=24)
    L = math.dist(p0, p1) * IN
    return k.add(ob, math.pi * (dia / 2 * IN) ** 2 * L, kind)


# ------------------------------------------------------------------ casework pieces
def drawer_bank(k, prefix, x0, x1, z0, z1, rows, cols, y_front, pulls="knob", box_depth=14.0):
    """Drawer fronts with even reveals over the opening x0..x1, z0..z1 (inches); knobs or bar pulls centred. Behind each
    front a DrawerBox (sides + bottom, open top, 1/2 in walls) runs box_depth back on its slides: the drawer opens."""
    rv = C["drawer_reveal_in"]
    t = C["drawer_front_t_in"]
    w = (x1 - x0 - rv * (cols + 1)) / cols
    h = (z1 - z0 - rv * (rows + 1)) / rows
    for r in range(rows):
        for c in range(cols):
            a = x0 + rv + c * (w + rv)
            b = z0 + rv + r * (h + rv)
            box(k, f"{prefix}_Front_{r}_{c}", a, a + w, y_front - t, y_front, b, b + h, k.wood, bevel=0.08)
            drawer_box(k, f"{prefix}_DrawerBox_{r}_{c}", a + 1.5, a + w - 1.5, y_front, y_front + box_depth, b + 0.75, b + h - 1.0)
            if pulls == "bar" and w > 14:
                bar_pull(k, f"{prefix}_Pull_{r}_{c}", a + w / 2, y_front - t, b + h * 0.55, min(8.0, w * 0.4), k.metal)
            else:
                n = 2 if w > 24 else 1
                for i in range(n):
                    knob(k, f"{prefix}_Knob_{r}_{c}_{i}", a + w * (i + 1) / (n + 1), y_front - t, b + h * 0.55, k.metal)


def drawer_box(k, name, x0, x1, y0, y1, z0, z1, wall=0.5):
    """Open-top drawer box: bottom, two sides, back (the front is the drawer face)."""
    box(k, f"{name}_Bottom", x0, x1, y0, y1, z0, z0 + wall, k.wood, bevel=0.04)
    box(k, f"{name}_SideL", x0, x0 + wall, y0, y1, z0 + wall, z1, k.wood, bevel=0.04)
    box(k, f"{name}_SideR", x1 - wall, x1, y0, y1, z0 + wall, z1, k.wood, bevel=0.04)
    box(k, f"{name}_Back", x0 + wall, x1 - wall, y1 - wall, y1, z0 + wall, z1, k.wood, bevel=0.04)


def welt(k, name, x0, x1, y0, y1, z, r=0.22, corner=1.6):
    """Piping (welt cord) around a cushion's top edge: a rounded-rectangle loop, inches."""
    pts = []
    for cx, cy, a0 in ((x1 - corner, y0 + corner, -90), (x1 - corner, y1 - corner, 0), (x0 + corner, y1 - corner, 90),
                       (x0 + corner, y0 + corner, 180)):
        for i in range(5):
            a = math.radians(a0 + 90 * i / 4)
            pts.append(((cx + corner * math.cos(a)) * IN, (cy + corner * math.sin(a)) * IN, z * IN))
    pts.append(pts[0])
    return k.add(sweep(name, pts, r * IN, k.fabric, segs=12), 0.0)


def carcass(k, prefix, W, D, H, base="plinth", top_mat=None, top_t=None, overhang=None):
    """Case: sides, top, bottom, back, kick or feet. Returns (inner x0, x1, z0, z1, front y). Front at y = -D/2."""
    st = C["case_side_t_in"]
    tt = top_t or C["top_t_in"]
    ov = C["top_overhang_in"] if overhang is None else overhang
    zb = C["plinth_h_in"] if base == "plinth" else (C["kick_h_in"] if base == "kick" else 4.0)
    if base in ("plinth", "kick"):
        sb = C["plinth_setback_in"] if base == "plinth" else C["kick_setback_in"]
        box(k, f"{prefix}_Plinth", -W / 2 + sb, W / 2 - sb, -D / 2 + sb, D / 2 - sb, 0, zb, k.dark if base == "kick" else k.wood, bevel=0.06, fill=0.2)
    else:
        for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
            leg(k, f"{prefix}_Foot{i}", sx * (W / 2 - 2), sy * (D / 2 - 2), 0, zb, C["leg_dia_in"]["case"] * 1.2, k.wood, taper=0.6)
    zt = H - tt
    for s in (-1, 1):
        box(k, f"{prefix}_Side{'LR'[s > 0]}", s * W / 2 - (st if s > 0 else 0), s * W / 2 + (st if s < 0 else 0), -D / 2, D / 2, zb, zt, k.wood, bevel=0.05)
    box(k, f"{prefix}_Back", -W / 2 + st, W / 2 - st, D / 2 - C["back_t_in"], D / 2, zb, zt, k.wood, bevel=0.04)
    box(k, f"{prefix}_Bottom", -W / 2 + st, W / 2 - st, -D / 2, D / 2, zb, zb + st, k.wood, bevel=0.04)
    box(k, f"{prefix}_Top", -W / 2 - ov, W / 2 + ov, -D / 2 - ov, D / 2 + 0.25, zt, H, top_mat or k.wood, bevel=0.1, kind="stone" if top_mat is k.stone else None)
    return -W / 2 + st, W / 2 - st, zb + st, zt, -D / 2


# ------------------------------------------------------------------ builders by family
def build_upholstered(aid, it, k):
    W, D, H = it["w"], it["d"], it["h"]
    sh = it.get("seat_h", 18)
    if aid == "home_beanbag":
        prof = [(0, 0), (W * 0.42, 0), (W * 0.5, H * 0.25), (W * 0.47, H * 0.55), (W * 0.33, H * 0.85), (W * 0.15, H), (0, H * 0.97)]
        ob = lathe("Beanbag_Body", [(a * IN, b * IN) for a, b in prof], k.fabric, segs=48)
        k.add(ob, math.pi * (W / 2 * IN) ** 2 * H * IN * 0.6, "foam_fabric")
        return {"seat_h_in": 13}
    if aid == "home_ottoman":
        box(k, "Ottoman_Body", -W / 2, W / 2, -D / 2, D / 2, 4, H, k.fabric, bevel=0.3, kind="foam_fabric")
        for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
            leg(k, f"Ottoman_Leg{i}", sx * (W / 2 - 2.5), sy * (D / 2 - 2.5), 0, 4.2, C["leg_dia_in"]["sofa"], k.wood)
        for i in range(3):  # button tufts
            for j in range(2):
                knob(k, f"Ottoman_Tuft{i}{j}", -W / 4 + i * W / 4, 0, H - 0.6, k.fabric).rotation_euler = (0, 0, 0)
        return {"seat_h_in": H}
    if aid == "home_bench_bed":
        box(k, "Seat_Cushion", -W / 2, W / 2, -D / 2, D / 2, H - 4, H, k.fabric, bevel=0.35, kind="foam_fabric")
        box(k, "Bench_Rail", -W / 2 + 1, W / 2 - 1, -D / 2 + 1, D / 2 - 1, H - 6.5, H - 4, k.wood, bevel=0.08)
        for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
            leg(k, f"Bench_Leg{i}", sx * (W / 2 - 2), sy * (D / 2 - 2), 0, H - 6.5, C["leg_dia_in"]["sofa"] * 1.1, k.wood)
        return {"seat_h_in": H}
    # sofa / sectional / armchair: plinth, seat deck, cushions, back cushions, rolled arms, legs
    arm_w = C["arm_w_in"]
    arm_h = it.get("arm_h", 25)
    ct, bt = C["seat_cushion_t_in"], C["back_cushion_t_in"]
    legs_h = 4.0
    deck = sh - ct
    main_d = it.get("seat_d_in", D)
    runs = [(-W / 2, W / 2, -D / 2, -D / 2 + main_d, "main")]
    if aid == "home_sectional_l":  # chaise return on the left, toward the front
        runs = [(-W / 2, W / 2, D / 2 - main_d, D / 2, "main"), (-W / 2, -W / 2 + main_d + 4, -D / 2, D / 2 - main_d, "chaise")]
    for ri, (x0, x1, y0, y1, tag) in enumerate(runs):
        box(k, f"Base_{tag}", x0 + 1, x1 - 1, y0 + 1, y1 - 1, legs_h, deck, k.fabric, bevel=0.15, kind="foam_fabric", fill=0.5)
        if tag == "main":
            seat_x0 = x0 + arm_w
            seat_x1 = x1 - (arm_w if aid != "home_sectional_l" else arm_w)
            back_y1 = y1
            n = 1 if aid == "home_armchair" else max(2, round((seat_x1 - seat_x0) / 28))
            cw = (seat_x1 - seat_x0) / n
            for i in range(n):
                a = seat_x0 + i * cw
                box(k, f"SeatCushion_{tag}{i}", a + 0.3, a + cw - 0.3, y0 + 1, back_y1 - bt, deck, sh, k.fabric, bevel=0.45, kind="foam_fabric")
                welt(k, f"SeatCushion_{tag}{i}_Welt", a + 0.9, a + cw - 0.9, y0 + 1.6, back_y1 - bt - 0.6, sh - 1.0, corner=3.2)
                box(k, f"BackCushion_{tag}{i}", a + 0.5, a + cw - 0.5, back_y1 - bt, back_y1 - 1, deck, H - 1, k.fabric, bevel=0.5, kind="foam_fabric")
            box(k, f"BackFrame_{tag}", x0 + 1, x1 - 1, y1 - 3, y1, deck, H - 3, k.fabric, bevel=0.25, kind="foam_fabric", fill=0.6)
        else:
            box(k, f"ChaiseCushion", x0 + arm_w, x1 - 1, y0 + 1, y1 + 2, deck, sh, k.fabric, bevel=0.45, kind="foam_fabric")
        for i, (lx, ly) in enumerate(((x0 + 3, y0 + 3), (x1 - 3, y0 + 3), (x0 + 3, y1 - 3), (x1 - 3, y1 - 3))):
            leg(k, f"Leg_{tag}{i}", lx, ly, 0, legs_h, C["leg_dia_in"]["sofa"], k.wood, taper=0.55)
    # rolled arms on the outer ends
    ys = (-D / 2, -D / 2 + main_d) if aid != "home_sectional_l" else (-D / 2, D / 2)
    for s, xa in ((-1, -W / 2), (1, W / 2 - arm_w)):
        if aid == "home_sectional_l" and s < 0:
            y_lo = -D / 2
        else:
            y_lo = ys[0] if aid != "home_sectional_l" else D / 2 - main_d
        box(k, f"Arm{'LR'[s > 0]}", xa, xa + arm_w, y_lo + 0.5, ys[1] - 0.5, legs_h, arm_h - 2, k.fabric, bevel=0.3, kind="foam_fabric", fill=0.6)
        roll = sweep(f"ArmRoll{'LR'[s > 0]}", [((xa + arm_w / 2) * IN, (y_lo + 1) * IN, (arm_h - 2.5) * IN), ((xa + arm_w / 2) * IN, (ys[1] - 1) * IN, (arm_h - 2.5) * IN)],
                     arm_w / 2 * IN, k.fabric, segs=32)
        k.add(roll, 0.0)
    return {"seat_h_in": sh, "seats": 1 if aid == "home_armchair" else (4 if aid == "home_sectional_l" else 3)}


def build_table(aid, it, k):
    W, D, H = it["w"], it["d"], it["h"]
    tt = C["top_t_in"]
    metal = k.wood_kind == "steel"
    top_mat = k.wood
    if aid == "home_table_folding":
        top_mat = make_mat("Plastic_Granite_Gray", (0.62, 0.62, 0.6, 1), roughness=0.6)
        box(k, "Top", -W / 2, W / 2, -D / 2, D / 2, H - 1.75, H, top_mat, bevel=0.2, kind="plastic", fill=0.3)
        for s in (-1, 1):
            x = s * (W / 2 - 6)
            rod(k, f"LegFrameA{s}", (x, -D / 2 + 2, 0), (x, -D / 2 + 4, H - 1.75), 1.0, k.wood, "steel")
            rod(k, f"LegFrameB{s}", (x, D / 2 - 2, 0), (x, D / 2 - 4, H - 1.75), 1.0, k.wood, "steel")
            rod(k, f"LegBrace{s}", (x, -D / 2 + 2, 0.5), (x, D / 2 - 2, 0.5), 1.0, k.wood, "steel")
        # steel apron rails under the long edges + the end rails the legs fold against (real folding-table frame)
        for s in (-1, 1):
            box(k, f"Apron_Rail{'FB'[s > 0]}", -W / 2 + 1, W / 2 - 1, s * (D / 2 - 1.5) - 0.5, s * (D / 2 - 1.5) + 0.5, H - 3.25, H - 1.75, k.wood, bevel=0.1, kind="steel", fill=0.25)
            box(k, f"Apron_End{'LR'[s > 0]}", s * (W / 2 - 1.5) - 0.5, s * (W / 2 - 1.5) + 0.5, -D / 2 + 1, D / 2 - 1, H - 3.25, H - 1.75, k.wood, bevel=0.1, kind="steel", fill=0.25)
        rod(k, "Stretcher_Fold", (-W / 2 + 6, 0, H - 3.0), (W / 2 - 6, 0, H - 3.0), 0.75, k.wood, "steel")
        return {"work_h_in": H}
    box(k, "Top", -W / 2, W / 2, -D / 2, D / 2, H - tt, H, top_mat, bevel=0.1)
    ah, at = C["apron_h_in"], C["apron_t_in"]
    li = C["leg_inset_in"]
    ld = C["leg_dia_in"]["table"] * (0.75 if W < 30 else 1.0)
    za = H - tt - ah
    for s in (-1, 1):
        box(k, f"ApronX{s}", -W / 2 + li + ld, W / 2 - li - ld, s * (D / 2 - li - ld / 2) - at / 2, s * (D / 2 - li - ld / 2) + at / 2, za, H - tt, k.wood, bevel=0.05)
        box(k, f"ApronY{s}", s * (W / 2 - li - ld / 2) - at / 2, s * (W / 2 - li - ld / 2) + at / 2, -D / 2 + li + ld, D / 2 - li - ld, za, H - tt, k.wood, bevel=0.05)
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        leg(k, f"Leg{i}", sx * (W / 2 - li - ld / 2), sy * (D / 2 - li - ld / 2), 0, H - tt, ld, k.wood, taper=0.65)
    if aid in ("home_table_coffee", "home_table_end", "home_table_console_48"):
        box(k, "LowerShelf", -W / 2 + li, W / 2 - li, -D / 2 + li, D / 2 - li, 5, 5 + C["shelf_t_in"], k.wood, bevel=0.06)
    if aid == "home_desk_kid":
        box(k, "Drawer", -W / 4, W / 4, -D / 2 - 0.25, -D / 2 + 0.6, za + 0.3, H - tt - 0.3, k.wood, bevel=0.06)
        knob(k, "DrawerKnob", 0, -D / 2 - 0.25, za + ah / 2, k.metal)
        box(k, "Hutch_Back", -W / 2, W / 2, D / 2 - 1, D / 2, H, H + 10, k.wood, bevel=0.05)
        for s in (-1, 1):   # hutch side panels + a shelf across them (real kids' desk hutch)
            box(k, f"Hutch_Side{'LR'[s > 0]}", s * W / 2 - (0.75 if s > 0 else 0), s * W / 2 + (0 if s > 0 else 0.75), D / 2 - 8, D / 2 - 1, H, H + 10, k.wood, bevel=0.05)
        box(k, "Hutch_Shelf", -W / 2 + 0.75, W / 2 - 0.75, D / 2 - 8, D / 2 - 1, H + 9.25, H + 10, k.wood, bevel=0.05)
    if aid == "home_table_game":
        box(k, "Felt", -W / 2 + 3, W / 2 - 3, -D / 2 + 3, D / 2 - 3, H - 0.4, H + 0.1, make_mat("Felt_Green", (0.12, 0.4, 0.22, 1), roughness=0.95), bevel=0.04)
    return {"work_h_in": H, "seats": it.get("seats")}


def build_chair(aid, it, k):
    W, D, H = it["w"], it["d"], it["h"]
    sh = it["seat_h"]
    ld = C["leg_dia_in"]["chair"]
    if aid == "home_stool_counter":
        seat = lathe("Seat", [(0, 0), (W / 2 * IN, 0), (W / 2 * IN, 1.5 * IN), (W * 0.45 * IN, 2.5 * IN), (0, 2.6 * IN)], k.fabric, segs=48)
        seat.location = (0, 0, (sh - 2.5) * IN)
        k.add(seat, math.pi * (W / 2 * IN) ** 2 * 2.5 * IN, "foam_fabric")
        for i in range(4):
            a = math.pi / 4 + i * math.pi / 2
            rod(k, f"Leg{i}", (math.cos(a) * (W / 2 - 1), math.sin(a) * (W / 2 - 1), 0), (math.cos(a) * 5, math.sin(a) * 5, sh - 2.5), 1.0, k.wood, "steel")
        ring = [(math.cos(2 * math.pi * j / 32) * (W / 2 - 2.2) * IN, math.sin(2 * math.pi * j / 32) * (W / 2 - 2.2) * IN, 9 * IN) for j in range(33)]
        k.add(sweep("FootRing", ring, 0.4 * IN, k.wood, segs=16), 0.02, "steel")
        rod(k, "BackPost", (0, W / 2 - 2, sh), (0, W / 2 - 1, H), 1.0, k.wood, "steel")
        box(k, "BackRest", -6, 6, W / 2 - 2, W / 2, H - 5, H, k.fabric, bevel=0.35, kind="foam_fabric")
        return {"seat_h_in": sh}
    box(k, "Seat", -W / 2, W / 2, -D / 2, D / 2, sh - 1.5, sh, k.wood, bevel=0.15)
    if aid == "home_chair_dining":
        box(k, "SeatPad", -W / 2 + 1, W / 2 - 1, -D / 2 + 1, D / 2 - 2, sh, sh + 1.5, k.fabric, bevel=0.4, kind="foam_fabric")
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        top = sh - 1.5 if sy < 0 else H
        leg(k, f"Leg{i}", sx * (W / 2 - 1), sy * (D / 2 - 1), 0, top, ld, k.wood, taper=0.75)
    n = 4 if W > 17 else 3
    for j in range(n):
        x = -W / 2 + 2.5 + j * (W - 5) / (n - 1)
        box(k, f"BackSlat{j}", x - 0.6, x + 0.6, D / 2 - 1.6, D / 2 - 0.6, sh + 2, H - 3, k.wood, bevel=0.1)
    box(k, "BackRail", -W / 2 + 1, W / 2 - 1, D / 2 - 1.8, D / 2 - 0.4, H - 3.5, H, k.wood, bevel=0.12)
    for s in (-1, 1):
        box(k, f"Stretcher{s}", s * (W / 2 - 1) - 0.4, s * (W / 2 - 1) + 0.4, -D / 2 + 1, D / 2 - 1, 6, 7, k.wood, bevel=0.08)
    return {"seat_h_in": sh}


def mattress_set(k, prefix, x0, x1, y0, y1, z0, t, pillows=2):
    """Mattress + duvet + pillows; head at +Y. Inches."""
    box(k, f"{prefix}_Mattress", x0, x1, y0, y1, z0, z0 + t, k.white, bevel=0.35, kind="mattress", fill=0.9)
    drop = min(C["duvet_drop_in"], z0 + t - 2)
    box(k, f"{prefix}_Duvet", x0 - 1.2, x1 + 1.2, y0 - 1.2, y1 - 16, z0 + t - drop, z0 + t + 2.5, k.fabric, bevel=0.3, kind="foam_fabric", fill=0.15)
    pw, pd, pt = C["pillow_in"]
    n = pillows
    for i in range(n):
        cx = x0 + (x1 - x0) * (i + 0.5) / n
        box(k, f"{prefix}_Pillow{i}", cx - min(pw, (x1 - x0) / n - 2) / 2, cx + min(pw, (x1 - x0) / n - 2) / 2, y1 - pd - 2, y1 - 2, z0 + t, z0 + t + pt, k.white,
            bevel=0.55, kind="foam_fabric", fill=0.5)


def build_bed(aid, it, k):
    W, D, H = it["w"], it["d"], it["h"]
    mw, ml, mt = it["mattress"]
    post = C["bunk"]["post_in"] if aid == "home_bed_bunk_twin" else C["leg_dia_in"]["bed"]
    rail_h = 7.0
    if aid == "home_bed_bunk_twin":
        B = C["bunk"]
        for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
            box(k, f"Post{i}", sx * W / 2 - (post if sx > 0 else 0), sx * W / 2 + (post if sx < 0 else 0),
                sy * D / 2 - (post if sy > 0 else 0), sy * D / 2 + (post if sy < 0 else 0), 0, H, k.wood, bevel=0.15)
        decks = [it["top_h"] - mt, it["upper_top_h"] - mt]
        for di, zd in enumerate(decks):
            for s in (-1, 1):
                box(k, f"SideRail{di}{s}", s * W / 2 - 1.5, s * W / 2 + 1.5, -D / 2 + post, D / 2 - post, zd - rail_h, zd, k.wood, bevel=0.08)
                box(k, f"EndRail{di}{s}", -W / 2 + post, W / 2 - post, s * D / 2 - 1.5, s * D / 2 + 1.5, zd - rail_h, zd, k.wood, bevel=0.08)
            mattress_set(k, f"Deck{di}", -mw / 2, mw / 2, -ml / 2, ml / 2, zd, mt, pillows=1)
            # head + foot panels between the posts (the head end carries the pillow; upper panels double as end guards)
            box(k, f"Headboard{di}", -W / 2 + post, W / 2 - post, D / 2 - 1.5, D / 2, zd, min(H - 1, zd + mt + B["rail_h_in"] + 1), k.wood, bevel=0.1)
            box(k, f"Footboard{di}", -W / 2 + post, W / 2 - post, -D / 2, -D / 2 + 1.5, zd, min(H - 1, zd + mt + B["rail_h_in"] - 2), k.wood, bevel=0.1)
        # upper guard rails: top >= 5 in above the mattress, gaps < 3.5 in; the ladder opening on the front side
        top = decks[1] + mt + B["rail_h_in"] + 1
        gap = B["guard_gap_max_in"]
        for s in (-1, 1):  # long-side guard boards (wall side full, front side split for the ladder)
            x = s * (W / 2)
            y_lo, y_hi = (-D / 2 + post, D / 2 - post)
            if s < 0:
                y_hi = D / 2 - post - 22  # 22 in ladder opening at the head end of the front side
            nboards = 2
            for b in range(nboards):
                z0 = decks[1] + 1 + b * gap * 1.4
                box(k, f"Guard{s}_{b}", x - 0.75, x + 0.75, y_lo, y_hi, z0, z0 + 2.8, k.wood, bevel=0.08)
        ladder_y = D / 2 - post - 11
        for s in (-1, 1):
            box(k, f"LadderRail{s}", -W / 2 - 3.5 - 0.75, -W / 2 - 3.5 + 0.75, ladder_y + s * 7 - 0.75, ladder_y + s * 7 + 0.75, 0, decks[1] + 4, k.wood, bevel=0.1)
        z = B["ladder_rung_pitch_in"]
        while z < decks[1]:
            rod(k, f"Rung{z:.0f}", (-W / 2 - 3.5, ladder_y - 7, z), (-W / 2 - 3.5, ladder_y + 7, z), 1.25, k.wood)
            z += B["ladder_rung_pitch_in"]
        return {"sleep_h_in": [it["top_h"], it["upper_top_h"]], "guard_above_mattress_in": round(top - (decks[1] + mt), 2), "guard_gap_in": gap}
    zm = it["top_h"] - mt
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1))):
        leg(k, f"FootPost{i}", sx * (W / 2 - post / 2), sy * (D / 2 - post / 2), 0, 22, post, k.wood, taper=0.85)
    hb = box(k, "Headboard", -W / 2, W / 2, D / 2 - 2.5, D / 2, 4, H, k.fabric if it.get("fabric") and aid == "home_bed_queen" else k.wood, bevel=0.2,
             kind="foam_fabric" if aid == "home_bed_queen" else None, fill=0.7)
    for s in (-1, 1):
        box(k, f"HeadLeg{s}", s * W / 2 - (2 if s > 0 else 0), s * W / 2 + (2 if s < 0 else 0), D / 2 - 2.5, D / 2, 0, 4, k.wood, bevel=0.1)
        box(k, f"SideRail{s}", s * (W / 2 - 1) - 0.9, s * (W / 2 - 1) + 0.9, -D / 2 + post, D / 2 - 2.5, zm - rail_h, zm, k.wood, bevel=0.08)
    box(k, "Footboard", -W / 2 + post, W / 2 - post, -D / 2, -D / 2 + 1.5, zm - rail_h, 20, k.wood, bevel=0.1)
    box(k, "Slats", -mw / 2, mw / 2, -ml / 2, ml / 2, zm - 1, zm, k.wood, bevel=0.04, fill=0.4)
    mattress_set(k, "Bed", -mw / 2, mw / 2, -D / 2 + 1.5, -D / 2 + 1.5 + ml, zm, mt, pillows=2 if mw >= 50 else 1)
    return {"sleep_h_in": it["top_h"]}


def build_case(aid, it, k):
    W, D, H = it["w"], it["d"], it["h"]
    st = C["case_side_t_in"]
    if aid.startswith("home_vanity") or aid == "home_kitchen_island_4":
        top_t = C["counter_t_in"]
        ov = C["island_overhang_in"] if aid == "home_kitchen_island_4" else 0.5
        Dc = D - ov if aid == "home_kitchen_island_4" else D
        cy = (ov / 2) if aid == "home_kitchen_island_4" else 0.0  # cabinet sits at the back; overhang at the front for seats
        x0, x1, z0, z1, yf = carcass(k, "Case", W, Dc, H - top_t, base="kick")
        # shift the carcass back for the island overhang
        for ob in k.parts:
            ob.location.y += cy * IN
        box(k, "Counter", -W / 2 - 0.5, W / 2 + 0.5, -D / 2, D / 2, H - top_t, H, k.stone, bevel=0.06, kind="stone")
        n_doors = max(2, round(W / 18))
        dw = (x1 - x0 - C["drawer_reveal_in"] * (n_doors + 1)) / n_doors
        yfront = yf + cy
        if aid.startswith("home_vanity"):
            drawer_bank(k, "TopDrawers", x0, x1, z1 - 6, z1, 1, max(1, n_doors // 2 if W > 40 else 1), yfront, pulls="bar")
            z1 -= 6
            # sink cut-outs: a dark recess under each basin position
            for s in range(it.get("sinks", 1)):
                sx = 0 if it.get("sinks", 1) == 1 else (-W / 4 if s == 0 else W / 4)
                bowl = lathe(f"BasinRecess{s}", [(0, 0), (7 * IN, 0), (7.5 * IN, 0.15 * IN), (0, 0.15 * IN)], k.dark, segs=48)
                bowl.location = (sx * IN, 0, (H + 0.01) * IN)
                k.add(bowl)
                # widespread faucet behind the basin (8 in centres, ASME A112.18.1 class): deck base, gooseneck spout, 2 lever handles
                fy = D / 2 - 3.0
                base = lathe(f"Faucet_Base{s}", [(0, 0), (0.9 * IN, 0), (0.8 * IN, 0.4 * IN), (0, 0.4 * IN)], k.metal, segs=40)
                base.location = (sx * IN, fy * IN, H * IN)
                k.add(base)
                spout = sweep(f"Faucet_Spout{s}", [(sx * IN, fy * IN, H * IN), (sx * IN, fy * IN, (H + 6) * IN), (sx * IN, (fy - 1.5) * IN, (H + 7.5) * IN),
                                                   (sx * IN, (fy - 4.5) * IN, (H + 7) * IN), (sx * IN, (fy - 5.5) * IN, (H + 5.5) * IN)], 0.4 * IN, k.metal, segs=24)
                k.add(spout)
                for side in (-1, 1):
                    hx = sx + side * 4
                    rod(k, f"Faucet_Handle{s}{'LR'[side > 0]}_Stem", (hx, fy, H), (hx, fy, H + 2.2), 1.1, k.metal, "steel")
                    rod(k, f"Faucet_Handle{s}{'LR'[side > 0]}_Lever", (hx, fy, H + 2.0), (hx, fy - 2.6, H + 2.4), 0.45, k.metal, "steel")
        for i in range(n_doors):
            a = x0 + C["drawer_reveal_in"] + i * (dw + C["drawer_reveal_in"])
            box(k, f"Door{i}", a, a + dw, yfront - C["drawer_front_t_in"], yfront, z0 + 0.5, z1 - 0.5, k.wood, bevel=0.08)
            box(k, f"DoorPanel{i}", a + 2.5, a + dw - 2.5, yfront - C["drawer_front_t_in"] - 0.15, yfront - C["drawer_front_t_in"] + 0.35, z0 + 3, z1 - 3, k.wood, bevel=0.05)
            hx = a + dw - 1.8 if i % 2 == 0 else a + 1.8
            knob(k, f"DoorKnob{i}", hx, yfront - C["drawer_front_t_in"], z1 - 4, k.metal)
        if aid == "home_kitchen_island_4":
            for s in (-1, 1):
                leg(k, f"CorbelPost{s}", s * (W / 2 - 3), -D / 2 + 2, 0, H - top_t, 3.0, k.wood, taper=0.9)
        return {"work_h_in": H, "seats": 2 if aid == "home_kitchen_island_4" else None}
    if aid.startswith("home_bookcase") or aid == "home_pantry_shelving":
        base = "plinth"
        x0, x1, z0, z1, yf = carcass(k, "Case", W, D, H, base=base, overhang=0.25)
        n = it.get("shelves", 5)
        for i in range(1, n):
            z = z0 + (z1 - z0) * i / n
            box(k, f"Shelf{i}", x0, x1, yf + 0.5, D / 2 - C["back_t_in"], z - C["shelf_t_in"] / 2, z + C["shelf_t_in"] / 2, k.wood, bevel=0.05)
        return {"shelves": n}
    if aid == "home_toy_chest":
        x0, x1, z0, z1, yf = carcass(k, "Case", W, D, H - 1.0, base="feet", overhang=0.0)
        box(k, "Lid", -W / 2 - 0.5, W / 2 + 0.5, -D / 2 - 0.5, D / 2 + 0.5, H - 1.0, H, k.wood, bevel=0.2)
        for s in (-1, 1):
            box(k, f"Handle{s}", s * W / 2 - 0.6 * (1 if s > 0 else -1) - 0.5, s * W / 2 + 0.5 * (1 if s > 0 else -1), -3, 3, H * 0.6, H * 0.6 + 1.2, k.metal, bevel=0.3)
        for s in (-1, 1):   # ASTM F834: lid support holds the lid open in any position (no free-fall)
            rod(k, f"Lid_Support{'LR'[s > 0]}", (s * (W / 2 - st - 0.6), D / 2 - 3, H * 0.55), (s * (W / 2 - st - 0.6), D / 2 - 1.5, H - 1.4), 0.4, k.metal, "steel")
        return {"storage": True, "lid_safety": "soft-close lid supports (ASTM F834)"}
    if aid == "home_bench_shoe":
        x0, x1, z0, z1, yf = carcass(k, "Case", W, D, H - 2.5, base="plinth", overhang=0.0)
        for i in (1, 2):
            x = x0 + (x1 - x0) * i / 3
            box(k, f"Divider{i}", x - st / 2, x + st / 2, yf, D / 2, z0, z1, k.wood, bevel=0.04)
        box(k, "Cushion", -W / 2, W / 2, -D / 2, D / 2, H - 2.5, H, k.fabric, bevel=0.4, kind="foam_fabric")
        return {"seat_h_in": H}
    if aid.startswith("home_media_console") or aid == "home_sideboard_60":
        x0, x1, z0, z1, yf = carcass(k, "Case", W, D, H, base="feet")
        n = 3 if W >= 60 else 2
        cw = (x1 - x0) / n
        for i in range(n):
            a = x0 + i * cw
            if i == n // 2 and aid.startswith("home_media"):
                box(k, f"OpenBay{i}", a + 0.5, a + cw - 0.5, yf + 0.3, D / 2 - C["back_t_in"], z0, z1, k.dark, bevel=0.02)
                box(k, f"BayShelf{i}", a + 0.5, a + cw - 0.5, yf + 0.5, D / 2 - C["back_t_in"], (z0 + z1) / 2, (z0 + z1) / 2 + C["shelf_t_in"], k.wood, bevel=0.04)
                continue
            box(k, f"Door{i}", a + 0.2, a + cw - 0.2, yf - C["drawer_front_t_in"], yf, z0 + 0.3, z1 - 0.3, k.wood, bevel=0.08)
            box(k, f"DoorInset{i}", a + 2.5, a + cw - 2.5, yf - C["drawer_front_t_in"] - 0.12, yf - C["drawer_front_t_in"] + 0.38, z0 + 2.5, z1 - 2.5, k.wood, bevel=0.05)
            bar_pull(k, f"Pull{i}", a + cw / 2, yf - C["drawer_front_t_in"], z1 - 3, 5.0, k.metal)
        if aid.startswith("home_media"):
            k.add(add_mount("Socket_TV", (0, 0, H * IN)))
        return {"top_h_in": H}
    # drawer pieces: nightstands, dressers, chest
    rows_cols = {1: (1, 1), 2: (2, 1), 4: (4, 1), 5: (5, 1), 6: (3, 2)}[it.get("drawers", 2)]
    x0, x1, z0, z1, yf = carcass(k, "Case", W, D, H, base="feet" if it.get("drawers", 2) <= 2 else "plinth")
    drawer_bank(k, "Drawers", x0 - st + 0.25, x1 + st - 0.25, z0, z1, rows_cols[0], rows_cols[1], yf, pulls="knob",
                box_depth=D - C["back_t_in"] - 1.5)
    return {"top_h_in": H, "drawers": it.get("drawers")}


def build_storage(aid, it, k):
    W, D, H = it["w"], it["d"], it["h"]
    ws = C["wire_shelf"]
    if aid == "home_pantry_shelving":
        return build_case(aid, dict(it, shelves=5), k)
    pd = ws["post_dia_in"]
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        rod(k, f"Post{i}", (sx * (W / 2 - pd / 2), sy * (D / 2 - pd / 2), 0), (sx * (W / 2 - pd / 2), sy * (D / 2 - pd / 2), H), pd, k.wood, "steel")
    for j in range(ws["shelves"]):
        z = 6 + j * (H - 8) / (ws["shelves"] - 1)
        pre = "Top_Shelf" if j == ws["shelves"] - 1 else "Shelf"
        for s in (-1, 1):
            rod(k, f"{pre}{j}_Frame{s}", (-W / 2 + pd, s * (D / 2 - pd / 2), z), (W / 2 - pd, s * (D / 2 - pd / 2), z), 0.4, k.wood, "steel")
        n = int((D - 2 * pd) / 3)
        for w in range(n + 1):
            y = -D / 2 + pd + w * (D - 2 * pd) / n
            rod(k, f"{pre}{j}_Wire{w}", (-W / 2 + pd, y, z + 0.15), (W / 2 - pd, y, z + 0.15), 0.22, k.wood, "steel")
    return {"shelves": ws["shelves"], "load_lb_per_shelf": 300}


BUILDERS = {"upholstered": build_upholstered, "tables": build_table, "chairs": build_chair, "beds": build_bed, "casegoods": build_case, "storage": build_storage}


def build(aid):
    it = HS["items"][aid]
    reset_scene()
    k = Kit(it)
    root = add_empty(aid, (0, 0, 0))
    info = BUILDERS[PRODUCTS[aid]](aid, it, k) or {}
    W, D, H = it["w"] * IN, it["d"] * IN, max(it["h"], max((o.dimensions.z + o.location.z for o in k.parts), default=0) / IN) * IN
    if aid == "home_bed_bunk_twin":
        W += 5 * IN  # the ladder stands off the front side
    k.parts.append(add_mount("Anchor_Floor", (0, 0, 0)))
    for o in k.parts:
        parent_to(o, root)
    finish(root, aid, (W, D, H), (0, 0, H / 2))
    sheet = {"factory": FACTORY, "family": PRODUCTS[aid], "size_in": [it["w"], it["d"], it["h"]], "mass_lb": round(k.mass, 1),
             "wood": it.get("wood"), "fabric": it.get("fabric"), "front": "-Y", "origin": "floor, footprint centre",
             "standards": ["home_standards.items + construction", "AWI casework thicknesses", "BIFMA seat heights"]}
    sheet.update({k2: v for k2, v in info.items() if v is not None})
    write_product_sheet(aid, sheet)


def _builder(aid):
    fn = lambda: build(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} furniture products.")


if __name__ == "__main__":
    main()
