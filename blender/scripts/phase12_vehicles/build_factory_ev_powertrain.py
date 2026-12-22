"""
Hearth & Beam - Phase 12 EV powertrain factory (multi-energy platform, docs/FACTORY_RULES.md EV1-EV7).

Products are parameters of three shared designs, sized from the SAME platform layout as the ICE parts:
  * battery pack   (one per chassis platform)  fills the floor between the drive units; energy from volume x pack
                    density, mass from energy / gravimetric density (standards.ev()), bottom above ground clearance
  * drive unit     (one per size class, used front AND rear)  e-axle on the axle line (Socket_DriveUnit_F/R)
  * charge port    (one per public connector standard)  on the front clip's Socket_ChargePort
Each product writes <id>.product.json (mass, energy, voltage, interfaces) so the test line weighs it truthfully.
"""

import os
import sys
import math
import bpy  # noqa: F401  (Blender runtime)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_pillowy_box, add_cylinder, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet  # noqa: E402
import standards  # noqa: E402
import platform_layout  # noqa: E402

PACKS = {"mod_ev_battery_pack_u1": "base_chassis_car_sedan", "mod_ev_battery_pack_t1": "base_chassis_van"}
DRIVE_UNITS = {"mod_ev_drive_unit_compact": "base_chassis_car_sedan", "mod_ev_drive_unit_heavy": "base_chassis_van"}
CHARGE_PORTS = {"mod_ev_charge_port_ccs1": "CCS1"}


def mats():
    return {
        "case": make_mat("Body_PackCase_Aluminum", (0.36, 0.38, 0.42, 1.0), roughness=0.45, metallic=0.75),
        "hv": make_mat("Accent_HV_Orange", (0.95, 0.42, 0.08, 1.0), roughness=0.40),
        "motor": make_mat("Hardware_Motor_Aluminum", (0.62, 0.64, 0.68, 1.0), roughness=0.36, metallic=0.80),
        "dark": make_mat("Accent_Inverter_Dark", (0.12, 0.13, 0.15, 1.0), roughness=0.55, metallic=0.40),
        "plastic": make_mat("Body_ChargePort_Plastic", (0.08, 0.08, 0.09, 1.0), roughness=0.6),
    }


def _box(name, x0, x1, y0, y1, z0, z1, mat, bevel=0.05, segments=3):
    w, l, h = x1 - x0, y1 - y0, z1 - z0
    return add_pillowy_box(name, (w, l, h), ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), mat,
                           bevel_width=min(bevel, w * 0.4, l * 0.4, h * 0.4), segments=segments)


def _build_pack(aid):
    """Origin = pack top centre (Socket_Battery on the floor underside); the pack hangs below it."""
    L = platform_layout.layout(PACKS[aid])
    ev = L["ev"]
    P = ev["pack"]
    hl, hw, h = (P["y1"] - P["y0"]) / 2, P["half"], P["h"]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    objs = [_box("Body_BatteryPack", -hw, hw, -hl, hl, -h, -0.04, m["case"], bevel=0.06),
            _box("Accent_PackLid", -hw + 0.04, hw - 0.04, -hl + 0.04, hl - 0.04, -0.04, 0.0, m["case"], bevel=0.02, segments=2)]
    n_ribs = max(2, int(hl * 2 / 1.2))
    for i in range(n_ribs):   # stiffening ribs on the underside (crash/ground strike structure)
        y = -hl + (i + 0.5) * (2 * hl / n_ribs)
        objs.append(_box(f"Hardware_PackRib_{i + 1:02d}", -hw + 0.1, hw - 0.1, y - 0.04, y + 0.04, -h - 0.03, -h, m["case"], bevel=0.01, segments=2))
    for tag, sy in (("F", -1), ("R", 1)):   # HV connectors on each end, facing the drive units
        objs.append(_box(f"Accent_HVConnector_{tag}", -0.22, 0.22, *sorted((sy * (hl - 0.10), sy * hl)),
                         -h * 0.7, -h * 0.3, m["hv"], bevel=0.02, segments=2))
    objs.append(add_empty("Socket_HV_F", (0.0, -hl, -h / 2)))
    objs.append(add_empty("Socket_HV_R", (0.0, hl, -h / 2)))
    for o in objs:
        parent_to(o, root)
    finish(root, aid)
    write_product_sheet(aid, {"factory": "ev_powertrain", "mass_lb": ev["pack_mass_lb"], "energy_kwh": ev["pack_kwh"],
                              "nominal_v": ev["nominal_v"], "platform": L["platform"],
                              "interfaces": {"hv": f"HV-{ev['nominal_v']}V", "mount": "Socket_Battery"},
                              "size_ft": [round(2 * hw, 3), round(2 * hl, 3), round(h, 3)]})


