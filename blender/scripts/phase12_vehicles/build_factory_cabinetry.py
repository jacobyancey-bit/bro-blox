"""
Hearth & Beam - cabinetry factory: stock kitchen cabinets for house.kitchen() runs (Starter Home demo, owner 2026-12-22;
golden rule G1). Parametric from assets/standards/cabinet_standards.json (ANSI/KCMA A161.1 sizes, NKBA counter and wall
cabinet heights, stock-cabinet door/drawer practice). Generic white shaker, quartz top, nickel bar pulls; no makes (L2).

Frame: face -Y, origin at the bottom centre of the cabinet box (base cabinets on the floor, wall cabinets at their
bottom edge). Base cabinets carry their own countertop section (house.kitchen lays the run edge to edge, so the tops join
into one counter) with the overhang in front of the face.

ID TABLE (script_declares_asset needs the literals):
  "home_cab_base_15" "home_cab_base_21" "home_cab_base_36" "home_cab_sink_base_36" "home_cab_blind_corner_24"
  "home_cab_filler" "home_cab_upper_15x36" "home_cab_upper_18x36" "home_cab_upper_27x36" "home_cab_upper_fridge_36x15"
  "home_cab_filler_upper"
"""

import json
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

FACTORY = "cabinetry"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
CS = json.load(open(os.path.join(ROOT, "assets/standards/cabinet_standards.json"), encoding="utf-8"))
ITEMS = CS["items"]
COL = CS["colors"]
B, U, CT, DR, PL = CS["base"], CS["upper"], CS["countertop"], CS["door"], CS["pull"]
PRODUCTS = {a: a for a in ITEMS}

_MATS = {}


def _m(key, r=0.45, metal=0.0):
    if key not in _MATS:
        _MATS[key] = make_mat(f"Cab_{key}", (*COL[key], 1), roughness=r, metallic=metal)
    return _MATS[key]


def pn(name, size_in, at_in, mat, ease=None):
    """Cabinet panel: a superellipse box (curved normals across the face, ~2.5 % corner round) so wide doors, sides and
    tops shade smooth on re-import; eased boxes (IK.bx) only for the small hardware."""
    return IK.rb(name, size_in, at_in, mat, bevel=0.08)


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


def shaker(p, name, w, h, cx, cz, y_face):
    """Shaker door / drawer front: stiles + rails proud of a recessed centre panel. y_face = the box face plane."""
    t, rail, ins = DR["t_in"], min(DR["rail_in"], h / 3.2), DR["panel_inset_in"]
    wh = _m("box_white", 0.4)
    yc = y_face - t / 2
    p.add(pn(f"{name}_Stile_L", (rail, t, h), (cx - w / 2 + rail / 2, yc, cz), wh, ease=0.1))
    p.add(pn(f"{name}_Stile_R", (rail, t, h), (cx + w / 2 - rail / 2, yc, cz), wh, ease=0.1))
    p.add(pn(f"{name}_Rail_Top", (w - 2 * rail, t, rail), (cx, yc, cz + h / 2 - rail / 2), wh, ease=0.1))
    p.add(pn(f"{name}_Rail_Bot", (w - 2 * rail, t, rail), (cx, yc, cz - h / 2 + rail / 2), wh, ease=0.1))
    p.add(pn(f"{name}_Panel", (w - 2 * rail + 0.2, t - ins, h - 2 * rail + 0.2), (cx, yc + ins / 2, cz), wh, ease=0.06))


def pull(p, name, cx, cz, y_face, vertical):
    """Bar pull on two standoffs (5 in centres)."""
    L, r, so = PL["len_in"], PL["dia_in"] / 2, PL["standoff_in"]
    y0, y1 = y_face - DR["t_in"], y_face - DR["t_in"] - so
    if vertical:
        pts = [(cx, y0, cz - L / 2 + 0.6), (cx, y1, cz - L / 2 + 0.6), (cx, y1, cz + L / 2 - 0.6), (cx, y0, cz + L / 2 - 0.6)]
    else:
        pts = [(cx - L / 2 + 0.6, y0, cz), (cx - L / 2 + 0.6, y1, cz), (cx + L / 2 - 0.6, y1, cz), (cx + L / 2 - 0.6, y0, cz)]
    p.add(IK.tube(name, pts, r, _m("pull_nickel", 0.25, 0.9), segs=16))


