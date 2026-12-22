"""
Hearth & Beam - retail line: packaged goods factory (golden rule G1, retail rules RT1-RT6).

One geometry product per container class in retail_standards.json (RT2): food / paint cans by US can-maker code (overall
diameter over the double seam x overall height), the 12 oz beverage can (211 body / 202 end x 413), PET bottles, folding
cartons, HDPE jugs, the molded-pulp egg carton and paper rolls. Food, drink, paper, cleaning and paint SKUs from every
make share these geometries as material variants (palette = make). Built in inches -> feet, origin at the base centre.
"""

import math
import os
import sys
import bpy  # noqa: F401  (Blender runtime)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_beveled_box, add_pillowy_box, add_cylinder, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target, pipe_route  # noqa: E402
from lathe import lathe  # noqa: E402
import retail_catalog  # noqa: E402
import standards  # noqa: E402

FACTORY = "packaged_goods"
IN = 1 / 12.0
SEAM_H, SEAM_OVER = 0.12, 0.045          # double seam height and its overhang past the can body (in)
WATER_OZ_PER_FLOZ = 1.043
LABEL_T = 0.03                           # printed panel thickness (in): thinner bevels lose smooth normals in the GLB
PRODUCTS = retail_catalog.geometry_products(FACTORY)


def _s(pts):
    return [(r * IN, z * IN) for r, z in pts]


def _ease(t):
    return 0.5 - 0.5 * math.cos(math.pi * t)


def _mats(p):
    make = p["makes"][0]
    pal = standards.retail()["makes"][make]["palette"]
    return {"label": make_mat(f"Label_{make}_Primary", tuple(pal[0]), roughness=0.45),
            "accent": make_mat(f"Label_{make}_Accent", tuple(pal[1]), roughness=0.45),
            "tin": make_mat("Metal_Tinplate", (0.82, 0.82, 0.80, 1.0), roughness=0.3, metallic=1.0),
            "alu": make_mat("Metal_Aluminum_Can", (0.86, 0.86, 0.88, 1.0), roughness=0.25, metallic=1.0),
            "pet": make_mat("Plastic_PET_Clear_Tint", (0.72, 0.84, 0.92, 1.0), roughness=0.15),
            "hdpe": make_mat("Plastic_HDPE_Natural", (0.94, 0.94, 0.91, 1.0), roughness=0.55),
            "board": make_mat("Paperboard_Printed", tuple(pal[0]), roughness=0.6),
            "pulp": make_mat("Molded_Pulp_Grey", (0.72, 0.70, 0.66, 1.0), roughness=0.9),
            "paper": make_mat("Paper_Tissue_White", (0.97, 0.97, 0.95, 1.0), roughness=0.85),
            "core": make_mat("Cardboard_Core", (0.62, 0.48, 0.32, 1.0), roughness=0.8)}


def can(p, m):
    """Three-piece can: double seams at both ends, beaded body, wrap label. Paint style: lid ring + wire bail."""
    D, H = p["d_in"], p["h_in"]
    R, rb = D / 2, D / 2 - SEAM_OVER
    end = [(0, 0.06), (rb * 0.86, 0.06), (rb * 0.90, 0.01), (R, 0.0), (R, SEAM_H), (rb, SEAM_H + 0.04)]
    top = [(rb, H - SEAM_H - 0.04), (R, H - SEAM_H), (R, H), (rb * 0.90, H - 0.01), (rb * 0.86, H - 0.06), (0, H - 0.06)]
    objs = [lathe("Body_Can_Shell", _s(end + top), m["tin"], segs=64)]
    z0, z1 = SEAM_H + 0.10, H - SEAM_H - 0.10
    objs.append(lathe("Label_Wrap", _s([(rb + 0.006, z0), (rb + 0.006, z1)]), m["label"], segs=64))
    objs.append(lathe("Label_Band", _s([(rb + 0.010, z0 + 0.55 * (z1 - z0)), (rb + 0.010, z0 + 0.75 * (z1 - z0))]), m["accent"], segs=64))
    if p.get("style") == "paint":
        bail_r, cz = R + 0.10, H * 0.80
        pts = [(bail_r * math.cos(math.radians(a)) * IN, 0.0, (cz + bail_r * 0.9 * math.sin(math.radians(a))) * IN) for a in range(0, 181, 12)]
        objs += pipe_route("Hardware_Bail_Handle", pts, 0.05 * IN, m["tin"], embed=0.0)
        for tag, sx in (("L", -1), ("R", 1)):
            objs.append(add_cylinder(f"Hardware_Bail_Ear_{tag}", 0.16 * IN, 0.12 * IN, (sx * (rb + 0.05) * IN, 0, cz * IN),
                                     rot_euler=(0, math.pi / 2, 0), mat=m["tin"]))
        top_h = cz + bail_r * 0.9 + 0.05
    else:
        top_h = H
    return objs, (D, D, max(H, top_h))


