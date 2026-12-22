"""
Hearth & Beam - tableware factory (onboarded commercial.tableware line; golden rule G1, retail rules RT1-RT6, X2).

Replaces the six legacy one-script-per-product builders (hearth_mug.py ... hearth_spoon.py) with one catalog-driven
factory. Ids and game URLs stay hearth_<piece> -> /models/hearth/; units are the game's interactive-asset feet.
Every size comes from retail_standards.json "tableware" (typical US dinnerware / flatware); every make + glaze SKU is a
material variant of the shared piece (RT2). Interface fit: the saucer well is derived from the mug foot, so any mug
seats on any saucer (Socket_CupSeat). Mass = lathe volume (Pappus) x material density.
Built in inches -> feet, origin at the centre of the foot (spoon: lying on the table).
"""

import math
import os
import sys
import bpy  # noqa: F401  (Blender runtime)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
from lathe import lathe, sweep, profile_volume, path_length  # noqa: E402
import retail_catalog  # noqa: E402

FACTORY = "tableware"
IN = 1 / 12.0
CC_PER_IN3 = 16.387
PRODUCTS = retail_catalog.geometry_products(FACTORY)


def _s(pts):
    return [(r * IN, z * IN) for r, z in pts]


def _v(x, y, z):
    return (x * IN, y * IN, z * IN)


def _quarter(r0, z0, r1, z1, n=10, reverse=False):
    """Bowl-like curve: leaves (r0, z0) horizontally, arrives at (r1, z1) vertically."""
    pts = [(r0 + (r1 - r0) * math.sin(s * math.pi / 2), z0 + (z1 - z0) * (1 - math.cos(s * math.pi / 2)))
           for s in (i / n for i in range(n + 1))]
    return pts[::-1] if reverse else pts


def _handle(name, mat, x_attach_top, z_top, x_attach_bot, z_bot, reach, radius):
    """D-shaped strap handle in the XZ plane, both ends sunk into the wall."""
    zc, rz = (z_top + z_bot) / 2, (z_top - z_bot) / 2
    path = []
    for i in range(25):
        t = math.pi * i / 24
        xa = x_attach_top + (x_attach_bot - x_attach_top) * i / 24
        path.append((xa + math.sin(t) * reach, 0.0, zc + math.cos(t) * rz))
    obj = sweep(name, [_v(*q) for q in path], radius * IN, mat, segs=20, flat=1.3, up=(0, 1, 0))
    return obj, path_length(path) * math.pi * radius ** 2 * 1.3


def mug(p):
    R, H, w = p["od_in"] / 2, p["h_in"], p["wall_in"]
    fr = R * p["foot_frac"]
    prof = [(0, 0.10), (fr - 0.06, 0.10), (fr, 0.0), (R - 0.12, 0.0), (R - 0.02, 0.10), (R, 0.25), (R, H - 0.10),
            (R - 0.03, H - 0.015), (R - w / 2, H), (R - w + 0.03, H - 0.015), (R - w, H - 0.10), (R - w, w + 0.35),
            (R - w - 0.25, w + 0.12), (0, w + 0.10)]
    return prof, [("Body_Handle", (R - 0.06, 0.78 * H, R - 0.06, 0.28 * H, 1.0, 0.20))], \
        [("Socket_Base", (0, 0, 0)), ("Socket_Rim", (0, 0, H))], {"foot_d_in": round(2 * fr, 4), "capacity_fl_oz": p["capacity_fl_oz"]}


def saucer(p):
    R, h, wr = p["d_in"] / 2, p["h_in"], p["well_d_in"] / 2
    fr = wr * 1.1
    prof = [(0, 0.06), (fr - 0.05, 0.06), (fr, 0.0), (fr + 0.2, 0.0), (R - 0.3, h - 0.30), (R, h - 0.10), (R - 0.04, h - 0.02),
            (R - 0.12, h), (R - 0.6, h - 0.12), (wr + 0.12, 0.30), (wr + 0.02, 0.25), (wr, 0.22), (0, 0.22)]
    return prof, [], [("Socket_CupSeat", (0, 0, 0.22))], {"well_d_in": p["well_d_in"], "fits": p["well_fits"]}


def plate(p):
    R, h, rim = p["d_in"] / 2, p["h_in"], p["rim_w_in"]
    fr = R * p["foot_frac"]
    prof = [(0, 0.05), (fr - 0.05, 0.05), (fr, 0.0), (fr + 0.2, 0.0), (R - 0.5, h - 0.45), (R, h - 0.10), (R - 0.04, h - 0.02),
            (R - 0.12, h), (R - rim, h - 0.28), (R - rim - 0.5, 0.30), (0, 0.27)]
    return prof, [], [("Socket_Top", (0, 0, 0.27))], {"rim_w_in": rim}


def bowl(p):
    R, H, w = p["d_in"] / 2, p["h_in"], p["wall_in"]
    fr = R * p["foot_frac"]
    floor = 0.08 + w + 0.05
    prof = [(0, 0.08), (fr - 0.05, 0.08), (fr, 0.0), (fr + 0.12, 0.0)]
    prof += _quarter(fr + 0.12, 0.05, R, H - 0.08)[1:]
    prof += [(R - 0.03, H - 0.01), (R - w / 2, H), (R - w + 0.03, H - 0.02)]
    prof += _quarter(0.35, floor, R - w, H - 0.10, reverse=True)
    prof += [(0, floor)]
    return prof, [], [("Socket_Base", (0, 0, 0))], {"capacity_fl_oz": p["capacity_fl_oz"]}


