"""
Landscaping model (pure Python, no Blender) from assets/standards/landscape_standards.json.

One set of numbers feeds the five landscaping factories and the test line:
  tree(species, stage)   DBH -> height (Chapman-Richards), crown width (linear), crown base, stem/branch mass, slenderness;
                         saplings ship balled & burlapped with the ANSI Z60.1 root ball for their caliper
  shrub(sid)             height/spread from the nursery container class (or the hedge/tuft dimensions)
  debris(did)            dimensions + mass (green wood density x seasoned fraction x volume)
  rock(rid)              a/b/c axes from the Wentworth class b-axis; mass = ellipsoid-ish volume x granite density
  palm(species, stage)   Z60.1 clear trunk + overall height, constant trunk diameter, crown from frond length
  ground(gid)            patch size, depth, mass = area x depth x bulk density
"""
from __future__ import annotations

import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]


def spec() -> dict:
    return json.loads((ROOT / "assets/standards/landscape_standards.json").read_text(encoding="utf-8"))


def height_ft(sp: dict, dbh_in: float) -> float:
    return 4.5 + sp["a"] * (1 - math.exp(-sp["b"] * dbh_in)) ** sp["c"]


def rootball_in(caliper_in: float) -> float:
    """ANSI Z60.1 minimum ball diameter for the caliper (interpolated between table rows)."""
    t = sorted((float(k), v) for k, v in spec()["z60_rootball_in"].items())
    if caliper_in <= t[0][0]:
        return t[0][1]
    for (c0, d0), (c1, d1) in zip(t, t[1:]):
        if c0 <= caliper_in <= c1:
            return d0 + (d1 - d0) * (caliper_in - c0) / (c1 - c0)
    return t[-1][1]


def tree(species: str, stage: str) -> dict:
    S = spec()
    sp = S["species"][species]
    dbh = S["stages_dbh_in"][sp["group"]][stage]
    H = height_ft(sp, dbh)
    cw = sp["cw0"] + sp["cw1"] * dbh
    if stage == "sapling":                                  # nursery stock: crown narrower than open-grown fit
        cw = min(cw, 0.45 * H)
    base = sp["crown_base"] * H
    r = dbh / 24.0                                          # stem radius at DBH, ft
    stem_ft3 = 0.42 * math.pi * r * r * H                   # form factor ~0.42 (paraboloid-ish bole)
    mass = sp["density_green"] * stem_ft3 * 1.25            # + ~25% branches
    out = {"species": species, "stage": stage, "form": sp["form"], "group": sp["group"], "dbh_in": dbh, "height_ft": H,
           "crown_w_ft": cw, "crown_base_ft": base, "slenderness": H / (dbh / 12.0), "crown_ratio": cw / H,
           "mass_lb": mass}
    if stage == "sapling":
        ball = rootball_in(dbh)
        out.update({"rootball_dia_in": ball, "rootball_depth_in": ball * S["z60_ball_depth_frac"],
                    "mass_lb": mass + 110 * math.pi * (ball / 24) ** 2 * (ball * S["z60_ball_depth_frac"] / 12) * 0.85})
    return out


def shrub(sid: str) -> dict:
    S = spec()
    s = dict(S["shrubs"][sid], id=sid)
    if "container" in s:
        c = S["containers"][s["container"]]
        lo, hi = c["plant_h_in"]
        h = (lo + hi) / 2
        spread = h * {"round": 0.95, "upright": 0.45, "spreading": 2.0, "fern": 1.2, "grass": 1.0, "perennial": 1.1}[s["form"]]
        s.update({"height_in": h, "spread_in": spread, "pot_dia_in": c["top_dia_in"], "pot_h_in": c["h_in"], "band_in": [lo, hi]})
    elif s["form"] == "hedge":
        s.update({"height_in": s["height_ft"] * 12, "spread_in": s["depth_ft"] * 12})
    return s


