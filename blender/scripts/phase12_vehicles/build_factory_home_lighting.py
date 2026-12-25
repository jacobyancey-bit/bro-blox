"""
Hearth & Beam - home lighting fixtures factory (demo wave 2 starter home, owner 2026-12-22; golden rule G1). Generic
archetypes, no makes (L2). Sizes: assets/standards/fixture_standards.json (NEC 314.27, UL 507 fans, UL 1598 luminaires,
UL 153 portable lamps, ANSI C78 lamp shapes). Exact ids route here ahead of the portable-lights `light_` prefix.

Ceiling fixtures are modelled hanging from the ceiling plane, then lifted so the lowest point sits on z = 0; the product
sheet records ceiling_drop_in (ceiling to lowest point) so placement hangs them back from the ceiling. Lamps rest on z = 0.

ID TABLE (script_declares_asset needs the literals):
  "light_fan_52" "light_fan_44" "light_chandelier" "light_lamp_table_kid"
  "light_recessed_6in" "light_recessed_4in" "light_flush_mount" "light_keyless_porcelain"
  "light_led_shop_4ft" "light_fluorescent_shop_4ft" "light_vanity_bar_3" "light_wall_lantern"
House fixtures (demo: the lights house.py designs per room): recessed cans (housing + hanger bars above the ceiling
plane z = 0, trim below), flush dome, keyless porcelain lampholder, 4 ft shop lights (LED strip / 2-lamp T8) on chains,
3-light vanity bar and exterior wall lantern (wall plane at y = 0, face -Y).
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
CEILING = {"ceiling_fan", "chandelier", "recessed", "flush_mount", "keyless", "shop"}
WALL = {"vanity_bar", "wall_lantern"}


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


def build_recessed(aid, p):
    """Recessed can (UL 1598, IC rated): round housing above the ceiling plane with two hanger bars and a junction box
    on the plaster frame; below the plane a white trim ring, a ribbed baffle and the LED module lens."""
    s = ITEMS[aid]
    A, T, Hc = s["aperture_in"], s["trim_od_in"], s["can_h_in"]
    white = _c("white", 0.35)
    steel = _m("Housing_Galv", COL["galv"], 0.45, 0.8)
    ra = A / 2
    p.add(IK.lz("Housing_Can", [(0, Hc), (ra + 0.5, Hc), (ra + 0.6, Hc - 0.3), (ra + 0.6, 0.6), (ra + 0.5, 0.4), (0, 0.4)], steel, segs=48))
    p.add(IK.bx("Plaster_Frame", (A + 9.0, A + 3.0, 0.12), (0, 0, 0.5), steel, ease=0.04))
    for i, y in enumerate((-(ra + 1.0), ra + 1.0)):
        p.add(IK.bx(f"Hanger_Bar_{i}", (24.0, 0.7, 0.5), (0, y, 0.9), steel, ease=0.1))
    p.add(IK.bx("Junction_Box", (3.0, 2.2, 2.0), (ra + 3.2, 0, 1.6), steel, ease=0.12))
    p.add(IK.tube("Whip_Conduit", [(ra + 1.7, 0, 1.6), (ra + 1.0, 0, 2.0), (ra + 0.6, 0, 2.6)], 0.25, steel, segs=12))
    rt = T / 2
    p.add(IK.lz("Trim_Ring", [(ra - 0.05, 0.3), (rt, 0.0), (rt, -0.2), (rt - 0.25, -0.32), (ra + 0.1, -0.3), (ra - 0.05, -0.1)], white, segs=64))
    prof = [(ra - 0.08, -0.1)]
    for k in range(7):                                          # ribbed (step) baffle: grooves cut glare
        z = 0.2 + k * 0.42
        prof += [(ra - 0.08 - k * 0.12, z), (ra - 0.2 - k * 0.12, z + 0.2)]
    prof += [(ra - 0.9, 3.4), (0, 3.4)]
    p.add(IK.lz("Baffle_Ribbed", prof, _m("Baffle_White", COL["white"], 0.8), segs=64))
    p.add(IK.lz("Lens_LED", [(0, 3.2), (ra - 0.95, 3.2), (ra - 0.95, 3.3), (0, 3.3)], _glow("LED_Module", strength=2.5), segs=48))
    p.port("Junction_Box", (ra + 3.2, 0, 1.6), "nm_cable_14_2", "IC rated, airtight")
    return {"aperture_in": A, "trim_od_in": T, "can_h_in": Hc, "lamp": s["lamp"], "above_ceiling_in": round(Hc, 2),
            "rule": "NEC 410.116: IC-rated housing may touch insulation; trim overlaps the ceiling cut"}


def build_flush_mount(aid, p):
    """Flush dome (UL 1598): canopy pan on a crossbar, two E26 sockets, frosted glass bowl held by a centre finial."""
    s = ITEMS[aid]
    D, H = s["dia_in"], s["h_in"]
    fin = _c(s["finish"], 0.3, 0.85)
    R = D / 2
    p.add(IK.bx("Crossbar", (5.0, 1.0, 0.4), (0, 0, -0.2), _m("Bracket_Steel", (0.6, 0.6, 0.62), 0.4, 0.8), ease=0.12))
    p.add(IK.lz("Canopy_Pan", [(0, -0.05), (R * 0.72, -0.05), (R * 0.76, -0.5), (R * 0.7, -1.1), (0, -1.1)], fin, segs=64))
    for i, x in enumerate((-1.6, 1.6)):
        p.add(IK.lz(f"Lampholder_E26_{i}", [(0, 0), (0.6, 0), (0.62, -1.6), (0, -1.6)], _c("porcelain", 0.3), (x, 0, -1.1), segs=32))
        p.add(IK.lz(f"Bulb_A19_{i}", [(0, 0), (0.5, 0), (0.55, -0.6), (1.2, -1.6), (1.3, -2.5), (1.0, -3.2), (0, -3.5)], _glow("A19_Lamp"), (x, 0, -2.7), segs=32))
    glass = _m("Bowl_Frost", COL["glass_frost"], 0.35, alpha=0.85, emission=(1, 0.95, 0.85, 1), emission_strength=0.5)
    bowl = [(R * 0.7, -1.0), (R, -1.4), (R * 0.97, -2.4), (R * 0.82, -3.8), (R * 0.55, -H + 0.6), (0, -H + 0.3)]
    p.add(IK.lz("Glass_Bowl", bowl, glass, segs=64))
    p.add(IK.lz("Finial_Nut", [(0, 0), (0.5, 0), (0.6, -0.3), (0.45, -0.7), (0.15, -0.9), (0, -0.9)], fin, (0, 0, -H + 0.3), segs=32))
    p.port("Box", (0, 0, 0), "ceiling outlet box + crossbar (UL 1598)", f"{s['lamps']} x {s['socket']}")
    return {"dia_in": D, "lamps": s["lamps"], "socket": s["socket"]}


def build_keyless(aid, p):
    """Keyless porcelain lampholder (UL 496) on a 4 in box: glazed porcelain base with two mounting screws, brass
    screw shell, A19 bulb. No pull chain (switched from the wall)."""
    s = ITEMS[aid]
    R = s["base_dia_in"] / 2
    por = _c("porcelain", 0.15)
    brass = _m("Brass", (0.8, 0.64, 0.32), 0.3, 0.85)
    p.add(IK.lz("Porcelain_Base", [(0, 0), (R, 0), (R, -0.4), (R * 0.85, -1.0), (1.1, -1.4), (0.9, -2.2), (0, -2.2)], por, segs=48))
    for i, a in enumerate((0, math.pi)):
        p.add(IK.disc(f"Box_Screw_{i}", (1.6 * math.cos(a), 1.6 * math.sin(a), -0.42), 0.2, 0.1, _m("Screw", (0.7, 0.7, 0.7), 0.3, 0.9), axis="Z", segs=32))
        p.parts[-1].rotation_euler = (math.pi, 0, 0)
    p.add(IK.lz("Screw_Shell_E26", [(0, 0), (0.55, 0), (0.55, -0.9), (0, -0.9)], brass, (0, 0, -2.2), segs=32))
    p.add(IK.lz("Bulb_A19", [(0, 0), (0.5, 0), (0.55, -0.6), (1.2, -1.6), (1.3, -2.5), (1.0, -3.3), (0, -3.6)], _glow("A19_Lamp", strength=2.5), (0, 0, -3.0), segs=40))
    p.port("Box", (0, 0, 0), "ceiling_box_4in", s["socket"])
    return {"socket": s["socket"], "bulb": s["bulb"], "switching": "wall switch (keyless)"}


def build_shop(aid, p):
    """4 ft shop light on two jack chains from ceiling hooks: steel housing, end caps, cord to a ceiling receptacle;
    LED: integral diffuser lens; fluorescent: reflector with two F32T8 tubes in G13 tombstone sockets."""
    s = ITEMS[aid]
    L, W, Hh, ch = s["len_in"], s["w_in"], s["h_in"], s["chain_in"]
    white = _c("white", 0.35)
    steel = _m("Chain_Steel", (0.62, 0.62, 0.64), 0.35, 0.9)
    z_top = -ch
    for i, x in enumerate((-L / 2 + 6, L / 2 - 6)):
        p.add(IK.tube(f"Ceiling_Hook_{i}", [(x, 0, 0), (x, 0, -0.8), (x + 0.4, 0, -1.2), (x + 0.6, 0, -0.9)], 0.12, steel, segs=12))
        links = []
        n = int((ch - 1.0) / 0.7)
        for k in range(n):
            z = -1.2 - k * 0.7 - 0.35
            pts = [(0.22 * math.cos(t), 0, z + 0.35 * math.sin(t)) for t in (2 * math.pi * j / 12 for j in range(13))]
            if k % 2:
                pts = [(0, xx, zz) for xx, _, zz in pts]
            links.append(IK.tube("lk", [(x + a, b, c) for a, b, c in pts], 0.06, steel, segs=12))
        p.add(IK.merge(f"Jack_Chain_{i}", links))
    p.add(IK.rb("Housing", (L, W, Hh * 0.6), (0, 0, z_top - Hh * 0.3), white, bevel=0.25))
    for i, x in enumerate((-L / 2, L / 2)):
        p.add(IK.rb(f"End_Cap_{i}", (0.6, W + 0.1, Hh * 0.62), (x, 0, z_top - Hh * 0.31), white, bevel=0.2))
    if s["tubes"]:
        p.add(IK.rb("Reflector", (L - 1.0, W - 0.4, 0.2), (0, 0, z_top - Hh * 0.62), _m("Reflector_White", (0.97, 0.97, 0.96), 0.2), bevel=0.08))
        for t in range(s["tubes"]):
            y = (t - (s["tubes"] - 1) / 2) * 2.6
            p.add(IK.lx(f"Tube_T8_{t}", [(0, -(L - 3) / 2), (0.5, -(L - 3) / 2), (0.5, (L - 3) / 2), (0, (L - 3) / 2)], _glow("T8_Phosphor", (0.96, 0.98, 1.0), 2.0),
                        (0, y, z_top - Hh * 0.62 - 0.7), segs=32))
            for j, x in enumerate((-(L - 2) / 2, (L - 2) / 2)):
                p.add(IK.rb(f"Lampholder_G13_{t}_{j}", (1.0, 1.2, 1.4), (x, y, z_top - Hh * 0.62 - 0.6), white, bevel=0.15))
    else:
        p.add(IK.rb("Diffuser_Lens", (L - 1.2, W - 0.6, 0.9), (0, 0, z_top - Hh * 0.6 - 0.35), _m("Lens_Opal", (0.98, 0.98, 0.97), 0.3,
                                                                                                   emission=(1, 1, 0.97, 1), emission_strength=1.5), bevel=0.4))
    cord = [(L / 2 - 2.0, W / 2 - 0.5, z_top - 0.2), (L / 2 - 1.0, W / 2 + 0.4, z_top + 1.5), (L / 2 - 1.2, W / 2 + 0.6, -1.5), (L / 2 - 1.5, W / 2 + 0.6, -0.4)]
    p.add(IK.tube("Power_Cord", cord, 0.13, _m("Cord_White", (0.92, 0.92, 0.9), 0.5), segs=12))
    p.port("Plug", cord[-1], "nema_5_15p", "ceiling receptacle")
    return {"len_in": L, "lamp": s["lamp"], "chain_in": ch, "mount": "jack chain from ceiling hooks"}


def build_vanity_bar(aid, p):
    """3-light vanity bar over the mirror (damp location): backplate on a crossbar, three arms with sockets and
    frosted globe shades facing up-out. Wall plane y = 0, face -Y."""
    s = ITEMS[aid]
    L, Hp, n, D = s["len_in"], s["plate_h_in"], s["lights"], s["shade_dia_in"]
    fin = _c(s["finish"], 0.15, 0.95)
    p.add(IK.rb("Backplate", (L, 0.9, Hp), (0, -0.45, 0), fin, bevel=0.35))
    p.add(IK.bx("Crossbar", (5.0, 0.3, 1.0), (0, -0.05, 0), _m("Bracket_Steel", (0.6, 0.6, 0.62), 0.4, 0.8), ease=0.08))
    glass = _m("Globe_Frost", COL["glass_frost"], 0.3, alpha=0.85, emission=(1, 0.95, 0.85, 1), emission_strength=0.7)
    for i in range(n):
        x = (i - (n - 1) / 2) * (L - D - 1.5) / max(n - 1, 1)
        p.add(IK.tube(f"Arm_{i}", [(x, -0.9, 0), (x, -2.4, 0.2), (x, -3.2, 1.2)], 0.3, fin, segs=16))
        p.add(IK.lz(f"Lamp_Cup_{i}", [(0, 0), (0.9, 0), (1.0, 0.8), (0.7, 1.2), (0, 1.2)], fin, (x, -3.2, 1.2), segs=32))
        p.add(IK.lz(f"Bulb_{i}", [(0, 0), (0.45, 0), (0.5, 0.5), (1.0, 1.4), (1.05, 2.2), (0.8, 2.8), (0, 3.0)], _glow("A15_Lamp"), (x, -3.2, 2.0), segs=32))
        r = D / 2
        p.add(IK.lz(f"Globe_Shade_{i}", [(0.9, 0), (r * 0.8, 0.6), (r, 2.0), (r * 0.95, 3.4), (r * 0.7, 4.4), (r * 0.62, 4.6)], glass, (x, -3.2, 1.6), segs=48))
    p.port("Box", (0, 0, 0), "wall_box_round_4in", f"{n} x {s['socket']}")
    return {"len_in": L, "lights": n, "aff_in": s["aff_in"], "rule": "centred over the vanity, 75-80 in AFF, damp-location listed"}


def build_wall_lantern(aid, p):
    """Exterior wall lantern (wet location): backplate on the box, curved arm, square cage with four seeded-glass
    panes, pyramid roof with a finial, candle socket and bulb. Wall plane y = 0, face -Y; origin on the box."""
    s = ITEMS[aid]
    H, W, P_ = s["h_in"], s["w_in"], s["proj_in"]
    blk = _c(s["finish"], 0.6, 0.3)
    glass = _m("Seeded_Glass", COL[s["glass"]], 0.08, alpha=0.4)
    p.add(IK.rb("Backplate", (4.5, 0.7, 11.0), (0, -0.35, 0), blk, bevel=0.3))
    yc = -P_ + W / 2
    p.add(IK.tube("Arm", [(0, -0.7, 1.5), (0, -2.0, 2.5), (0, yc + W / 2 - 0.3, 3.0)], 0.35, blk, segs=16))
    zb, zt = -H * 0.5, H * 0.32
    h = W / 2
    p.add(IK.rb("Cage_Bottom_Pan", (W, W, 0.8), (0, yc, zb + 0.4), blk, bevel=0.2))
    p.add(IK.rb("Cage_Top_Band", (W, W, 0.6), (0, yc, zt), blk, bevel=0.15))
    for i, (x, y) in enumerate(((-h, -h), (h, -h), (h, h), (-h, h))):
        p.add(IK.rb(f"Cage_Post_{i}", (0.5, 0.5, zt - zb), (x * 0.96, yc + y * 0.96, (zt + zb) / 2), blk, bevel=0.12))
    for i, (x, y, sx, sy) in enumerate(((0, -h, W - 0.6, 0.1), (0, h, W - 0.6, 0.1), (-h, 0, 0.1, W - 0.6), (h, 0, 0.1, W - 0.6))):
        p.add(IK.rb(f"Glass_Pane_{i}", (max(sx, 0.16), max(sy, 0.16), zt - zb - 1.0), (x * 0.94, yc + y * 0.94, (zt + zb) / 2), glass, bevel=0.06))
    p.add(IK.lz("Roof_Cap", [(0, 0), (W * 0.66, 0), (W * 0.64, 0.4), (W * 0.4, 1.8), (0.6, 3.2), (0, 3.4)], blk, (0, yc, zt + 0.3), segs=48))
    p.add(IK.lz("Finial", [(0, 0), (0.4, 0), (0.5, 0.5), (0.2, 1.2), (0, 1.4)], blk, (0, yc, zt + 3.6), segs=32))
    p.add(IK.lz("Candle_Socket", [(0, 0), (0.55, 0), (0.55, 3.0), (0, 3.0)], _m("Sleeve_Ivory", (0.93, 0.9, 0.82), 0.5), (0, yc, zb + 0.8), segs=32))
    p.add(IK.lz("Bulb_B10", [(0, 0), (0.35, 0), (0.62, 0.9), (0.55, 1.8), (0.2, 2.6), (0, 2.8)], _glow("B10_Lamp", strength=2.5), (0, yc, zb + 3.8), segs=32))
    p.port("Box", (0, 0, 0), "wall_box_round_4in", s["socket"])
    return {"h_in": H, "proj_in": P_, "aff_in": s["aff_in"], "rule": "wet-location listed; one each side of the entry, ~66 in AFF"}


BUILDERS = {"ceiling_fan": build_fan, "chandelier": build_chandelier, "table_lamp": build_table_lamp, "recessed": build_recessed,
            "flush_mount": build_flush_mount, "keyless": build_keyless, "shop": build_shop, "vanity_bar": build_vanity_bar,
            "wall_lantern": build_wall_lantern}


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
    drop = -lo[2]                                              # ceiling plane (build z = 0) to the lowest point
    if s["family"] in WALL:
        root.location.z = 0.0                                  # wall items keep the box centre at z = 0
    else:
        root.location.z = -lo[2]
        hi[2] -= lo[2]
        lo[2] = 0.0
    finish(root, aid, tuple(hi[i] - lo[i] for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    sheet = {"factory": FACTORY, "family": s["family"], "ports": p.ports,
             "origin": "ceiling fixture lifted to z = 0 (hang it ceiling_drop_in below the ceiling)" if s["family"] in CEILING
             else "wall plane y = 0, box centre z = 0, face -Y" if s["family"] in WALL else "rests on z = 0",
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
