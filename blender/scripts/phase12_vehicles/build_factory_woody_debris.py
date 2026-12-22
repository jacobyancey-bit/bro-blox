"""
Hearth & Beam - woody debris factory (commercial.landscaping line; golden rule G1, night backlog "landscaping").

Sticks, limbs, logs, stumps, bark slabs and a mulch pile from assets/standards/landscape_standards.json "debris":
diameter/length classes per item; mass = seasoned wood density (USDA Wood Handbook green density x 0.7) x volume
(_shared/landscape.debris). Bark color is the species' bark; cut ends show end grain with growth rings.
Built with the shared bark tube / blob builders (flora). Game frame: feet, +Z up; origin on the ground at the centre.
"""

import math
import os
import sys

import bmesh
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
from lathe import lathe  # noqa: E402
import flora  # noqa: E402
import landscape  # noqa: E402

FACTORY = "woody_debris"
PRODUCTS = {
    "land_debris_stick_small": "stick_small", "land_debris_stick_large": "stick_large",
    "land_debris_limb_small": "limb_small", "land_debris_limb_large": "limb_large",
    "land_debris_log_8in_8ft": "log_8in_8ft", "land_debris_log_14in_12ft": "log_14in_12ft",
    "land_debris_stump_12in": "stump_12in", "land_debris_stump_24in": "stump_24in",
    "land_debris_bark_slab": "bark_slab", "land_debris_mulch_pile_medium": "mulch_pile_medium",
}


def end_grain(name, center, r, axis_x, mat, rings=6):
    """Cut end: a shallow disc whose surface ripples once per growth ring."""
    prof = [(0.0, 0.0)]
    for i in range(1, rings * 2 + 1):
        rr = r * i / (rings * 2)
        prof.append((rr, 0.004 * r * (1 + math.cos(math.pi * i))))
    prof.append((r, -0.02 * r))
    ob = lathe(name, prof, mat, segs=32)
    ob.location = center
    if axis_x:
        ob.rotation_euler = (0, axis_x * math.pi / 2, 0)
    return ob


