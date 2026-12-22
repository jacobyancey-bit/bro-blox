"""
Hearth & Beam - shrub factory (commercial.landscaping line; golden rule G1, night backlog "landscaping").

Shrubs, groundcovers, ferns, grasses and perennials from assets/standards/landscape_standards.json via
_shared/landscape.shrub(): nursery stock is sold by ANSI Z60.1 container class (#1, #3, #5, #7, #15), and the plant's
height sits in the class's height range; spread follows the form (round, upright, spreading, fern, grass, perennial).
A clipped hedge section and lawn/meadow grass tufts are sized directly. Foliage = flora.blob clusters or flora.blades.
Game frame: feet, +Z up; origin on the ground at the plant centre (potted stock stands in its container).
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
from lathe import sweep  # noqa: E402
import flora  # noqa: E402
import landscape  # noqa: E402
import foliage  # noqa: E402

FACTORY = "shrubs"
PRODUCTS = {
    "land_shrub_round_3": "round_3", "land_shrub_round_15": "round_15", "land_shrub_upright_5": "upright_5",
    "land_shrub_spreading_3": "spreading_3", "land_shrub_flowering_7": "flowering_7", "land_shrub_fern_1": "fern_1",
    "land_shrub_grass_ornamental_3": "grass_ornamental_3", "land_shrub_perennial_1": "perennial_1",
    "land_shrub_hedge_4ft": "hedge_4ft", "land_shrub_tuft_lawn": "tuft_lawn", "land_shrub_tuft_tall": "tuft_tall",
}
IN = 1 / 12.0


def hedge_block(name, size, mat, seed, res=10):
    """Clipped hedge: a subdivided box pushed toward a superellipsoid (rounded clipped edges) with leafy noise."""
    w, d, h = size
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=res, use_grid_fill=True)
    for v in bm.verts:
        p = v.co
        m = max(abs(p.x), abs(p.y), abs(p.z))
        q = p / m                                                   # cube surface
        s = q.normalized()                                          # sphere direction
        r = q.lerp(s * 1.25, 0.18)                                  # soften corners
        n = flora.fbm(r.x * 2.5, r.y * 2.5, r.z * 2.5, seed, 3) * 0.05
        r = r * (1 + n)
        v.co = Vector((r.x * w / 2, r.y * d / 2, r.z * h / 2 + h / 2))
    return flora._finish(name, bm, mat)


def build_shrub(aid):
    sid = PRODUCTS[aid]
    s = landscape.shrub(sid)
    S = landscape.spec()
    seed = sum(ord(c) for c in aid)
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    leaf = make_mat(f"Foliage_{sid}", (*s["leaf"], 1), roughness=0.75)
    pot_m = make_mat("Nursery_Pot_Black", (0.05, 0.05, 0.05, 1), roughness=0.6)
    stem = make_mat("Stem_Brown", (0.3, 0.22, 0.14, 1), roughness=0.85)
    objs = []
    h, spread = s["height_in"] * IN, s["spread_in"] * IN
    z0 = 0.0
    if "container" in s:
        c = S["containers"][s["container"]]
        objs.append(flora.pot("Nursery_Pot", c, pot_m))
        z0 = c["h_in"] * IN * 0.88
    plant_h = h                                                 # Z60.1 plant height is measured from the soil line
    form = s["form"]
    R = flora.rng(seed)
    if form in ("round", "upright", "spreading"):
        axes = {"round": (spread, spread, plant_h), "upright": (spread, spread, plant_h), "spreading": (spread, spread * 0.85, plant_h)}[form]
        n = {"round": 5, "upright": 4, "spreading": 6}[form]
        inner = make_mat(f"Foliage_{sid}_Inner", (*[c * 0.55 for c in s["leaf"]], 1), roughness=0.85)
        masses = []
        for i in range(n):                                          # overlapping inner masses (shade inside the canopy)
            a = 2 * math.pi * i / n + R()
            off = (axes[0] * 0.18 * math.cos(a), axes[1] * 0.18 * math.sin(a))
            zc = z0 + plant_h * (0.5 if form != "upright" else 0.35 + 0.3 * (i / n))
            sc = 0.75 if form != "spreading" else 0.6
            masses.append(flora.blob(f"Foliage_Mass_{i}", (off[0], off[1], zc), (axes[0] * sc * 0.85, axes[1] * sc * 0.85, axes[2] * (0.68 if form != "spreading" else 0.8)),
                                     inner, seed=seed + i, subdiv=3, rough=0.08, freq=1.6, flat_bottom=-(zc - z0) + 0.05))
        if form == "upright":
            masses.append(flora.blob("Foliage_Leader", (0, 0, z0 + plant_h * 0.72), (spread * 0.5, spread * 0.5, plant_h * 0.45), inner,
                                     seed=seed + 50, subdiv=3, rough=0.08, freq=1.6))
        objs += masses
        # the user's leaf method: one high-detail leaf, shrunk and multiplied on a shared sprig, scattered over the masses
        kind = {"round": "birch", "upright": "birch", "spreading": "oak"}[form]
        lsc = max(1.4, min(3.0, spread / 1.4))
        sprig = foliage.sprig_mesh(kind, leaves=6, twig_len_ft=0.22 * lsc, scale=lsc, seed=seed, name=f"Sprig_{sid}")
        fr = []
        ex, ey = axes[0] * 0.5, axes[1] * 0.5                     # canopy envelope: sprigs evenly on it (Fibonacci sphere)
        ez = plant_h * 0.5
        zc = z0 + plant_h * 0.5
        N = 150
        for k in range(N):
            zz = 1 - 2 * (k + 0.5) / N
            rr = math.sqrt(max(0.0, 1 - zz * zz))
            a = k * 2.39996 + R() * 0.3
            d = Vector((rr * math.cos(a), rr * math.sin(a), zz))
            jit = 0.82 + 0.12 * R()
            pw = Vector((d.x * ex * jit, d.y * ey * jit, zc + d.z * ez * jit))
            if pw.z < z0 + 0.1:
                continue
            fr.append((tuple(pw), (d.x, d.y, d.z + 0.25)))
        objs += foliage.scatter_sprigs("Foliage_Sprig", sprig, fr, leaf, seed)
        if s.get("flower"):
            fl = make_mat(f"Flower_{sid}", (*s["flower"], 1), roughness=0.5)
            for i in range(40):                                     # blooms just outside the leaf-sprig envelope
                a, e = 2 * math.pi * R(), math.asin(-0.3 + 1.25 * R())
                k = 1.04 + 0.05 * R()
                p = (ex * k * math.cos(a) * math.cos(e), ey * k * math.sin(a) * math.cos(e), zc + ez * k * math.sin(e))
                objs.append(flora.blob(f"Flower_{i:02d}", p, (0.22, 0.22, 0.14), fl, seed=seed + 100 + i, subdiv=2, rough=0.08, freq=3.0))
    elif form == "fern":
        objs.append(flora.blades("Foliage_Fronds", (0, 0, z0), 18, plant_h, spread / 2, leaf, seed, width=0.05, curl=0.6, segs=6, fern=True))
        # new growth: short, tightly curled fiddleheads rising from the crown
        objs.append(flora.blades("Frond_Fiddleheads", (0, 0, z0), 6, plant_h * 0.35, spread / 8, leaf, seed + 7, width=0.03, curl=1.0, segs=6, fern=True))
    elif form == "grass":
        objs.append(flora.blades("Foliage_Blades", (0, 0, z0), 70, plant_h, spread / 2, leaf, seed, width=0.025, curl=0.45, segs=5))
    elif form == "perennial":
        objs.append(flora.blades("Foliage_Leaves", (0, 0, z0), 22, plant_h * 0.55, spread / 2, leaf, seed, width=0.06, curl=0.5, segs=4))
        fl = make_mat(f"Flower_{sid}", (*s["flower"], 1), roughness=0.5)
        ctr = make_mat("Flower_Centre", (0.35, 0.2, 0.06, 1), roughness=0.6)
        for i in range(7):
            a, r = 2 * math.pi * i / 7 + R(), spread * 0.25 * R()
            top = (r * math.cos(a), r * math.sin(a), z0 + plant_h * (0.85 + 0.15 * R()))
            objs.append(sweep(f"Flower_Stem_{i}", [(0, 0, z0), (top[0] * 0.5, top[1] * 0.5, z0 + plant_h * 0.5), top], 0.012, stem, segs=8))
            objs.append(flora.blob(f"Flower_Head_{i}", top, (0.22, 0.22, 0.05), fl, seed=seed + i, subdiv=2, rough=0.1, freq=4.0))
            objs.append(flora.blob(f"Flower_Eye_{i}", (top[0], top[1], top[2] + 0.025), (0.07, 0.07, 0.05), ctr, seed=seed + 20 + i, subdiv=2, rough=0.05))
    elif form == "hedge":
        objs.append(hedge_block("Foliage_Hedge", (s["length_ft"], s["depth_ft"], s["height_ft"]), leaf, seed))
    elif form == "tuft":
        objs.append(flora.blades("Foliage_Tuft", (0, 0, 0), 40 if s["height_in"] < 8 else 55, h, spread / 2, leaf, seed,
                                 width=0.012 if s["height_in"] < 8 else 0.02, curl=0.3, segs=4))
    objs.append(add_empty("Socket_Base", (0, 0, 0)))
    for ob in objs:
        parent_to(ob, root)
    if form == "hedge":
        size, center = (s["length_ft"], s["depth_ft"], s["height_ft"]), (0, 0, s["height_ft"] / 2)
    else:
        size, center = (max(spread, 0.2), max(spread, 0.2), max(z0 + h, 0.2)), (0, 0, max(z0 + h, 0.2) / 2)
    finish(root, aid, size, center)
    mass = 0.0
    if "container" in s:
        c = S["containers"][s["container"]]
        mass = math.pi * (c["top_dia_in"] / 24 * 0.9) ** 2 * c["h_in"] / 12 * 0.88 * 45      # moist potting mix ~45 lb/ft^3
    mass += 0.8 * h * spread * spread                                                       # foliage + stems, rough
    write_product_sheet(aid, {
        "factory": FACTORY, "shrub": sid, "name": s["name"], "mass_lb": round(mass, 1),
        "size": {"height_in": round(s["height_in"], 2), "spread_in": round(s["spread_in"], 2)},
        "nursery": {"container": s.get("container"), "height_band_in": s.get("band_in")},
        "standards": ["ANSI Z60.1 container classes + plant height ranges"]})


def _builder(aid):
    fn = lambda: build_shrub(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} shrubs.")


if __name__ == "__main__":
    main()
