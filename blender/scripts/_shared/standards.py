"""
standards.py — the ONLY way builders, factories and audits read measurements.

Pure Python (no bpy): Blender builders, scripts/ and tests import the same functions.
Sources (single source of truth):
    assets/standards/vehicle_standards.json   platforms (class archetypes), interfaces (bolt patterns, tyres, hitches...)
    assets/standards/stock.json               raw materials + stock shapes (tubes, sheet gauges, bars, rubber)
Game units are feet; standards are dimensioned in inches/mm like real manufacturing.
"""
from __future__ import annotations

import json
import math
import re
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
STD_DIR = ROOT / "assets" / "standards"
IN = 1 / 12.0          # inches -> feet
MM = 1 / 304.8         # mm -> feet


@lru_cache(maxsize=None)
def _load(name: str) -> dict:
    return json.loads((STD_DIR / name).read_text(encoding="utf-8"))


def vehicle() -> dict:
    return _load("vehicle_standards.json")


def ev() -> dict:
    """Electric-vehicle archetypes: pack energy density, drive-unit classes, charge-port standards."""
    return vehicle()["ev"]


def commodity() -> dict:
    """Supplier catalog standards: lumber, sheet goods, fasteners, pipe, electrical (public trade sizes)."""
    return _load("commodity_standards.json")


def residential() -> dict:
    """Residential construction archetypes: framing rules, rough openings, header table, house classes."""
    return _load("residential_standards.json")


def retail() -> dict:
    """Retail goods: lamp shapes/bases, cell sizes, container codes, fictional makes and the retail types (RT1-RT6)."""
    return _load("retail_standards.json")


def can_code(code: str) -> tuple[float, float]:
    """US can-maker code 'DDDxHHH' -> (diameter_in, height_in): first digit whole inches, last two sixteenths."""
    d, h = code.lower().split("x")
    part = lambda s: int(s[0]) + int(s[1:]) / 16.0  # noqa: E731
    return part(d), part(h)


def ansi_diameter_in(shape: str) -> float:
    """ANSI C78 lamp designation (A19, BR30, PAR38, MR16, T8...) -> max diameter in inches (number = eighths)."""
    m = re.match(r"^[A-Z]+(\d+)", shape)
    return int(m.group(1)) / 8.0


def lumber(nominal: str) -> dict:
    """'2x4' -> actual thickness/width in feet (dressed size)."""
    t, w = commodity()["lumber"]["sizes"][nominal]
    return {"nominal": nominal, "t_ft": t * IN, "w_ft": w * IN, "t_in": t, "w_in": w}


def header_for_span(span_in: float) -> str:
    """Smallest header lumber whose rule-of-thumb span covers the opening (residential framing table)."""
    for max_span, size in residential()["framing"]["header_by_span_in"]:
        if span_in <= max_span:
            return size
    raise ValueError(f"opening {span_in} in needs an engineered beam (no table entry)")


def stock() -> dict:
    return _load("stock.json")


def ft(inches: float) -> float:
    return inches * IN


def platform(pid: str) -> dict:
    p = vehicle()["platforms"].get(pid)
    if p is None:
        raise KeyError(f"unknown platform {pid!r}; have {sorted(vehicle()['platforms'])}")
    return p


def platform_for_build(asset_id: str) -> tuple[str, dict] | None:
    b = vehicle()["builds"].get(asset_id)
    return (b["platform"], b) if b else None


_METRIC = re.compile(r"^(\d{3})/(\d{2})R(\d{2})$")
_FLOT = re.compile(r"^(\d{2}(?:\.\d+)?)x(\d{1,2}(?:\.\d+)?)R(\d{2})$")


def tire(code: str) -> dict:
    """Tyre size code -> inches and feet. '265/70R17' or flotation '35x12.50R17'."""
    m = _METRIC.match(code)
    if m:
        w_mm, aspect, rim = int(m[1]), int(m[2]), int(m[3])
        dia = rim + 2 * w_mm * aspect / 100 / 25.4
        width = w_mm / 25.4
    else:
        m = _FLOT.match(code)
        if not m:
            raise ValueError(f"not a tyre size code: {code!r}")
        dia, width, rim = float(m[1]), float(m[2]), int(m[3])
    return {"code": code, "diameter_in": round(dia, 2), "width_in": round(width, 2), "rim_in": rim,
            "radius_ft": dia / 2 * IN, "width_ft": width * IN, "rim_radius_ft": rim / 2 * IN}


def bolt_pattern(code: str) -> dict:
    """'6x139.7' -> lug count and bolt circle; must be a listed standard so parts stay interchangeable."""
    if code not in vehicle()["interfaces"]["wheel_bolt_patterns"]:
        raise ValueError(f"{code!r} is not a standard bolt pattern")
    n, pcd = code.split("x")
    return {"code": code, "lugs": int(n), "pcd_mm": float(pcd), "pcd_ft": float(pcd) * MM}


def material(name_or_key: str) -> dict:
    """Material properties by keyword in a material name (same rule the test line uses)."""
    mats = stock()["materials"]
    n = (name_or_key or "").lower()
    for key, v in mats.items():
        if not key.startswith("_") and key in n:
            return v
    return mats["_default"]


def tube(stock_id: str) -> dict:
    """Round tube stock -> radius (ft) and mass per foot (lb/ft) from OD, wall and material density."""
    t = stock()["tubes"][stock_id]
    od, wall = t["od_in"], t["wall_in"]
    area_in2 = math.pi / 4 * (od ** 2 - (od - 2 * wall) ** 2)
    density = material(t["material"])["density"]          # lb/ft3
    lb_per_ft = area_in2 / 144 * density
    return {**t, "id": stock_id, "radius_ft": od / 2 * IN, "lb_per_ft": round(lb_per_ft, 4)}


def channel(stock_id: str) -> dict:
    """C-channel stock -> section area (in2) and mass per foot from depth, flange, wall and material density."""
    c = stock()["channels"][stock_id]
    d, fl, w = c["depth_in"], c["flange_in"], c["wall_in"]
    area = d * w + 2 * (fl - w) * w
    lb_per_ft = area / 144 * material(c["material"])["density"]
    return {**c, "id": stock_id, "area_in2": round(area, 3), "lb_per_ft": round(lb_per_ft, 3)}


def sheet(gauge: str | int) -> float:
    """Sheet thickness in feet for a standard steel gauge."""
    return stock()["sheet_gauges_in"][str(gauge)] * IN


def conformance_targets(pid: str) -> dict:
    """Platform numbers the conformance audit compares, in feet."""
    p = platform(pid)
    t = tire(p["wheel"]["tire"])
    return {
        "wheelbase_ft": ft(p["wheelbase_in"]),
        "track_ft": ft(min(p["track_front_in"], p["track_rear_in"])),
        "overall_length_ft": ft(p["overall_length_in"]),
        "body_width_ft": ft(p["body_width_in"]),
        "height_ft": ft(p["height_in"]),
        "tire_diameter_ft": t["diameter_in"] * IN,
        "tires_inside_body": True,
        "tolerance_pct": p.get("tolerance_pct", 6),
    }
