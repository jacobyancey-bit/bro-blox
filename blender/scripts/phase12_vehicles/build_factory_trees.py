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
from mathutils import Vector  # noqa: E402

IN = 1 / 12.0

FACTORY = "trees"
PRODUCTS = {f"land_tree_{sp}_{st}": (sp, st) for sp, st in landscape.TREES}
LEAVES = {"land_leaf_oak": "oak", "land_leaf_maple": "maple", "land_leaf_birch": "birch",
          "land_leaf_pine_fascicle": "pine", "land_leaf_spruce_shoot": "spruce"}
PRODUCTS.update({k: ("leaf", v) for k, v in LEAVES.items()})
PRODUCTS.update({f"land_tree_{sp}_{st}": ("palm", sp, st) for sp, st in landscape.PALMS})
PALM_LEAVES = {"land_leaf_coconut_pinna": "pinna", "land_leaf_coconut_frond": "frond", "land_leaf_fan_palm": "fan"}
PRODUCTS.update({k: ("palm_leaf", v) for k, v in PALM_LEAVES.items()})
# explicit ids (script_declares_asset needs the literals):
# "land_tree_oak_sapling" "land_tree_oak_young" "land_tree_oak_mature" "land_tree_oak_old"
# "land_tree_maple_sapling" "land_tree_maple_young" "land_tree_maple_mature" "land_tree_maple_old"
# "land_tree_birch_sapling" "land_tree_birch_young" "land_tree_birch_mature" "land_tree_birch_old"
# "land_tree_pine_sapling" "land_tree_pine_young" "land_tree_pine_mature" "land_tree_pine_old"
# "land_tree_spruce_sapling" "land_tree_spruce_young" "land_tree_spruce_mature" "land_tree_spruce_old"
# "land_leaf_oak" "land_leaf_maple" "land_leaf_birch" "land_leaf_pine_fascicle" "land_leaf_spruce_shoot"
# palms (Z60.1 clear trunk grading, landscape.palm):
# "land_tree_coconut_palm_sapling" "land_tree_coconut_palm_young" "land_tree_coconut_palm_mature" "land_tree_coconut_palm_old"
# "land_tree_fan_palm_sapling" "land_tree_fan_palm_young" "land_tree_fan_palm_mature" "land_tree_fan_palm_old"
# "land_leaf_coconut_pinna" "land_leaf_coconut_frond" "land_leaf_fan_palm"


PART_NAMES = {"oak": ("Leaf_Blade", "Leaf_Petiole"), "maple": ("Leaf_Blade", "Leaf_Petiole"), "birch": ("Leaf_Blade", "Leaf_Petiole"),
              "pine": ("Leaf_Needles", "Fascicle_Sheath"), "spruce": ("Leaf_Needles", "Shoot_Twig_Stem"),
              "fan": ("Leaf_Fan_Blade", "Leaf_Petiole", "Leaf_Fan_Ribs"), "pinna": ("Leaf_Pinna_Blade", "Pinna_Stalk", "Pinna_Midrib"),
              "frond": ("Frond_Pinna_Blades", "Frond_Rachis", "Frond_Pinna_Midribs")}


def split_parts(me, names, mat):
    """Split a master-unit mesh on its 'part' face attribute (foliage kit: 0 blade, 1 stalk, 2 rib) into named objects."""
    import bmesh as _bm
    src = _bm.new()
    src.from_mesh(me)
    lay = src.faces.layers.int.get("part")
    objs = []
    for code, name in enumerate(names):
        bm = src.copy()
        ly = bm.faces.layers.int.get("part")
        drop = [f for f in bm.faces if (f[ly] if ly is not None else 0) != code]
        _bm.ops.delete(bm, geom=drop, context="FACES")
        if not bm.faces:
            bm.free()
            continue
        m2 = bpy.data.meshes.new(name)
        bm.to_mesh(m2)
        bm.free()
        m2.polygons.foreach_set("use_smooth", [True] * len(m2.polygons))
        m2.materials.append(mat)
        ob = bpy.data.objects.new(name, m2)
        bpy.context.collection.objects.link(ob)
        objs.append(ob)
    src.free()
    return objs