def debris(did: str) -> dict:
    S = spec()
    d = dict(S["debris"][did], id=did)
    dens = S["species"][d["species"]]["density_green"] * S["seasoned_frac"]
    r, L = d.get("dia_in", 0) / 24, d.get("len_in", 0) / 12
    if d["kind"] == "mulch":
        vol = d["volume_ft3"] * 0.55                         # loose pile: ~45% voids
    elif d["kind"] == "bark":
        vol = (d["dia_in"] / 12) * L * (0.6 / 12)           # curved slab ~0.6 in thick
    elif d["kind"] == "limb":
        vol = math.pi * r * r * L * 0.55 * 1.3               # taper + side branches
    elif d["kind"] == "stump":
        vol = math.pi * (r * 1.15) ** 2 * L                  # root flare
    else:
        vol = math.pi * r * r * L * (0.8 if d["kind"] == "stick" else 0.95)
    d.update({"mass_lb": vol * dens, "density_lb_ft3": dens})
    return d


def rock(rid: str) -> dict:
    S = spec()
    k = dict(S["rocks"][rid], id=rid)
    b = k["b_mm"] / 304.8
    a, c = b * k["ratio"][0], b * k["ratio"][2]
    fill = {"rounded": 0.95, "angular": 0.85, "slab": 0.9}[k["shape"]]   # vs the a x b x c ellipsoid
    vol = math.pi / 6 * a * b * c * fill
    k.update({"axes_ft": [a, b, c], "mass_lb": vol * S["rock_density_lb_ft3"], "class_mm": S["wentworth_mm"][k["class"]]})
    return k


def ground(gid: str) -> dict:
    S = spec()
    g = dict(S["ground"][gid], id=gid)
    w, l = g["size_ft"]
    g["mass_lb"] = w * l * g["depth_in"] / 12 * g["density_lb_ft3"]
    return g


def palm(species: str, stage: str) -> dict:
    """Palm by Z60.1 grading: clear trunk (CT) per stage, overall height OA = CT + crown rise above the trunk.
    Trunk diameter = species diameter x stage fraction (monocot: set at establishment, no thickening with height).
    Feather palms size the crown from frond length; fan palms from petiole + blade."""
    S = spec()
    P = S["palms"]
    sp, sg = P["species"][species], P["stages"][stage]
    k = sp["stage_scale"][stage]
    leaf_len = (sp["frond_len_ft"] if sp["leaf"] == "pinnate" else sp["petiole_ft"] + sp["blade_dia_ft"]) * k
    ct = sg["ct_ft"]
    rise = (sp.get("sapling_rise_per_len", sp["rise_per_len"]) if stage == "sapling" else sp["rise_per_len"]) * leaf_len   # nursery fronds stand upright
    dia_in = sp["trunk_dia_in"] * sg["dia_frac"]
    cw = sp["crown_w_per_len"] * leaf_len
    oa = ct + rise
    r = dia_in / 24.0
    trunk_lb = sp["stem_density_green"] * 0.9 * math.pi * r * r * ct           # near-cylindrical stem, form ~0.9
    crown_lb = sp["fronds"] * sp["frond_mass_lb"] * k * k
    out = {"species": species, "stage": stage, "leaf": sp["leaf"], "ct_ft": ct, "oa_ft": oa, "trunk_dia_in": dia_in,
           "leaf_len_ft": leaf_len, "crown_w_ft": cw, "crown_rise_ft": rise, "scale": k,
           "slenderness": oa / (dia_in / 12.0), "crown_ratio": cw / oa, "fronds": sp["fronds"],
           "mass_lb": trunk_lb + crown_lb}
    if "container" in sg:
        c = S["containers"][sg["container"]]
        out.update({"container": sg["container"], "plant_h_in": rise * 12, "mass_lb": out["mass_lb"] + 80 * math.pi * (c["top_dia_in"] / 24) ** 2 * c["h_in"] / 12 * 0.8})
    return out


TREES = [(sp, st) for sp in ("oak", "maple", "birch", "pine", "spruce") for st in ("sapling", "young", "mature", "old")]
PALMS = [(sp, st) for sp in ("coconut_palm", "fan_palm") for st in ("sapling", "young", "mature", "old")]


if __name__ == "__main__":
    for sp, st in TREES:
        t = tree(sp, st)
        print(sp, st, {k: round(v, 2) if isinstance(v, float) else v for k, v in t.items() if k not in ("species", "stage", "group")})
    for r in spec()["rocks"]:
        print(r, [round(x, 2) for x in rock(r)["axes_ft"]], round(rock(r)["mass_lb"], 1))
