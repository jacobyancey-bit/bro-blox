"""
Hearth & Beam - rock factory (commercial.landscaping line; golden rule G1, night backlog "landscaping").

Pebbles, cobbles, boulders and an outcrop slab from assets/standards/landscape_standards.json "rocks": each rock's
intermediate (b) axis is its Wentworth grain-size class value (pebble 4-64 mm, cobble 64-256 mm, boulder > 256 mm), the
long/short axes follow the class shape ratio, and mass = volume x granite bulk density (165 lb/ft^3)
(_shared/landscape.rock). Shapes: rounded (water-worn), angular (fractured ridges, still smooth-shaded), slab (outcrop).
Built with flora.blob; boulders sit on a flattened underside. Game frame: feet, +Z up; origin on the ground at the centre.
"""

import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
import flora  # noqa: E402
import landscape  # noqa: E402

FACTORY = "rocks"
PRODUCTS = {
    "land_rock_pebble_40mm": "pebble_40mm", "land_rock_cobble_150mm": "cobble_150mm",
    "land_rock_cobble_220mm_angular": "cobble_220mm_angular", "land_rock_boulder_450mm": "boulder_450mm",
    "land_rock_boulder_1m": "boulder_1m", "land_rock_boulder_2m": "boulder_2m", "land_rock_outcrop_3m": "outcrop_3m",
}
SHAPE = {"rounded": {"rough": 0.07, "freq": 1.1, "angular": 0.0, "subdiv": 4, "color": (0.58, 0.56, 0.53)},
         "angular": {"rough": 0.16, "freq": 1.4, "angular": 0.55, "subdiv": 4, "color": (0.5, 0.49, 0.47)},
         "slab": {"rough": 0.12, "freq": 1.2, "angular": 0.4, "subdiv": 5, "color": (0.46, 0.45, 0.43)}}


def build_rock(aid):
    rid = PRODUCTS[aid]
    k = landscape.rock(rid)
    sh = SHAPE[k["shape"]]
    seed = sum(ord(c) for c in aid)
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    stone = make_mat(f"Stone_{k['shape']}", (*sh["color"], 1), roughness=0.85 if k["shape"] != "rounded" else 0.6)
    a, b, c = k["axes_ft"]
    sink = 0.12 if k["class"] == "boulder" else 0.04              # boulders bed into the soil a little
    zc = c / 2 * (1 - 2 * sink)
    ob = flora.blob("Stone_Body", (0, 0, zc), (a, b, c), stone, seed=seed, subdiv=sh["subdiv"], rough=sh["rough"],
                    freq=sh["freq"], angular=sh["angular"], flat_bottom=-zc if k["class"] != "pebble" else None)
    objs = [ob, add_empty("Socket_Base", (0, 0, 0))]
    if k["shape"] == "slab":                                      # weathering: a lichen patch on the top
        lichen = make_mat("Lichen", (0.55, 0.6, 0.38, 1), roughness=0.9)
        objs.append(flora.blob("Stone_Lichen", (a * 0.12, b * 0.05, zc + c * 0.44), (a * 0.35, b * 0.3, c * 0.08), lichen,
                               seed=seed + 3, subdiv=3, rough=0.2, freq=2.0))
    for o in objs:
        parent_to(o, root)
    h = zc + c / 2
    finish(root, aid, (a, b, h), (0, 0, h / 2))
    write_product_sheet(aid, {
        "factory": FACTORY, "rock": rid, "class": k["class"], "shape": k["shape"], "mass_lb": round(k["mass_lb"], 2),
        "axes_ft": [round(x, 4) for x in k["axes_ft"]], "b_axis_mm": k["b_mm"], "wentworth_mm": k["class_mm"],
        "standards": ["Wentworth (1922) grain-size scale (b axis)", "granite bulk density 165 lb/ft^3"]})


def _builder(aid):
    fn = lambda: build_rock(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} rocks.")


if __name__ == "__main__":
    main()
