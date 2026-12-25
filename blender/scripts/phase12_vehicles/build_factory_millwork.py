"""
Hearth & Beam - millwork factory: residential doors, windows and cased openings for house.py openings (demo walkthrough,
owner 2026-12-22; golden rule G1). The id carries the type + rough-opening size (house.opening_product): res_door_<kind>
_<WWHH>, res_window_<kind>_<WWHH> or _bay<w>x<h>, res_cased_opening_<w in>. Sizes + rules: assets/standards/
millwork_standards.json (IRC R311 / R310 / R302.5.1, WDMA door + window practice, DASMA sectional doors). Generic
archetypes, no makes (L2).

Frame: the unit stands in the wall plane centred on the wall thickness; origin at the bottom centre of the opening (door:
the floor, window: the rough sill line); face -Y is the room side (house.py ROT), +Y the other room or outdoors. The
product sheet records below_origin_in (stool + apron hang under a window's sill line) so placement can set it exactly.

ID TABLE (script_declares_asset needs the literals):
  "res_cased_opening_30" "res_cased_opening_33" "res_cased_opening_48" "res_cased_opening_60" "res_cased_opening_72"
  "res_door_bifold_5068" "res_door_entry_6panel_3068" "res_door_exterior_halflite_2868" "res_door_exterior_halflite_3068"
  "res_door_fire_rated_3068" "res_door_overhead_8070" "res_door_overhead_9070" "res_door_passage_2068" "res_door_passage_2468"
  "res_door_passage_2868" "res_door_passage_3068" "res_door_patio_slider_6068" "res_door_pocket_2468"
  "res_window_awning_2020" "res_window_awning_2420" "res_window_bay_bay72x60" "res_window_casement_2848"
  "res_window_double_hung_2446" "res_window_double_hung_3046" "res_window_double_hung_3050" "res_window_egress_slider_4040"
  "res_window_hopper_3216" "res_window_slider_4030"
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
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
import inch_kit as IK  # noqa: E402

FACTORY = "millwork"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
MW = json.load(open(os.path.join(ROOT, "assets/standards/millwork_standards.json"), encoding="utf-8"))
COL, KINDS = MW["colors"], MW["kinds"]
IDS = re.findall(r'"(res_(?:door|window|cased)_[a-z0-9_]+)"', __doc__)
PRODUCTS = {a: a for a in IDS}

_MATS = {}


def _m(key, r=0.45, metal=0.0, alpha=1.0):
    if key not in _MATS:
        _MATS[key] = make_mat(f"MW_{key}", (*COL[key], 1), roughness=r, metallic=metal, **({"alpha": alpha} if alpha < 1 else {}))
    return _MATS[key]


def pn(name, size, at, mat):
    """Panel: superellipse box (smooth normals on re-import)."""
    return IK.rb(name, size, at, mat, bevel=0.14)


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


def parse(aid):
    m = re.match(r"res_cased_opening_(\d+)$", aid)
    if m:
        return "cased_opening", float(m.group(1)), 80.0
    m = re.match(r"res_((?:door|window)_[a-z0-9_]+?)_(bay\d+x\d+|\d{4})$", aid)
    kind, code = m.group(1), m.group(2)
    if code.startswith("bay"):
        w, h = code[3:].split("x")
        return kind, float(w), float(h)
    return kind, int(code[0]) * 12 + int(code[1]), int(code[2]) * 12 + int(code[3])


# ------------------------------------------------------------------ common pieces
def jamb_and_casing(p, W, H, T, trim, sill=False, ext_trim=False):
    ct, cw = MW["casing_t_in"], MW["casing_w_in"]
    p.add(pn("Jamb_Head", (W, T, 0.75), (0, 0, H + 0.375), trim))
    p.add(pn("Jamb_Leg_L", (0.75, T, H), (-W / 2 - 0.375, 0, H / 2), trim))
    p.add(pn("Jamb_Leg_R", (0.75, T, H), (W / 2 + 0.375, 0, H / 2), trim))
    for side, y in (("In", -T / 2 - ct / 2), ("Out", T / 2 + ct / 2)):
        if side == "Out" and ext_trim:
            cw2, ct2 = 2.0, 1.25                                   # brick-mould outside
            yy = T / 2 + ct2 / 2
        else:
            cw2, ct2, yy = cw, ct, y
        z0 = 0.0 if not sill else -0.75
        p.add(pn(f"Casing_{side}_L", (cw2, ct2, H - z0 + 0.75 + cw2), (-W / 2 - 0.75 - cw2 / 2 + 0.19, yy, (z0 + H + 0.75 + cw2) / 2), trim))
        p.add(pn(f"Casing_{side}_R", (cw2, ct2, H - z0 + 0.75 + cw2), (W / 2 + 0.75 + cw2 / 2 - 0.19, yy, (z0 + H + 0.75 + cw2) / 2), trim))
        p.add(pn(f"Casing_{side}_Head", (W + 1.5 + 2 * cw2 - 0.38, ct2, cw2), (0, yy, H + 0.75 + cw2 / 2), trim))


def lever(p, x, z, y0, side):
    nk = _m("nickel", 0.25, 0.9)
    d = -1 if side == "In" else 1
    p.add(IK.disc(f"Lever_Rose_{side}", (x, y0, z), 1.25, 0.3, nk, axis="-Y" if d < 0 else "Y", segs=32))
    p.add(IK.tube(f"Lever_Handle_{side}", [(x, y0 + d * 0.2, z), (x, y0 + d * 1.6, z), (x - 1.2, y0 + d * 2.2, z), (x - 4.2, y0 + d * 2.3, z)], 0.3, nk, segs=16))


def hinges(p, x, H, T):
    nk = _m("nickel", 0.3, 0.85)
    for i, z in enumerate((7.0, H / 2, H - 11.0)):
        p.add(IK.lz(f"Hinge_Knuckle_{i}", [(0, 0), (0.25, 0), (0.25, 3.5), (0, 3.5)], nk, (x, -T / 2 + 0.2, z - 1.75), segs=32))


def shaker_leaf(p, name, w, h, cx, st, mat, panels=2):
    rail = min(4.5, w / 5)
    p.add(pn(f"{name}_Stile_L", (rail, st, h), (cx - w / 2 + rail / 2, 0, h / 2), mat))
    p.add(pn(f"{name}_Stile_R", (rail, st, h), (cx + w / 2 - rail / 2, 0, h / 2), mat))
    bands = [(0, rail)] + ([(h * 0.45, rail * 1.6)] if panels == 2 else []) + [(h - rail, rail)]
    for i, (z, t) in enumerate(bands):
        p.add(pn(f"{name}_Rail_{i}", (w - 2 * rail, st, t), (cx, 0, z + t / 2), mat))
    zs = [rail, h * 0.45, h * 0.45 + rail * 1.6, h - rail] if panels == 2 else [rail, h - rail]
    for i in range(0, len(zs), 2):
        z0, z1 = zs[i], zs[i + 1]
        p.add(pn(f"{name}_Panel_{i // 2}", (w - 2 * rail + 0.4, st * 0.45, z1 - z0 + 0.4), (cx, 0, (z0 + z1) / 2), mat))


# ------------------------------------------------------------------ doors
def build_door(aid, p, kind, W, H, K):
    T = MW["wall_in"][K["wall"]]
    ext = K["wall"] == "exterior"
    st = MW["slab_t_in"]["exterior" if ext else "interior"]
    trim = _m("trim_white", 0.4)
    style = K["style"]
    if style == "sectional":
        return build_overhead(aid, p, W, H, K)
    jamb_and_casing(p, W, H, T, trim, ext_trim=ext)
    leaf_m = _m(K.get("color", "trim_white"), 0.4)
    dw, dh = W - 0.25, H - 0.5
    info = {"style": style, "rough_in": [W, H], "wall_in": T}
    if style == "six_panel":
        p.add(pn("Door_Slab", (dw, st, dh), (0, 0, dh / 2 + 0.25), leaf_m))
        k = 0
        for zr in ((dh * 0.07, dh * 0.33), (dh * 0.4, dh * 0.62), (dh * 0.68, dh * 0.92)):
            for xs in (-1, 1):
                for side, y in (("In", -st / 2), ("Out", st / 2)):
                    p.add(pn(f"Door_Raised_Panel_{side}_{k}", (dw * 0.3, 0.3, zr[1] - zr[0]), (xs * dw * 0.22, y, (zr[0] + zr[1]) / 2 + 0.25), leaf_m))
                k += 1
        p.add(pn("Threshold", (W, T + 1.0, 0.6), (0, 0.4, 0.3), _m("nickel", 0.35, 0.8)))
    elif style == "half_lite":
        p.add(pn("Door_Slab_Lower", (dw, st, dh * 0.5), (0, 0, dh * 0.25 + 0.25), leaf_m))
        p.add(pn("Door_Lite_Frame_L", (4.0, st, dh * 0.5), (-dw / 2 + 2, 0, dh * 0.75 + 0.25), leaf_m))
        p.add(pn("Door_Lite_Frame_R", (4.0, st, dh * 0.5), (dw / 2 - 2, 0, dh * 0.75 + 0.25), leaf_m))
        p.add(pn("Door_Lite_Frame_Top", (dw - 8, st, 4.0), (0, 0, dh - 2 + 0.25), leaf_m))
        p.add(pn("Glass_Lite", (dw - 8, 0.4, dh * 0.5 - 4), (0, 0, dh * 0.75 - 1.75), _m("glass", 0.05, alpha=0.35)))
        p.add(pn("Threshold", (W, T + 1.0, 0.6), (0, 0.4, 0.3), _m("nickel", 0.35, 0.8)))
    elif style == "flush_steel":
        p.add(pn("Door_Slab_Steel", (dw, st, dh), (0, 0, dh / 2 + 0.25), _m("garage_white", 0.35, 0.3)))
        p.add(pn("Closer_Body", (10.0, 2.2, 2.4), (dw / 2 - 8, -st / 2 - 1.2, dh - 3), _m("steel_track", 0.4, 0.6)))
        p.add(IK.tube("Closer_Arm", [(dw / 2 - 13, -st / 2 - 2.4, dh - 3), (dw / 2 - 20, -st / 2 - 2.6, dh + 1.5), (dw / 2 - 24, -T / 2 - 1.0, H + 0.4)], 0.35,
                      _m("steel_track", 0.4, 0.6), segs=16))
        p.add(pn("Fire_Label", (2.0, 0.1, 4.0), (-W / 2 - 0.2, -T / 2 - 0.05, H - 12), _m("nickel", 0.4, 0.5)))
        info.update({"rating_min": K["rating_min"], "self_closing": True, "rule": "IRC R302.5.1 garage door: 20-min rated / solid core, self-closing"})
    elif style == "slider":
        fr = _m("vinyl_white", 0.35)
        for nm, (sx, sy, sz, x, y, z) in {"Frame_Head": (W, T, 2.0, 0, 0, H - 1), "Frame_Sill": (W, T, 1.5, 0, 0, 0.75),
                                          "Frame_Jamb_L": (2.0, T, H, -W / 2 + 1, 0, H / 2), "Frame_Jamb_R": (2.0, T, H, W / 2 - 1, 0, H / 2)}.items():
            p.add(pn(nm, (sx, sy, sz), (x, y, z), fr))
        pw = (W - 4) / 2 + 1.0
        for i, (x, y) in enumerate(((-pw / 2 + 0.5 - 1.0, 1.0), (pw / 2 - 0.5 + 1.0, -1.0))):
            for nm, (sx, sz, dx, dz) in {"Stile_L": (2.5, H - 3.5, -pw / 2 + 1.25, 0), "Stile_R": (2.5, H - 3.5, pw / 2 - 1.25, 0),
                                         "Rail_Top": (pw, 2.5, 0, (H - 3.5) / 2 - 1.25), "Rail_Bot": (pw, 3.5, 0, -(H - 3.5) / 2 + 1.75)}.items():
                p.add(pn(f"Panel_{i}_{nm}", (sx, 1.6, sz), (x + dx, y, (H - 3.5) / 2 + 1.5 + dz), fr))
            p.add(pn(f"Glass_Panel_{i}", (pw - 5, 0.4, H - 9), (x, y, (H - 3.5) / 2 + 1.5), _m("glass", 0.05, alpha=0.35)))
        p.add(pn("Handle_Pull", (0.8, 1.2, 7.0), (pw / 2 + 0.5 - 1.0 - pw / 2 + 1.25 + 0.3, -2.0, 38), _m("nickel", 0.25, 0.9)))
        info["panels"] = 2
        return info
    else:                                                            # shaker (passage, pocket, bifold)
        leaves = K.get("leaves", 1)
        lw = dw / leaves
        for i in range(leaves):
            shaker_leaf(p, f"Door_Leaf_{i}", lw - 0.12, dh, -dw / 2 + lw * (i + 0.5), st, leaf_m)
        if leaves > 1:
            p.add(pn("Bifold_Track", (W, 1.0, 1.2), (0, 0, H - 0.6), _m("steel_track", 0.4, 0.6)))
            for i in (1, 2):
                p.add(IK.lz(f"Knob_{i}", [(0, 0), (0.5, 0), (0.6, 0.8), (0.9, 1.3), (0, 1.5)], _m("nickel", 0.25, 0.9),
                            (-dw / 2 + lw * (i if i == 1 else 3), -st / 2, 36), segs=32))
                p.parts[-1].rotation_euler = (math.pi / 2, 0, 0)
            info["leaves"] = leaves
            return info
        if K.get("pocket"):
            for side, y in (("In", -st / 2 - 0.05), ("Out", st / 2 + 0.05)):
                p.add(IK.disc(f"Pocket_Pull_{side}", (dw / 2 - 2.5, y, 36), 1.0, 0.15, _m("nickel", 0.25, 0.9), axis="-Y" if side == "In" else "Y", segs=32))
            info["pocket"] = True
            return info
    hinges(p, -W / 2 + 0.2, H, T)
    for side, y in (("In", -st / 2), ("Out", st / 2)):
        lever(p, dw / 2 - 2.4, 36, y, side)
    if K.get("deadbolt"):
        for side, y in (("In", -st / 2), ("Out", st / 2)):
            p.add(IK.disc(f"Deadbolt_{side}", (dw / 2 - 2.4, y, 42), 1.1, 0.5, _m("nickel", 0.25, 0.9), axis="-Y" if side == "In" else "Y", segs=32))
    p.port("Swing", (0, -T / 2, 0), "door_swing", "hinge left, in")
    return info


def build_overhead(aid, p, W, H, K):
    trim = _m("trim_white", 0.4)
    T = MW["wall_in"]["exterior"]
    jamb_and_casing(p, W, H, T, trim, ext_trim=True)
    wh = _m("garage_white", 0.45, 0.2)
    n = K["sections"]
    sh = (H - 0.5) / n
    for i in range(n):
        z = i * sh + sh / 2 + 0.25
        p.add(pn(f"Section_{i}", (W - 0.5, 1.6, sh - 0.3), (0, T / 2 - 0.8, z), wh))
        for j in range(4):                                           # raised short panels across each section
            x = -W / 2 + (W / 4) * (j + 0.5)
            p.add(pn(f"Section_{i}_Panel_{j}", (W / 4 - 3, 0.4, sh - 5), (x, T / 2 + 0.1, z), wh))
    tr = _m("steel_track", 0.4, 0.7)
    for s, x in (("L", -W / 2 - 1.2), ("R", W / 2 + 1.2)):
        p.add(pn(f"Track_Vertical_{s}", (2.0, 2.0, H), (x, -T / 2 - 1.2, H / 2), tr))
        p.add(pn(f"Track_Horizontal_{s}", (2.0, 60.0, 2.0), (x, -T / 2 - 31.0, H + 4), tr))
    p.add(IK.lx("Torsion_Spring_Tube", [(0, -W / 2), (0.9, -W / 2), (0.9, W / 2), (0, W / 2)], tr, (0, -T / 2 - 3.5, H + 6), segs=32))
    p.add(pn("Bottom_Seal", (W - 0.5, 2.0, 0.8), (0, T / 2 - 0.8, 0.4), _m("seal_black", 0.8)))
    p.add(pn("Lift_Handle", (5.0, 1.2, 1.0), (0, T / 2 + 0.9, 18), _m("nickel", 0.3, 0.8)))
    p.port("Opener", (0, -T / 2 - 3.5, H + 6), "garage_opener_rail")
    return {"style": "sectional", "sections": n, "rough_in": [W, H], "rule": "DASMA 102: 4 sections, track both sides, torsion spring"}


# ------------------------------------------------------------------ windows
def sash(p, name, w, h, cx, cz, y, fr, grille=False):
    r = 1.6
    p.add(pn(f"{name}_Stile_L", (r, 1.4, h), (cx - w / 2 + r / 2, y, cz), fr))
    p.add(pn(f"{name}_Stile_R", (r, 1.4, h), (cx + w / 2 - r / 2, y, cz), fr))
    p.add(pn(f"{name}_Rail_Top", (w - 2 * r, 1.4, r), (cx, y, cz + h / 2 - r / 2), fr))
    p.add(pn(f"{name}_Rail_Bot", (w - 2 * r, 1.4, r), (cx, y, cz - h / 2 + r / 2), fr))
    p.add(pn(f"{name}_Glass", (w - 2 * r + 0.3, 0.3, h - 2 * r + 0.3), (cx, y, cz), _m("glass", 0.05, alpha=0.35)))
    if grille:
        for k in (-1, 1):
            p.add(pn(f"{name}_Grille_V{k + 1}", (0.6, 0.5, h - 2 * r), (cx + k * (w - 2 * r) / 6, y, cz), fr))
        p.add(pn(f"{name}_Grille_H", (w - 2 * r, 0.5, 0.6), (cx, y, cz), fr))


def build_window(aid, p, kind, W, H, K):
    T = MW["wall_in"]["exterior"]
    trim = _m("trim_white", 0.4)
    fr = _m("vinyl_white", 0.35)
    style = K["style"]
    info = {"style": style, "rough_in": [W, H]}
    if style == "bay":
        cw = W * 0.5
        fw = (W - cw) / 2
        a = math.radians(K["angle_deg"])
        proj = fw * math.sin(a)
        p.add(pn("Bay_Seat_Board", (W + 2, proj + T + 4, 1.0), (0, (proj + 4) / 2 - T / 2 + T / 2, -0.5), trim))
        p.add(pn("Bay_Head_Board", (W + 2, proj + T + 4, 1.0), (0, (proj + 4) / 2, H + 0.5), trim))
        p.add(pn("Bay_Roof", (W + 6, proj + 8, 1.2), (0, (proj + 8) / 2, H + 6), _m("seal_black", 0.8)))
        jamb_and_casing(p, cw, H, T, trim, sill=True, ext_trim=False)
        p.add(pn("Frame_Center", (cw, T, 2.0), (0, proj, 1.0), fr))
        sash(p, "Sash_Center_Lower", cw - 3, H / 2, 0, H * 0.25 + 1.0, proj, fr, grille=True)
        sash(p, "Sash_Center_Upper", cw - 3, H / 2, 0, H * 0.75 - 0.5, proj + 1.5, fr, grille=True)
        for s, sgn in (("L", -1), ("R", 1)):
            before = len(p.parts)
            sash(p, f"Sash_Flank_{s}", fw - 1, H - 2, 0, H / 2, 0, fr, grille=True)
            piv = bpy.data.objects.new(f"Flank_Pivot_{s}", None)
            bpy.context.collection.objects.link(piv)
            for o in p.parts[before:]:
                o.parent = piv
            piv.rotation_euler = (0, 0, -sgn * a)
            piv.location = (sgn * (cw / 2 + fw / 2 * math.cos(a)) * IN, (proj / 2) * IN, 0)
            p.parts.append(piv)
        info.update({"units": 3, "angle_deg": K["angle_deg"], "projection_in": round(proj + T, 1)})
    else:
        jamb_and_casing(p, W, H, T, trim, sill=True, ext_trim=True)
        p.add(pn("Frame_Sill", (W, T, 1.5), (0, 0, 0.75), fr))
        p.add(pn("Frame_Head", (W, T, 1.5), (0, 0, H - 0.75), fr))
        p.add(pn("Frame_Jamb_L", (1.5, T, H), (-W / 2 + 0.75, 0, H / 2), fr))
        p.add(pn("Frame_Jamb_R", (1.5, T, H), (W / 2 - 0.75, 0, H / 2), fr))
        iw, ih = W - 3, H - 3
        if style == "double_hung":
            sash(p, "Sash_Lower", iw, ih / 2 + 0.75, 0, 1.5 + ih / 4 + 0.4, -0.9, fr, grille=True)
            sash(p, "Sash_Upper", iw, ih / 2 + 0.75, 0, 1.5 + ih * 0.75 - 0.4, 0.9, fr, grille=True)
            p.add(pn("Sash_Lock", (2.4, 1.0, 0.7), (0, -0.4, 1.5 + ih / 2 + 0.8), _m("nickel", 0.3, 0.8)))
        elif style == "slider":
            sash(p, "Sash_Fixed", iw / 2 + 1, ih, -iw / 4 + 0.5, 1.5 + ih / 2, 0.9, fr)
            sash(p, "Sash_Sliding", iw / 2 + 1, ih, iw / 4 - 0.5, 1.5 + ih / 2, -0.9, fr)
            p.add(pn("Sash_Latch", (0.8, 1.0, 2.4), (iw / 4 - iw / 4 - 0.5 + 0.6, -1.6, 1.5 + ih / 2), _m("nickel", 0.3, 0.8)))
            if K.get("egress"):
                info["egress_net_sqft"] = round((W / 2 - 3) * (H - 5) / 144, 2)
        else:                                                        # casement / awning / hopper: one sash + operator
            sash(p, "Sash_Operable", iw, ih, 0, 1.5 + ih / 2, 0, fr)
            nk = _m("nickel", 0.3, 0.8)
            if style in ("casement", "awning"):
                p.add(pn("Crank_Operator_Base", (3.0, 2.0, 1.2), (0, -T / 2 - 1.0, 0.2), nk))
                p.add(IK.tube("Crank_Handle", [(0, -T / 2 - 1.6, 0.6), (0, -T / 2 - 2.4, 1.2), (1.6, -T / 2 - 2.6, 1.4)], 0.22, nk, segs=12))
            else:
                p.add(pn("Hopper_Latch", (2.4, 1.0, 0.8), (0, -1.0, H - 3.0), nk))
        # inside stool + apron
        p.add(pn("Stool", (W + 6, 3.5, 0.75), (0, -T / 2 - 1.0, -0.4), trim))
        p.add(pn("Apron", (W + 1.5, 0.6, 2.75), (0, -T / 2 - 0.3, -2.2), trim))
    p.port("Glazing", (0, 0, H / 2), "insulated_glass")
    return info


def build_cased(aid, p, W, H):
    T = MW["wall_in"]["interior"]
    jamb_and_casing(p, W, H, T, _m("trim_white", 0.4))
    p.add(pn("Plinth_Block_L", (3.0, T + 1.5, 6.0), (-W / 2 - 2.0, 0, 3.0), _m("trim_white", 0.4)))
    p.add(pn("Plinth_Block_R", (3.0, T + 1.5, 6.0), (W / 2 + 2.0, 0, 3.0), _m("trim_white", 0.4)))
    return {"style": "cased", "width_in": W, "height_in": H}


def build(aid):
    reset_scene()
    _MATS.clear()
    kind, W, H = parse(aid)
    K = KINDS[kind]
    p = P()
    root = add_empty(aid, (0, 0, 0))
    if kind == "cased_opening":
        info = build_cased(aid, p, W, H)
    elif kind.startswith("door"):
        info = build_door(aid, p, kind, W, H, K)
    else:
        info = build_window(aid, p, kind, W, H, K)
    p.parts.append(add_mount("Anchor_Mount", (0, 0, 0)))
    for o in p.parts:
        if o.parent is None:
            parent_to(o, root)
    bpy.context.view_layer.update()
    from mathutils import Vector
    pts = [o.matrix_world @ Vector(c) for o in root.children_recursive if o.type == "MESH" for c in o.bound_box]
    lo = [min(q[i] for q in pts) for i in range(3)]
    hi = [max(q[i] for q in pts) for i in range(3)]
    finish(root, aid, tuple(hi[i] - lo[i] for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    sheet = {"factory": FACTORY, "kind": kind, "ports": p.ports, "front": "-Y (room side)", "wall": K["wall"],
             "origin": "bottom centre of the rough opening, centred in the wall", "below_origin_in": round(-lo[2] * 12, 2),
             "standards": ["millwork_standards", MW["_sources"]["wdma_doors" if kind.startswith(("door", "cased")) else "wdma_windows"]]}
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
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} openings.")


if __name__ == "__main__":
    main()
