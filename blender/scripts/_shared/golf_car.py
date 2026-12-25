"""
Golf car / PTV / LSV model (pure Python, no Blender) from assets/standards/golf_car_standards.json.

  tire(code)        golf tire code -> OD, width, rim (inches): bias '18x8.50-8', '20x10-10' and metric '205/50-10'
  bank(v)           battery string: series voltage, energy (kWh), usable energy, mass
  layout(vid)       stations in feet (front toward -Y, origin on the ground midway between the axles): axles, deck,
                    seat rows, body breaks, canopy, wheel centres
  report(vid)       curb mass, GVWR, tire reserve, range, tip angle, speed class, LSV equipment (FMVSS 500) - the numbers
                    the factory builds to and the test line checks
"""
from __future__ import annotations

import json
import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
IN = 1 / 12.0

_BIAS = re.compile(r"^(\d{2}(?:\.\d+)?)x(\d{1,2}(?:\.\d+)?)-(\d{1,2})$")
_METRIC = re.compile(r"^(\d{3})/(\d{2})-(\d{1,2})$")


def spec() -> dict:
    return json.loads((ROOT / "assets/standards/golf_car_standards.json").read_text(encoding="utf-8"))


def tire(code: str) -> dict:
    m = _BIAS.match(code)
    if m:
        od, w, rim = float(m[1]), float(m[2]), int(m[3])
    else:
        m = _METRIC.match(code)
        if not m:
            raise ValueError(f"not a golf tire code: {code!r}")
        w = int(m[1]) / 25.4
        rim = int(m[3])
        od = rim + 2 * int(m[1]) * int(m[2]) / 100 / 25.4
    t = spec()["tires"][code]
    return {"code": code, "od_in": od, "w_in": w, "rim_in": rim, "load_lb": t["load_lb"], "tread": t["tread"]}


def vehicle(vid: str) -> dict:
    return dict(spec()["vehicles"][vid], id=vid)


def bank(v: dict) -> dict:
    b = spec()["batteries"][v["battery"]]
    n = v["battery_count"]
    volts = b["volts"] * n
    kwh = volts * b["ah_20hr"] / 1000
    return {"battery": v["battery"], "count": n, "volts": volts, "kwh": kwh, "usable_kwh": kwh * b["usable_frac"],
            "mass_lb": b["mass_lb"] * n, "cell": b}


def layout(vid: str) -> dict:
    v = vehicle(vid)
    t = tire(v["tire"])
    L, wb = v["length_in"], v["wheelbase_in"]
    over = L - wb
    fo = min(16.0, over * 0.42)                                  # front overhang (bumper ahead of the front axle)
    ro = over - fo
    r = t["od_in"] / 2
    deck = v["clearance_in"] + 3.0                               # frame rail + floor
    seat = deck + 22.0                                           # cushion top above the floor
    rows = []
    first = -wb / 2 + wb * (0.55 if len(v["rows"]) == 1 or v["rows"][1][1] == "rearward" else 0.35)
    for i, (row, facing) in enumerate(v["rows"]):
        y = first if i == 0 else (first + 34.0 if facing == "forward" else wb / 2 + 2.0)
        rows.append({"row": row, "facing": facing, "y_in": y})
    out = {
        "front_y": -wb / 2 - fo, "rear_y": wb / 2 + ro, "axle_f_y": -wb / 2, "axle_r_y": wb / 2,
        "wheel_r": r, "deck_z": deck, "seat_z": seat, "fender_z": seat - 9.0,   # body underside over the wheels
        "dash_y": -wb / 2 + 18.0, "half_w": v["width_in"] / 2, "canopy_z": v["height_in"],
        "canopy_y0": -wb / 2 - fo * 0.3,
        "canopy_y1": (rows[-1]["y_in"] + 16.0) if rows[-1]["facing"] == "forward" else wb / 2 + 8.0,
    }
    ft = {k: val * IN for k, val in out.items()}
    ft.update({"rows": [dict(rw, y=rw["y_in"] * IN) for rw in rows], "tire": t, "in": out})
    return ft


def report(vid: str) -> dict:
    S = spec()
    v = vehicle(vid)
    t = tire(v["tire"])
    b = bank(v)
    lo = layout(vid)["in"]
    occ = v["seats"] * S["occupant_lb"]
    bags = 2 * S["bag_lb"] if "bag_rack" in v["extras"] else 0
    cargo = v.get("cargo_lb", 0)
    curb = v["chassis_lb"] + b["mass_lb"]
    gvwr = v.get("gvwr_lb") or (curb + occ + bags + cargo)
    lo_mph, hi_mph = S["speed_class_mph"][v["class"]]
    return {
        "id": vid, "class": v["class"], "make": S["make"], "top_mph": v["top_mph"], "speed_ok": lo_mph <= v["top_mph"] <= hi_mph,
        "system_v": v["system_v"], "bank_v": b["volts"], "bank_kwh": round(b["kwh"], 3), "usable_kwh": round(b["usable_kwh"], 3),
        "voltage_ok": abs(b["volts"] - v["system_v"]) / v["system_v"] <= S["bands"]["voltage_tolerance"],
        "range_mi": b["usable_kwh"] * 1000 / v["wh_per_mile"],
        "curb_lb": curb, "payload_lb": occ + bags + cargo, "gvwr_lb": gvwr,
        "load_lb": curb + occ + bags + cargo,
        "tire_capacity_lb": 4 * t["load_lb"], "tire_reserve": 4 * t["load_lb"] / gvwr,
        "tip_deg": math.degrees(math.atan(min(v["track_f_in"], v["track_r_in"]) / (2 * v["cg_h_in"]))),
        "seat_h_in": lo["seat_z"],
        "wheel_well_clear_in": lo["fender_z"] - t["od_in"],
        "lsv_missing": [e for e in S["lsv_required"] if e not in v["extras"]] if v["class"] == "lsv" else [],
        "tire": t, "bank": {k: b[k] for k in ("battery", "count", "volts", "kwh", "mass_lb")},
    }


VEHICLES = ["fleet_2p", "ptv_2p2", "lsv_4p", "utility_2p"]
BATTERIES = ["gc2_6v", "gc8_8v", "lfp_48v"]
TIRES = ["18x8.50-8", "20x10-10", "205/50-10"]


def tire_id(code: str) -> str:
    """'18x8.50-8' -> '18x850_8', '205/50-10' -> '205_50_10' (asset id fragment)."""
    return code.replace("/", "_").replace(".", "").replace("-", "_")


if __name__ == "__main__":
    for vid in VEHICLES:
        r = report(vid)
        print(vid, {k: (round(x, 2) if isinstance(x, float) else x) for k, x in r.items() if k not in ("tire", "bank")})
