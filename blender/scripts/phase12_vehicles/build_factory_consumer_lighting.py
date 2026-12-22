"""
Hearth & Beam - retail line: consumer lighting factory (golden rule G1, retail rules RT1-RT6).

One geometry product per ANSI C78 shape + IEC 60061 base (ret_bulb_<shape>_<base>); every make/model/style SKU in
retail_standards.json maps onto it as a material variant (RT2). All sizes come from the SSOT:
  max diameter = ANSI number / 8 in, MOL from the shape table, base thread diameter / length / pitch from the base table.
Built standing base-down, origin at the base contact (Socket_Base = where a lamp holder seats). The T8 tube lies along X.
"""

import math
import os
import sys
import bpy  # noqa: F401  (Blender runtime)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_cylinder, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
from lathe import lathe, threads, sweep  # noqa: E402
import retail_catalog  # noqa: E402

FACTORY = "consumer_lighting"
IN = 1 / 12.0
MM = 1 / 25.4
PRODUCTS = retail_catalog.geometry_products(FACTORY)


def mats():
    return {"glass": make_mat("Glass_Frosted", (0.96, 0.96, 0.93, 1.0), roughness=0.35),
            "metal": make_mat("Metal_Aluminum_Base", (0.78, 0.78, 0.76, 1.0), roughness=0.3, metallic=1.0),
            "ins": make_mat("Glass_Insulator_Black", (0.03, 0.03, 0.03, 1.0), roughness=0.2),
            "body": make_mat("Plastic_Housing_White", (0.92, 0.92, 0.90, 1.0), roughness=0.5)}


def _ease(t):
    return 0.5 - 0.5 * math.cos(math.pi * t)


def _taper(r0, z0, r1, z1, n=8):
    return [(r0 + (r1 - r0) * _ease(i / n), z0 + (z1 - z0) * i / n) for i in range(1, n + 1)]


def _arc(R, zc, theta0_deg, n=18, kz=1.0):
    """Polar arc from theta0 (deg from +Z) up to the pole: (R sin t, zc + kz R cos t)."""
    out = []
    for i in range(1, n + 1):
        t = math.radians(theta0_deg) * (1 - i / n)
        out.append((R * math.sin(t), zc + kz * R * math.cos(t)))
    out[-1] = (0.0, out[-1][1])
    return out


def _scale(pts):
    return [(r * IN, z * IN) for r, z in pts]


def screw_base(m, b):
    """IEC screw base (E26/E12): contact button, black insulator, threaded shell. Returns (objs, top_z_in, thread_r_in)."""
    tr, bl = b["thread_d_mm"] / 2 * MM, b["length_mm"] * MM
    turns = max(3, round(bl * 0.7 / (b["pitch_mm"] * MM)))
    objs = [lathe("Hardware_Base_Contact", _scale([(0, 0), (0.28 * tr, 0), (0.30 * tr, 0.05), (0, 0.05)]), m["metal"]),
            lathe("Body_Base_Insulator", _scale([(0, 0.04), (0.60 * tr, 0.04), (0.66 * tr, 0.19 * bl), (0, 0.19 * bl)]), m["ins"]),
            lathe("Hardware_Base_Shell", _scale([(0.80 * tr, 0.17 * bl)] + threads(tr, 0.9 * tr, 0.21 * bl, 0.9 * bl, turns)
                                               + [(0.98 * tr, 0.96 * bl), (1.0 * tr, bl)]), m["metal"])]
    return objs, bl, tr


def pin_base(m, b, spacing_axis="x"):
    """GU10 twist-lock bi-pin: shank + head per pin, spacing from the SSOT."""
    s, hd, ln = b["pin_spacing_mm"] * MM / 2, b["pin_d_mm"] * MM, b["pin_len_mm"] * MM
    objs = []
    for tag, sx in (("L", -1), ("R", 1)):
        objs.append(add_cylinder(f"Hardware_Pin_{tag}", hd * 0.32 * IN, ln * 0.7 * IN, (sx * s * IN, 0, ln * 0.65 * IN), mat=m["metal"]))
        objs.append(add_cylinder(f"Hardware_PinHead_{tag}", hd * 0.5 * IN, ln * 0.3 * IN, (sx * s * IN, 0, ln * 0.15 * IN), mat=m["metal"]))
    return objs, ln