def _build_drive_unit(aid):
    """Origin = unit centre (Socket_DriveUnit_F/R). Housing + motor drum + inverter + reducer; front and rear identical."""
    L = platform_layout.layout(DRIVE_UNITS[aid])
    du = L["ev"]["drive_unit"]
    spec = standards.ev()["drive_units"][du["cls"]]
    w, l, h = du["w"], du["l"], du["h"]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    rot = (0, math.radians(90), 0)
    rad = min(l, h) * 0.46
    # housing fills the whole envelope so its faces seat on the floor/deck and against the axle (load path)
    objs = [_box("Hardware_DriveUnitHousing", -w / 2, w / 2, -l / 2, l / 2, -h / 2, h / 2, m["motor"], bevel=0.03),
            add_cylinder("Hardware_MotorDrum", rad, w * 0.42, (-w * 0.18, 0, 0), rot_euler=rot, mat=m["motor"]),
            add_cylinder("Hardware_Reducer", rad * 0.8, w * 0.20, (w * 0.22, 0, 0), rot_euler=rot, mat=m["dark"]),
            _box("Accent_Inverter", -w * 0.30, w * 0.10, -l / 2 + 0.02, -l / 2 + 0.08, -h * 0.35, h * 0.35, m["dark"], bevel=0.02, segments=2),
            _box("Accent_HVInlet", -0.12, 0.12, l / 2 - 0.08, l / 2 - 0.02, -h * 0.25, h * 0.15, m["hv"], bevel=0.02, segments=2)]
    for o in objs:
        parent_to(o, root)
    finish(root, aid)
    hp = spec["peak_kw"] * 1.341
    write_product_sheet(aid, {"factory": "ev_powertrain", "mass_lb": spec["mass_lb"], "peak_kw": spec["peak_kw"], "hp": round(hp, 1),
                              "nominal_v": spec["nominal_v"], "class": du["cls"],
                              "interfaces": {"hv": f"HV-{spec['nominal_v']}V", "mount": "Socket_DriveUnit_F|R"},
                              "size_ft": [round(w, 3), round(l, 3), round(h, 3)]})


def _build_charge_port(aid):
    """Origin = the port's inner face centre, on the fender face; the housing stands out along -X."""
    std = standards.ev()["charge_ports"][CHARGE_PORTS[aid]]
    d, ln, ht = (standards.ft(v) for v in std["housing_in"])
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    objs = [_box("Body_ChargePortHousing", -d, 0.0, -ln / 2, ln / 2, -ht / 2, ht / 2, m["plastic"], bevel=0.02, segments=2),
            _box("Lid_Hinge_ChargeDoor", -d - 0.02, -d, -ln / 2, ln / 2, -ht / 2, ht / 2, m["case"], bevel=0.01, segments=2),
            _box("Accent_ChargeRing", -d - 0.03, -d - 0.02, -ln * 0.25, ln * 0.25, -ht * 0.3, ht * 0.3, m["hv"], bevel=0.005, segments=1)]
    for o in objs:
        parent_to(o, root)
    finish(root, aid)
    write_product_sheet(aid, {"factory": "ev_powertrain", "mass_lb": 2.5, "standard": std["standard"],
                              "interfaces": {"charge": CHARGE_PORTS[aid], "mount": "Socket_ChargePort"}})


def build_ev_battery_pack_u1():
    _build_pack("mod_ev_battery_pack_u1")


def build_ev_battery_pack_t1():
    _build_pack("mod_ev_battery_pack_t1")


def build_ev_drive_unit_compact():
    _build_drive_unit("mod_ev_drive_unit_compact")


def build_ev_drive_unit_heavy():
    _build_drive_unit("mod_ev_drive_unit_heavy")


def build_ev_charge_port_ccs1():
    _build_charge_port("mod_ev_charge_port_ccs1")


def main():
    builders = [build_ev_battery_pack_u1, build_ev_battery_pack_t1, build_ev_drive_unit_compact,
                build_ev_drive_unit_heavy, build_ev_charge_port_ccs1]
    run_builders(builders)
    print(f"[phase12_vehicles] Built {len(builders)} EV powertrain products.")


if __name__ == "__main__":
    main()
