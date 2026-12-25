"""
Hearth & Beam - ground cover factory (commercial.landscaping line; golden rule G1, night backlog "landscaping").

Tileable ground patches - grass, dirt, mud, mulch, gravel - and a sod roll, from assets/standards/landscape_standards.json
"ground": patch size, layer depth and bulk density (topsoil ~80, wet mud ~110, pea gravel ~105, bark mulch ~25 lb/ft^3;
sod ~1.5 in slab), so mass = area x depth x density (_shared/landscape.ground). Displaced soil slab (flora.ground_slab)
plus the surface material: grass blades, clods, a mud puddle, mulch chips, gravel stones. The sod roll is the 2 x 5 ft
slab rolled up (roll radius from slab area / thickness). Game frame: feet, +Z up; origin at the patch centre, top ~z=0.
"""

import math
import os
import sys

import bmesh

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
import flora  # noqa: E402
import landscape  # noqa: E402

FACTORY = "ground_cover"
PRODUCTS = {"land_ground_grass_4x4": "grass_4x4", "land_ground_dirt_4x4": "dirt_4x4", "land_ground_mud_4x4": "mud_4x4",
            "land_ground_mulch_4x4": "mulch_4x4", "land_ground_gravel_4x4": "gravel_4x4", "land_ground_sod_roll": "sod_roll"}


def sod_roll(name_soil, name_grass, w, l, t, soil, grass, turns_res=90):
    """2 x 5 ft sod slab rolled along its length: Archimedean spiral (pitch = slab thickness) extruded across the width."""
    r_out = math.sqrt(l * t / math.pi + (t * 1.2) ** 2)
    r_in = t * 1.2                                               # core of the roll
    turns = (r_out - r_in) / t
    bm_s, bm_g = bmesh.new(), bmesh.new()
    n = max(24, int(turns * turns_res))
    ring_s, ring_g = [], []
    for i in range(n + 1):
        th = 2 * math.pi * turns * i / n
        r = r_in + t * th / (2 * math.pi)
        y, z = r * math.cos(th), r * math.sin(th) + r_out
        yi, zi = (r - t * 0.8) * math.cos(th), (r - t * 0.8) * math.sin(th) + r_out
        ring_s.append((bm_s.verts.new((-w / 2, yi, zi)), bm_s.verts.new((w / 2, yi, zi)), bm_s.verts.new((w / 2, y * 0.995, z)), bm_s.verts.new((-w / 2, y * 0.995, z))))
        ring_g.append((bm_g.verts.new((-w / 2, y, z)), bm_g.verts.new((w / 2, y, z))))
        ro = r + t * 0.15                                       # grass layer: explicit outer skin (solidify left zero-area faces)
        ring_g[-1] += (bm_g.verts.new((w / 2, ro * math.cos(th), ro * math.sin(th) + r_out)), bm_g.verts.new((-w / 2, ro * math.cos(th), ro * math.sin(th) + r_out)))
    for a, b in zip(ring_s, ring_s[1:]):
        for k in range(4):
            bm_s.faces.new([a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]])
    for a, b in zip(ring_g, ring_g[1:]):
        for k in range(4):
            bm_g.faces.new([a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]])
    # the lowest point of the outer turn is below r_out by up to one slab thickness: set the roll down on the ground
    zmin = min(v.co.z for bm in (bm_s, bm_g) for v in bm.verts)
    for bm in (bm_s, bm_g):
        for v in bm.verts:
            v.co.z -= zmin
    return flora._finish(name_soil, bm_s, soil, sharp=60), flora._finish(name_grass, bm_g, grass, sharp=60), r_out