def leaf_veins(kind, mat):
    """Raised midrib + secondary veins laid on the leaf surface (foliage.leaf_point): pinnate for oak/birch,
    palmate (one main vein per lobe) for maple."""
    L = foliage.LEAF[kind]
    up = Vector((0, 0, 0.012 * IN))
    objs = []

    def vein(name, uts, r):
        pts = [tuple(foliage.leaf_point(kind, u, t) + up) for u, t in uts]
        objs.append(sweep(name, pts, r, mat, segs=12))
    if L.get("palmate"):
        n = L["lobes"]
        for k in range(n):
            u = max(-0.95, min(0.95, (k - (n - 1) / 2) * 2 / n))
            nm = "Leaf_Midrib" if k == n // 2 else f"Leaf_Vein_{k}"
            vein(nm, [(u, 0.02 + 0.85 * i / 11) for i in range(12)], (0.03 if k == n // 2 else 0.02) * IN)
    else:
        vein("Leaf_Midrib", [(0.0, 0.0 + 0.95 * i / 15) for i in range(16)], 0.03 * IN)
        pairs = max(4, (L["lobes"] or 8) // 1)
        for k in range(pairs):
            t0 = 0.12 + 0.72 * k / max(1, pairs - 1)
            for side in (-1, 1):
                vein(f"Leaf_Vein_{k}{'L' if side < 0 else 'R'}", [(side * 0.85 * i / 7, min(0.97, t0 + 0.14 * i / 7)) for i in range(8)], 0.015 * IN)
    return objs


def build_leaf(aid):
    """The high-detail master leaf the trees multiply, at true size (the large image of the leaf)."""
    kind = PRODUCTS[aid][1]
    spec = landscape.spec()["species"][kind]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    leaf = make_mat(f"Foliage_{kind}", (*spec["leaf"], 1), roughness=0.6)
    me = foliage.leaf_mesh(kind, name=f"Leaf_{kind}")
    parts = split_parts(me, PART_NAMES[kind], leaf)
    if kind in foliage.LEAF:
        parts += leaf_veins(kind, make_mat(f"Foliage_{kind}_Vein", tuple(min(1.0, c * 1.25) for c in spec["leaf"]) + (1,), roughness=0.55))
    objs = parts + [add_empty("Socket_Petiole", (0, 0, 0))]
    for o in objs:
        parent_to(o, root)
    bpy.context.view_layer.update()
    vs = [o.matrix_world @ v.co for o in parts for v in o.data.vertices]
    lo = [min(v[i] for v in vs) for i in range(3)]
    hi = [max(v[i] for v in vs) for i in range(3)]
    finish(root, aid, tuple(max(hi[i] - lo[i], 0.01) for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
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


def _palm_spec(sp):
    return landscape.spec()["palms"]["species"][sp]


def build_palm_leaf(aid):
    """Palm master units at true size: the coconut leaflet (pinna), one whole coconut frond (pinna multiplied along
    the rachis - also a fallen-frond prop) and the fan-palm leaf."""
    kind = PRODUCTS[aid][1]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    if kind == "fan":
        sp = _palm_spec("fan_palm")
        me = foliage.palm_unit_mesh("fan", name="Leaf_fan_palm", petiole_ft=sp["petiole_ft"], blade_dia_ft=sp["blade_dia_ft"], segments=sp["segments"])
        rgb, mass, size = sp["leaf_rgb"], sp["frond_mass_lb"], {"petiole_ft": sp["petiole_ft"], "blade_dia_ft": sp["blade_dia_ft"], "segments": sp["segments"]}
    else:
        sp = _palm_spec("coconut_palm")
        rgb = sp["leaf_rgb"]
        if kind == "pinna":
            me = foliage.palm_unit_mesh("pinna", name="Leaf_coconut_pinna", length_in=sp["pinna_len_in"], width_in=sp["pinna_wid_in"])
            mass, size = 0.05, {"length_in": sp["pinna_len_in"], "width_in": sp["pinna_wid_in"]}
        else:
            me = foliage.frond_mesh(sp["frond_len_ft"], sp["pinnae_per_side"], sp["pinna_len_in"], sp["pinna_wid_in"], arch=0.3, seed=7, name="Frond_coconut", res="high")
            mass, size = sp["frond_mass_lb"], {"length_ft": sp["frond_len_ft"], "pinnae": 2 * sp["pinnae_per_side"]}
    parts = split_parts(me, PART_NAMES[kind], make_mat(f"Foliage_{'fan_palm' if kind == 'fan' else 'coconut_palm'}", (*rgb, 1), roughness=0.6))
    objs = parts + [add_empty("Socket_Petiole", (0, 0, 0))]
    for o in objs:
        parent_to(o, root)
    bpy.context.view_layer.update()
    lo = [min(v.co[i] for v in me.vertices) for i in range(3)]
    hi = [max(v.co[i] for v in me.vertices) for i in range(3)]
    finish(root, aid, tuple(max(hi[i] - lo[i], 0.02) for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    write_product_sheet(aid, {"factory": FACTORY, "leaf": f"palm_{kind}", "mass_lb": mass, "size": size,
                              "standards": ["palm leaf form at true size (extension fact sheets via landscape_standards.json palms)"]})


def _palm_trunk_path(ct, lean_deg, z0, n):
    """Trunk centreline: straight (fan) or a leaning curve that bends back toward vertical near the crown (coconut)."""
    off = ct * math.sin(math.radians(lean_deg))
    return [(off * (3 * (i / n) ** 2 - 2 * (i / n) ** 3) * 0.9 + off * 0.1 * (i / n), 0.0, z0 + ct * i / n) for i in range(n + 1)]


def build_palm(aid):
    _, sp, st = PRODUCTS[aid]
    t = landscape.palm(sp, st)
    P = _palm_spec(sp)
    seed = sum(ord(c) for c in aid)
    R = flora.rng(seed)
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    bark = make_mat(f"Bark_{sp}", (*P["bark"], 1), roughness=0.92)
    leafm = make_mat(f"Foliage_{sp}", (*P["leaf_rgb"], 1), roughness=0.7)
    objs = []
    k, ct, dia = t["scale"], t["ct_ft"], t["trunk_dia_in"] / 12
    z0 = 0.0
    if "container" in t:                                       # container nursery stock (Z60.1 class #15)
        c = landscape.spec()["containers"][t["container"]]
        objs.append(flora.pot("Nursery_Pot", c, make_mat("Pot_Black", (0.05, 0.05, 0.05, 1), roughness=0.6)))
        z0 = c["h_in"] / 12 * 0.88
    # trunk: leaf-scar rings at the species pitch, swollen base, slight taper to the crown (no DBH growth)
    th = max(ct, 0.55)
    ring = P["ring_in"] / 12
    n = max(24, int(th / ring * 4))
    path = _palm_trunk_path(th, P["lean_deg"], z0, n)
    amp = 0.03 if P["leaf"] == "pinnate" else 0.016
    radii = []
    for i in range(n + 1):
        z = th * i / n
        base = 1 + (P["base_bulb"] - 1) * math.exp(-z / max(0.6, dia * 1.4))
        radii.append(dia / 2 * base * (1 - 0.1 * i / n) * (1 + amp * math.cos(2 * math.pi * z / ring)))
    objs.append(sweep("Trunk", path, dia / 2, bark, segs=20, radii=radii))
    top = Vector(path[-1])
    # crown: bud of frond bases, then the fronds as linked duplicates of a few master frond meshes
    boot = make_mat(f"Boots_{sp}", (*[c * 0.85 for c in P["bark"]], 1), roughness=0.95)
    objs.append(flora.blob("Crown_Boots", (top.x, top.y, top.z + dia * 0.45), (dia * 1.5, dia * 1.5, dia * 1.6), boot, seed=seed, subdiv=3, rough=0.08))
    crown_c = top + Vector((0, 0, dia * 0.8))
    nf = P["fronds"]
    golden = math.pi * (3 - math.sqrt(5))
    if P["leaf"] == "pinnate":
        variants = [foliage.frond_mesh(t["leaf_len_ft"], max(30, int(P["pinnae_per_side"] * (0.6 + 0.4 * k))), P["pinna_len_in"], P["pinna_wid_in"],
                                       scale=k, arch=a, seed=seed + j, name=f"Frond_{sp}_{j}") for j, a in enumerate((0.08, 0.14, 0.2) if st == "sapling" else (0.3, 0.5, 0.72))]
    else:
        fan = foliage.palm_unit_mesh("fan", name=f"Leaf_{sp}", petiole_ft=P["petiole_ft"] * k, blade_dia_ft=P["blade_dia_ft"] * k, segments=P["segments"], res="mid")
        variants = [fan]
    groups = [[] for _ in variants]
    for i in range(nf):
        age = i / max(1, nf - 1)                               # 0 = newest (upright) .. 1 = oldest (drooping)
        if P["leaf"] == "pinnate":                             # nursery fronds stand up; grown fronds spread and droop
            el = math.radians(80 - 50 * age) if st == "sapling" else math.radians(48 - 80 * age)
        else:
            el = math.radians(72 - 75 * age)
        az = i * golden
        d = (math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el))
        p = crown_c + Vector((math.cos(az), math.sin(az), 0)) * dia * 0.35
        groups[min(len(variants) - 1, int(age * len(variants)))].append((tuple(p), d))
    for j, (me, fr) in enumerate(zip(variants, groups)):
        objs += foliage.scatter_sprigs(f"Foliage_Frond{j}", me, fr, leafm, seed + j)
    extra = {}
    if P["leaf"] == "pinnate" and st in ("mature", "old"):     # coconut cluster under the crown
        fruit = make_mat("Coconut_Fruit", (*P["fruit_rgb"], 1), roughness=0.55)
        fd = P["fruit_dia_in"] / 12
        for i in range(P["fruits"]):
            a = 2 * math.pi * i / P["fruits"] + R() * 0.4
            c = top + Vector((math.cos(a) * dia * 0.75, math.sin(a) * dia * 0.75, dia * 0.15 - fd * 0.4 * (i % 2)))
            objs.append(flora.blob(f"Fruit_{i:02d}", tuple(c), (fd, fd * 0.92, fd * 1.08), fruit, seed=seed + i, subdiv=3, rough=0.04))
        extra["fruits"] = P["fruits"]
    skirt = P.get("skirt_fronds", {}).get(st, 0)
    if skirt:                                                  # fan palm: dead leaves hang as a skirt below the crown
        # dead leaves fold shut and hang tight against the trunk: stub petiole, closed fan, stacked in layers
        dead_me = foliage.palm_unit_mesh("fan", name=f"Leaf_{sp}_dead", petiole_ft=0.35 * k, blade_dia_ft=P["blade_dia_ft"] * k,
                                         segments=P["segments"], res="mid", spread_deg=38)
        dead_me.materials.append(make_mat(f"Foliage_{sp}_dead", (*P["dead_rgb"], 1), roughness=0.9))
        layers = 3 if skirt < 20 else 4
        step = P["blade_dia_ft"] * k * 0.3
        fr = []
        for i in range(skirt):
            az = i * golden + 0.3
            layer = i % layers
            d = (math.cos(az) * 0.12, math.sin(az) * 0.12, -1.0)
            rad = dia * (0.55 + 0.08 * layer)
            p = top + Vector((math.cos(az) * rad, math.sin(az) * rad, dia * 0.3 - layer * step))
            fr.append((tuple(p), d))
        objs += foliage.scatter_sprigs("Foliage_Skirt", dead_me, fr, None, seed + 50)
        extra["skirt_fronds"] = skirt
    objs.append(add_empty("Socket_Base", (0, 0, 0)))
    for ob in objs:
        parent_to(ob, root)
    lean_x = path[-1][0]
    finish(root, aid, (max(dia * 1.3, abs(lean_x) + dia), dia * 1.3, z0 + th), (lean_x / 2, 0, (z0 + th) / 2))
    write_product_sheet(aid, {
        "factory": FACTORY, "species": sp, "stage": st, "mass_lb": round(t["mass_lb"], 1),
        "size": {kk: round(t[kk], 3) for kk in ("ct_ft", "oa_ft", "trunk_dia_in", "leaf_len_ft", "crown_w_ft", "slenderness", "crown_ratio")},
        "nursery": {"container": t["container"]} if "container" in t else None, **extra,
        "standards": ["ANSI Z60.1 palms (clear trunk / overall height)", "monocot constant trunk diameter",
                      "species frond/leaf sizes (landscape_standards.json palms)"]})


def _builder(aid):
    kind = PRODUCTS[aid][0]
    fn = {"leaf": lambda: build_leaf(aid), "palm": lambda: build_palm(aid), "palm_leaf": lambda: build_palm_leaf(aid)}.get(kind, lambda: build_tree(aid))
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} trees, palms + leaves.")


if __name__ == "__main__":
    main()