def hinges(p, name, x, z0, z1, y_face):
    for i, z in enumerate((z0 + 3.5, z1 - 3.5)):
        p.add(IK.bx(f"{name}_Hinge_{i}", (1.4, 0.6, 2.2), (x, y_face + 0.4, z), _m("pull_nickel", 0.3, 0.8), ease=0.1))


def doors(p, w, z0, z1, y_face, prefix="Door", pull_at="top", single_w=None, x_off=0.0):
    """One door to 21 in, a pair from 24 in; hinges on the outer stiles, pulls at the meeting stiles."""
    rv = DR["reveal_in"]
    h = z1 - z0 - rv
    cz = (z0 + z1) / 2
    n = 1 if (single_w or w) <= DR["single_max_w_in"] else 2
    dw = (w - rv * (n + 1)) / n
    pz = z1 - 3.0 if pull_at == "top" else z0 + 3.0
    for i in range(n):
        cx = x_off - w / 2 + rv + dw / 2 + i * (dw + rv)
        shaker(p, f"{prefix}_{i}", dw, h, cx, cz, y_face)
        hinge_x = cx - dw / 2 + 1.2 if (n == 1 or i == 0) else cx + dw / 2 - 1.2
        hinges(p, f"{prefix}_{i}", hinge_x, z0, z1, y_face)
        px = cx + dw / 2 - 1.6 if (n == 1 or i == 0) else cx - dw / 2 + 1.6
        pull(p, f"Pull_{prefix}_{i}", px, pz, y_face, vertical=True)
    return n


def base_box(p, w, d):
    wh = _m("box_white", 0.4)
    H, th, td = B["box_h_in"], B["toe_h_in"], B["toe_d_in"]
    p.add(pn("Case_Side_L", (0.75, d, H), (-w / 2 + 0.375, 0, H / 2), wh, ease=0.08))
    p.add(pn("Case_Side_R", (0.75, d, H), (w / 2 - 0.375, 0, H / 2), wh, ease=0.08))
    p.add(pn("Case_Body", (w - 1.5, d, H - th), (0, 0, th + (H - th) / 2), _m("interior", 0.6), ease=0.05))
    p.add(pn("Toe_Kick", (w - 1.5, 0.5, th), (0, -d / 2 + td + 0.25, th / 2), _m("toe", 0.7), ease=0.05))
    return H


def countertop(p, w, d, cutout=None):
    q = _m("counter_quartz", 0.2)
    t, ov = CT["t_in"], CT["overhang_in"]
    z = B["box_h_in"] + t / 2
    dd = d + ov
    yc = -ov / 2
    if not cutout:
        p.add(pn("Countertop", (w, dd, t), (0, yc, z), q, ease=0.15))
    else:
        cw, cd = cutout
        cy = yc + 0.5                                            # cutout centred a little behind the counter centre
        front = (cy - cd / 2) - (yc - dd / 2)
        back = (yc + dd / 2) - (cy + cd / 2)
        side = (w - cw) / 2
        p.add(pn("Countertop_Front", (w, front, t), (0, yc - dd / 2 + front / 2, z), q, ease=0.15))
        p.add(pn("Countertop_Back", (w, back, t), (0, yc + dd / 2 - back / 2, z), q, ease=0.15))
        p.add(pn("Countertop_Side_L", (side, cd, t), (-w / 2 + side / 2, cy, z), q, ease=0.15))
        p.add(pn("Countertop_Side_R", (side, cd, t), (w / 2 - side / 2, cy, z), q, ease=0.15))
    p.add(pn("Backsplash", (w, 0.75, CT["backsplash_h_in"]), (0, d / 2 - 0.375, B["box_h_in"] + t + CT["backsplash_h_in"] / 2), q, ease=0.12))


