"""
Hearth & Beam - home lighting fixtures factory (demo wave 2 starter home, owner 2026-12-22; golden rule G1). Generic
archetypes, no makes (L2). Sizes: assets/standards/fixture_standards.json (NEC 314.27, UL 507 fans, UL 1598 luminaires,
UL 153 portable lamps, ANSI C78 lamp shapes). Exact ids route here ahead of the portable-lights `light_` prefix.

Ceiling fixtures are modelled hanging from the ceiling plane, then lifted so the lowest point sits on z = 0; the product
sheet records ceiling_drop_in (ceiling to lowest point) so placement hangs them back from the ceiling. Lamps rest on z = 0.

ID TABLE (script_declares_asset needs the literals):
  "light_fan_52" "light_fan_44" "light_chandelier" "light_lamp_table_kid"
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

FACTORY = "home_lighting"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
FS = json.load(open(os.path.join(ROOT, "assets/standards/fixture_standards.json"), encoding="utf-8"))
ITEMS = FS["items"]
COL = FS["colors"]
IDS = list(ITEMS)
PRODUCTS = {a: a for a in IDS}
CEILING = {"ceiling_fan", "chandelier"}


_MATS = {}


def _m(name, rgb, r=0.5, metal=0.0, **kw):
    """One material per name per product (reset with the scene in build())."""
    key = f"LF_{name}"
    if key not in _MATS:
        _MATS[key] = make_mat(key, (*rgb, 1), roughness=r, metallic=metal, **kw)
    return _MATS[key]


def _c(key, r=0.45, metal=0.0):
    return _m(key, COL[key], r, metal)


def _glow(name, rgb=(1.0, 0.92, 0.78), strength=2.0):
    return _m(name, rgb, 0.2, emission=(*rgb, 1), emission_strength=strength)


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


def canopy(p, mat, r=3.0, h=3.0):
    p.add(IK.bx("Hanger_Bracket", (5.0, 1.0, 0.5), (0, 0, -0.25), _m("Bracket_Steel", (0.6, 0.6, 0.62), 0.4, 0.8), ease=0.15))
    p.add(IK.lz("Canopy", [(0, -0.05), (r, -0.05), (r, -0.6), (r * 0.45, -h), (0.6, -h - 0.2), (0, -h - 0.2)], mat, (0, 0, 0), segs=48))


def build_fan(aid, p):
    s = ITEMS[aid]
    fin = _c(s["finish"], 0.3, 0.85 if s["finish"] != "white" else 0.0)
    blade_m = _c(s["blade"], 0.55)
    canopy(p, fin, 3.0, 3.0 if s["downrod_in"] else 2.2)
    if s["downrod_in"]:
        p.add(IK.tube("Downrod", [(0, 0, -2.6), (0, 0, -3.0 - s["downrod_in"])], 0.5, fin, segs=24))
        p.add(IK.lz("Downrod_Ball", [(0, 0), (1.0, 0.2), (1.1, 1.0), (0.6, 1.8), (0, 1.9)], fin, (0, 0, -3.6), segs=32))
        zm = -3.0 - s["downrod_in"]
    else:
        zm = -2.2
    p.add(IK.lz("Motor_Housing", [(0, 0), (3.2, 0), (4.3, -1.0), (4.6, -2.6), (4.2, -3.8), (2.4, -4.4), (0, -4.4)], fin, (0, 0, zm), segs=48))
    zb = zm - 2.4
    R = s["sweep_in"] / 2
    pitch = math.radians(s["blade_pitch_deg"])
    for i in range(s["blades"]):
        ang = 2 * math.pi * i / s["blades"]
        iron = IK.bx(f"Blade_Iron_{i}", (6.5, 1.3, 0.35), (4.0 + 3.25, 0, 0), fin, ease=0.12)
        iron.rotation_euler = (0, 0, ang)
        iron.location = (0, 0, (zb + 0.35) * IN)
        blade = IK.rb(f"Blade_{i}", (R - 8.0, 5.2, 0.3), (8.0 + (R - 8.0) / 2, 0, 0), blade_m, bevel=0.3)
        blade.rotation_euler = (pitch, 0, ang)
        blade.location = (0, 0, zb * IN)
        p.add(iron, blade)
        p.add(IK.merge(f"Blade_Screws_{i}", [IK.disc("sc", (9.0 + k * 1.6, 0, zb + 0.55), 0.2, 0.1, fin, axis="Z", segs=32) for k in (0, 1)]))
        p.parts[-1].rotation_euler = (0, 0, ang)
    zs = zm - 4.4
    p.add(IK.lz("Switch_Housing", [(0, 0), (2.6, 0), (2.6, -1.6), (2.0, -2.0), (0, -2.0)], fin, (0, 0, zs), segs=40))
    if s["light_kit"]:
        p.add(IK.lz("Bulb", [(0, 0), (0.6, 0), (0.6, -0.8), (1.2, -1.8), (1.0, -3.0), (0, -3.4)], _glow("LED_Lamp"), (0, 0, zs - 2.0), segs=32))
        p.add(IK.lz("Light_Kit_Bowl", [(0, 0), (3.4, 0), (3.3, -1.6), (2.2, -3.4), (0, -4.0)], _m("Bowl_Frost", COL["glass_frost"], 0.35, alpha=0.8,
                                                                                                  emission=(1, 0.95, 0.85, 1), emission_strength=0.6), (0, 0, zs - 2.0), segs=48))
        zlow = zs - 6.0
    else:
        zlow = zs - 2.0
    for nm, x in (("Fan", -1.2), ("Light", 1.2)):
        p.add(IK.tube(f"Pull_Chain_{nm}", [(x, 0, zs - 1.0), (x, 0, zlow - 4.0)], 0.06, fin, segs=12))
        p.add(IK.lz(f"Pull_Chain_Fob_{nm}", [(0, 0), (0.3, -0.2), (0.32, -1.0), (0, -1.3)], fin, (x, 0, zlow - 4.0), segs=32))
    p.port("Box", (0, 0, 0), "fan-rated ceiling box (NEC 314.27(C))", "70 lb")
    return {"sweep_in": s["sweep_in"], "blades": s["blades"], "blade_drop_in": round(-zb, 1), "blade_aff_min_in": s["blade_aff_min_in"],
            "rule": "UL 507: blades >= 84 in AFF; hugger when the ceiling is under 8 ft"}


def build_chandelier(aid, p):
    s = ITEMS[aid]
    fin = _c(s["finish"], 0.35, 0.8)
    canopy(p, fin, 2.8, 2.0)
    p.parts[0].name = "Crossbar"                                  # the canopy hangs from a crossbar strap (UL 1598)
    links = []
    n = int(s["chain_in"] / 1.1)
    for k in range(n):
        z = -2.2 - k * 1.1 - 0.55
        pts = [(0.35 * math.cos(t), 0, z + 0.55 * math.sin(t)) for t in (2 * math.pi * j / 16 for j in range(17))]
        if k % 2:
            pts = [(0, x, zz) for x, _, zz in pts]
        links.append(IK.tube("lk", pts, 0.09, fin, segs=12))
    p.add(IK.merge("Chain", links))
    zt = -2.2 - n * 1.1
    H = s["height_in"]
    p.add(IK.lz("Column", [(0, 0), (0.9, 0), (0.9, -2.0), (1.8, -4.0), (2.4, -7.0), (1.6, -10.0), (0.7, -12.0), (0, -12.4)], fin, (0, 0, zt), segs=40))
    p.add(IK.lz("Finial", [(0, 0), (0.6, -0.2), (0.7, -1.2), (0.3, -2.0), (0.1, -3.0), (0, -3.2)], fin, (0, 0, zt - 12.3), segs=32))
    R = s["dia_in"] / 2 - 1.5
    zarm = zt - 7.5
    for i in range(s["arms"]):
        a = 2 * math.pi * i / s["arms"]
        ca, sa = math.cos(a), math.sin(a)
        path = [(2.2 * ca, 2.2 * sa, zarm), (R * 0.45 * ca, R * 0.45 * sa, zarm - 2.5), (R * 0.85 * ca, R * 0.85 * sa, zarm - 1.5), (R * ca, R * sa, zarm + 1.5)]
        p.add(IK.tube(f"Arm_{i}", path, 0.3, fin, segs=16))
        x, y, z = R * ca, R * sa, zarm + 1.5
        p.add(IK.lz(f"Bobeche_{i}", [(0, 0), (1.6, 0.3), (1.7, 0.6), (0.6, 0.6), (0, 0.6)], fin, (x, y, z), segs=40))
        p.add(IK.lz(f"Candle_Sleeve_{i}", [(0, 0), (0.55, 0), (0.55, 3.6), (0, 3.6)], _m("Sleeve_Ivory", (0.93, 0.9, 0.82), 0.5), (x, y, z + 0.6), segs=32))
        p.add(IK.lz(f"Lampholder_E12_{i}", [(0, 0), (0.42, 0), (0.42, 0.6), (0, 0.6)], fin, (x, y, z + 4.2), segs=32))
        p.add(IK.lz(f"Bulb_{i}", [(0, 0), (0.35, 0), (0.62, 0.9), (0.55, 1.8), (0.2, 2.6), (0, 2.8)], _glow("B10_Lamp", strength=2.5), (x, y, z + 4.8), segs=32))
    p.port("Box", (0, 0, 0), "ceiling outlet box + crossbar (UL 1598)", f"{s['arms']} x {s['socket']}")
    return {"arms": s["arms"], "socket": s["socket"], "bulb": s["bulb"], "chain_in": s["chain_in"]}


def build_table_lamp(aid, p):
    s = ITEMS[aid]
    base_m = _c(s["base"], 0.25)
    brass = _m("Brass", (0.8, 0.64, 0.32), 0.3, 0.85)
    linen = _c("linen", 0.9)
    dark = _m("Cord_Black", (0.05, 0.05, 0.05), 0.6)
    p.add(IK.lz("Felt_Pad", [(0, 0), (2.6, 0), (2.6, 0.12), (0, 0.12)], _m("Felt", (0.25, 0.22, 0.2), 0.95), (0, 0, 0), segs=40))
    p.add(IK.lz("Base", [(0, 0), (2.8, 0), (3.4, 1.2), (3.6, 3.2), (2.8, 5.6), (1.4, 7.4), (0.9, 8.2), (0, 8.2)], base_m, (0, 0, 0.12), segs=48))
    p.add(IK.lz("Column_Neck", [(0, 0), (0.6, 0), (0.6, 0.4), (0.35, 0.6), (0.35, 2.4), (0, 2.4)], brass, (0, 0, 8.3), segs=32))
    zs = 10.6
    p.add(IK.lz("Lamp_Socket_Shell", [(0, 0), (0.7, 0), (0.75, 1.9), (0.55, 2.2), (0, 2.2)], brass, (0, 0, zs), segs=32))
    p.add(IK.lx("Switch_Knob", [(0, 0), (0.22, 0), (0.22, 0.5), (0.3, 0.6), (0.3, 0.9), (0, 0.95)], brass, (0.7, 0, zs + 1.2), segs=32))
    p.add(IK.lz("Bulb", [(0, 0), (0.5, 0), (0.55, 0.6), (1.2, 1.6), (1.3, 2.5), (1.0, 3.3), (0, 3.6)], _glow("A15_Lamp"), (0, 0, zs + 2.2), segs=40))
    bd, td, sh = s["shade_in"]
    rb, rt = bd / 2, td / 2
    z0 = zs + 0.2
    p.add(IK.tube("Harp", [(-rt * 0.55, 0, zs + 0.6), (-rt * 0.6, 0, z0 + sh * 0.6), (-0.4, 0, z0 + sh + 0.4), (0.4, 0, z0 + sh + 0.4),
                           (rt * 0.6, 0, z0 + sh * 0.6), (rt * 0.55, 0, zs + 0.6)], 0.07, brass, segs=12))
    p.add(IK.lz("Finial", [(0, 0), (0.35, 0), (0.45, 0.4), (0.3, 0.9), (0, 1.1)], brass, (0, 0, z0 + sh + 0.45), segs=32))
    t = 0.08
    p.add(IK.lz("Shade", [(rb - 0.25, 0), (rb + 0.12, 0), (rb + 0.16, 0.25), (rb + t, 0.4), (rt + t, sh - 0.4), (rt + 0.16, sh - 0.25), (rt + 0.12, sh),
                          (rt - 0.25, sh), (rt - 0.05, sh - 0.3), (rb - 0.05, 0.3)], linen, (0, 0, z0), segs=64))
    p.add(IK.bx("Shade_Seam", (0.12, 0.12, sh - 0.8), (0, rb * 0.5 + rt * 0.5 + 0.1, z0 + sh / 2), linen, ease=0.04))
    p.add(IK.lz("Strain_Relief_Bushing", [(0, 0), (0.3, 0), (0.3, 0.6), (0, 0.6)], dark, (0, 2.7, 0.5), segs=32))
    pts = []
    for k in range(30):
        u = k / 29
        pts.append((1.6 * math.sin(u * 3.0), 2.9 + u * 26.0, 0.25 + 0.4 * (1 - u) ** 3))
    p.add(IK.tube("Power_Cord", pts, 0.12, dark, segs=12))
    p.add(IK.bx("Power_Cord_Plug", (1.0, 1.3, 0.6), (pts[-1][0], pts[-1][1] + 0.6, 0.3), dark, ease=0.2))
    brassp = _m("Prong", (0.82, 0.7, 0.4), 0.3, 0.9)
    p.add(IK.merge("Plug_Prong", [IK.fx("pr", (w, 0.7, 0.06), (pts[-1][0] + x, pts[-1][1] + 1.6, 0.3), brassp) for x, w in ((-0.25, 0.31), (0.25, 0.25))]))
    p.port("Plug", (pts[-1][0], pts[-1][1] + 0.6, 0.3), s["plug"], "polarized 2-prong (UL 153)")
    return {"height_in": s["height_in"], "socket": s["socket"], "bulb": s["bulb"], "plug": s["plug"]}


BUILDERS = {"ceiling_fan": build_fan, "chandelier": build_chandelier, "table_lamp": build_table_lamp}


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
    drop = hi[2] - lo[2]
    root.location.z = -lo[2]
    hi[2] -= lo[2]
    lo[2] = 0.0
    finish(root, aid, tuple(hi[i] - lo[i] for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    sheet = {"factory": FACTORY, "family": s["family"], "ports": p.ports,
             "origin": "ceiling fixture lifted to z = 0 (hang it ceiling_drop_in below the ceiling)" if s["family"] in CEILING else "rests on z = 0",
             "standards": ["fixture_standards.items", FS["_sources"][s["source"]]]}
    if s["family"] in CEILING:
        sheet["ceiling_drop_in"] = round(drop * 12, 1)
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
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} fixtures.")


if __name__ == "__main__":
    main()