def pitcher(p):
    R, H, w = p["od_in"] / 2, p["h_in"], p["wall_in"]
    fr = R * p["foot_frac"]
    shape = [(R, 0.6), (R * 1.02, 0.28 * H), (R * 0.98, 0.55 * H), (R * 0.86, 0.80 * H), (R * 0.90, 0.93 * H), (R * 0.96, H - 0.05)]
    prof = [(0, 0.10), (fr - 0.06, 0.10), (fr, 0.0), (R * 0.9, 0.05)] + shape
    prof += [(R * 0.96 - 0.04, H), (R * 0.96 - w + 0.03, H - 0.02)]
    prof += [(r - w, z) for r, z in reversed(shape[:-1])] + [(R - w - 0.3, 0.42), (0, 0.38)]
    return prof, [("Body_Handle", (R * 0.86 - 0.08, 0.80 * H - 0.2, R * 1.0 - 0.08, 0.30 * H, 1.6, 0.30))], \
        [("Socket_Spout", (-(R * 0.96 + 0.6), 0, H + 0.4))], {"capacity_fl_oz": p["capacity_fl_oz"]}


def build_piece(aid):
    p = PRODUCTS[aid]
    rep = p["rep"]
    matspec = p["materials"][rep["material"]]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    glaze = make_mat(f"Glaze_{rep['glaze']}" if p["kind"] != "spoon" else "Metal_Stainless_18_8", tuple(rep["rgba"]),
                     roughness=matspec["roughness"], metallic=matspec.get("metallic", 0.0))
    objs, sockets, vol = [], [], 0.0
    if p["kind"] == "spoon":
        L, bl, bw, hw, t = p["length_in"], p["bowl_l_in"], p["bowl_w_in"], p["handle_w_in"], p["t_in"]
        r = bw / 2
        dish = [(0, 0.04), (0.35 * r, 0.05), (0.75 * r, 0.13), (r, 0.30), (0.97 * r, 0.34), (0.72 * r, 0.20), (0.35 * r, 0.12), (0, 0.10)]
        bowl_o = lathe("Body_Bowl", _s(dish), glaze, segs=48, location=_v(-(L / 2 - bl / 2), 0, 0))
        bowl_o.scale = (bl / bw, 1.0, 1.0)
        objs.append(bowl_o)
        x0, x1 = -(L / 2) + bl * 0.92, L / 2
        path, radii = [], []
        for i in range(21):
            s = i / 20
            path.append((x0 + (x1 - x0) * s, 0.0, 0.30 + 0.20 * (1 - (1 - s) ** 2)))
            radii.append((0.10 + (hw / 2 - 0.10) * min(1.0, (s / 0.8) ** 1.5)) * IN)
        objs.append(sweep("Body_Handle", [_v(*q) for q in path], hw / 2 * IN, glaze, segs=20, radii=radii, flat=t / hw * 1.4, up=(0, 0, 1)))
        vol = profile_volume(dish) * (bl / bw) + path_length(path) * math.pi * (hw / 3) ** 2 * (t / hw * 1.4)
        sockets = [("Socket_Grip", (L / 2 - 1.0, 0, 0.5))]
        size, center, extra = (L, bw, 0.55), (0, 0, 0.275), {"length_in": L}
    else:
        prof, handles, sockets, extra = {"mug": mug, "saucer": saucer, "plate": plate, "bowl": bowl, "pitcher": pitcher}[p["kind"]](p)
        objs.append(lathe("Body_Vessel", _s(prof), glaze, segs=64))
        vol = profile_volume(prof)
        for name, (xt, zt, xb, zb, reach, rad) in handles:
            h_obj, h_vol = _handle(name, glaze, xt, zt, xb, zb, reach, rad)
            objs.append(h_obj)
            vol += h_vol
        if p["kind"] == "pitcher":
            R, H = p["od_in"] / 2, p["h_in"]
            spout = lathe("Body_Spout", _s([(0.62, 0.0), (0.30, 1.25)]), glaze, segs=32, location=_v(-(R * 0.96 - 0.25), 0, H - 0.65))
            spout.rotation_euler = (0, math.radians(-55), 0)
            objs.append(spout)
        rmax = max(r for r, _ in prof)
        reach = max([rmax] + [xt + rch + rad for _, (xt, _zt, _xb, _zb, rch, rad) in handles])
        left = rmax + (0.9 if p["kind"] == "pitcher" else 0.0)
        top = max(z for _, z in prof) + (0.7 if p["kind"] == "pitcher" else 0.0)
        size, center = (reach + left, 2 * rmax, top), ((reach - left) / 2, 0, top / 2)
    for name, loc in sockets:
        objs.append(add_empty(name, _v(*loc)))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, tuple(v * IN for v in size), tuple(v * IN for v in center))
    write_product_sheet(aid, {
        "factory": FACTORY, "kind": p["kind"], "piece": p["piece"], "material": rep["material"],
        "mass_lb": round(vol * CC_PER_IN3 * matspec["density_g_cc"] / 453.592, 3),
        "dims_in": {"w": round(size[0], 3), "d": round(size[1], 3), "h": round(size[2], 3)},
        "interfaces": extra, "variants": {"skus": p["skus"], "makes": retail_catalog.palettes(aid)},
        "onboarded_from": f"blender/scripts/{aid}.py (legacy, retired)", "standards": ["typical US retail dinnerware / flatware"]})


def _builder(aid):
    fn = lambda: build_piece(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} tableware pieces.")


if __name__ == "__main__":
    main()