def build_base(aid, p, s):
    w, d = s["w_in"], B["depth_in"]
    H = base_box(p, w, d)
    yf = -d / 2
    rv, dh = DR["reveal_in"], B["drawer_h_in"]
    kind = s["kind"]
    door_top = H - dh - rv
    if kind == "blind_corner":
        bw = w - s["door_w_in"]
        p.add(pn("Blind_Panel", (bw, 0.75, H - B["toe_h_in"] - rv), (w / 2 - bw / 2, yf - 0.375, (H + B["toe_h_in"]) / 2), _m("box_white", 0.4), ease=0.1))
        dwid = s["door_w_in"]
        xo = -w / 2 + dwid / 2
        shaker(p, "Drawer_Front", dwid - 2 * rv, dh - rv, xo, H - dh / 2, yf)
        pull(p, "Pull_Drawer", xo, H - dh / 2, yf, vertical=False)
        n = doors(p, dwid, B["toe_h_in"], door_top, yf, single_w=dwid, x_off=xo)
        info = {"blind_w_in": bw, "doors": n}
    else:
        if kind == "sink_base":
            shaker(p, "Drawer_False_Front_Tilt", w - 2 * rv, dh - rv, 0, H - dh / 2, yf)
            for i, x in enumerate((-w / 4, w / 4)):
                p.add(IK.bx(f"Tilt_Tray_Hinge_{i}", (0.8, 0.5, 1.2), (x, yf + 0.4, H - dh / 2), _m("pull_nickel", 0.3, 0.8), ease=0.1))
        else:
            shaker(p, "Drawer_Front", w - 2 * rv, dh - rv, 0, H - dh / 2, yf)
            pull(p, "Pull_Drawer", 0, H - dh / 2, yf, vertical=False)
            p.add(pn("Drawer_Box", (w - 3.0, d - 3.0, dh - 1.5), (0, 0.5, H - dh / 2 - 0.25), _m("interior", 0.6), ease=0.05))
        n = doors(p, w, B["toe_h_in"], door_top, yf)
        if kind != "sink_base":
            p.add(pn("Shelf", (w - 1.8, d - 2.0, 0.75), (0, 0.5, B["toe_h_in"] + (door_top - B["toe_h_in"]) / 2), _m("interior", 0.6), ease=0.05))
        info = {"doors": n, "drawers": 0 if kind == "sink_base" else 1}
    countertop(p, w, d, CT["sink_cutout_in"] if kind == "sink_base" else None)
    if kind == "sink_base":
        p.port("Sink_Cutout", (0, 0.0, H + CT["t_in"]), "sink_undermount", f"{CT['sink_cutout_in'][0]} x {CT['sink_cutout_in'][1]} in")
        p.port("Plumbing", (0, d / 2 - 2, 18), "drain_1_5in+supply_stops")
    p.port("Wall", (0, d / 2, H / 2), "wall_cleat")
    info.update({"w_in": w, "depth_in": d, "counter_h_in": H + CT["t_in"], "overhang_in": CT["overhang_in"]})
    return info


def build_filler(aid, p, s):
    w, d = s["w_in"], B["depth_in"]
    wh = _m("box_white", 0.4)
    H = B["box_h_in"]
    p.add(pn("Filler_Strip", (w, 0.75, H - B["toe_h_in"]), (0, -d / 2 - 0.375, (H + B["toe_h_in"]) / 2), wh, ease=0.1))
    p.add(pn("Filler_Back_Cleat", (w, 0.75, 3.0), (0, d / 2 - 0.375, H - 1.5), _m("interior", 0.6), ease=0.08))
    p.add(pn("Filler_Spacer", (w * 0.6, d - 1.5, 0.75), (0, 0, H - 0.375), _m("interior", 0.6), ease=0.08))
    p.add(pn("Toe_Kick", (w, 0.5, B["toe_h_in"]), (0, -d / 2 + B["toe_d_in"] + 0.25, B["toe_h_in"] / 2), _m("toe", 0.7), ease=0.05))
    countertop(p, w, d)
    p.port("Wall", (0, d / 2, H / 2), "wall_cleat")
    return {"w_in": w, "note": "ripped to the run's slack on site (house.kitchen filler width); the strip scales along X"}


