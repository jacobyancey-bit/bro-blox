"""
Trailer + hitch model (pure Python, no Blender) from assets/standards/trailer_standards.json.

Longitudinal stations in ft from the coupler ball (x = 0), positive aft. The axle (or tandem group centre) is placed
where the loaded tongue weight is the 12.5% target: with the ball and axle as the two supports,
    TW / W = 1 - x_cg / x_axle   ->   x_axle = x_cg / (1 - f)
The factory builds the axle exactly there and the test line checks the result against SAE J684 receiver/ball ratings,
axle and ST tire load ratings and the 10-15% tongue band. Boat trailers carry the marine line's hull + motor.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]


def spec() -> dict:
    return json.loads((ROOT / "assets/standards/trailer_standards.json").read_text(encoding="utf-8"))


def trailer(tid: str) -> dict:
    return dict(spec()["trailers"][tid], id=tid)


def _marine():
    import marine
    return marine


def boat_load(t: dict) -> dict:
    """Boat + motor + fuel + gear riding on the trailer, with its CG measured from the bow."""
    S, M = spec(), _marine()
    h = M.hull(t["hull"])
    L = h["length_ft"]
    motor = M.spec()["outboards"][h["motor"]]["dry_lb"]
    items = [(M.hull_mass_lb(h), S["boat_cg_frac_from_bow"] * L), (motor, L + 0.6),
             (t["fuel_gal"] * S["fuel_lb_gal"], 0.75 * L), (t["gear_lb"], 0.5 * L)]
    W = sum(w for w, _ in items)
    return {"lb": W, "cg_from_bow_ft": sum(w * x for w, x in items) / W, "length_ft": L, "beam_ft": h["beam_ft"],
            "bottom_ft": h["bottom_ft"], "motor": h["motor"], "hull": h}


def layout(t: dict) -> dict:
    S = spec()
    tire = S["tires"][t["tire"]]
    deck_front = t["tongue_ft"]
    if t["kind"] == "boat":
        b = boat_load(t)
        bow = deck_front - 0.3                               # bow eye at the winch post/bow stop
        deck_len = b["length_ft"] - 0.8                      # bunks end just short of the transom
        width = b["beam_ft"] * 0.85
        payload, x_pay = b["lb"], bow + b["cg_from_bow_ft"]
    else:
        w_in, l_in = t["deck_in"]
        deck_len, width = l_in / 12, w_in / 12
        payload, x_pay = t["gvwr_lb"] - t["empty_lb"], deck_front + deck_len / 2
        b = None
    x_empty = deck_front + S["trailer_cg_frac_of_deck"] * deck_len
    W = t["empty_lb"] + payload
    x_cg = (t["empty_lb"] * x_empty + payload * x_pay) / W
    f = S["bands"]["tongue_target"]
    x_axle = x_cg / (1 - f)
    tw = W * (1 - x_cg / x_axle)
    deck_h_in = tire["od_in"] / 2 + 4.0 + t["frame_in"][1]  # tire radius + over-axle leaf spring stack + frame rail
    return {"W": W, "x_cg": x_cg, "x_axle": x_axle, "tw": tw, "tw_frac": tw / W, "axle_load": W - tw,
            "deck_front": deck_front, "deck_len": deck_len, "width": width, "deck_h_in": deck_h_in,
            "tire": tire, "boat": b, "payload": payload}


def report(tid: str) -> dict:
    t = trailer(tid)
    S = spec()
    lo = layout(t)
    ax = S["axles"][t["axle"]]["rating_lb"] * t["axles"]
    tires = lo["tire"]["load_lb"] * 2 * t["axles"]
    rec, ball = S["receivers"][t["receiver"]], S["balls"][t["ball"]]
    out = {"trailer": tid, "gtw_lb": round(lo["W"], 1), "tongue_lb": round(lo["tw"], 1), "tongue_frac": round(lo["tw_frac"], 4),
           "axle_load_lb": round(lo["axle_load"], 1), "axle_rating_lb": ax, "tire_rating_lb": tires,
           "receiver": t["receiver"], "receiver_gtw_lb": rec["gtw_lb"], "receiver_tw_lb": rec["tw_lb"],
           "ball_rating_lb": ball["rating_lb"], "x_axle_ft": round(lo["x_axle"], 3),
           "deck_end_ft": round(lo["deck_front"] + lo["deck_len"], 3), "deck_h_in": round(lo["deck_h_in"], 2),
           "width_in": round(lo["width"] * 12, 1), "needs_clearance_lamps": lo["width"] * 12 >= S["bands"]["clearance_lamp_width_in"]}
    if t["kind"] == "boat":
        b = lo["boat"]
        out.update({"boat_lb": round(b["lb"], 1), "hull_length_ft": b["length_ft"],
                    "bunk_span_ft": round(lo["width"] * 0.62, 3), "hull_bottom_ft": b["bottom_ft"]})
    else:
        out["gvwr_lb"] = t["gvwr_lb"]
    return out


if __name__ == "__main__":
    import sys
    sys.path.insert(0, str(Path(__file__).parent))
    for k in spec()["trailers"]:
        print(report(k))
