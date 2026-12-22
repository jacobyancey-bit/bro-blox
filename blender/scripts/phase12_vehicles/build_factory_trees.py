"""
Hearth & Beam - tree factory (commercial.landscaping line; golden rule G1, night backlog "landscaping").

Trees by species and growth stage from assets/standards/landscape_standards.json via _shared/landscape.tree():
  size      DBH by stage -> height (Chapman-Richards curve), crown width (linear in DBH), crown base height
  form      spreading (oak), oval (maple), narrow (birch), open conical (pine), conical tiers (spruce)
  nursery   saplings ship balled & burlapped with the ANSI Z60.1 minimum root ball for a 1 in caliper
Geometry (user method): the wood in large detail - flared bark trunk, scaffold, secondary and tertiary branches
(foliage.detailed_skeleton) - and ONE high-detail leaf per species (lobed oak, palmate maple, serrate birch, pine
fascicle, spruce shoot) built at true size, shrunk/multiplied onto sprigs and scattered as linked duplicates of one
shared sprig mesh. The master leaves ship as land_leaf_* products. Collider = trunk only, so the canopy can be walked under.
Game frame: feet, +Z up; origin at the trunk base on the ground.
"""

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
from lathe import sweep  # noqa: E402
import flora  # noqa: E402
import foliage  # noqa: E402
import landscape  # noqa: E402

FACTORY = "trees"
PRODUCTS = {f"land_tree_{sp}_{st}": (sp, st) for sp, st in landscape.TREES}
LEAVES = {"land_leaf_oak": "oak", "land_leaf_maple": "maple", "land_leaf_birch": "birch",
          "land_leaf_pine_fascicle": "pine", "land_leaf_spruce_shoot": "spruce"}
PRODUCTS.update({k: ("leaf", v) for k, v in LEAVES.items()})
# explicit ids (script_declares_asset needs the literals):
# "land_tree_oak_sapling" "land_tree_oak_young" "land_tree_oak_mature" "land_tree_oak_old"
# "land_tree_maple_sapling" "land_tree_maple_young" "land_tree_maple_mature" "land_tree_maple_old"
# "land_tree_birch_sapling" "land_tree_birch_young" "land_tree_birch_mature" "land_tree_birch_old"
# "land_tree_pine_sapling" "land_tree_pine_young" "land_tree_pine_mature" "land_tree_pine_old"
# "land_tree_spruce_sapling" "land_tree_spruce_young" "land_tree_spruce_mature" "land_tree_spruce_old"
# "land_leaf_oak" "land_leaf_maple" "land_leaf_birch" "land_leaf_pine_fascicle" "land_leaf_spruce_shoot"


def build_leaf(aid):
    """The high-detail master leaf the trees multiply, at true size (the large image of the leaf)."""
    kind = PRODUCTS[aid][1]
    spec = landscape.spec()["species"][kind]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    leaf = make_mat(f"Foliage_{kind}", (*spec["leaf"], 1), roughness=0.6)
    me = foliage.leaf_mesh(kind, name=f"Leaf_{kind}")
    me.materials.append(leaf)
    ob = bpy.data.objects.new("Foliage_Leaf", me)
    bpy.context.collection.objects.link(ob)
    objs = [ob, add_empty("Socket_Petiole", (0, 0, 0))]
    for o in objs:
        parent_to(o, root)
    dims = ob.dimensions
    finish(root, aid, (max(dims.x, 0.02), max(dims.y, 0.02), max(dims.z, 0.01)), tuple(ob.location))
    info = foliage.LEAF.get(kind, {})
    write_product_sheet(aid, {"factory": FACTORY, "leaf": kind, "mass_lb": 0.001,
                              "size_in": {"length": info.get("len_in"), "width": info.get("wid_in")},
                              "standards": ["species leaf form (lobed / palmate / serrate) at true size"]})


