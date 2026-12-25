"""
Hearth & Beam - linen factory (residential soft goods; golden rule G1, retail rules RT1-RT6, night backlog "linen").

One catalog-driven factory for bed, bath, window, floor and table textiles. Every size comes from
retail_standards.json "linen" (US mattress / pillow / towel / curtain / rug / tablecloth classes) through
retail_catalog: sheets and duvets are derived from the mattress they fit, mass = fabric GSM x area. One geometry per
standard size class; makes x colorways are material variants (RT2).
Shapes are parametric: folded retail stacks (sheets, duvets, tablecloths), a sewn two-panel pillow surface, folded
towel stacks, a gathered curtain panel with rod pocket, a bound rug. Built in inches -> feet, origin at the base
centre (curtain: rod line centre).
"""

import math
import os
import sys
import bmesh
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to, _apply_smooth_weighted_normals  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
import retail_catalog  # noqa: E402

FACTORY = "linen"
IN = 1 / 12.0
PRODUCTS = retail_catalog.geometry_products(FACTORY)


def _rng(seed):
    """Deterministic jitter (same product -> same geometry every build)."""
    state = [seed & 0xFFFFFFFF or 1]

    def nxt():
        state[0] = (1103515245 * state[0] + 12345) & 0x7FFFFFFF
        return state[0] / 0x7FFFFFFF - 0.5
    return nxt


def _obj(name, bm, mat):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if mat:
        me.materials.append(mat)
    _apply_smooth_weighted_normals(ob)
    return ob


