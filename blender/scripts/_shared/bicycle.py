"""
Bicycle frame + fit model (pure Python, no Blender) from assets/standards/bicycle_standards.json.

One set of points feeds both the factory (it sweeps tubes between them) and the test line (fit/clearance checks), so
the bike you see is the bike that was checked. Side-view coordinates in mm: x forward, z up, origin at the BB centre.
  frame(bid)   key points: rear/front axle, seat cluster, head tube top/bottom, top-tube joints, saddle, bar
  report(bid)  wheel OD (ISO 5775), BB height, standover clearance, pedal clearance, rear tire clearance, head tube,
               gear inches, seatpost exposure vs minimum insertion
"""
from __future__ import annotations

import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]


def spec() -> dict:
    return json.loads((ROOT / "assets/standards/bicycle_standards.json").read_text(encoding="utf-8"))


def bike(bid: str) -> dict:
    return dict(spec()["bikes"][bid], id=bid)


def wheel_od(bsd: float, tire_mm: float) -> float:
    """ISO 5775: tire outer diameter ~ bead seat diameter + 2 x section width."""
    return bsd + 2 * tire_mm


def _unit(a):
    return (math.cos(math.radians(a)), math.sin(math.radians(a)))


def frame(b: dict) -> dict:
    S = spec()
    R = wheel_od(S["wheels"][b["wheel"]]["bsd"], b["tire_mm"]) / 2
    drop = b["bb_drop"]
    rear = (-math.sqrt(b["chainstay"] ** 2 - drop ** 2), drop)
    ha = math.radians(b["hta"])
    d = (math.cos(ha), -math.sin(ha))                       # steering axis, pointing down/forward
    n = (math.sin(ha), math.cos(ha))                        # fork offset direction (forward, perpendicular)
    ht = (b["stack"] + b["fork_offset"] * math.cos(ha) - drop) / math.sin(ha) - b["fork_len"]
    ht_top = (b["reach"], b["stack"])
    ht_bot = (ht_top[0] + ht * d[0], ht_top[1] + ht * d[1])
    crown = (ht_bot[0] + 0.0, ht_bot[1])
    front = (ht_top[0] + (ht + b["fork_len"]) * d[0] + b["fork_offset"] * n[0],
             ht_top[1] + (ht + b["fork_len"]) * d[1] + b["fork_offset"] * n[1])
    su = (-math.cos(math.radians(b["sta"])), math.sin(math.radians(b["sta"])))   # seat tube, up/back
    seat_top = (su[0] * b["seat_tube"], su[1] * b["seat_tube"])
    tt_front = (ht_top[0] + b["tt_head"] * ht * d[0], ht_top[1] + b["tt_head"] * ht * d[1])
    tt_rear = (su[0] * b["seat_tube"] * 0.96, su[1] * b["seat_tube"] * 0.96)
    saddle_h = S["saddle_factor"] * b["inseam"]             # BB centre to saddle top along the seat tube
    saddle = (su[0] * saddle_h, su[1] * saddle_h)
    steer_top = (ht_top[0] - 25 * d[0], ht_top[1] - 25 * d[1])         # 25 mm spacer/top cap above the head tube
    bar = (steer_top[0] + b["stem"] * math.cos(math.radians(-6 if b["bar"] == "drop" else 8)),
           steer_top[1] + b["stem"] * math.sin(math.radians(-6 if b["bar"] == "drop" else 8)) + (30 if b["bar"] in ("riser", "swept") else 0))
    return {"R": R, "rear": rear, "front": front, "ht": ht, "ht_top": ht_top, "ht_bot": ht_bot, "crown": crown,
            "seat_top": seat_top, "tt_front": tt_front, "tt_rear": tt_rear, "saddle": saddle, "saddle_h": saddle_h,
            "steer_top": steer_top, "bar": bar, "seat_dir": su, "steer_dir": d, "bb_h": R - drop}


def gear_inches(b: dict) -> dict:
    S = spec()
    dia_in = wheel_od(S["wheels"][b["wheel"]]["bsd"], b["tire_mm"]) / 25.4
    return {"top": dia_in * max(b["rings"]) / min(b["cogs"]), "low": dia_in * min(b["rings"]) / max(b["cogs"])}


def standover_mm(b: dict) -> float:
    """Top tube centre height above the ground at the standover point (fraction from the seat end) + half the tube."""
    f = frame(b)
    t = spec()["standover_point"]
    z = f["tt_rear"][1] + (f["tt_front"][1] - f["tt_rear"][1]) * t
    return f["bb_h"] + z + b["tube_mm"]["top"] / 2


def tire_clear_mm(b: dict) -> float:
    """Gap between the rear tire and the seat tube (distance from the rear axle to the seat-tube line minus R)."""
    f = frame(b)
    ax, az = f["rear"]
    su = f["seat_dir"]
    return abs(ax * su[1] - az * su[0]) - f["R"] - b["tube_mm"]["seat"] / 2


def report(bid: str) -> dict:
    b = bike(bid)
    S = spec()
    B = S["bands"]
    f = frame(b)
    g = gear_inches(b)
    so = standover_mm(b)
    return {"bike": bid, "class": b["class"], "wheel_od_mm": round(2 * f["R"], 1), "bb_height_mm": round(f["bb_h"], 1),
            "standover_mm": round(so, 1), "standover_clear_mm": round(b["inseam"] - so, 1),
            "standover_min_mm": B["standover_clear_mm"][b["class"]],
            "pedal_clear_mm": round(f["bb_h"] - b["crank"], 1), "tire_clear_mm": round(tire_clear_mm(b), 1),
            "head_tube_mm": round(f["ht"], 1), "gear_inches": {k: round(v, 1) for k, v in g.items()},
            "post_exposed_mm": round(f["saddle_h"] - b["seat_tube"], 1), "post_max_exposed_mm": b["post_len"] - B["post_insert_min_mm"],
            "wheelbase_mm": round(f["front"][0] - f["rear"][0], 1), "front_axle_z_mm": round(f["front"][1], 2)}


if __name__ == "__main__":
    for k in spec()["bikes"]:
        print(report(k))