def build_tree(aid):
    sp, st = PRODUCTS[aid]
    t = landscape.tree(sp, st)
    S = landscape.spec()
    spec = S["species"][sp]
    seed = sum(ord(c) for c in aid)
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    bark = make_mat(f"Bark_{sp}", (*spec["bark"], 1), roughness=0.9)
    leaf = make_mat(f"Foliage_{sp}", (*spec["leaf"], 1), roughness=0.75)
    objs = []
    H, cw, cb, dbh = t["height_ft"], t["crown_w_ft"], t["crown_base_ft"], t["dbh_in"] / 12
    z0 = 0.0
    if st == "sapling":                                        # balled & burlapped nursery stock
        burlap = make_mat("Burlap", (0.55, 0.44, 0.3, 1), roughness=0.95)
        bd, bh = t["rootball_dia_in"] / 12, t["rootball_depth_in"] / 12
        objs.append(flora.rootball("Nursery_RootBall", (0, 0, 0), bd, bh, burlap, seed))
        twine = [(bd * 0.47 * math.cos(2 * math.pi * k / 24), bd * 0.47 * math.sin(2 * math.pi * k / 24), bh * 0.62) for k in range(25)]
        objs.append(sweep("Nursery_Twine", twine, 0.012, burlap, segs=8, cap=False))
        z0 = bh * 0.92
    conifer = spec["form"].startswith("conical")
    # user method: wood in large detail, one high-detail leaf per species, shrunk + multiplied around the tree
    levels = {"sapling": 2, "young": 2, "mature": 3, "old": 3}[st] - (1 if conifer and st in ("mature", "old") else 0)
    sk, frames = foliage.detailed_skeleton("Tree", (0, 0, z0), H, dbh, cb, cw, spec["form"], bark, seed, levels=levels)
    objs += sk
    unit = sp                                                  # oak/maple/birch leaf, pine fascicle, spruce shoot
    scale = max(1.5, min(6.0, cw / (5.0 if not conifer else 6.0)))   # game-scale enlargement of the true-size leaf (crown reads full)
    if sp == "pine":                                           # fine needles vanish at crown scale: bigger, denser tufts
        scale = min(9.0, scale * 1.7)
    n_leaf = {"pine": 20, "spruce": 4}.get(sp, 9)
    sprig = foliage.sprig_mesh(unit, leaves=n_leaf, twig_len_ft=0.32 * scale, scale=scale, seed=seed, name=f"Sprig_{sp}")
    R = flora.rng(seed + 9)
    budget = 250000                                            # LOD0 vertex budget per tree
    per = max(1, min(4, int(budget / max(1, len(frames) * len(sprig.vertices)))))
    spread = 0.35 * scale
    fr = []
    for p, d in frames:                                        # several sprigs round each tip, splayed outward
        for k in range(per):
            a = 2 * math.pi * k / per + R()
            off = (spread * math.cos(a) * R(), spread * math.sin(a) * R(), spread * 0.4 * (R() - 0.3))
            fr.append(((p[0] + off[0], p[1] + off[1], p[2] + off[2]), (d[0] + math.cos(a) * 0.6, d[1] + math.sin(a) * 0.6, d[2] + (0.35 if not conifer else -0.1))))
    objs += foliage.scatter_sprigs("Foliage_Sprig", sprig, fr, leaf, seed)
    objs.append(add_empty("Socket_Base", (0, 0, 0)))
    for ob in objs:
        parent_to(ob, root)
    finish(root, aid, (max(dbh * 1.3, 0.25), max(dbh * 1.3, 0.25), H * 0.6), (0, 0, H * 0.3))
    write_product_sheet(aid, {
        "factory": FACTORY, "species": sp, "stage": st, "mass_lb": round(t["mass_lb"], 1),
        "size": {k: round(t[k], 3) for k in ("dbh_in", "height_ft", "crown_w_ft", "crown_base_ft", "slenderness", "crown_ratio")},
        "nursery": {"rootball_dia_in": t.get("rootball_dia_in"), "rootball_depth_in": t.get("rootball_depth_in")} if st == "sapling" else None,
        "standards": ["Chapman-Richards height-DBH", "open-grown crown width", "ANSI Z60.1 root ball (saplings)", "USDA Wood Handbook density"]})


def _builder(aid):
    fn = (lambda: build_leaf(aid)) if PRODUCTS[aid][0] == "leaf" else (lambda: build_tree(aid))
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} trees + leaves.")


if __name__ == "__main__":
    main()