def build_ground(aid):
    gid = PRODUCTS[aid]
    g = landscape.ground(gid)
    seed = sum(ord(c) for c in aid)
    R = flora.rng(seed)
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    col = g["color"]
    soil = make_mat("Soil_Topsoil", (0.33, 0.23, 0.15, 1), roughness=0.95)
    surf = make_mat(f"Ground_{g['kind']}", (*col, 1), roughness={"mud": 0.35, "gravel": 0.8}.get(g["kind"], 0.92))
    w, l = g["size_ft"]
    d = g["depth_in"] / 12
    objs = []
    if g.get("rolled"):
        s_ob, g_ob, r_out = sod_roll("Body_Soil", "Sod_Grass", w, l, d, soil, surf)
        objs += [s_ob, g_ob]
        size, center = (w, 2 * r_out, 2 * r_out), (0, 0, r_out)
    else:
        kind = g["kind"]
        amp = {"grass": 0.03, "dirt": 0.07, "mud": 0.05, "mulch": 0.04, "gravel": 0.025}[kind]
        puddle = (0.4, -0.3, 1.1, -0.06) if kind == "mud" else None
        base_mat = surf if kind in ("dirt", "mud") else soil
        objs.append(flora.ground_slab("Ground_Slab", (w, l), d, base_mat, seed, amp=amp, freq=0.9, res=44, puddle=puddle))
        if kind == "grass":
            for k in range(140):                                  # lawn tufts across the patch
                x, y = (R() - 0.5) * (w - 0.15), (R() - 0.5) * (l - 0.15)
                z = amp * flora.fbm(x * 0.9, y * 0.9, 0.3, seed, 4) - 0.01
                objs.append(flora.blades(f"Grass_Tuft_{k:03d}", (x, y, z), 7, 0.22 + 0.12 * R(), 0.12, surf, seed + k, width=0.012, curl=0.3, segs=3))
        elif kind == "dirt":
            for k in range(24):                                   # clods and small stones
                x, y = (R() - 0.5) * (w - 0.3), (R() - 0.5) * (l - 0.3)
                z = amp * flora.fbm(x * 0.9, y * 0.9, 0.3, seed, 4)
                s = 0.06 + 0.12 * R()
                objs.append(flora.blob(f"Dirt_Clod_{k:02d}", (x, y, z), (s, s * 0.9, s * 0.6), surf, seed=seed + k, subdiv=2, rough=0.25, freq=2.5))
        elif kind == "mud":
            water = make_mat("Water_Muddy", (0.25, 0.2, 0.13, 1), roughness=0.05, metallic=0.0, alpha=0.85)
            pz = puddle[3] + 0.012
            objs.append(flora.blob("Mud_Puddle", (puddle[0], puddle[1], pz), (puddle[2] * 1.5, puddle[2] * 1.2, 0.02), water,
                                   seed=seed, subdiv=4, rough=0.12, freq=1.2))
            for k in range(10):                                   # boot-print ridges / wet clumps
                x, y = (R() - 0.5) * (w - 0.4), (R() - 0.5) * (l - 0.4)
                objs.append(flora.blob(f"Mud_Clump_{k:02d}", (x, y, 0.0), (0.22, 0.16, 0.05), surf, seed=seed + 20 + k, subdiv=2, rough=0.2))
        elif kind == "mulch":
            grade = landscape.spec()["mulch_grades_in"]["medium"]
            for k in range(220):
                x, y = (R() - 0.5) * (w - 0.1), (R() - 0.5) * (l - 0.1)
                z = amp * flora.fbm(x * 0.9, y * 0.9, 0.3, seed, 4) + 0.01
                cs = (grade[0] + (grade[1] - grade[0]) * R()) / 12
                objs.append(flora.blob(f"Mulch_Chip_{k:03d}", (x, y, z), (cs, cs * 0.5, cs * 0.15), surf, seed=seed + k, subdiv=1, rough=0.12))
        elif kind == "gravel":
            stone_a = make_mat("Gravel_Grey", (0.58, 0.56, 0.53, 1), roughness=0.75)
            stone_b = make_mat("Gravel_Tan", (0.62, 0.55, 0.45, 1), roughness=0.75)
            for k in range(320):                                  # 3/8 in pea gravel, enlarged x3 so it reads at game scale
                x, y = (R() - 0.5) * (w - 0.1), (R() - 0.5) * (l - 0.1)
                z = amp * flora.fbm(x * 0.9, y * 0.9, 0.3, seed, 4) + 0.01
                s = (0.375 * 3 / 12) * (0.7 + 0.6 * R())
                objs.append(flora.blob(f"Gravel_Stone_{k:03d}", (x, y, z), (s, s * 0.85, s * 0.6), stone_a if k % 3 else stone_b,
                                       seed=seed + k, subdiv=2, rough=0.1, freq=2.0))
        size, center = (w, l, d + 0.1), (0, 0, -d / 2 + 0.05)
    objs.append(add_empty("Socket_Base", (0, 0, 0)))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, size, center)
    write_product_sheet(aid, {
        "factory": FACTORY, "ground": gid, "kind": g["kind"], "mass_lb": round(g["mass_lb"], 1),
        "size_ft": g["size_ft"], "depth_in": g["depth_in"], "density_lb_ft3": g["density_lb_ft3"], "tileable": not g.get("rolled"),
        "standards": ["soil / mud / gravel / mulch bulk densities", "sod slab thickness"]})


def _builder(aid):
    fn = lambda: build_ground(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} ground patches.")


if __name__ == "__main__":
    main()
