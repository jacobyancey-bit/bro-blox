"""
Shared cord + plug kit (rule R: every corded product - lamps, appliances, electronics - uses this, so a fix lands
everywhere). Sizes from assets/standards/mep_standards.json "plugs" (NEMA WD 6 blade/pin geometry, USB-IF connector
envelopes) and "cords" (SPT-2 lamp cord, SJT appliance cord, SRDT dryer/range cord, USB cable diameters).

  plug(kind, at, facing, mats)          -> [objects]  plug body + blades/pins, named Plug_*  (kind: nema_1_15p_np,
                                           nema_1_15p, nema_5_15p, nema_14_30p, nema_14_50p, usb_a, usb_c)
  cord(name, pts, kind, mat, sag_in)    -> object     cord swept along pts with a natural catenary sag between points
  strain_relief(at, axis, kind, mat)    -> object     tapered boot where the cord leaves the product
  corded(product_exit, plug_kind, mats, run_in=(...), floor_z=0) -> [objects]  strain relief + draped cord + plug on
                                           the floor - the one-call kit a corded product uses

All inputs are inches in the product frame (+Z up, front -Y); outputs are Blender objects in feet.
"""
from __future__ import annotations

import json
import math
import os

from lathe import lathe, sweep
import street_geo as G

IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."))
MEP = json.load(open(os.path.join(ROOT, "assets/standards/mep_standards.json"), encoding="utf-8"))
PLUGS = MEP["plugs"]
CORDS = MEP["cords"]


def _f(p):
    return tuple(v * IN for v in p)


def _box(name, c, s, mat, bevel=0.2):
    return G.rbox(name, _f(s), _f(c), mat, bevel=bevel)


def catenary(a, b, sag_in, n=14):
    """Points from a to b sagging sag_in at mid-span (parabolic approximation of a hanging cord)."""
    out = []
    for i in range(n + 1):
        t = i / n
        out.append(tuple(a[k] + (b[k] - a[k]) * t for k in range(3)))
        out[-1] = (out[-1][0], out[-1][1], out[-1][2] - 4 * sag_in * t * (1 - t))
    return out


def cord(name, pts, kind, mat, sag_in=1.5, floor_z=None):
    """Swept cord; with floor_z the drape is clamped so a cord lying on the floor never sags through it."""
    spec = CORDS[kind]
    path = []
    for a, b in zip(pts, pts[1:]):
        seg = catenary(a, b, sag_in, 12)
        path += seg if not path else seg[1:]
    if floor_z is not None:
        rest = floor_z + spec["dia_in"] / 2
        path = [(x, y, max(z, rest)) for x, y, z in path]
    dedup = [path[0]]
    for p in path[1:]:                                   # clamped / coincident points would collapse sweep faces
        if sum((p[i] - dedup[-1][i]) ** 2 for i in range(3)) > 1e-6:
            dedup.append(p)
    path = dedup if len(dedup) >= 2 else path
    flat = spec.get("flat", 1.0)
    return sweep(name, [_f(p) for p in path], spec["dia_in"] / 2 * IN, mat, segs=16, flat=flat)


def strain_relief(name, at, axis, kind, mat):
    d = CORDS[kind]["dia_in"]
    L = max(0.6, d * 4)
    x, y, z = at
    ax = {"x": (1, 0, 0), "-x": (-1, 0, 0), "y": (0, 1, 0), "-y": (0, -1, 0), "z": (0, 0, 1), "-z": (0, 0, -1)}[axis]
    pts = [(x + ax[0] * L * t, y + ax[1] * L * t, z + ax[2] * L * t) for t in (0, 0.33, 0.66, 1.0)]
    radii = [d * 0.95 * IN, d * 0.85 * IN, d * 0.7 * IN, d * 0.55 * IN]
    return sweep(name, [_f(p) for p in pts], d * IN, mat, segs=20, radii=radii)


