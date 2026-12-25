"""
Hearth & Beam - landing gear factory (industrial.aerospace line; golden rule G1, night backlog "aerospace").

Aircraft wheels by TRA tire size from assets/standards/aero_standards.json "tires" (OD, section width, rim) and a
spring-steel main gear leg carrying the 5.00-5 wheel. Tire + rim are aero_parts.wheel(), the same part the airframe
factory mounts (reuse rule R); a brake disc and axle complete the wheel assembly.
Game frame: feet, +Z up; origin = ground contact under the wheel, axle along X.
"""

import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to, add_cylinder  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
import aero  # noqa: E402
import aero_parts as ap  # noqa: E402

FACTORY = "landing_gear"
PRODUCTS = {"aero_gear_wheel_500_5": ("500_5", False), "aero_gear_wheel_600_6": ("600_6", False),
            "aero_gear_main_spring_500_5": ("500_5", True)}
IN = 1 / 12.0


def build_gear(aid):
    tire, leg = PRODUCTS[aid]
    t = aero.spec()["tires"][tire]
    R, W = t["od_in"] / 2 * IN, t["w_in"] * IN
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    rubber = make_mat("Tire_Rubber", (0.05, 0.05, 0.05, 1), roughness=0.85)
    rim = make_mat("Alloy_Rim", (0.7, 0.71, 0.73, 1), roughness=0.3, metallic=0.85)
    steel = make_mat("Steel_Gear", (0.3, 0.31, 0.33, 1), roughness=0.4, metallic=0.7)
    objs = ap.wheel("Wheel", tire, (0, 0, R), rubber, rim)
    disc_r = t["rim_in"] / 2 * IN * 0.95
    objs.append(add_cylinder("Brake_Disc", disc_r, 0.03, (W * 0.5 + 0.04, 0, R), (0, math.pi / 2, 0), steel, 40))
    objs.append(add_cylinder("Brake_Caliper", 0.09, 0.14, (W * 0.5 + 0.07, -disc_r * 0.7, R + disc_r * 0.55), (0, math.pi / 2, 0), steel, 32))
    objs.append(add_cylinder("Axle", 0.06, W + 0.35, (0.05, 0, R), (0, math.pi / 2, 0), steel, 32))
    size, center = (W + 0.4, 2 * R, 2 * R), (0.05, 0, R)
    hub = None
    if leg:                                                    # spring-steel leg rising inboard to the fuselage hub
        hub = (W * 0.5 + 1.9, 0, R + 1.45)
        objs.append(ap.spring_leg("Gear_SpringLeg", hub, (W * 0.5 + 0.12, 0, R), steel))
        objs.append(add_empty("Anchor_Mount", hub))
        size, center = (W + 2.2, 2 * R, R + 1.6), ((W + 2.2) / 2 - W * 0.5, 0, (R + 1.6) / 2)
    objs.append(add_empty("Socket_Axle", (0, 0, R)))
    for ob in objs:
        parent_to(ob, root)
    finish(root, aid, size, center)
    users = [a for a, ac in aero.spec()["aircraft"].items() if ac["tire"] == tire]
    mass = round(0.9 * t["od_in"] * t["w_in"] / 10 + (11.0 if leg else 0.0), 1)   # tire+tube+wheel ~ size class; leg ~11 lb
    write_product_sheet(aid, {
        "factory": FACTORY, "tire": tire, "mass_lb": mass,
        "interfaces": {"od_in": t["od_in"], "w_in": t["w_in"], "rim_in": t["rim_in"], "fits_aircraft": users,
                       "leg_hub_ft": [round(v, 3) for v in hub] if hub else None},
        "standards": ["TRA aircraft tire sizes (5.00-5, 6.00-6)"]})


def _builder(aid):
    fn = lambda: build_gear(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} gear parts.")


if __name__ == "__main__":
    main()