def build_debris(aid):
    did = PRODUCTS[aid]
    d = landscape.debris(did)
    sp = landscape.spec()["species"][d["species"]]
    seed = sum(ord(c) for c in aid)
    R = flora.rng(seed)
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    bark = make_mat(f"Bark_{d['species']}_Weathered", (*[c * 0.85 for c in sp["bark"]], 1), roughness=0.92)
    wood = make_mat("Wood_EndGrain", (0.72, 0.58, 0.4, 1), roughness=0.8)
    r, L = d.get("dia_in", 0) / 24, d.get("len_in", 0) / 12
    objs = []
    kind = d["kind"]
    if kind in ("stick", "limb"):
        n = 12
        pts = [(-L / 2 + L * i / n, 0.06 * L * flora.noise3(i * 0.7, seed, 0, seed), r + 0.02 * L * flora.noise3(i * 0.6, 0, seed, seed + 1)) for i in range(n + 1)]
        objs.append(flora.tube("Wood_Main", pts, r, r * 0.55, bark, segs=12 if kind == "stick" else 16, ripple=0.08 if kind == "limb" else 0.0, seed=seed))
        sides = 2 if kind == "stick" else 4
        for k in range(sides):
            t = 0.25 + 0.55 * k / max(1, sides - 1)
            p0 = pts[int(t * n)]
            a = (1 if k % 2 else -1) * (0.5 + 0.4 * R())
            l2 = L * (0.12 if kind == "stick" else 0.28) * (0.7 + 0.5 * R())
            p1 = (p0[0] + l2 * math.cos(a) * 0.6, p0[1] + l2 * math.sin(a), p0[2] + l2 * 0.08)
            objs.append(flora.tube(f"Wood_Branch_{k}", [p0, ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2 + l2 * 0.04), p1],
                                   r * 0.45, r * 0.12, bark, segs=12))   # >= 10 sides: faces < 40 deg apart
        size, center = (L * 1.05, L * 0.6, r * 2 + 0.1), (0, 0, r + 0.05)
    elif kind == "log":
        pts = [(-L / 2 + L * i / 6, 0, r) for i in range(7)]
        objs.append(flora.tube("Wood_Log", pts, r * 1.04, r * 0.96, bark, segs=20, ripple=0.06, seed=seed))
        objs.append(end_grain("Wood_EndA", (-L / 2 - 0.004, 0, r), r * 0.96, -1, wood))
        objs.append(end_grain("Wood_EndB", (L / 2 + 0.004, 0, r), r * 0.92, 1, wood))
        size, center = (L, 2 * r, 2 * r), (0, 0, r)
    elif kind == "stump":
        H = L
        prof = [(0.0, -0.05), (r * 1.7, -0.05), (r * 1.45, 0.08 * H), (r * 1.15, 0.3 * H), (r * 1.04, 0.7 * H), (r, H), (0.0, H)]
        ob = lathe("Wood_Stump", prof, bark, segs=32)
        for v in ob.data.vertices:                                  # bark ridges + uneven flare
            a = math.atan2(v.co.y, v.co.x)
            s = 1.0 + 0.05 * flora.noise3(math.cos(a) * 3, math.sin(a) * 3, v.co.z * 2, seed)
            if v.co.z < 0.35 * H:
                s += 0.12 * max(0.0, math.cos(5 * a + seed)) * (1 - v.co.z / (0.35 * H))
            v.co.x *= s
            v.co.y *= s
        objs.append(ob)
        objs.append(end_grain("Wood_CutTop", (0, 0, H + 0.004), r * 0.94, 0, wood, rings=int(4 + d.get("dia_in", 12) / 3)))
        for k in range(5):                                          # surface roots diving into the soil
            a = 2 * math.pi * k / 5 + R() * 0.5
            p0 = (r * 1.1 * math.cos(a), r * 1.1 * math.sin(a), 0.12 * H)
            p1 = (r * 2.6 * math.cos(a), r * 2.6 * math.sin(a), -0.05)
            objs.append(flora.tube(f"Wood_Root_{k}", [p0, ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, 0.04), p1], r * 0.28, r * 0.06, bark, segs=10))
        size, center = (r * 4, r * 4, H), (0, 0, H / 2)
    elif kind == "bark":
        bm = bmesh.new()
        nu, nv = 40, 16                                             # 9 bark ridges across the arc need >= 4 verts each
        arc = math.radians(110)
        th = 0.05

        def shell(off):
            g = []
            for j in range(nv + 1):
                row = []
                for i in range(nu + 1):
                    a = -arc / 2 + arc * i / nu
                    ridge = (0.012 * math.cos(9 * a) + 0.008 * flora.noise3(i * 0.15, j * 0.5, 0, seed)) if off == 0 else 0.0
                    rr = r + ridge - off                                # inner face sits `th` inside the bark (radially)
                    row.append(bm.verts.new((rr * math.sin(a), -L / 2 + L * j / nv, r - rr * math.cos(a) * 0.9 + 0.03 - r * 0.1)))
                g.append(row)
            return g
        outer, inner = shell(0), shell(th)                          # explicit thickness (bmesh solidify left zero-area faces)
        for j in range(nv):
            for i in range(nu):
                bm.faces.new([outer[j][i], outer[j][i + 1], outer[j + 1][i + 1], outer[j + 1][i]])
                bm.faces.new([inner[j][i], inner[j + 1][i], inner[j + 1][i + 1], inner[j][i + 1]])
        for j in range(nv):                                         # long edges
            for i in (0, nu):
                bm.faces.new([outer[j][i], outer[j + 1][i], inner[j + 1][i], inner[j][i]])
        for i in range(nu):                                         # cut ends
            for j in (0, nv):
                bm.faces.new([outer[j][i], inner[j][i], inner[j][i + 1], outer[j][i + 1]])
        objs.append(flora._finish("Wood_BarkSlab", bm, bark))
        size, center = (r * 2, L, r), (0, 0, r / 2)
    else:                                                           # mulch pile: loose cone of chips
        grade = landscape.spec()["mulch_grades_in"][d["grade"]]
        vol = d["volume_ft3"]
        rad = (3 * vol / (math.pi * 0.55)) ** (1 / 3)              # cone, height = 0.55 r (angle of repose ~29 deg)
        hgt = 0.55 * rad
        objs.append(flora.blob("Mulch_Pile", (0, 0, hgt * 0.35), (rad * 2, rad * 2, hgt * 1.6), bark, seed=seed, subdiv=4,
                               rough=0.08, freq=3.0, flat_bottom=-hgt * 0.35))
        for k in range(45):                                         # chips of the grade's size on the surface
            a, f = 2 * math.pi * R(), math.sqrt(R())
            cs = (grade[0] + (grade[1] - grade[0]) * R()) / 12
            x, y = rad * 0.9 * f * math.cos(a), rad * 0.9 * f * math.sin(a)
            z = hgt * (1 - f) * 0.95 + 0.01
            objs.append(flora.blob(f"Mulch_Chip_{k:02d}", (x, y, z), (cs, cs * 0.55, cs * 0.18), bark, seed=seed + k, subdiv=1, rough=0.1))
        size, center = (rad * 2, rad * 2, hgt), (0, 0, hgt / 2)
    objs.append(add_empty("Socket_Base", (0, 0, 0)))
    for ob in objs:
        parent_to(ob, root)
    finish(root, aid, size, center)
    write_product_sheet(aid, {
        "factory": FACTORY, "item": did, "kind": kind, "species": d["species"], "mass_lb": round(d["mass_lb"], 2),
        "size": {"dia_in": d.get("dia_in"), "len_in": d.get("len_in"), "volume_ft3": d.get("volume_ft3")}, "density_lb_ft3": round(d["density_lb_ft3"], 1),
        "standards": ["USDA Wood Handbook green density x seasoned fraction", "bark mulch grades"]})


def _builder(aid):
    fn = lambda: build_debris(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} debris items.")


if __name__ == "__main__":
    main()