def plug(kind, at, facing, mats):
    """Plug at `at` (inches); its blades point along `facing` ('x','-x','y','-y','z','-z'). mats: body, metal."""
    s = PLUGS[kind]
    out = []
    x, y, z = at
    ax = {"x": 0, "-x": 0, "y": 1, "-y": 1, "z": 2, "-z": 2}[facing]
    sgn = -1 if facing.startswith("-") else 1

    def place(du, dv, dw):
        """u/v across the plug face, w along the blades."""
        o = [0.0, 0.0, 0.0]
        perp = [i for i in range(3) if i != ax]
        o[perp[0]], o[perp[1]], o[ax] = du, dv, dw * sgn
        return (x + o[0], y + o[1], z + o[2])

    bl = s["body_len_in"]
    if s.get("round_body"):
        body = lathe("Plug_Body", [(0, 0), (s["body_dia_in"] / 2 * IN, 0), (s["body_dia_in"] / 2 * IN, bl * 0.8 * IN),
                                   (s["body_dia_in"] * 0.3 * IN, bl * IN), (0, bl * IN)], mats["body"], segs=48)
        rot = {0: (0, -math.pi / 2 * sgn, 0), 1: (math.pi / 2 * sgn, 0, 0), 2: (0, 0, 0) if sgn < 0 else (math.pi, 0, 0)}[ax]
        body.rotation_euler = rot
        body.location = _f(place(0, 0, 0))
        out.append(body)
    else:
        size = [0, 0, 0]
        perp = [i for i in range(3) if i != ax]
        size[perp[0]], size[perp[1]], size[ax] = s["body_w_in"], s["body_t_in"], bl
        out.append(_box("Plug_Body", place(0, 0, -bl / 2), size, mats["body"], bevel=0.35))
    for i, bd in enumerate(s.get("blades", [])):
        size = [0, 0, 0]
        perp = [k for k in range(3) if k != ax]
        size[perp[0]], size[perp[1]], size[ax] = bd["w"], bd["t"], bd["len"]
        if bd.get("rot90"):
            size[perp[0]], size[perp[1]] = size[perp[1]], size[perp[0]]
        out.append(_box(f"Plug_Blade_{bd['name']}", place(bd["u"], bd["v"], bd["len"] / 2), size, mats["metal"], bevel=0.08))
    for i, pn in enumerate(s.get("pins", [])):
        r = pn["dia"] / 2
        p0, p1 = place(pn["u"], pn["v"], 0), place(pn["u"], pn["v"], pn["len"])
        pin = sweep(f"Plug_Pin_{pn['name']}", [_f(p0), _f(p1)], r * IN, mats["metal"], segs=20)
        out.append(pin)
    if s.get("shell"):                                   # USB: metal shell around a tongue
        sh = s["shell"]
        size = [0, 0, 0]
        perp = [k for k in range(3) if k != ax]
        size[perp[0]], size[perp[1]], size[ax] = sh["w"], sh["t"], sh["len"]
        out.append(_box("Plug_Shell", place(0, 0, sh["len"] / 2), size, mats["metal"], bevel=0.25 if kind == "usb_c" else 0.06))
    return out


def corded(exit_at, exit_axis, plug_kind, mats, cord_kind=None, run=None, floor_z=0.0):
    """Strain relief at exit_at, cord draped down/out along `run` (list of inch points) to a plug lying on the floor."""
    ck = cord_kind or PLUGS[plug_kind]["cord"]
    d = CORDS[ck]["dia_in"]
    parts = [strain_relief("Cord_StrainRelief", exit_at, exit_axis, ck, mats["cord"])]
    L = max(0.6, d * 4)
    ax = {"x": (1, 0, 0), "-x": (-1, 0, 0), "y": (0, 1, 0), "-y": (0, -1, 0), "z": (0, 0, 1), "-z": (0, 0, -1)}[exit_axis]
    start = tuple(exit_at[k] + ax[k] * L for k in range(3))
    pts = [start] + (run or [(start[0] + 10, start[1] + 8, floor_z + d / 2), (start[0] + 22, start[1] + 14, floor_z + d / 2)])
    parts.append(cord("Cord_Power", pts, ck, mats["cord"], sag_in=1.0, floor_z=floor_z))
    end, prev = pts[-1], pts[-2]
    dx, dy = end[0] - prev[0], end[1] - prev[1]
    facing = ("x" if dx > 0 else "-x") if abs(dx) >= abs(dy) else ("y" if dy > 0 else "-y")
    pb = PLUGS[plug_kind]
    lift = (pb.get("body_dia_in") or pb.get("body_t_in", 0.5)) / 2
    bl = pb["body_len_in"]
    off = {"x": (bl, 0, 0), "-x": (-bl, 0, 0), "y": (0, bl, 0), "-y": (0, -bl, 0)}[facing]
    at = (end[0] + off[0], end[1] + off[1], floor_z + lift)
    parts += plug(plug_kind, at, facing, {"body": mats.get("plug", mats["cord"]), "metal": mats["metal"]})
    return parts
