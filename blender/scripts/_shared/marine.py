"""
Marine hull model (pure Python, no Blender): parametric hull lines + hydrostatics from assets/standards/marine_standards.json.

Hull frame: x along the length (0 = transom, L = bow), y = half-breadth (port +), z up from the lowest keel point (ft).
A hull is a set of stations; each station is a half-section polyline from the keel (y = 0) to the sheer.
  hard_chine: flat/V bottom at the station deadrise out to the chine, then a flared side to the sheer
  round:      superellipse section (canoe, kayak, dinghy)
Hydrostatics integrate the immersed section areas along the length (trapezoid rule); the loaded draft is found by
bisection so the displaced water weight equals the loaded boat weight (Archimedes). Used by the hull factory for
geometry and by the Plant tests for the freeboard band, so geometry and physics come from the same lines.
"""
from __future__ import annotations

import json
import math
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]


@lru_cache(maxsize=None)
def spec() -> dict:
    return json.loads((ROOT / "assets/standards/marine_standards.json").read_text(encoding="utf-8"))


def hull(hid: str) -> dict:
    return dict(spec()["hulls"][hid], id=hid)


# --------------------------------------------------------------------------- lines
def half_beam(h: dict, s: float) -> float:
    B = h["beam_ft"] / 2
    if h["bow"] == "double":                                   # canoe / kayak: fine at both ends
        return max(0.03, B * (1 - abs(2 * s - 1) ** 2.2))
    s0 = 0.45
    if s <= s0:
        return B * (1 - 0.06 * (1 - s / s0))                   # transom slightly narrower than max beam
    u = (s - s0) / (1 - s0)
    tip = h.get("bow_width_frac", 0.0) if h["bow"] == "pram" else 0.0
    return max(0.03, B * (1 - (1 - tip) * u ** 2))


def keel_z(h: dict, s: float) -> float:
    r = h["bow_rise_ft"]
    if h["bow"] == "double":
        return r * 0.55 * abs(2 * s - 1) ** 3
    return r * 0.8 * max(0.0, (s - 0.6) / 0.4) ** 2


def sheer_z(h: dict, s: float) -> float:
    r = h["bow_rise_ft"]
    if h["bow"] == "double":
        return h["depth_ft"] + r * abs(2 * s - 1) ** 2.5
    return h["depth_ft"] + r * max(0.0, (s - 0.5) / 0.5) ** 2


def deadrise(h: dict, s: float) -> float:
    d0 = h.get("deadrise_deg", 0)
    if h["bow"] == "pram" or d0 == 0:
        return 0.0
    return d0 + (38 - d0) * max(0.0, (s - 0.5) / 0.5) ** 1.5


def section(h: dict, s: float, n: int = 12) -> list[tuple[float, float]]:
    """Half-section (y, z) from the keel to the sheer, n+1 points (constant count -> loftable)."""
    b, kz, sz = half_beam(h, s), keel_z(h, s), sheer_z(h, s)
    if h["shape"] == "hard_chine":
        bw = b * h["bottom_ft"] / h["beam_ft"]
        cz = min(kz + bw * math.tan(math.radians(deadrise(h, s))), kz + 0.7 * (sz - kz))
        nb = n // 2
        ribs = h.get("bottom_ribs")
        pts = []
        for i in range(nb + 1):
            y = bw * i / nb
            z = kz + (cz - kz) * i / nb
            if ribs and 0 < i < nb:                           # pressed strakes: shallow waves across the bottom
                z += ribs["depth_in"] / 12 * math.sin(math.pi * ribs["per_side"] * i / nb) ** 2
            pts.append((y, z))
        ns = n - nb
        for i in range(1, ns + 1):                              # flared, slightly convex side
            t = i / ns
            pts.append((bw + (b - bw) * math.sin(t * math.pi / 2), cz + (sz - cz) * t))
        return pts
    e = 2 / 2.6                                                 # superellipse: flatter bottom, round bilge
    pts = []
    for i in range(n + 1):
        t = (math.pi / 2) * i / n
        pts.append((b * math.sin(t) ** e, kz + (sz - kz) * (1 - math.cos(t) ** e)))
    return pts


def stations(h: dict, count: int = 40) -> list[float]:
    return [i / count for i in range(count + 1)]