def build_upper(aid, p, s):
    w, h = s["w_in"], s["h_in"]
    d = CS["fridge_upper"]["depth_in"] if s["kind"] == "upper_fridge" else U["depth_in"]
    wh = _m("box_white", 0.4)
    inner = _m("interior", 0.6)
    p.add(pn("Case_Side_L", (0.75, d, h), (-w / 2 + 0.375, 0, h / 2), wh, ease=0.08))
    p.add(pn("Case_Side_R", (0.75, d, h), (w / 2 - 0.375, 0, h / 2), wh, ease=0.08))
    p.add(pn("Case_Top", (w - 1.5, d, 0.75), (0, 0, h - 0.375), wh, ease=0.06))
    p.add(pn("Case_Bottom", (w - 1.5, d, 0.75), (0, 0, 0.375), wh, ease=0.06))
    p.add(pn("Case_Back", (w - 1.5, 0.5, h - 1.5), (0, d / 2 - 0.25, h / 2), inner, ease=0.04))
    p.add(pn("Hang_Rail", (w - 1.5, 0.75, 3.0), (0, d / 2 - 0.875, h - 2.25), inner, ease=0.06))
    ns = U["shelves"].get(str(int(h)), 1) if s["kind"] == "upper" else 0
    for i in range(ns):
        p.add(pn(f"Shelf_{i}", (w - 1.6, d - 1.5, 0.75), (0, 0.25, h * (i + 1) / (ns + 1)), inner, ease=0.05))
    n = doors(p, w, 0, h, -d / 2, pull_at="bottom")
    p.port("Wall", (0, d / 2, h - 2.25), "wall_screws_into_studs", "2 x #10 per stud through the hang rail")
    return {"w_in": w, "h_in": h, "depth_in": d, "doors": n, "shelves": ns, "bottom_aff_in": 54 if s["kind"] == "upper" else 72}


def build_filler_upper(aid, p, s):
    w, h = s["w_in"], s["h_in"]
    p.add(pn("Filler_Strip", (w, 0.75, h), (0, -U["depth_in"] / 2 - 0.375, h / 2), _m("box_white", 0.4), ease=0.1))
    p.add(pn("Filler_Back_Cleat", (w, 0.75, 3.0), (0, U["depth_in"] / 2 - 0.375, h - 1.5), _m("interior", 0.6), ease=0.08))
    p.add(pn("Filler_Spacer", (w * 0.6, U["depth_in"] - 1.5, 0.75), (0, 0, h - 0.375), _m("interior", 0.6), ease=0.08))
    p.port("Wall", (0, U["depth_in"] / 2, h - 1.5), "wall_screws_into_studs")
    return {"w_in": w, "h_in": h, "note": "ripped to the run's slack; scales along X"}


BUILDERS = {"base": build_base, "sink_base": build_base, "blind_corner": build_base, "filler": build_filler,
            "upper": build_upper, "upper_fridge": build_upper, "filler_upper": build_filler_upper}


def build(aid):
    reset_scene()
    _MATS.clear()
    s = ITEMS[aid]
    p = P()
    root = add_empty(aid, (0, 0, 0))
    info = BUILDERS[s["kind"]](aid, p, s) or {}
    p.parts.append(add_mount("Anchor_Mount", (0, 0, 0)))
    for o in p.parts:
        parent_to(o, root)
    bpy.context.view_layer.update()
    from mathutils import Vector
    pts = [o.matrix_world @ Vector(c) for o in p.parts if o.type == "MESH" for c in o.bound_box]
    lo = [min(q[i] for q in pts) for i in range(3)]
    hi = [max(q[i] for q in pts) for i in range(3)]
    finish(root, aid, tuple(hi[i] - lo[i] for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    sheet = {"factory": FACTORY, "kind": s["kind"], "ports": p.ports, "front": "-Y",
             "origin": "bottom centre of the cabinet box (countertop overhang in front)",
             "standards": ["cabinet_standards", CS["_sources"]["kcma_a161"], CS["_sources"]["nkba_kitchen"]]}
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
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} cabinets.")


if __name__ == "__main__":
    main()
