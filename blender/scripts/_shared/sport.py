"""
Sporting goods model (pure Python, no Blender) from assets/standards/sport_standards.json.

Balls are sized from their regulation circumference (d = C / pi; the football is a prolate spheroid from its long
axis and short circumference) and weighed at the nominal mass, so the factory and the test line agree. Hoops place
the rim centre at the regulation height and 6 in + one rim radius out from the board face; goals give inside
width/height (the frame is built outside them, so the opening stays regulation); benches give seat height.
Units: inches unless the key says ft.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OZ_LB = 1 / 16


def spec() -> dict:
    return json.loads((ROOT / "assets/standards/sport_standards.json").read_text(encoding="utf-8"))


def ball(bid: str) -> dict:
    b = dict(spec()["balls"][bid], id=bid)
    if b["kind"] == "football":
        L = b["nominal_long_in"]
        d = b["nominal_short_circ_in"] / math.pi
        vol = 4 / 3 * math.pi * (L / 2) * (d / 2) ** 2
        b.update(long_in=L, dia_in=d, size_in=(d, d, L))
        # long (around-the-tips) circumference of the spheroid, Ramanujan's ellipse perimeter
        a, c = L / 2, d / 2
        h = ((a - c) / (a + c)) ** 2
        b["long_circ_in"] = math.pi * (a + c) * (1 + 3 * h / (10 + math.sqrt(4 - 3 * h)))
    else:
        d = b["nominal_circ_in"] / math.pi
        vol = 4 / 3 * math.pi * (d / 2) ** 3
        b.update(dia_in=d, circ_in_built=math.pi * d, size_in=(d, d, d))
    b["volume_ft3"] = vol / 1728
    b["mass_lb"] = b["nominal_oz"] * OZ_LB
    b["density_lb_ft3"] = b["mass_lb"] / b["volume_ft3"]
    return b


def hoop(hid: str) -> dict:
    h = dict(spec()["hoops"][hid], id=hid)
    bw, bh = h["board_in"]
    h["board_bottom_in"] = h["rim_height_in"] - h["board_bottom_below_rim_in"]
    h["board_top_in"] = h["board_bottom_in"] + bh
    h["rim_center_out_in"] = h["rim_to_board_in"] + h["rim_id_in"] / 2       # from board face to rim centre
    h["rim_tube_in"] = 0.625                                                 # 5/8 in rim rod
    return h


def goal(gid: str) -> dict:
    g = dict(spec()["goals"][gid], id=gid)
    w, hgt = g["inside_in"]
    p = g["post_dia_in"]
    g["outer_in"] = (w + 2 * p, g["depth_in"][1], hgt + p)
    return g


def bench(bid: str) -> dict:
    return dict(spec()["benches"][bid], id=bid)


def product_ids() -> dict:
    S = spec()
    out = {f"sport_ball_{k}": ("ball", k) for k in S["balls"]}
    out.update({f"sport_hoop_{k}": ("hoop", k) for k in S["hoops"]})
    out.update({f"sport_goal_{k}": ("goal", k) for k in S["goals"]})
    out.update({f"sport_bench_{k}": ("bench", k) for k in S["benches"]})
    return out
