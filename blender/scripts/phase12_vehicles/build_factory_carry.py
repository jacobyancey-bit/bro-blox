"""
Hearth & Beam - carry factory: bags, belts, pouches, holsters, clips and toolboxes (golden rule G1). Fictional make
only (L2): the plant's own "HB TRAILKIT" line. Sizes, volumes, load ratings, slots and attachment systems come from
assets/standards/carry_standards.json (PALS/MOLLE webbing, belt widths, pack volumes, load guidance) - the same numbers
the game's carry rules use (src/engine/carryInventory.ts), so what fits in a bag in the game is what fits in real life.

Frames: bags / boxes stand on z = 0, front toward -Y, origin bottom centre. Belts lie as a closed loop (worn shape).
Empties: Port_Opening (where items go in), Mount_Slot_<socket> (how it is worn: BACK, HIP_BELT, CROSSBODY, SHOULDER,
HIP_FRONT, WRIST, HAND), Mount_DRing_<n> (mesh DRing_<n>), Mount_PALS (webbing panel origin), Mount_BeltLoop (pouches / holsters).

ID TABLE (script_declares_asset needs the literals):
  "carry_belt_leather_casual" "carry_belt_utility_web" "carry_belt_duty_molle" "carry_pouch_molle_small"
  "carry_pouch_molle_medium" "carry_holster_flashlight" "carry_clip_carabiner" "carry_lanyard_wrist" "carry_sack_drawstring"
  "carry_sack_burlap" "carry_backpack_school_20l" "carry_backpack_day_28l" "carry_backpack_hiking_55l"
  "carry_bag_laptop_messenger_15" "carry_purse_crossbody" "carry_purse_shoulder" "carry_tote_canvas" "carry_pack_hip"
  "carry_tool_belt_carpenter" "carry_tool_bag_open_16" "carry_toolbox_plastic_19" "carry_toolbox_steel_14"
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

FACTORY = "carry"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
STD = json.load(open(os.path.join(ROOT, "assets/standards/carry_standards.json"), encoding="utf-8"))
P = STD["products"]
IDS = list(P)
PRODUCTS = {a: a for a in IDS}

COLORS = {"carry_backpack_school_20l": (0.18, 0.32, 0.62), "carry_backpack_day_28l": (0.32, 0.36, 0.24),
          "carry_backpack_hiking_55l": (0.62, 0.22, 0.14), "carry_sack_drawstring": (0.15, 0.45, 0.42),
          "carry_bag_laptop_messenger_15": (0.25, 0.25, 0.27), "carry_purse_crossbody": (0.55, 0.3, 0.38),
          "carry_purse_shoulder": (0.45, 0.28, 0.16), "carry_pack_hip": (0.2, 0.2, 0.22), "carry_pouch_molle_small": (0.32, 0.36, 0.24),
          "carry_pouch_molle_medium": (0.32, 0.36, 0.24), "carry_holster_flashlight": (0.08, 0.08, 0.09)}


class Kit:
    def __init__(self, aid):
        m = make_mat
        col = COLORS.get(aid, (0.25, 0.27, 0.3))
        self.fabric = m("Carry_Nylon", (*col, 1), roughness=0.8)
        self.trim = m("Carry_Trim", (col[0] * 0.5, col[1] * 0.5, col[2] * 0.5, 1), roughness=0.85)
        self.web = m("Carry_Webbing", (0.07, 0.07, 0.08, 1), roughness=0.9)
        self.zip = m("Carry_Zipper", (0.04, 0.04, 0.04, 1), roughness=0.5)
        self.metal = m("Carry_Metal", (0.7, 0.7, 0.72, 1), roughness=0.3, metallic=0.95)
        self.buckle = m("Carry_Buckle", (0.06, 0.06, 0.06, 1), roughness=0.45)
        self.leather = m("Carry_Leather", (0.36, 0.2, 0.1, 1), roughness=0.55)
        self.canvas = m("Carry_Canvas", (0.86, 0.8, 0.66, 1), roughness=0.9)
        self.burlap = m("Carry_Burlap", (0.62, 0.48, 0.3, 1), roughness=0.95)
        self.mesh = m("Carry_Mesh", (*col, 1), roughness=0.9, alpha=0.7)
        self.red = m("Carry_RedSteel", (0.7, 0.08, 0.06, 1), roughness=0.4, metallic=0.5)
        self.yellow = m("Carry_ToolboxYellow", (0.92, 0.68, 0.08, 1), roughness=0.45)
        self.black = m("Carry_BlackPlastic", (0.07, 0.07, 0.08, 1), roughness=0.5)
        self.cord = m("Carry_Cord", (0.85, 0.85, 0.82, 1), roughness=0.8)
        self.patch = m("Carry_BrandPatch", (0.9, 0.88, 0.8, 1), roughness=0.7)
        self.parts, self.marks = [], []

    def add(self, *obs):
        for o in obs:
            (self.parts.extend if isinstance(o, list) else self.parts.append)(o)
        return obs[0] if len(obs) == 1 else obs

    def mark(self, name, at_in, rot=(0, 0, 0)):
        self.marks.append(add_empty(name, tuple(v * IN for v in at_in), rot))


def soft(name, size_in, at_in, mat, bevel=0.45):
    """Padded fabric volume (superellipsoid: soft seams, smooth shading)."""
    return G.rbox(name, tuple(s * IN for s in size_in), tuple(a * IN for a in at_in), mat, bevel=bevel)


def hard(name, size_in, at_in, mat, ease=0.125):
    return add_beveled_box(name, tuple(s * IN for s in size_in), tuple(a * IN for a in at_in), mat, min(ease, min(size_in) * 0.25) * IN, 3)


def strap(name, pts_in, width_in, mat, thick_in=0.12, up=(0, 0, 1)):
    """Flat webbing strap along a path: width across, thickness out of plane."""
    return sweep(name, [tuple(v * IN for v in p) for p in pts_in], thick_in / 2 * IN, mat, segs=12, flat=width_in / thick_in, up=up)


def cord(name, pts_in, r_in, mat, segs=12):
    # >= 12 sides: a round cord's facets must turn < 40 deg (QA max_coarse_ratio counts smooth edges bent > 40)
    segs = max(12, segs)
    return sweep(name, [tuple(v * IN for v in p) for p in pts_in], r_in * IN, mat, segs=segs)


def arc(c, r, a0, a1, n=12, plane="xz"):
    out = []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n)
        if plane == "xz":
            out.append((c[0] + r * math.cos(a), c[1], c[2] + r * math.sin(a)))
        elif plane == "yz":
            out.append((c[0], c[1] + r * math.cos(a), c[2] + r * math.sin(a)))
        else:
            out.append((c[0] + r * math.cos(a), c[1] + r * math.sin(a), c[2]))
    return out


def d_ring(k, name, at, r=0.55, plane="xz"):
    """Mesh DRing_<n> (render part, seen by the depth audit) + Mount_DRing_<n> empty (the attach point)."""
    pts = arc(at, r, -90, 90, 10, plane) + [(at[0], at[1], at[2] - r)]
    k.add(cord(name.replace("Mount_", ""), pts, 0.06, k.metal, segs=8))
    k.mark(name, at)


def zipper(k, name, pts, pull_at=None):
    k.add(cord(name, pts, 0.09, k.zip, segs=8))
    if pull_at:
        k.add(hard(f"{name}_Pull", (0.25, 0.12, 0.7), pull_at, k.metal, 0.05))


def pals(k, w_in, rows, at_x, y_face, z0, name="PALS"):
    """PALS webbing: 1 in rows on 1 in spacing, bar-tacked every 1.5 in (the tacks are the column breaks)."""
    cols = max(1, int(w_in // 1.5))
    for r in range(rows):
        z = z0 + r * 2.0
        k.add(hard(f"{name}_Row_{r}", (cols * 1.5, 0.12, 1.0), (at_x, y_face - 0.06, z), k.web, 0.03))
        for c in range(cols + 1):
            k.add(hard(f"{name}_Tack_{r}_{c}", (0.12, 0.16, 1.0), (at_x - cols * 0.75 + c * 1.5, y_face - 0.1, z), k.trim, 0.03))
    k.mark("Mount_PALS", (at_x, y_face, z0))
    return cols


# --------------------------------------------------------------------------- families
def build_backpack(aid, k, s):
    H, W, D = s["interior_in"]
    H, W, D = H + 1, W + 1, D + 1
    k.add(soft("Body_Main", (W, D, H), (0, 0, H / 2), k.fabric, 0.4))
    k.add(soft("Pocket_Front", (W * 0.75, D * 0.35, H * 0.45), (0, -D / 2 - D * 0.1, H * 0.3), k.fabric, 0.45))
    zipper(k, "Zipper_Main", arc((0, -D * 0.2, H * 0.62), W / 2 - 0.3, 0, 180, 16) , (W * 0.2, -D * 0.25, H - 0.3))
    zipper(k, "Zipper_Pocket", arc((0, -D / 2 - D * 0.28, H * 0.3), W * 0.36, 20, 160, 12), (W * 0.25, -D / 2 - D * 0.3, H * 0.48))
    k.add(hard("Panel_BackPad", (W * 0.85, 0.8, H * 0.8), (0, D / 2 + 0.3, H * 0.52), k.trim, 0.25))
    for sx in (-1, 1):                                    # S-curved padded shoulder straps
        pts = [(sx * W * 0.22, D / 2 + 0.5, H * 0.92), (sx * W * 0.24, D / 2 + 2.6, H * 0.75), (sx * W * 0.28, D / 2 + 2.4, H * 0.4),
               (sx * W * 0.34, D / 2 + 0.9, H * 0.1)]
        k.add(strap(f"Strap_Shoulder_{'L' if sx < 0 else 'R'}", pts, 2.4, k.trim, 0.45, up=(0, 1, 0)))
        k.add(hard(f"Buckle_Ladder_{'L' if sx < 0 else 'R'}", (1.2, 0.3, 0.8), (sx * W * 0.33, D / 2 + 1.0, H * 0.13), k.buckle, 0.08))
    k.add(strap("Strap_HaulLoop", arc((0, D / 2 - 0.5, H - 0.2), 1.2, 0, 180, 10), 1.0, k.web, 0.15, up=(0, 1, 0)))
    if s.get("side_pockets"):
        for sx in (-1, 1):
            k.add(soft(f"Pocket_SideMesh_{'L' if sx < 0 else 'R'}", (1.4, D * 0.7, H * 0.35), (sx * (W / 2 + 0.4), 0, H * 0.2), k.mesh, 0.4))
    if s.get("pals"):
        pals(k, W * 0.7, s["pals"]["rows"], 0, -D / 2 - D * 0.28, H * 0.12)
        for sx in (-1, 1):
            k.add(strap(f"Strap_Sternum_{'L' if sx < 0 else 'R'}", [(sx * W * 0.25, D / 2 + 2.6, H * 0.62), (sx * W * 0.05, D / 2 + 2.8, H * 0.62)], 0.75, k.web, 0.1, up=(0, 1, 0)))
        k.add(hard("Buckle_Sternum", (1.4, 0.35, 0.9), (0, D / 2 + 2.85, H * 0.62), k.buckle, 0.08))
    if aid == "carry_backpack_hiking_55l":                # internal frame + padded hip belt + lid
        k.add(hard("Frame_Sheet", (W * 0.7, 0.3, H * 0.85), (0, D / 2 - 0.2, H * 0.5), k.black, 0.1))
        belt = [(-W * 0.75, D / 2 - 3.5, H * 0.08), (-W * 0.6, D / 2 + 0.5, H * 0.1), (0, D / 2 + 1.2, H * 0.1), (W * 0.6, D / 2 + 0.5, H * 0.1), (W * 0.75, D / 2 - 3.5, H * 0.08)]
        k.add(strap("Belt_HipPad", belt, 4.0, k.trim, 0.7))
        for sx in (-1, 1):
            k.add(soft(f"Pocket_HipBelt_{'L' if sx < 0 else 'R'}", (2.5, 1.2, 3.0), (sx * W * 0.7, D / 2 - 1.5, H * 0.1), k.fabric, 0.4))
        k.add(soft("Lid_Top", (W * 0.95, D * 1.05, 3.2), (0, 0, H + 1.0), k.fabric, 0.45))
        for sx in (-1, 1):
            k.add(strap(f"Strap_Compression_{'L' if sx < 0 else 'R'}", [(sx * (W / 2 + 0.2), -D * 0.3, H * 0.75), (sx * (W / 2 + 0.2), D * 0.3, H * 0.75)], 0.75, k.web, 0.1))
    for i in range(s.get("d_rings", 0)):
        d_ring(k, f"Mount_DRing_{i}", ((-1) ** i * W * 0.22, D / 2 + 2.5, H * 0.55 - (i // 2) * 2), plane="xz")
    k.add(hard("Patch_Brand", (2.2, 0.08, 1.0), (0, -D / 2 - D * 0.28, H * 0.42), k.patch, 0.03))
    k.mark("Port_Opening", (0, 0, H))
    return {"worn": "BACK"}


def build_sack(aid, k, s):
    H, W, D = s["interior_in"]
    if aid == "carry_sack_burlap":
        k.add(soft("Body_Sack", (W, D * 1.2, H * 0.85), (0, 0, H * 0.43), k.burlap, 0.7))
        k.add(lathe("Neck_Gathered", [(W * 0.18 * IN, H * 0.82 * IN), (W * 0.08 * IN, H * 0.92 * IN), (W * 0.12 * IN, H * 1.02 * IN), (0, H * 1.04 * IN)], k.burlap, segs=32))
        k.add(cord("Tie_Cord", arc((0, 0, H * 0.9), W * 0.1, 0, 360, 16, plane="xy"), 0.2, k.cord))
        k.mark("Port_Opening", (0, 0, H))
        return {"worn": "HAND x2"}
    k.add(soft("Body_Main", (W, D, H), (0, 0, H / 2), k.fabric, 0.5))
    k.add(cord("Channel_Drawstring", [(-W / 2, 0, H - 0.6), (W / 2, 0, H - 0.6)], 0.35, k.fabric))
    for sx in (-1, 1):                                   # cords double as shoulder straps to the bottom corners
        k.add(cord(f"Strap_Cord_{'L' if sx < 0 else 'R'}", [(sx * W / 2, D / 2, H - 0.6), (sx * W * 0.2, D / 2 + 2.5, H * 0.6), (sx * W / 2 - sx * 0.6, D / 2, 0.8)], 0.15, k.cord))
        k.add(hard(f"Grommet_{'L' if sx < 0 else 'R'}", (0.8, 0.4, 0.8), (sx * (W / 2 - 0.6), D / 2, 0.8), k.metal, 0.1))
    k.add(hard("Patch_Brand", (2.2, 0.08, 1.0), (0, -D / 2 - 0.05, H * 0.6), k.patch, 0.03))
    k.mark("Port_Opening", (0, 0, H))
    return {"worn": "BACK"}


def build_shoulder_bag(aid, k, s):
    L, Hh, D = s["interior_in"]                         # width, height, depth
    W, H = L, Hh
    mat = {"carry_tote_canvas": k.canvas, "carry_purse_shoulder": k.leather}.get(aid, k.fabric)
    if aid == "carry_tote_canvas":                       # open tote: walls + gusseted base, open top
        t = 0.5
        k.add(hard("Panel_Base", (W, D, t), (0, 0, t / 2), mat))
        k.add(hard("Panel_Front", (W, t, H), (0, -D / 2 + t / 2, H / 2), mat))
        k.add(hard("Panel_Back", (W, t, H), (0, D / 2 - t / 2, H / 2), mat))
        for sx in (-1, 1):
            k.add(hard(f"Panel_Gusset_{'L' if sx < 0 else 'R'}", (t, D - 2 * t, H), (sx * (W / 2 - t / 2), 0, H / 2), mat))
        for sy in (-1, 1):
            k.add(strap(f"Handle_{'F' if sy < 0 else 'B'}", arc((0, sy * (D / 2 + 0.05), H), W * 0.25, 0, 180, 14), 1.2, k.web, 0.15, up=(0, 1, 0)))
        k.add(hard("Hem_Top", (W + 0.1, D + 0.1, 0.8), (0, 0, H - 0.4), k.canvas, 0.1))
    else:
        k.add(soft("Body_Main", (W, D, H), (0, 0, H / 2), mat, 0.38))
        if aid == "carry_bag_laptop_messenger_15":
            k.add(soft("Flap_Front", (W + 0.3, D * 0.4, H * 0.75), (0, -D / 2 - 0.1, H * 0.62), k.trim, 0.25))
            for sx in (-1, 1):
                k.add(hard(f"Buckle_Flap_{'L' if sx < 0 else 'R'}", (0.9, 0.3, 1.2), (sx * W * 0.25, -D / 2 - 0.5, H * 0.3), k.buckle, 0.08))
            k.add(hard("Sleeve_Laptop", (W - 0.8, 0.3, H - 1.0), (0, D * 0.25, H / 2 + 0.2), k.trim, 0.1))
        else:
            zipper(k, "Zipper_Top", [(-W / 2 + 0.6, 0, H + 0.05), (W / 2 - 0.6, 0, H + 0.05)], (W * 0.3, -0.1, H - 0.2))
        if s["slot"] == "CROSSBODY":                     # long crossbody strap with slider
            path = ([(-W / 2 - 0.1, 0, H * 0.75)]
                    + [(W * 0.7 * math.cos(math.radians(a)), 0, H * 0.75 + 18 * math.sin(math.radians(a))) for a in range(170, 9, -10)]
                    + [(W / 2 + 0.1, 0, H * 0.75)])
            k.add(strap("Strap_Crossbody", path, 1.3, k.web, 0.12, up=(0, 1, 0)))
            k.add(hard("Buckle_Slider", (1.4, 0.3, 0.8), (W * 0.6, 0, H * 0.75 + 12), k.metal, 0.08))
        else:                                            # two top handles
            for sy in (-1, 1):
                k.add(strap(f"Handle_{'F' if sy < 0 else 'B'}", arc((0, sy * D * 0.3, H), W * 0.28, 0, 180, 14), 0.9, mat, 0.25, up=(0, 1, 0)))
            k.add(hard("Snap_Magnetic", (0.8, 0.2, 0.8), (0, -D / 2 - 0.05, H - 0.8), k.metal, 0.1))
    k.add(hard("Patch_Brand", (1.6, 0.06, 0.7), (0, -D / 2 - 0.06, H * 0.35), k.patch, 0.03))
    k.mark("Port_Opening", (0, 0, H))
    return {"worn": s["slot"]}


def build_hip_pack(aid, k, s):
    W, H, D = s["interior_in"]
    zc = H / 2 + 0.3
    k.add(soft("Body_Main", (W, D, H), (0, 0, zc), k.fabric, 0.55))
    zip_pts = [((W / 2 - 0.6) * math.cos(math.radians(a)), -D / 2 + 0.25, zc + (H / 2 - 0.5) * math.sin(math.radians(a))) for a in range(15, 166, 10)]
    zipper(k, "Zipper_Main", zip_pts, (W * 0.3, -D / 2 + 0.1, zc + H * 0.3))
    # waist strap: one closed run from the pack's sides around the back (worn shape), side-release buckle at the back
    loop = [((W / 2 + 0.5) * math.cos(math.radians(a)), D / 2 - 0.2 + 9.0 * math.sin(math.radians(a)), zc) for a in range(0, 181, 10)]
    k.add(strap("Strap_Waist", [(W / 2 - 0.3, D / 2 - 0.3, zc)] + loop + [(-W / 2 + 0.3, D / 2 - 0.3, zc)], 1.0, k.web, 0.1))
    k.add(hard("Buckle_SideRelease", (2.0, 0.6, 1.2), (0, D / 2 + 8.9, zc), k.buckle, 0.1))
    k.add(hard("Panel_BackPad", (W * 0.8, 0.4, H * 0.8), (0, D / 2, zc), k.trim, 0.1))
    k.mark("Port_Opening", (0, 0, zc + H / 2))
    return {"worn": "HIP_FRONT"}


def build_pouch(aid, k, s):
    H, W, D = s["interior_in"]
    k.add(soft("Body_Main", (W, D, H), (0, 0, H / 2), k.fabric, 0.35))
    if aid == "carry_pouch_molle_small":
        k.add(soft("Flap_Top", (W + 0.2, D + 0.3, 1.2), (0, -0.1, H), k.fabric, 0.3))
        k.add(hard("Snap_Flap", (0.6, 0.2, 0.6), (0, -D / 2 - 0.15, H - 0.8), k.buckle, 0.08))
    else:
        zipper(k, "Zipper_Main", arc((0, -D * 0.2, H * 0.55), W / 2 - 0.3, 0, 180, 14), (W * 0.25, -D * 0.25, H - 0.2))
        pals(k, W * 0.9, s["pals"]["rows"], 0, -D / 2, H * 0.15)
    for c in range(s["pals_use"]["cols"]):                # weave straps on the back
        x = -(s["pals_use"]["cols"] - 1) * 0.75 + c * 1.5
        k.add(strap(f"Strap_MolleWeave_{c}", [(x, D / 2 + 0.15, H - 0.3), (x, D / 2 + 0.15, 0.6)], 1.0, k.web, 0.12, up=(0, 1, 0)))
    k.mark("Mount_BeltLoop", (0, D / 2, H / 2))
    k.mark("Port_Opening", (0, 0, H))
    return {"worn": "belt / PALS"}


def build_holster(aid, k, s):
    r = s["fits_dia_mm"][1] / 2 / 25.4 + 0.1
    L = 4.5
    prof = [(r * 0.6 * IN, 0), (r * IN, 0.4 * IN), (r * IN, L * IN), (r * 1.08 * IN, L * IN + 0.1 * IN)]
    shell = prof + [(max(0.01, a - 0.1 * IN), b) for a, b in reversed(prof)]
    k.add(lathe("Body_Sleeve", shell, k.fabric, segs=40, closed=True))
    k.add(lathe("Band_Elastic", [(r * 1.02 * IN, (L - 1.0) * IN), (r * 1.08 * IN, (L - 0.9) * IN), (r * 1.08 * IN, (L - 0.3) * IN), (r * 1.02 * IN, (L - 0.2) * IN)], k.web, segs=40, closed=True))
    k.add(strap("Strap_BeltLoop", [(0, r + 0.1, L - 0.2), (0, r + 0.5, L), (0, r + 0.5, 1.0), (0, r + 0.1, 0.8)], 2.0, k.web, 0.14, up=(1, 0, 0)))
    k.add(hard("Snap_Loop", (0.6, 0.2, 0.6), (0, r + 0.6, 1.2), k.buckle, 0.08))
    k.mark("Mount_BeltLoop", (0, r + 0.5, L / 2))
    k.mark("Port_Opening", (0, 0, L))
    return {"worn": "belt"}


def build_belt(aid, k, s):
    w = s["width_in"]
    L = s["length_in"] - 6
    a, b = L / (2 * math.pi) * 1.15, L / (2 * math.pi) * 0.85
    loop = [(a * math.cos(t), b * math.sin(t), w / 2) for t in [i * 2 * math.pi / 48 for i in range(49)]]
    mat = k.leather if aid in ("carry_belt_leather_casual", "carry_tool_belt_carpenter") else k.web
    k.add(strap("Body_Strap", loop, w, mat, 0.16, up=(0, 0, 1)))
    # buckle at the front (-Y)
    k.add(hard("Buckle_Frame", (2.2 if w < 2 else 2.8, 0.25, w + 0.4), (0, -b - 0.2, w / 2), k.metal if mat is k.leather else k.buckle, 0.1))
    k.add(hard("Buckle_Prong" if mat is k.leather else "Buckle_Cam", (0.2 if mat is k.leather else 1.6, 0.3, 0.3 if mat is k.leather else w * 0.7), (0, -b - 0.45, w / 2), k.metal, 0.05))
    on_belt = lambda x: -b * math.sqrt(max(0.0, 1 - (x / a) ** 2)) - 0.05  # noqa: E731  front run of the loop
    k.add(hard("Keeper_Loop", (0.5, 0.3, w + 0.15), (1.8, on_belt(1.8), w / 2), mat, 0.06))
    for i in range(s.get("d_rings", 0)):
        sx = -1 if i % 2 else 1
        d_ring(k, f"Mount_DRing_{i}", (sx * a * 0.7, -b * 0.7 - 0.3, w * 0.2), plane="xz")
    if s.get("pals"):                                     # PALS sleeve over the back half of the belt
        for c in range(s["pals"]["cols"]):
            t = math.pi * 0.15 + c * math.pi * 0.7 / s["pals"]["cols"]
            k.add(hard(f"PALS_Tack_{c}", (0.15, 0.35, w), (a * math.cos(t) * 1.02, b * math.sin(t) * 1.02, w / 2), k.trim, 0.04))
        k.mark("Mount_PALS", (0, b, w / 2))
    if aid == "carry_tool_belt_carpenter":               # two nail pouches, hammer loop, tape clip
        for sx in (-1, 1):
            k.add(soft(f"Pouch_Nail_{'L' if sx < 0 else 'R'}", (6.0, 3.0, 7.0), (sx * a * 0.75, -b * 0.6 - 1.2, w - 3.5), k.leather, 0.35))
            k.add(soft(f"Pouch_Front_{'L' if sx < 0 else 'R'}", (4.5, 1.2, 4.0), (sx * a * 0.75, -b * 0.6 - 3.0, w - 4.5), k.leather, 0.35))
        k.add(cord("Loop_Hammer", arc((a * 0.95, 0, w / 2 - 1.2), 1.0, 0, 360, 16, plane="yz"), 0.15, k.metal))
        k.add(hard("Clip_Tape", (1.4, 0.3, 2.2), (-a * 0.97, 0, w / 2 - 0.8), k.metal, 0.06))
    for i in range(3):                                    # punched holes / stitch marks
        k.add(hard(f"Belt_Hole_{i}", (0.25, 0.2, 0.25), (-2.6 - i * 1.0, on_belt(-2.6 - i * 1.0), w / 2), k.trim, 0.06))
    return {"worn": "HIP_BELT", "loop_dims_in": [round(2 * a, 1), round(2 * b, 1)]}


def build_clip(aid, k, s):
    if aid == "carry_clip_carabiner":
        pts = arc((0, 0, 1.6), 0.7, 0, 180, 10, "xz") + [(-0.7, 0, 0.9)] + arc((0, 0, 0.9), 0.7, 180, 360, 10, "xz")[1:] + [(0.7, 0, 1.6)]
        k.add(cord("Body_Spine", pts, 0.09, k.metal, segs=10))
        k.add(cord("Gate_Wire", [(0.7, 0.05, 1.0), (0.62, 0.05, 1.55)], 0.04, k.metal, segs=8))
        k.mark("Mount_ClipGate", (0.7, 0, 1.3))
    else:
        loop = [(1.8 * math.cos(t), 0.0, 4.5 + 3.8 * math.sin(t)) for t in [i * 2 * math.pi / 32 for i in range(33)]]
        k.add(cord("Body_Cord", loop, 0.1, k.cord, segs=8))
        k.add(lathe("Lock_CordLock", [(0, 0), (0.22 * IN, 0), (0.25 * IN, 0.3 * IN), (0.2 * IN, 0.55 * IN), (0, 0.55 * IN)], k.black, segs=24, location=(0, 0, 0.55 * IN)))
        k.add(cord("Ring_Split", arc((0, 0, 0.35), 0.35, 0, 360, 16, "xz"), 0.04, k.metal, segs=8))
        k.mark("Mount_Slot_WRIST", (0, 0, 4.5))
    return {"worn": s.get("slot", "clip")}


def build_toolbox(aid, k, s):
    L, W, H = s["interior_in"]
    L, W, H = L + 0.8, W + 0.8, H + 0.6
    if aid == "carry_tool_bag_open_16":
        t = 0.5
        mat = k.fabric
        k.add(hard("Panel_Base", (L, W, 1.0), (0, 0, 0.5), k.black))
        for sy in (-1, 1):
            k.add(hard(f"Panel_Side_{'F' if sy < 0 else 'B'}", (L, t, H), (0, sy * (W / 2 - t / 2), H / 2), mat))
        for sx in (-1, 1):
            k.add(hard(f"Panel_End_{'L' if sx < 0 else 'R'}", (t, W - 2 * t, H), (sx * (L / 2 - t / 2), 0, H / 2), mat))
        rim = [(-L / 2, -W / 2, H), (L / 2, -W / 2, H), (L / 2, W / 2, H), (-L / 2, W / 2, H), (-L / 2, -W / 2, H)]
        k.add(cord("Frame_WireMouth", rim, 0.25, k.metal, segs=10))
        for i in range(4):                                # outer pockets
            sx = -L / 2 + L * (i + 0.5) / 4
            k.add(soft(f"Pocket_Outer_{i}", (L / 4 - 0.4, 1.0, H * 0.45), (sx, -W / 2 - 0.4, H * 0.3), k.trim, 0.35))
        for sy in (-1, 1):
            k.add(strap(f"Handle_{'F' if sy < 0 else 'B'}", arc((0, sy * (W / 2 - 0.2), H), L * 0.22, 0, 180, 14), 1.2, k.web, 0.2, up=(0, 1, 0)))
        for sx in (-1, 1):
            for sy in (-1, 1):
                k.add(hard(f"Foot_{sx}_{sy}", (1.0, 1.0, 0.4), (sx * (L / 2 - 1), sy * (W / 2 - 1), 0.2), k.black, 0.1))
        k.mark("Port_Opening", (0, 0, H))
        k.mark("Mount_Slot_HAND", (0, 0, H + L * 0.22))
        return {"worn": "HAND"}
    steel = aid == "carry_toolbox_steel_14"
    body = k.red if steel else k.yellow
    lid_mat = k.red if steel else k.black
    base_h = H * 0.72
    k.add(hard("Body_Base", (L, W, base_h), (0, 0, base_h / 2), body, 0.2))
    if steel:                                           # hip-roof lid
        k.add(hard("Lid_Lower", (L, W, H * 0.12), (0, 0, base_h + H * 0.06), lid_mat, 0.15))
        for sy in (-1, 1):
            roof = hard(f"Lid_Roof_{'F' if sy < 0 else 'B'}", (L, W * 0.55, 0.5), (0, sy * W * 0.2, base_h + H * 0.2), lid_mat, 0.15)
            roof.rotation_euler = (math.radians(-24 * sy), 0, 0)
            k.add(roof)
        k.add(hard("Hasp_Latch", (1.0, 0.3, 1.4), (0, -W / 2 - 0.15, base_h), k.metal, 0.08))
        for sx in (-1, 1):
            k.add(hard(f"Handle_Bracket_{'L' if sx < 0 else 'R'}", (0.4, 0.8, 0.9), (sx * L * 0.22, 0, base_h + H * 0.38), k.metal, 0.08))
        k.add(cord("Handle_Folding", [(-L * 0.22, 0, base_h + H * 0.4), (-L * 0.2, 0, base_h + H * 0.6), (L * 0.2, 0, base_h + H * 0.6), (L * 0.22, 0, base_h + H * 0.4)], 0.2, k.metal))
        for sx in (-1, 1):
            k.add(hard(f"Rivet_EndCap_{'L' if sx < 0 else 'R'}", (0.1, 0.5, 0.5), (sx * (L / 2 + 0.05), 0, base_h * 0.5), k.metal, 0.05))
    else:
        k.add(soft("Lid_Domed", (L, W, H * 0.34), (0, 0, base_h + H * 0.15), lid_mat, 0.3))
        for sx in (-1, 1):
            k.add(hard(f"Latch_Metal_{'L' if sx < 0 else 'R'}", (1.6, 0.4, 2.2), (sx * L * 0.3, -W / 2 - 0.2, base_h), k.metal, 0.1))
        k.add(cord("Handle_Grip", [(-L * 0.25, 0, base_h + H * 0.3), (-L * 0.22, 0, base_h + H * 0.5), (L * 0.22, 0, base_h + H * 0.5), (L * 0.25, 0, base_h + H * 0.3)], 0.45, k.black))
        k.add(hard("Organizer_LidBins", (L * 0.4, 0.3, 1.2), (0, -W / 2 - 0.05, base_h + H * 0.17), k.black, 0.08))
    k.add(hard("Tray_LiftOut", (L - 1.0, W - 1.0, 0.5), (0, 0, base_h - 0.6), k.black, 0.1))
    k.mark("Port_Opening", (0, 0, base_h))
    k.mark("Mount_Slot_HAND", (0, 0, H))
    return {"worn": "HAND"}


def builder_for(aid):
    kind = P[aid]["kind"]
    if aid.startswith("carry_backpack"):
        return build_backpack
    if aid.startswith("carry_sack"):
        return build_sack
    if aid == "carry_pack_hip":
        return build_hip_pack
    return {"bag": build_shoulder_bag, "pouch": build_pouch, "holster": build_holster, "belt": build_belt,
            "clip": build_clip, "box": build_toolbox}[kind]


def build(aid):
    reset_scene()
    s = P[aid]
    k = Kit(aid)
    info = builder_for(aid)(aid, k, s)
    if s.get("slot") and not bpy.data.objects.get(f"Mount_Slot_{s['slot']}"):   # builder may place it itself
        k.mark(f"Mount_Slot_{s['slot']}", (0, 0, 0))
    root = add_empty(f"{aid}_root", (0, 0, 0))
    for o in k.parts + k.marks:
        parent_to(o, root)
    bpy.context.view_layer.update()
    from mathutils import Vector
    pts = [o.matrix_world @ Vector(c) for o in k.parts if o.type == "MESH" for c in o.bound_box]
    lo = [min(p[i] for p in pts) for i in range(3)]
    root.location.z = -lo[2]
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in k.parts if o.type == "MESH" for c in o.bound_box]
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    finish(root, aid, tuple(hi[i] - lo[i] for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    sheet = {"factory": FACTORY, "brand": STD["brand"], "front": "-Y", "origin": "bottom centre",
             "ports": [{"name": "Port_Opening", "kind": "container"}] if any(m.name.startswith("Port_Opening") for m in k.marks) else [],
             "dims_in": [round((hi[i] - lo[i]) * 12, 2) for i in range(3)],
             "standards": ["carry_standards.json", "MOLLE/PALS (Natick)", "AAP/AOTA pack load guidance"]}
    sheet.update(info)
    sheet.update(s)
    write_product_sheet(aid, sheet)


def _builder(aid):
    fn = lambda: build(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} carry products.")


if __name__ == "__main__":
    main()
