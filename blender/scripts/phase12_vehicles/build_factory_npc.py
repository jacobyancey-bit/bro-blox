"""
Hearth & Beam - NPC character factory (demo town people; golden rule G1). Every NPC is the neutral avatar mannequin from
the avatar_body factory (R1: same lofts, seam rings and UAL1 skeleton, so the animation library drives it) dressed in
layered clothing lofted at the avatar fit-cage offsets, plus role gear. Covered skin parts are replaced by their clothing
layer (not stacked under it) to keep the triangle budget. Sizes: assets/standards/npc_standards.json.

  flagger   MUTCD Part 6 flagger: shirt, work pants, boots, ANSI/ISEA 107 Class 2 vest with two retroreflective bands,
            ANSI Z89.1 hard hat, STOP/SLOW paddle (18 in octagon, 6 in letters, sign bottom 6 ft up) on a rigid staff in
            the right hand. Gear is weighted to its bone (hat -> Head, paddle -> hand_r) so it follows the animations.
Frame: feet, +Z up, origin on the floor between the feet, character faces -Y; its left is +X.

ID TABLE (script_declares_asset needs the literals):
  "npc_flagger"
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
from lathe import lathe, sweep  # noqa: E402
import inch_kit as IK  # noqa: E402
import street_geo as G  # noqa: E402
import build_factory_avatar_body as AVB  # noqa: E402  (R1: body lofts + skeleton come from the avatar line)

AB = AVB.AB
FACTORY = "npc"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
NS = json.load(open(os.path.join(ROOT, "assets/standards/npc_standards.json"), encoding="utf-8"))
ITEMS = NS["items"]
COL = NS["colors"]
PRODUCTS = {a: a for a in ITEMS}
_MATS = {}


def _c(key, r=0.6, metal=0.0, **kw):
    if key not in _MATS:
        _MATS[key] = make_mat(f"NPC_{key.title()}", (*COL[key], 1), roughness=r, metallic=metal, **kw)
    return _MATS[key]


def weight_all(ob, bone):
    """Rigid gear: every vertex follows one bone."""
    vg = ob.vertex_groups.new(name=bone)
    vg.add(list(range(len(ob.data.vertices))), 1.0, "REPLACE")
    return ob


def dressed_body(cls, s):
    """Mannequin with clothing layers in place of the covered skin parts; head, neck and hands stay skin."""
    ring = s["ring"]
    off = AB.spec()["fit_cages"][s["clothes_layer"]]["offset_in"] * IN
    cover = {"torso": ("Shirt", "shirt"), "upperarm": ("Shirt", "shirt"), "forearm": ("Shirt", "shirt"),
             "pelvis": ("Pants", "pants"), "thigh": ("Pants", "pants"), "shin": ("Pants", "pants"), "foot": ("Boot", "boots")}
    objs = []
    skin = AVB._skin()
    for pid in AB.part_ids():
        if pid.startswith("hand_") and f"_{s['hands']}_" not in pid:
            continue
        base = pid.rsplit("_", 1)[0] if pid.endswith(("_l", "_r")) else pid
        if base in cover:
            nm, key = cover[base]
            objs.append(AVB.loft(f"{nm}_{pid}", AB.part(cls, pid), _c(key, 0.8 if key != "boots" else 0.55), ring=ring, offset=off))
        else:
            o, _ = AVB.part_objects(cls, pid, skin, ring=ring)
            objs += o
    return objs


def hi_vis_vest(cls, s):
    ring = s["ring"]
    off = AB.spec()["fit_cages"][s["vest_layer"]]["offset_in"] * IN
    torso = AB.part(cls, "torso")
    out = [AVB.loft("Vest_HiVis", torso, _c("vest", 0.7), ring=ring, offset=off)]
    secs = AB.sample(torso, 8)
    for i, t in enumerate(s["band_t"]):
        sec = min(secs, key=lambda q: abs(q["t"] - t))
        pts = AB.ring_points(sec["c"], sec["axis"], sec["rx"] + off + 0.012, sec["ry"] + off + 0.012, sec["n"], 48, sec["up"])
        band = sweep(f"Vest_Reflective_Band_{i}", list(pts) + [pts[0]], s["band_w_in"] / 2 * IN, _c("band", 0.2, 0.6), segs=12, flat=0.25, cap=False)
        out.append(weight_all(band, "spine_02"))
    return out


def hard_hat(head):
    vs = [head.matrix_world @ v.co for v in head.data.vertices]
    cx = sum(v.x for v in vs) / len(vs)
    cy = sum(v.y for v in vs) / len(vs)
    top = max(v.z for v in vs)
    hr = (max(v.x for v in vs) - min(v.x for v in vs)) / 2
    rd, h = hr * 1.12, hr * 0.78
    zb = top - h + 0.03
    shell = lathe("Hard_Hat_Shell", [(0, h), (rd * 0.55, h * 0.96), (rd * 0.85, h * 0.78), (rd, h * 0.4), (rd, 0.0), (0, 0.0)], _c("hat", 0.35), segs=48)
    shell.location = (cx, cy, zb)
    brim = lathe("Hard_Hat_Brim", [(rd * 0.95, 0.0), (rd * 1.22, -0.012), (rd * 1.24, 0.0), (rd * 1.22, 0.015), (rd * 0.95, 0.03)], _c("hat", 0.35), segs=48, closed=True)
    brim.location = (cx, cy, zb)
    ridge = sweep("Hard_Hat_Ridge", [(cx, cy + rd * math.cos(a), zb + h * 0.4 + (h * 0.62) * math.sin(a) * 0.98) for a in (math.pi * k / 16 for k in range(17))],
                  0.012, _c("hat", 0.35), segs=12)
    return [weight_all(o, "Head") for o in (shell, brim, ridge)], {"hat_dia_in": round(rd * 2 * 12, 2)}


def stop_slow_paddle(cls, s):
    """Octagonal STOP/SLOW paddle (white border) on a staff that stands on the ground through the right-hand grip."""
    gx, gy, _ = AB.part(cls, f"hand_{s['hands']}_r")["extras"]["socket_hand"]
    gx, gy = gx / IN, gy / IN                                    # inches
    D = s["paddle_in"]
    zc = s["sign_bottom_ft"] * 12 + D / 2
    # the staff meets the bottom flat of the octagon inside the 0.7 in white border (it must not show through the faces)
    out = [IK.tube("Paddle_Staff", [(gx, gy, 0.0), (gx, gy, zc - D / 2 + 0.6)], 0.6, _c("staff", 0.5), segs=16)]

    def octagon(name, across, t, y_back, mat):
        R = across / 2 / math.cos(math.pi / 8)
        pts = [(gx + R * math.cos(math.pi / 8 + k * math.pi / 4), zc + R * math.sin(math.pi / 8 + k * math.pi / 4)) for k in range(8)]
        ob = IK.prism(name, [(x, z) for x, z in pts], -y_back - t, t, mat, bevel=0.06)   # XY outline -> stands in XZ after the turn
        ob.rotation_euler = (math.radians(90), 0, 0)
        return ob
    # plates straddle the staff (it runs up into the border plate): STOP faces -Y (oncoming traffic), SLOW faces +Y
    out.append(octagon("Paddle_Border", D, 0.3, gy - 0.15, _c("white", 0.4)))
    out.append(octagon("Paddle_Stop_Face", D - 1.4, 0.06, gy - 0.21, _c("stop", 0.4)))
    out.append(octagon("Paddle_Slow_Face", D - 1.4, 0.06, gy + 0.15, _c("slow", 0.4)))
    out.append(G.text("Paddle_Stop_Legend", "STOP", s["letters_in"], gy - 0.25, _c("white", 0.4), z_in=zc, x_in=gx, max_w_in=D - 5))
    out.append(G.text("Paddle_Slow_Legend", "SLOW", s["letters_in"], gy + 0.25, _c("black", 0.4), z_in=zc, x_in=-gx, back=True, max_w_in=D - 5))   # back=True mirrors x
    return [weight_all(o, "hand_r") for o in out], {"paddle_in": D, "letters_in": s["letters_in"], "sign_bottom_ft": s["sign_bottom_ft"]}


def build(aid):
    from mathutils import Vector
    s = ITEMS[aid]
    cls = s["class"]
    reset_scene()
    _MATS.clear()
    root = add_empty(aid, (0, 0, 0))
    arm = AVB.armature(cls, root)
    objs = dressed_body(cls, s) + hi_vis_vest(cls, s)
    head = next(o for o in objs if o.name == "Body_head")
    hat, hat_info = hard_hat(head)
    paddle, pad_info = stop_slow_paddle(cls, s)
    objs += hat + paddle
    bpy.context.view_layer.update()
    zmin = min((o.matrix_world @ Vector(c)).z for o in objs for c in o.bound_box)
    for o in objs:                                               # boot soles (clothing offset) sit on the floor
        for v in o.data.vertices:
            v.co.z -= zmin
    AVB.skin_to(objs, arm)
    bpy.context.view_layer.update()
    xs = [(o.matrix_world @ v.co) for o in objs for v in o.data.vertices]
    lo = [min(p[i] for p in xs) for i in range(3)]
    hi = [max(p[i] for p in xs) for i in range(3)]
    finish(root, aid, tuple(max(0.01, hi[i] - lo[i]) for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    sheet = {"factory": FACTORY, "family": s["family"], "class": cls, "skeleton": "UAL1 (avatar_standards.bones)",
             "origin": "floor between the feet, faces -Y", "standards": ["npc_standards.items", NS["_sources"][s["source"]],
                                                                         NS["_sources"]["ansi_isea_107"], NS["_sources"]["ansi_z89_1"]]}
    sheet.update(hat_info)
    sheet.update(pad_info)
    write_product_sheet(aid, sheet)


def _builder(aid):
    fn = lambda: build(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} NPC characters.")


if __name__ == "__main__":
    main()
