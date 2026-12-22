"""
Hearth & Beam - tire & wheel factory (golden rule G1; shared kit _shared/tires.py, K1). Fictional make only (L2):
sidewalls carry the plant's own "HB TRAILGRIP" line. Sizes, tread classes, valves, rim styles, fitment:
assets/standards/tire_standards.json. Tread blocks come from _shared/tread_layout.py - the same layout that draws the
tread reference images (assets/standards/tire_treads/<class>.png, `python scripts/tire_refs.py`), which the depth audit
uses as the image approval standard (tread void ratio + edge density of the built tire vs the reference).

Frame: axle along Y, outboard face toward -Y (front view = wheel face), contact patch on z = 0, origin under the
axle. Products: tires alone (tread, wear bars, sidewall lettering + rim protector, whitewall / sidebiters by class),
rims alone (barrel with drop centre + flanges, face/spokes by style, hub, lug nuts on the standard bolt circle,
centre cap, valve stem), and fitted wheels (rim + tire, fitment checked - rim diameter = tire bead, rim width within
70-92 % of the section width).

ID TABLE (script_declares_asset needs the literals):
  "tire_highway_rib_205_55r16" "tire_all_season_215_55r17" "tire_touring_directional_225_45r17"
  "tire_performance_asym_245_40r18" "tire_winter_205_55r16" "tire_lt_all_terrain_265_70r17"
  "tire_lt_mud_terrain_35x12_50r17" "tire_vintage_whitewall_215_75r14_e1950" "tire_trailer_st_205_75r15"
  "rim_steel_vent_16x6_5x114" "rim_steel_hubcap_16x6_5x114" "rim_alloy_5spoke_17x7_5x114"
  "rim_alloy_split5_18x8_5x120" "rim_alloy_mesh_17x7_5x112" "rim_alloy_turbine_17x7_5x100"
  "rim_truck_6lug_17x8_6x139" "rim_beadlock_17x9_6x139" "rim_wire_vintage_14x6_5x114_e1950"
  "rim_trailer_modular_15x6_5x114" "wheel_sedan_highway_16" "wheel_winter_steel_16" "wheel_mesh_all_season_17"
  "wheel_sport_directional_17" "wheel_turbine_touring_17" "wheel_performance_18" "wheel_truck_all_terrain_17"
  "wheel_offroad_mud_17" "wheel_vintage_whitewall_14_e1950" "wheel_trailer_15"
"""

import os
import sys

import bpy  # noqa: F401

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
import tires as TK  # noqa: E402

FACTORY = "tires"
IN = 1 / 12.0
IDS = list(TK.STD["tires"]) + list(TK.STD["rims"]) + list(TK.STD["wheels"])
PRODUCTS = {a: a for a in IDS}


def build(aid):
    reset_scene()
    T = TK.TireKit()
    if aid.startswith("tire_"):
        out, fam = TK.tire(T, aid), "tire"
    elif aid.startswith("rim_"):
        out, fam = TK.rim(T, aid, "tube_valve" if aid.endswith("_e1950") else "tr413"), "rim"
    else:
        out, fam = TK.wheel(T, aid), "wheel"
    root = add_empty(f"{aid}_root", (0, 0, 0))
    for o in out["parts"]:
        parent_to(o, root)
    # axle port: where the vehicle's hub (bolt pattern) or the tire's bead joins
    port = add_empty("Port_Axle", (0, 0, 0))
    parent_to(port, root)
    root.location.z = out["ro"] * IN                       # contact patch (or rim flange) on the ground
    bpy.context.view_layer.update()
    from mathutils import Vector
    pts = [o.matrix_world @ Vector(c) for o in out["parts"] if o.type == "MESH" for c in o.bound_box]
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    finish(root, aid, tuple(hi[i] - lo[i] for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    sheet = {"factory": FACTORY, "family": fam, "front": "-Y (outboard face)", "origin": "ground under the axle",
             "ports": [{"name": "Port_Axle", "kind": "bolt_pattern" if fam != "tire" else "bead_seat",
                        "size": out["info"].get("bolt_pattern") or out["info"].get("rim_bolt_pattern") or f"{out['info'].get('rim_in')} in bead"}],
             "standards": ["tire_standards.json (tread classes, valves, rim styles, fitment)", "vehicle_standards.interfaces.wheel_bolt_patterns",
                           "Tire & Rim Association rim-width practice", "FMVSS 139 wear bars"]}
    sheet.update(out["info"])
    write_product_sheet(aid, sheet)


def _builder(aid):
    fn = lambda: build(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} tire/rim/wheel products.")


if __name__ == "__main__":
    main()
