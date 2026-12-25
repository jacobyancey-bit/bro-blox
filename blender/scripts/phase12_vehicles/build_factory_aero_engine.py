"""
Hearth & Beam - aero engine factory (industrial.aerospace line; golden rule G1, night backlog "aerospace").

Light-aircraft engines by class from assets/standards/aero_standards.json "engines": envelope dims, dry weight,
cylinder layout and the prop diameter the class swings. The block is aero_parts.engine_block(), the same part the
airframe factory installs on the pusher ultralight (reuse rule R); a short prop-flange stub marks Socket_Prop.
Game frame: feet, +Z up; origin = prop flange centre, crank along Y, flange facing forward (-Y).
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
import aero  # noqa: E402
import aero_parts as ap  # noqa: E402

FACTORY = "aero_engine"
PRODUCTS = {"aero_eng_flat4_100": "flat4_100", "aero_eng_flat4_180": "flat4_180", "aero_eng_twin_2stroke_50": "twin_2stroke_50"}
IN = 1 / 12.0


def build_engine(aid):
    key = PRODUCTS[aid]
    e = aero.spec()["engines"][key]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    case = make_mat("Alloy_Crankcase", (0.55, 0.56, 0.58, 1), roughness=0.45, metallic=0.6)
    cyl = make_mat("Steel_Cylinder", (0.18, 0.18, 0.19, 1), roughness=0.4, metallic=0.7)
    dark = make_mat("Engine_Dark", (0.1, 0.1, 0.11, 1), roughness=0.5, metallic=0.4)
    objs = ap.engine_block("Engine", key, (0, 0, 0), case, cyl, dark)
    w, l, h = (v * IN for v in e["dims_in"])
    users = [a for a, ac in aero.spec()["aircraft"].items() if ac["engine"] == key]
    for name, loc in (("Socket_Prop", (0, -l * 0.16, 0)), ("Anchor_Mount", (0, l * 1.0, 0))):
        objs.append(add_empty(name, loc))
    for ob in objs:
        parent_to(ob, root)
    finish(root, aid, (w, l * 1.1, h), (0, l * 0.5, 0))
    write_product_sheet(aid, {
        "factory": FACTORY, "class": key, "name": e["name"], "hp": e["hp"], "mass_lb": e["dry_lb"],
        "interfaces": {"prop_in": e["prop_in"], "fits_aircraft": users, "dims_in": e["dims_in"]},
        "standards": ["engine envelope + dry weight by class", "prop diameter by power class"]})


def _builder(aid):
    fn = lambda: build_engine(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} engines.")


if __name__ == "__main__":
    main()