def bev_can(p, m):
    D, H, De = p["d_in"], p["h_in"], p["end_d_in"]
    R, re = D / 2, De / 2
    prof = [(0, 0.34), (R * 0.45, 0.27), (R * 0.68, 0.07), (R * 0.76, 0.0), (R * 0.86, 0.03), (R, 0.38), (R, H - 0.62)]
    prof += [(re + 0.04 + (R - re - 0.04) * (1 - _ease(i / 6)), H - 0.62 + 0.50 * i / 6) for i in range(1, 7)]
    prof += [(re + 0.05, H - 0.03), (re + 0.06, H), (re - 0.03, H), (re - 0.06, H - 0.07), (0, H - 0.07)]
    objs = [lathe("Body_Can_Aluminum", _s(prof), m["alu"], segs=64),
            lathe("Label_Print", _s([(R + 0.004, 0.50), (R + 0.004, H - 0.70)]), m["label"], segs=64),
            lathe("Label_Band", _s([(R + 0.007, H * 0.55), (R + 0.007, H * 0.70)]), m["accent"], segs=64),
            add_beveled_box("Hardware_Pull_Tab", (0.42 * IN, 0.72 * IN, 0.03 * IN), (0, 0.18 * IN, (H - 0.05) * IN), m["alu"],
                            bevel_width=0.01 * IN, segments=2)]
    return objs, (D, D, H)


def pet_bottle(p, m):
    D, H, Dn = p["d_in"], p["h_in"], p["neck_d_in"]
    R, rn = D / 2, Dn / 2
    neck_z = H - 0.62
    sh0, sh1 = 0.62 * H, neck_z - 0.35
    prof = [(0, 0.10), (0.45 * R, 0.0), (0.85 * R, 0.03), (R, 0.28), (R, sh0)]
    prof += [(rn + 0.08 + (R - rn - 0.08) * (1 - _ease(i / 10)), sh0 + (sh1 - sh0) * i / 10) for i in range(1, 11)]
    prof += [(rn, neck_z - 0.20), (rn * 1.28, neck_z - 0.16), (rn * 1.28, neck_z - 0.10), (rn, neck_z - 0.08), (rn, neck_z + 0.02)]
    cap = [(rn * 1.10, neck_z - 0.02), (rn * 1.14, neck_z + 0.05), (rn * 1.14, H - 0.05), (rn * 1.08, H), (0, H)]
    objs = [lathe("Body_Bottle_PET", _s(prof), m["pet"], segs=64),
            lathe("Hardware_Cap", _s(cap), m["accent"], segs=48),
            lathe("Label_Wrap", _s([(R + 0.006, 0.30 * H), (R + 0.006, 0.55 * H)]), m["label"], segs=64)]
    return objs, (D, D, H)


def box(p, m):
    w, d, h = p["w_in"], p["d_in"], p["h_in"]
    objs = [add_beveled_box("Body_Carton", (w * IN, d * IN, h * IN), (0, 0, h / 2 * IN), m["board"], bevel_width=0.04 * IN, segments=2),
            add_beveled_box("Label_Front_Panel", (w * 0.84 * IN, LABEL_T * IN, h * 0.58 * IN), (0, -(d / 2 + LABEL_T / 4) * IN, h * 0.52 * IN),
                            m["accent"], bevel_width=LABEL_T * 0.45 * IN, segments=3)]
    return objs, (w, d, h)


def jug(p, m):
    """HDPE jug: rounded body, neck + cap, hollow carry handle on the back corner."""
    w, d, h, cd = p["w_in"], p["d_in"], p["h_in"], p["cap_d_in"]
    cap_h = 0.55
    body_h = h - cap_h - 0.35
    body = m["hdpe"] if p.get("fl_oz", 0) >= 128 else m["label"]
    objs = [add_pillowy_box("Body_Jug", (w * IN, d * IN, body_h * IN), (0, 0, body_h / 2 * IN), body, bevel_width=min(w, d) * 0.16 * IN, segments=6)]
    nx, ny = -0.18 * w, -0.18 * d
    objs.append(add_cylinder("Body_Neck", cd * 0.42 * IN, 0.45 * IN, (nx * IN, ny * IN, (body_h + 0.18) * IN), mat=body))
    objs.append(add_cylinder("Hardware_Cap", cd / 2 * IN, cap_h * IN, (nx * IN, ny * IN, (body_h + 0.35 + cap_h / 2) * IN), mat=m["accent"]))
    cx, cy, cz, hr = 0.24 * w, 0.24 * d, body_h * 0.80, min(w, d) * 0.30
    u = (1 / math.sqrt(2), 1 / math.sqrt(2))
    pts = [((cx + u[0] * hr * math.cos(math.radians(a))) * IN, (cy + u[1] * hr * math.cos(math.radians(a))) * IN,
            (cz + hr * 0.9 * math.sin(math.radians(a))) * IN) for a in range(-40, 221, 20)]
    objs += pipe_route("Body_Handle", pts, 0.34 * IN, body, embed=0.0)
    objs.append(add_beveled_box("Label_Front_Panel", (w * 0.62 * IN, LABEL_T * IN, body_h * 0.40 * IN),
                                (0, -(d / 2 + LABEL_T / 4) * IN, body_h * 0.42 * IN), m["label"] if body is m["hdpe"] else m["accent"],
                                bevel_width=LABEL_T * 0.45 * IN, segments=3))
    top = max(body_h + 0.35 + cap_h, cz + hr * 0.9 + 0.34)
    return objs, (w, d, top)