def glass_profile(p, R, z0, neck_r, mol):
    prof = p["profile"]
    if prof == "arbitrary":
        zc, th = mol - R, 115
        start = (R * math.sin(math.radians(th)), zc + R * math.cos(math.radians(th)))
        return [(neck_r, z0)] + _taper(neck_r, z0, *start) + _arc(R, zc, th)
    if prof == "globe":
        zc, th = mol - R, 150
        start = (R * math.sin(math.radians(th)), zc + R * math.cos(math.radians(th)))
        return [(neck_r, z0)] + _taper(neck_r, z0, *start, n=4) + _arc(R, zc, th, n=24)
    if prof == "shaped_tubular":
        kz, th = 1.3, 105
        zc = mol - kz * R
        start = (R * math.sin(math.radians(th)), zc + kz * R * math.cos(math.radians(th)))
        return [(neck_r, z0)] + _taper(neck_r, z0, *start, n=10) + _arc(R, zc, th, kz=kz)
    if prof == "blunt_candle":
        kz = 0.9
        zt, zb = mol - kz * R, z0 + 0.3 * (mol - z0)
        return [(neck_r, z0)] + _taper(neck_r, z0, R, zb, n=6) + [(R, zt)] + _arc(R, zt, 90, n=12, kz=kz)
    if prof == "bulged_reflector":
        return ([(neck_r, z0)] + _taper(neck_r, z0, R, mol - 0.45 * R, n=10)
                + [(0.985 * R, mol - 0.22 * R), (0.90 * R, mol - 0.09 * R), (0.62 * R, mol - 0.035 * R), (0.30 * R, mol - 0.009 * R), (0.0, mol)])
    raise ValueError(f"no glass profile for {prof}")


def reflector(m, R, z0, neck_r, mol):
    """PAR / MR housing (white body, parabolic flank) + slightly domed lens."""
    flank = [(neck_r + (0.97 * R - neck_r) * math.sqrt(i / 10), z0 + (mol - 0.30 - z0) * i / 10) for i in range(11)]
    house = lathe("Body_Reflector_Housing", _scale(flank + [(R, mol - 0.24), (R, mol - 0.07), (0.96 * R, mol - 0.04)]), m["body"])
    lens = lathe("Glass_Lens", _scale([(0.965 * R, mol - 0.06), (0.75 * R, mol - 0.015), (0.40 * R, mol - 0.003), (0.0, mol)]), m["glass"])
    return [house, lens]


def emitter_filament(m, board_r, z0, z1):
    """LED-filament engine: driver board on the collar, glass stem, 4 filament strips in a cage (inches)."""
    out = [lathe("Emitter_LED_Board", _scale([(0, z0 - 0.02), (board_r, z0 - 0.02), (board_r, z0 + 0.02), (0, z0 + 0.02)]), m["metal"]),
           lathe("Emitter_Stem", _scale([(0, z0), (0.12, z0), (0.07, z1 - 0.1), (0.1, z1), (0, z1 + 0.04)]), m["glass"])]
    rr = min(0.45, board_r * 0.8)
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4
        pts = [(0.08 * math.cos(a), 0.08 * math.sin(a), z1), (rr * math.cos(a), rr * math.sin(a), (z0 + z1) / 2 + 0.05),
               (rr * 0.8 * math.cos(a), rr * 0.8 * math.sin(a), z0 + 0.15)]
        out.append(sweep(f"Emitter_Filament_{i}", [tuple(v * IN for v in q) for q in pts], 0.025 * IN, m["metal"], segs=12))
    return out


def emitter_array(m, R, z):
    """LED array (COB disc + 6 diodes) seated at the reflector's focal plane."""
    out = [lathe("Emitter_LED_Array", _scale([(0, z - 0.03), (0.32 * R, z - 0.03), (0.32 * R, z + 0.03), (0, z + 0.03)]), m["metal"])]
    for i in range(6):
        a = i * math.pi / 3
        out.append(add_cylinder(f"Emitter_LED_{i}", 0.06 * R * IN, 0.04 * IN,
                                (0.2 * R * math.cos(a) * IN, 0.2 * R * math.sin(a) * IN, (z + 0.05) * IN), mat=m["ins"]))
    return out


