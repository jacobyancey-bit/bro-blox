"""
Hearth & Beam - retail line: batteries factory (golden rule G1, retail rules RT1-RT6).

One geometry product per IEC 60086 size (ret_batt_<size>): cylinder cells (AA, AAA, C, D), the 9 V prism with snap
terminals, the CR2032 coin. Every chemistry / make SKU maps onto it as a material variant (RT2). Dimensions in mm from
retail_standards.json, built in inches -> feet. Origin at the centre of the negative end, positive terminal up (+Z).
"""

import os
import sys
import bpy  # noqa: F401  (Blender runtime)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_beveled_box, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
from lathe import lathe  # noqa: E402
import retail_catalog  # noqa: E402
import standards  # noqa: E402

FACTORY = "batteries"
IN = 1 / 12.0
MM = 1 / 25.4
PRODUCTS = retail_catalog.geometry_products(FACTORY)


def _s(pts):
    return [(r * IN, z * IN) for r, z in pts]


def build_battery(aid):
    p = PRODUCTS[aid]
    make = p["makes"][0]
    pal = standards.retail()["makes"][make]["palette"]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    metal = make_mat("Metal_Nickel_Steel", (0.80, 0.80, 0.78, 1.0), roughness=0.25, metallic=1.0)
    wrap = make_mat(f"Label_{make}_Primary", tuple(pal[0]), roughness=0.45)
    band = make_mat(f"Label_{make}_Accent", tuple(pal[1]), roughness=0.45)
    objs, sockets = [], []
    h = p["h_in"]
    if p["shape"] == "cylinder":
        r = p["d_in"] / 2
        nub_r, nub_h = 0.38 * r, 0.02 * h                      # positive button ~ 0.38 D (IEC 60086-2 figure)
        objs += [lathe("Hardware_Negative_End", _s([(0, 0), (0.80 * r, 0), (0.83 * r, 0.02 * h), (0, 0.02 * h)]), metal),
                 lathe("Body_Wrapper", _s([(0.90 * r, 0.012 * h), (r, 0.035 * h), (r, 0.95 * h), (0.93 * r, 0.975 * h)]), wrap),
                 lathe("Body_Wrapper_Band", _s([(r * 1.004, 0.62 * h), (r * 1.004, 0.84 * h)]), band),
                 lathe("Hardware_Positive_Cap", _s([(0.91 * r, 0.965 * h), (0.86 * r, h - nub_h), (nub_r * 1.05, h - nub_h),
                                                   (nub_r, h - nub_h * 0.3), (nub_r * 0.9, h), (0, h)]), metal)]
        sockets += [add_empty("Socket_Terminal_Neg", (0, 0, 0)), add_empty("Socket_Terminal_Pos", (0, 0, h * IN))]
        size, center = (2 * r * IN, 2 * r * IN, h * IN), (0, 0, h / 2 * IN)
    elif p["shape"] == "prism":
        sz = standards.retail()["batteries"]["sizes"][p["size"]]
        w, d = p["w_in"], p["d_in"]
        term_h = 0.14
        body_h = h - term_h
        objs.append(add_beveled_box("Body_Wrapper", (w * IN, d * IN, body_h * IN), (0, 0, body_h / 2 * IN), wrap,
                                    bevel_width=0.06 * IN, segments=3))
        objs.append(add_beveled_box("Body_Wrapper_Band", (w * 1.01 * IN, d * 1.01 * IN, body_h * 0.22 * IN),
                                    (0, 0, body_h * 0.62 * IN), band, bevel_width=0.05 * IN, segments=3))
        half = sz["snap_spacing_mm"] * MM / 2
        objs.append(lathe("Hardware_Terminal_Pos", _s([(0.11, 0), (0.11, term_h * 0.6), (0.09, term_h * 0.8), (0.10, term_h), (0, term_h)]),
                          metal, location=(-half * IN, 0, (body_h - 0.01) * IN)))
        objs.append(lathe("Hardware_Terminal_Neg", _s([(0.16, 0), (0.16, term_h), (0.10, term_h), (0.10, term_h * 0.7), (0, term_h * 0.7)]),
                          metal, location=(half * IN, 0, (body_h - 0.01) * IN)))
        sockets += [add_empty("Socket_Terminal_Pos", (-half * IN, 0, h * IN)), add_empty("Socket_Terminal_Neg", (half * IN, 0, h * IN))]
        size, center = (w * IN, d * IN, h * IN), (0, 0, h / 2 * IN)
    else:                                                          # coin cell: + can on top, - cap below, gasket between
        r = p["d_in"] / 2
        objs.append(lathe("Hardware_Negative_Cap", _s([(0, 0), (0.84 * r, 0), (0.87 * r, 0.25 * h), (0, 0.25 * h)]), metal))
        objs.append(lathe("Body_Gasket", _s([(0.86 * r, 0.18 * h), (0.95 * r, 0.20 * h), (0.95 * r, 0.34 * h), (0.86 * r, 0.34 * h)]),
                          make_mat("Plastic_Gasket_Black", (0.04, 0.04, 0.04, 1.0), roughness=0.5), closed=True))
        objs.append(lathe("Hardware_Positive_Can", _s([(0.93 * r, 0.26 * h), (r, 0.36 * h), (r, 0.90 * h), (0.96 * r, h), (0, h)]), metal))
        sockets += [add_empty("Socket_Terminal_Neg", (0, 0, 0)), add_empty("Socket_Terminal_Pos", (0, 0, h * IN))]
        size, center = (2 * r * IN, 2 * r * IN, h * IN), (0, 0, h / 2 * IN)
    for o in objs + sockets:
        parent_to(o, root)
    finish(root, aid, size, center)
    rep = p["rep"]
    write_product_sheet(aid, {
        "factory": FACTORY, "kind": "battery", "size": p["size"], "mass_lb": round(rep["mass_g"] / 453.592, 4),
        "dims_in": {k: v for k, v in p.items() if k.endswith("_in")},
        "interfaces": {"cell_size": p["size"], "iec": rep["iec"], "nominal_v": rep["v"]},
        "variants": {"skus": p["skus"], "makes": retail_catalog.palettes(aid)},
        "standards": ["IEC 60086-2"]})


def _builder(aid):
    fn = lambda: build_battery(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} cell products.")


if __name__ == "__main__":
    main()