def carton(p, m):
    """Molded-pulp egg carton: 6 x 2 cups under a rim, domed lid on top."""
    w, d, h = p["w_in"], p["d_in"], p["h_in"]
    nx, ny = p["cells"]
    cw = min(w / nx, d / ny)
    cup_h, rim_t = 0.46 * h, 0.08
    objs = []
    for i in range(nx):
        for j in range(ny):
            x, y = -w / 2 + cw * (i + 0.5), -d / 2 + (d / ny) * (j + 0.5)
            objs.append(lathe(f"Body_Cup_{i}{j}", _s([(0, 0), (0.30 * cw, 0.0), (0.44 * cw, cup_h * 0.55), (0.49 * cw, cup_h + 0.02), (0, cup_h + 0.02)]),
                              m["pulp"], location=(x * IN, y * IN, 0.0)))
    objs.append(add_beveled_box("Body_Rim", (w * IN, d * IN, rim_t * IN), (0, 0, (cup_h + rim_t / 2) * IN), m["pulp"], bevel_width=0.02 * IN, segments=2))
    lid_h = h - cup_h - rim_t
    objs.append(add_pillowy_box("Body_Lid", (w * 0.99 * IN, d * 0.99 * IN, lid_h * IN), (0, 0, (cup_h + rim_t + lid_h / 2 - 0.01) * IN),
                                m["pulp"], bevel_width=lid_h * 0.45 * IN, segments=5))
    objs.append(add_beveled_box("Label_Lid", (w * 0.70 * IN, d * 0.60 * IN, LABEL_T * IN), (0, 0, (h - LABEL_T / 4) * IN), m["label"],
                                bevel_width=LABEL_T * 0.45 * IN, segments=3))
    return objs, (w, d, h)


def roll(p, m):
    w, od, core = p["w_in"], p["od_in"], p["core_d_in"]
    R, rc = od / 2, core / 2
    objs = [lathe("Body_Roll", _s([(rc, 0.02), (R - 0.10, 0.02), (R, 0.10), (R, w - 0.10), (R - 0.10, w - 0.02), (rc, w - 0.02)]),
                  m["paper"], segs=64, closed=True),
            lathe("Body_Core", _s([(rc - 0.06, 0.0), (rc + 0.02, 0.0), (rc + 0.02, w), (rc - 0.06, w)]), m["core"], segs=64, closed=True),
            lathe("Label_Wrap", _s([(R - 0.02, 0.30 * w), (R + 0.015, 0.30 * w), (R + 0.015, 0.70 * w), (R - 0.02, 0.70 * w)]),
                  m["label"], segs=64, closed=True)]
    return objs, (od, od, w)


KINDS = {"can": can, "bev_can": bev_can, "pet_bottle": pet_bottle, "box": box, "jug": jug, "carton": carton, "roll": roll}


def build_package(aid):
    p = PRODUCTS[aid]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = _mats(p)
    objs, (sx, sy, sz) = KINDS[p["kind"]](p, m)
    sockets = [add_empty("Socket_ShelfBase", (0, 0, 0)), add_empty("Socket_StackTop", (0, 0, sz * IN))]
    for o in objs + sockets:
        parent_to(o, root)
    finish(root, aid, (sx * IN, sy * IN, sz * IN), (0, 0, sz / 2 * IN))
    rep = p["rep"]
    net_oz = rep.get("net_oz") or (rep.get("fl_oz", 0) * WATER_OZ_PER_FLOZ)
    write_product_sheet(aid, {
        "factory": FACTORY, "kind": p["kind"], "mass_lb": round(net_oz / 16, 3) if net_oz else None,
        "dims_in": {"w": sx, "d": sy, "h": sz}, "container": {k: v for k, v in p.items() if k not in ("skus", "makes", "rep", "factory")},
        "interfaces": {"shelf_footprint_in": [sx, sy], "stackable": p["kind"] in ("can", "box", "carton", "roll")},
        "variants": {"skus": p["skus"], "makes": retail_catalog.palettes(aid)},
        "standards": ["US can-maker codes" if p["kind"] in ("can", "bev_can") else "typical US retail packaging"]})


def _builder(aid):
    fn = lambda: build_package(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} container products.")


if __name__ == "__main__":
    main()