def build_bulb(aid):
    p = PRODUCTS[aid]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    R, b = p["d_in"] / 2, p["base_spec"]
    objs, sockets = [], []
    if p["profile"] == "tube":
        L = p["length_in"]
        cap = 0.55
        tube = lathe("Glass_Tube", _scale([(0, -L / 2 + cap), (R, -L / 2 + cap), (R, L / 2 - cap), (0, L / 2 - cap)]), m["glass"])
        objs.append(tube)
        s, ln, pd = b["pin_spacing_mm"] * MM / 2, b["pin_len_mm"] * MM, b["pin_d_mm"] * MM
        for tag, sz in (("L", -1), ("R", 1)):
            z_in, z_out = sz * (L / 2 - cap - 0.05), sz * (L / 2 - ln)
            lo, hi = sorted((z_in, z_out))
            objs.append(lathe(f"Hardware_EndCap_{tag}", _scale([(0, lo), (0.98 * R, lo), (1.02 * R, (lo + hi) / 2), (0.98 * R, hi), (0, hi)]), m["metal"]))
            for py in (-s, s):
                objs.append(add_cylinder(f"Hardware_Pin_{tag}{'a' if py < 0 else 'b'}", pd / 2 * IN, (ln + 0.05) * IN,
                                         (py * IN, 0, sz * (L / 2 - ln / 2 + 0.025) * IN), mat=m["metal"]))
            sockets.append(add_empty(f"Socket_Pins_{tag}", (0, 0, sz * L / 2 * IN)))
        # emitter: LED strip on an aluminium carrier down the tube (LED T8 retrofit)
        objs.append(lathe("Emitter_LED_Strip", _scale([(0, -L / 2 + cap + 0.1), (0.18 * R, -L / 2 + cap + 0.1),
                                                        (0.18 * R, L / 2 - cap - 0.1), (0, L / 2 - cap - 0.1)]), m["metal"]))
        for o in objs + sockets:                    # rotate +90 deg about Y (x' = z, z' = -x), resting on z = 0
            o.location = (o.location[2], o.location[1], -o.location[0] + R * IN)
            o.rotation_euler = (0.0, math.pi / 2, 0.0)
        for o in sockets:
            o.rotation_euler = (0.0, 0.0, 0.0)
        size, center = (L * IN, 2 * R * IN, 2 * R * IN), (0.0, 0.0, R * IN)
    else:
        mol = p["mol_in"]
        if b["kind"] == "screw":
            base_objs, top, tr = screw_base(m, b)
            objs += base_objs
            if p["profile"] == "parabolic_reflector":
                objs += reflector(m, R, top - 0.02, tr * 1.05, mol)
                objs += emitter_array(m, R, top + 0.2 * (mol - top))
            else:
                cl = 0.25 * p["d_in"] if p["d_in"] > 2 else 0.2 * p["d_in"]       # LED driver collar
                neck = min(tr * 1.25, R * 0.8)
                objs.append(lathe("Body_Collar", _scale([(tr * 0.98, top - 0.03)] + _taper(tr * 1.02, top - 0.03, neck, top + cl, n=6)), m["body"]))
                objs.append(lathe("Glass_Bulb", _scale(glass_profile(p, R, top + cl - 0.02, neck * 0.97, mol)), m["glass"]))
                objs += emitter_filament(m, neck * 0.9, top + cl, top + cl + 0.55 * (mol - top - cl))
        else:                                                          # GU10 pins under an MR reflector
            base_objs, top = pin_base(m, b)
            objs += base_objs
            objs.append(lathe("Body_Base_Puck", _scale([(0, top - 0.04), (0.33 * R, top - 0.04), (0.35 * R, top + 0.12), (0, top + 0.12)]), m["body"]))
            objs += reflector(m, R, top + 0.10, 0.34 * R, mol)
            objs += emitter_array(m, R * 0.8, top + 0.16)
        sockets.append(add_empty("Socket_Base", (0.0, 0.0, 0.0)))
        size, center = (2 * R * IN, 2 * R * IN, mol * IN), (0.0, 0.0, mol / 2 * IN)
    for o in objs + sockets:
        parent_to(o, root)
    finish(root, aid, size, center)
    write_product_sheet(aid, {
        "factory": FACTORY, "kind": "bulb", "shape": p["shape"], "base": p["base"],
        "dims_in": {"d": p["d_in"], **({"mol": p["mol_in"]} if "mol_in" in p else {"length": p["length_in"]})},
        "interfaces": {"lamp_base": p["base"], "base_spec": b},
        "variants": {"skus": p["skus"], "makes": retail_catalog.palettes(aid)},
        "standards": ["ANSI C78.20", "IEC 60061"]})


def _builder(aid):
    fn = lambda: build_bulb(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} lamp products.")


if __name__ == "__main__":
    main()