# --------------------------------------------------------------------------- hydrostatics
def _immersed_area(half: list[tuple[float, float]], T: float) -> float:
    """Full-section area below the waterline z = T (mirror of the half-section, clipped)."""
    poly = [(0.0, half[0][1])] + half + [(0.0, half[-1][1])]
    clipped = []
    for (y1, z1), (y2, z2) in zip(poly, poly[1:] + poly[:1]):
        in1, in2 = z1 <= T, z2 <= T
        if in1:
            clipped.append((y1, z1))
        if in1 != in2:
            f = (T - z1) / (z2 - z1)
            clipped.append((y1 + f * (y2 - y1), T))
    if len(clipped) < 3:
        return 0.0
    a = sum(y1 * z2 - y2 * z1 for (y1, z1), (y2, z2) in zip(clipped, clipped[1:] + clipped[:1]))
    return abs(a)          # half-area x 2 sides


def displaced_ft3(h: dict, T: float) -> float:
    L = h["length_ft"]
    ss = stations(h)
    areas = [_immersed_area(section(h, s), T) for s in ss]
    return sum((a1 + a2) / 2 * (s2 - s1) * L for a1, a2, s1, s2 in zip(areas, areas[1:], ss, ss[1:]))


def draft_for(h: dict, weight_lb: float, water: str = "fresh") -> float:
    rho = spec()["water_lb_ft3"][water]
    lo, hi = 0.0, max(sheer_z(h, s) for s in stations(h)) * 1.5
    for _ in range(50):
        mid = (lo + hi) / 2
        if displaced_ft3(h, mid) * rho < weight_lb:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


# --------------------------------------------------------------------------- mass, capacity, bands
def _curve_len(pts):
    return sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))


def wetted_skin_ft2(h: dict) -> float:
    L = h["length_ft"]
    ss = stations(h)
    lens = [2 * _curve_len(section(h, s)) for s in ss]
    area = sum((a + b) / 2 * (s2 - s1) * L for a, b, s1, s2 in zip(lens, lens[1:], ss, ss[1:]))
    if h["bow"] != "double":                                   # flat transom panel
        area += _immersed_area(section(h, 0.0), sheer_z(h, 0.0))
    if h.get("decked"):                                        # kayak deck ~ waterplane area
        area += sum((2 * half_beam(h, a) + 2 * half_beam(h, b)) / 2 * (b - a) * L for a, b in zip(ss, ss[1:]))
    return area


def hull_mass_lb(h: dict) -> float:
    m = spec()["materials"][h["material"]]
    return wetted_skin_ft2(h) * 144 * h["skin_in"] * m["lb_in3"] * m["structure_factor"]


def transom_width_ft(h: dict) -> float:
    return 2 * half_beam(h, 0.0)


def persons_capacity(h: dict) -> int:
    """33 CFR 183.35 (monohulls < 20 ft): L x B / 15, rounded to the nearest whole person; paddle craft by seats."""
    if "paddles" in h:
        return 2 if h["paddles"] == 2 else 1
    return max(1, round(h["length_ft"] * h["beam_ft"] / 15))


def loaded_lb(h: dict) -> dict:
    S = spec()
    hull_lb = hull_mass_lb(h)
    motor_lb = S["outboards"][h["motor"]]["dry_lb"] if h.get("motor") else 0.0
    rig_lb = 45.0 if h.get("rig") else 0.0
    people = persons_capacity(h) * S["person_lb"]
    total = (hull_lb + motor_lb + rig_lb + people) * 1.10      # +10% gear, fuel, gear bag
    return {"hull": round(hull_lb, 1), "motor": motor_lb, "rig": rig_lb, "persons": people, "total": round(total, 1)}


def freeboard_band(h: dict) -> float:
    b = spec()["bands"]["min_freeboard_ft"]
    if "paddles" in h:
        return b["paddle_craft"]
    L = h["length_ft"]
    return b["under_16"] if L < 16 else b["16_to_20"] if L < 20 else b["20_plus"]


def report(hid: str) -> dict:
    h = hull(hid)
    w = loaded_lb(h)
    T = draft_for(h, w["total"])
    fb = min(sheer_z(h, s) for s in stations(h)) - T           # lowest sheer: aft on planing hulls, midships on canoes
    out = {"hull": hid, "loaded_lb": w, "draft_ft": round(T, 3), "freeboard_ft": round(fb, 3),
           "min_freeboard_ft": freeboard_band(h), "persons": persons_capacity(h),
           "transom_width_ft": round(transom_width_ft(h), 3)}
    if h.get("transom_shaft"):
        out["transom_in"] = spec()["shaft_in"][h["transom_shaft"]]
    return out
