"""
Street & town model (pure Python, no Blender) from assets/standards/street_standards.json.

Signs: the MUTCD outline of each sign (octagon by flat-to-flat width, YIELD triangle by side, diamond by side, school
pentagon, rectangles, street-name blades) in the sign plane (x across, z up, origin at the sign centre, inches), and
its mounting: bottom edge at the MUTCD 2A.18 urban minimum (7 ft) unless the sign rides above another. Posts in
assemblies are cut to the sign top. Hydrants: NFPA 291 bonnet colour by rated flow, outlet centre height per AWWA
C502. Streetlights: luminaire mounting height (IES RP-8). Units: inches unless a key says ft.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]


def spec() -> dict:
    return json.loads((ROOT / "assets/standards/street_standards.json").read_text(encoding="utf-8"))


def outline(sid: str) -> list[tuple[float, float]]:
    s = spec()["signs"][sid]
    w = s["w"]
    shape = s["shape"]
    if shape == "octagon":
        R = (w / 2) / math.cos(math.pi / 8)
        return [(R * math.cos(math.pi / 8 + k * math.pi / 4), R * math.sin(math.pi / 8 + k * math.pi / 4)) for k in range(8)]
    if shape == "triangle_down":
        h = w * math.sqrt(3) / 2
        return [(-w / 2, h / 3), (0, -2 * h / 3), (w / 2, h / 3)][::-1]
    if shape == "diamond":
        d = w * math.sqrt(2) / 2                                         # half-diagonal of a w-side square
        return [(0, -d), (d, 0), (0, d), (-d, 0)]
    if shape == "pentagon":
        return [(-w / 2, -w / 2), (w / 2, -w / 2), (w / 2, w * 0.1), (0, w / 2), (-w / 2, w * 0.1)]
    h = s["h"]
    return [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]


def extent(sid: str) -> tuple[float, float]:
    pts = outline(sid)
    return (max(p[0] for p in pts) - min(p[0] for p in pts), max(p[1] for p in pts) - min(p[1] for p in pts))


def sign(sid: str) -> dict:
    S = spec()
    s = dict(S["signs"][sid], id=sid)
    w, h = extent(sid)
    bottom = S["mounting"][S["mounting"]["used"]] * 12
    pts = outline(sid)
    zmin = min(p[1] for p in pts)
    s.update(width_in=w, height_in=h, bottom_in=bottom, center_z_in=bottom - zmin, top_in=bottom + h,
             post_above_in=bottom + h - 1.0)
    if s["shape"] == "octagon":
        s["flat_to_flat_in"] = 2 * max(p[0] for p in pts)                 # vertices at 22.5 + 45k deg: flats face the axes
    return s


def post(pid: str) -> dict:
    p = dict(spec()["posts"][pid], id=pid)
    p["above_ft"] = p["len_ft"] - p["embed_ft"]
    return p


def hydrant(hid: str) -> dict:
    S = spec()
    h = dict(S["hydrants"][hid], id=hid, **S["hydrant_body"])
    h["bonnet_rgb"] = S["hydrant_bonnet_rgb"][h["bonnet"]]
    return h


def hydrant_class(gpm: float) -> str:
    """NFPA 291 class for a rated flow."""
    best = None
    for k, v in spec()["hydrants"].items():
        if gpm >= v["gpm_min"] and (best is None or v["gpm_min"] > spec()["hydrants"][best]["gpm_min"]):
            best = k
    return best


def bollard(bid: str) -> dict:
    return dict(spec()["bollards"][bid], id=bid)


def streetlight(lid: str) -> dict:
    return dict(spec()["streetlights"][lid], id=lid)


def signage_ids() -> dict:
    S = spec()
    out = {f"street_sign_{k}": ("sign", k) for k in S["signs"]}
    out.update({f"street_post_{k}": ("post", k) for k in S["posts"]})
    return out


WAVE2_SECTIONS = ("amenities", "signals", "civil", "work_zone", "parks")


def furniture_ids() -> dict:
    S = spec()
    out = {f"street_hydrant_{k}": ("hydrant", k) for k in S["hydrants"]}
    out.update({f"street_bollard_{k}": ("bollard", k) for k in S["bollards"]})
    out.update({f"street_light_{k}": ("light", k) for k in S["streetlights"]})
    for sec in WAVE2_SECTIONS:                                    # demo wave 2 street / town line (asset_id overrides the street_ name)
        out.update({v.get("asset_id", f"street_{k}"): (k, k) for k, v in S.get(sec, {}).items()})
    return out


def item(key: str) -> dict:
    """An amenities / signals / civil entry with its `ref` section (parking / traffic standards) merged in."""
    S = spec()
    for sec in WAVE2_SECTIONS:
        if key in S.get(sec, {}):
            d = dict(S[sec][key], id=key, section=sec)
            break
    else:
        raise KeyError(key)
    for k, v in list(d.items()):
        if isinstance(v, str) and v.startswith(("traffic_standards.", "parking_standards.")):
            if k == "ref":
                d["ref_data"] = _ref(v)
            else:
                d[k] = _ref(v)
    return d


def _ref(path: str):
    f, *keys = path.split(".")
    v = json.loads((ROOT / f"assets/standards/{f}.json").read_text(encoding="utf-8"))
    for k in keys:
        v = v[k]
    return v