def soft_slab(name, w, d, t, mat, loc=(0, 0, 0), rot_z=0.0, round_in=None, segs=4):
    """Fabric slab (inches): a box whose edges roll over like folded cloth (bevel = most of the thickness)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= w
        v.co.y *= d
        v.co.z *= t
    r = min(round_in if round_in is not None else t * 0.45, t * 0.48, w * 0.2, d * 0.2)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=segs, profile=0.5, affect="EDGES", clamp_overlap=True)
    ob = _obj(name, bm, mat)
    ob.scale = (IN, IN, IN)
    ob.location = (loc[0] * IN, loc[1] * IN, (loc[2] + t / 2) * IN)
    ob.rotation_euler = (0, 0, rot_z)
    return ob


def folded_stack(prefix, fold_w, fold_d, layers, layer_t, mat, seed):
    """A retail fold: `layers` slightly offset folds of one cloth, visible as soft ridges on the open side."""
    j = _rng(seed)
    objs, z = [], 0.0
    for i in range(layers):
        objs.append(soft_slab(f"{prefix}_Fold_{i:02d}", fold_w + 0.25 * j(), fold_d + 0.25 * j(), layer_t, mat,
                              (0.12 * j(), 0.12 * j(), z), rot_z=0.006 * j(), round_in=layer_t * 0.32))
        z += layer_t * 0.97                                   # folds press flat on each other; only the fold edges roll
    return objs, z


def pillow(name, w, l, loft, mat, n=24):
    """Two sewn panels: z = +-loft/2 * (1-|x/a|^p)(1-|y/b|^p), sharing the seam ring (closed, manifold)."""
    a, b, p = l / 2, w / 2, 2.6
    bm = bmesh.new()
    grid_top, grid_bot = {}, {}
    for i in range(n + 1):
        for k in range(n + 1):
            x, y = -a + 2 * a * i / n, -b + 2 * b * k / n
            h = loft / 2 * (1 - abs(x / a) ** p) * (1 - abs(y / b) ** p)
            edge = i in (0, n) or k in (0, n)
            top = bm.verts.new((x, y, loft / 2 + h * 0.98))
            grid_top[i, k] = top
            grid_bot[i, k] = top if edge else bm.verts.new((x, y, loft / 2 - h))
    for i in range(n):
        for k in range(n):
            bm.faces.new([grid_top[i, k], grid_top[i + 1, k], grid_top[i + 1, k + 1], grid_top[i, k + 1]])
            q = [grid_bot[i, k], grid_bot[i, k + 1], grid_bot[i + 1, k + 1], grid_bot[i + 1, k]]
            if len({id(v) for v in q}) == 4:
                bm.faces.new(q)
            else:  # corner quad collapsed onto the seam: triangulate what is left
                uniq = []
                for v in q:
                    if v not in uniq:
                        uniq.append(v)
                if len(uniq) == 3:
                    bm.faces.new(uniq)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    ob = _obj(name, bm, mat)
    ob.scale = (IN, IN, IN)
    return ob


def rug_slab(name, l, w, pile, mat, seed, ripple_in=0.25, cell_in=3.0):
    """A rug lying on the floor: a closed grid slab whose whole body follows a gentle ripple (a real rug never lies dead
    flat: ~1/4 in over 2-3 ft waves) with a faint pile undulation on top; edges roll down to the binding."""
    nx, ny = max(8, int(l / cell_in)), max(8, int(w / cell_in))
    ph = [(seed % 97) / 15.0, (seed % 89) / 13.0]
    bm = bmesh.new()
    top, bot = {}, {}
    for i in range(nx + 1):
        for k in range(ny + 1):
            x, y = -l / 2 + l * i / nx, -w / 2 + w * k / ny
            edge = min(i, nx - i, k, ny - k)
            roll = min(1.0, edge / 1.5)                       # binding rolls down at the edge
            rip = ripple_in * (0.6 * math.sin(x * 2 * math.pi / 30 + ph[0]) * math.sin(y * 2 * math.pi / 26 + ph[1]) + 0.4)
            nap = 0.035 * math.sin(x * 1.7 + y * 0.9) * math.sin(y * 2.3 - x * 0.4)
            top[i, k] = bm.verts.new((x, y, rip + pile * (0.55 + 0.45 * roll) + nap * roll))
            bot[i, k] = bm.verts.new((x, y, rip * 0.9))
    for i in range(nx):
        for k in range(ny):
            bm.faces.new([top[i, k], top[i + 1, k], top[i + 1, k + 1], top[i, k + 1]])
            bm.faces.new([bot[i, k], bot[i, k + 1], bot[i + 1, k + 1], bot[i + 1, k]])
    ring = [(i, 0) for i in range(nx)] + [(nx, k) for k in range(ny)] + [(i, ny) for i in range(nx, 0, -1)] + \
           [(0, k) for k in range(ny, 0, -1)]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        bm.faces.new([top[a], bot[a], bot[b], top[b]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    ob = _obj(name, bm, mat)
    ob.scale = (IN, IN, IN)
    return ob


def curtain_panel(name, width, length, pocket, mat, pleats=7, nx=96, nz=24):
    """Gathered panel hanging from a rod: flat width gathered to ~55%, pleat depth growing toward the hem."""
    span = width * 0.55
    amp0 = span / pleats * 0.35
    t = 0.06
    bm = bmesh.new()
    rows = []
    for kz in range(nz + 1):
        z = -length * kz / nz
        amp = amp0 * (0.8 + 0.5 * kz / nz)
        row = []
        for ix in range(nx + 1):
            x = -span / 2 + span * ix / nx
            y = amp * math.sin(2 * math.pi * pleats * ix / nx)
            row.append((bm.verts.new((x, y - t / 2, z)), bm.verts.new((x, y + t / 2, z))))
        rows.append(row)
    for kz in range(nz):
        for ix in range(nx):
            a, b2, c, d = rows[kz][ix], rows[kz][ix + 1], rows[kz + 1][ix + 1], rows[kz + 1][ix]
            bm.faces.new([a[0], b2[0], c[0], d[0]])
            bm.faces.new([d[1], c[1], b2[1], a[1]])
    for kz in range(nz):                                    # side hems
        for ix in (0, nx):
            a, d = rows[kz][ix], rows[kz + 1][ix]
            bm.faces.new([a[0], d[0], d[1], a[1]] if ix == 0 else [a[1], d[1], d[0], a[0]])
    for kz in (0, nz):                                      # top / bottom hems
        for ix in range(nx):
            a, b2 = rows[kz][ix], rows[kz][ix + 1]
            bm.faces.new([a[1], b2[1], b2[0], a[0]] if kz == 0 else [a[0], b2[0], b2[1], a[1]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    ob = _obj(name, bm, mat)
    ob.scale = (IN, IN, IN)
    return ob, span, amp0 * 1.3


def build_item(aid):
    p = PRODUCTS[aid]
    rep = p["rep"]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    seed = sum(ord(c) * (i + 1) for i, c in enumerate(aid))
    rough = {"linen": 0.95, "sateen": 0.62, "percale": 0.85}.get(rep["weave"], 0.9)
    cloth = make_mat(f"Fabric_{rep['fiber']}_{rep['colorway']}", tuple(rep["rgba"]), roughness=rough)
    pal = retail_catalog.palettes(aid)
    accent = make_mat("Accent_Band", tuple(next(iter(pal.values()))[1]), roughness=0.55)
    objs, sockets = [], []
    cat = p["category"]
    if cat in ("sheet_set", "duvet", "tablecloth"):
        fw, fd = p["fold_in"]
        layer_t = {"sheet_set": 0.32, "duvet": 1.1, "tablecloth": 0.22}[cat]
        objs, h = folded_stack("Body", fw, fd, p["layers"], layer_t, cloth, seed)
        if cat != "duvet":   # retail card band around the fold
            objs.append(soft_slab("Accent_Band", 3.2, fd + 0.5, h + 0.3, accent, (fw * 0.18, 0, -0.15), round_in=0.12, segs=3))
        size, center = (fw + 0.6, fd + 0.6, h + 0.3), (0, 0, (h + 0.3) / 2)
        sockets = [("Socket_Shelf", (0, 0, 0))]
    elif cat == "pillow":
        w, l = p["pillow_in"]
        objs = [pillow("Body_Pillow", w, l, p["loft_in"], cloth)]
        size, center = (l, w, p["loft_in"] * 1.05), (0, 0, p["loft_in"] / 2)
        sockets = [("Socket_Rest", (0, 0, 0)), ("Socket_Head", (0, 0, p["loft_in"]))]
    elif cat == "towel":
        fw, fd = p["folded_in"]
        t = p["fold_layers"] * 0.13
        z = 0.0
        j = _rng(seed)
        for i in range(p["stack"]):
            objs.append(soft_slab(f"Body_Towel_{i}", fd + 0.2 * j(), fw + 0.2 * j(), t, cloth, (0.25 * j(), 0.25 * j(), z),
                                  round_in=t * 0.46, segs=5))
            objs.append(soft_slab(f"Accent_Dobby_{i}", fd * 0.98, 0.9, t * 0.18, accent, (0.0, fw / 2 - 1.6, z + t * 0.88),
                                  round_in=0.05, segs=2))
            # folded hem at the opposite end (~0.5 in, turned twice)
            objs.append(soft_slab(f"Trim_Hem_{i}", fd * 0.99, 0.5, t * 0.12, cloth, (0.0, -fw / 2 + 0.45, z + t * 0.9),
                                  round_in=0.04, segs=2))
            z += t * 0.95
        size, center = (fd + 0.5, fw + 0.5, z), (0, 0, z / 2)
        sockets = [("Socket_Shelf", (0, 0, 0))]
    elif cat == "curtain":
        width, length = p["panel_in"]
        panel, span, depth = curtain_panel("Body_Panel", width, length, p["rod_pocket_in"], cloth)
        objs = [panel, soft_slab("Body_RodPocket", span, depth * 2 + 0.4, p["rod_pocket_in"], cloth,
                                 (0, 0, -p["rod_pocket_in"]), round_in=0.6, segs=4)]
        size, center = (span, depth * 2 + 0.4, length), (0, 0, -length / 2)
        sockets = [("Socket_Rod", (0, 0, -p["rod_pocket_in"] / 2))]
    elif cat == "rug":
        w, l = p["rug_in"]
        pile = p["pile_in"]
        border = min(w, l) * 0.06
        field = rug_slab("Body_Field", l - 2 * border, w - 2 * border, pile, cloth, seed)
        field.location.z = 0.02 * IN                          # field pile stands just proud of the binding
        objs = [field, rug_slab("Binding_Border", l, w, pile * 0.5, accent, seed)]   # binding sits below the pile
        size, center = (l, w, pile + 0.12), (0, 0, (pile + 0.12) / 2)
        sockets = [("Socket_Floor", (0, 0, 0))]
    else:
        raise ValueError(f"unknown linen category {cat}")
    for name, loc in sockets:
        objs.append(add_empty(name, tuple(v * IN for v in loc)))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, tuple(v * IN for v in size), tuple(v * IN for v in center))
    write_product_sheet(aid, {
        "factory": FACTORY, "category": cat, "size": p["size"], "fiber": rep["fiber"], "weave": rep["weave"],
        "mass_lb": p["mass_lb"], "gsm": p["gsm"], "area_m2": p["area_m2"],
        "dims_in": {"w": round(size[0], 2), "d": round(size[1], 2), "h": round(size[2], 2)},
        "interfaces": {k: p[k] for k in ("fits_mattress_in", "fitted_in", "flat_in", "cover_in", "pillow_in", "panel_in",
                                         "rug_in", "cloth_in") if k in p},
        "variants": {"skus": p["skus"], "makes": pal},
        "standards": ["US mattress sizes (ISPA)", "US bedding / towel / window / rug / tablecloth retail classes", "GSM x area"]})


def _builder(aid):
    fn = lambda: build_item(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} linen products.")


if __name__ == "__main__":
    main()
