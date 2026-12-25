"""
Tire tread layouts - ONE source for the tread of every class (assets/standards/tire_standards.json "tread_classes").

Pure Python (no bpy, no numpy) so three users share it:
  * blender/scripts/_shared/tires.py   builds the 3D tread blocks from these polygons,
  * scripts/tire_refs.py               rasterises them into the reference images assets/standards/tire_treads/<class>.png
                                       (the image approval standard),
  * scripts/depth_audit.py             rasterises the built GLB's tread the same way and compares it with the reference.

Layout frame: u across the tread, -0.5 (inboard) .. +0.5 (outboard); v along the rolling direction in PITCH units
(one pitch = 1.0; a block may run past 0..1, it simply wraps into the next pitch). A block is a 4-corner polygon
[(u, v), ...] counter-clockwise.
"""

from __future__ import annotations

import struct
import zlib

# per block-kind defaults (fractions of a pitch); a class may override any key in tire_standards.json
KIND = {
    "ribs":        {"lat": 0.05, "shear": 0.35},
    "staggered":   {"lat": 0.20, "shear": 0.25, "sipe": 0.035},
    "chevron":     {"lat": 0.22, "vee": 0.75, "sipe": 0.04},
    "asym":        {"lat": 0.22, "shear": 0.3, "sipe": 0.04},
    "interlock":   {"lat": 0.15, "shear": 0.15, "sipe": 0.035},
    "lugs":        {"lug_len": 0.44, "shear": 0.18},
    "zigzag_ribs": {"zig": 0.9},
}


def _ribs(n_grooves: int, gw: float) -> list[tuple[float, float]]:
    """Rib spans across the tread: shoulders 25 % wider than centre ribs, grooves gw wide."""
    n = n_grooves + 1
    weights = [1.25] + [1.0] * (n - 2) + [1.25] if n > 2 else [1.0] * n
    usable = 1.0 - n_grooves * gw
    spans, u = [], -0.5
    for w in weights:
        width = usable * w / sum(weights)
        spans.append((u, u + width))
        u += width + gw
    return spans


def _quad(a, b, v0, v1, sh=lambda u: 0.0):
    return [(a, v0 + sh(a)), (b, v0 + sh(b)), (b, v1 + sh(b)), (a, v1 + sh(a))]


def _split(a, b, v0, v1, pieces, gap, sh):
    """One block cut into `pieces` by sipes `gap` wide (sipes are real gaps in the rubber)."""
    if pieces <= 1:
        return [_quad(a, b, v0, v1, sh)]
    step = (v1 - v0 + gap) / pieces
    return [_quad(a, b, v0 + i * step, v0 + i * step + step - gap, sh) for i in range(pieces)]


def layout(cls: dict) -> list[list[tuple[float, float]]]:
    """Blocks of ONE pitch for a tread class dict (tire_standards.tread_classes[...])."""
    kind = cls["blocks"]
    p = dict(KIND[kind])
    p.update({k: cls[k] for k in ("lat", "shear", "sipe", "vee", "lug_len", "zig") if k in cls})
    sipes = int(cls.get("sipes_per_pitch", 0))
    spans = _ribs(int(cls["grooves"]), float(cls["groove_w"]))
    out: list = []
    last = len(spans) - 1

    if kind == "ribs":
        lat = 0.0 if cls.get("lateral") == "none" else p["lat"]
        for i, (a, b) in enumerate(spans):
            sh = (lambda u, s=p["shear"]: s * u) if cls.get("lateral") == "sipe" else (lambda u: 0.0)
            if i in (0, last) and cls.get("shoulder") == "solid" and lat:
                # shoulder rib: continuous inner band + slotted outer lugs (the shoulder slots of a highway tire)
                inner, outer = (b - 0.4 * (b - a), b) if i == 0 else (a, a + 0.4 * (b - a))
                lug = (a, inner) if i == 0 else (outer, b)
                out.append(_quad(inner, outer, 0.0, 1.0 - 0.04))
                out.append(_quad(lug[0], lug[1], 0.0, 0.76))
            elif not lat:                                         # continuous rib (trailer ST): pitches butt together
                out.append(_quad(a, b, 0.0, 1.0))
            else:
                out += _split(a, b, 0.0, 1.0 - lat, max(1, sipes), 0.05, sh)
    elif kind in ("staggered", "asym", "interlock"):
        for i, (a, b) in enumerate(spans):
            outer_solid = kind == "asym" and (a + b) / 2 > 0.0
            if outer_solid:                                       # asymmetric: stiff outboard ribs, sipes only
                out += _split(a, b, 0.0, 0.96, 2, 0.05, lambda u: 0.12 * u)
                continue
            rows = 2 if kind == "interlock" else 1
            for r in range(rows):
                v0 = r / rows + (0.5 / rows) * (i % 2)
                sh = (lambda u, s=p["shear"]: s * u)
                v1 = v0 + 1.0 / rows - p["lat"]
                out += _split(a, b, v0, v1, max(1, sipes if kind != "interlock" else 1 + (i % 2)), p.get("sipe", 0.04), sh)
    elif kind == "chevron":
        for i, (a, b) in enumerate(spans):
            sh = (lambda u, s=p["vee"]: s * abs(u))
            out += _split(a, b, 0.0, 1.0 - p["lat"], max(1, sipes), p["sipe"], sh)
    elif kind == "lugs":
        L = p["lug_len"]
        sh = (lambda u, s=p["shear"]: s * u)
        # stepped lugs: an outer shoulder lug + an inner block set back along the pitch (the M/T stepped edge)
        out.append(_quad(-0.5, -0.15, 0.0, L, sh))
        out.append(_quad(-0.12, 0.05, 0.04, L - 0.02, sh))
        out.append(_quad(0.15, 0.5, 0.5, 0.5 + L, sh))
        out.append(_quad(-0.05, 0.12, 0.54, 0.5 + L - 0.02, sh))
    elif kind == "zigzag_ribs":
        # continuous ribs whose edges zigzag across the groove (the classic bias-ply look): the rib shifts +-z in u
        z = p["zig"] * float(cls["groove_w"])
        for i, (a, b) in enumerate(spans):
            za = 0.0 if i == 0 else z                 # shoulder ribs keep a straight outer edge (tread width holds)
            zb = 0.0 if i == last else z
            out.append([(a - za, 0.0), (b - zb, 0.0), (b + zb, 0.5), (a + za, 0.5)])
            out.append([(a + za, 0.5), (b + zb, 0.5), (b - zb, 1.0), (a - za, 1.0)])
    else:
        raise ValueError(f"unknown tread kind {kind!r}")
    return out


def dims(diameter_in: float, width_in: float, cls: dict, tread_frac: float = 0.8, rows: int = 64) -> dict:
    """Real tread size + the raster grid both the reference and the audit use (aspect-true pixels)."""
    import math
    tread_w = width_in * tread_frac
    circ = math.pi * diameter_in
    pitch = circ / int(cls["pitches"])
    return {"tread_w_in": round(tread_w, 3), "circ_in": round(circ, 3), "pitch_in": round(pitch, 3),
            "rows": rows, "px_per_pitch": max(6, round(rows * pitch / tread_w))}


# --------------------------------------------------------------------------- raster (reference + audit share this)
def _fill(grid, cols, rows, poly):
    """Scanline-fill a polygon given in pixel coords (x wraps around the circumference)."""
    ys = [p[1] for p in poly]
    for y in range(max(0, int(min(ys))), min(rows, int(max(ys)) + 1)):
        yc = y + 0.5
        xs = []
        n = len(poly)
        for i in range(n):
            (x0, y0), (x1, y1) = poly[i], poly[(i + 1) % n]
            if (y0 <= yc < y1) or (y1 <= yc < y0):
                xs.append(x0 + (yc - y0) * (x1 - x0) / (y1 - y0))
        xs.sort()
        for j in range(0, len(xs) - 1, 2):
            for x in range(int(xs[j] + 0.5), int(xs[j + 1] + 0.5)):
                grid[y][x % cols] = 1


def raster_layout(blocks, pitches: int, px_per_pitch: int = 32, rows: int = 64):
    """1 = rubber (contact), 0 = void. Rows run across the tread (u), columns along the circumference."""
    cols = pitches * px_per_pitch
    grid = [[0] * cols for _ in range(rows)]
    for k in range(pitches):
        for poly in blocks:
            _fill(grid, cols, rows, [((k + v) * px_per_pitch, (u + 0.5) * rows) for u, v in poly])
    return grid


def raster_triangles(tris, cols: int, rows: int):
    """Audit side: triangles already in (s, u) with s in pixels along the circumference, u in 0..rows."""
    grid = [[0] * cols for _ in range(rows)]
    for t in tris:
        x0 = t[0][0]
        poly = [((x - x0 + cols / 2) % cols - cols / 2 + x0, y) for x, y in t]   # unwrap across the seam
        _fill(grid, cols, rows, poly)
    return grid


def metrics(grid) -> dict:
    """void ratio + edge density (rubber/void transitions per pixel) - the numbers the image gate compares."""
    rows, cols = len(grid), len(grid[0])
    rubber = sum(map(sum, grid))
    edges = 0
    for y in range(rows):
        r = grid[y]
        edges += sum(1 for x in range(cols) if r[x] != r[x - 1])
        if y:
            q = grid[y - 1]
            edges += sum(1 for x in range(cols) if r[x] != q[x])
    return {"void": round(1 - rubber / (rows * cols), 3), "edge_density": round(edges / (rows * cols), 4)}


def png(path, grid, crop_cols: int | None = None, scale: int = 2, rubber=(38, 38, 40), void=(214, 214, 208)):
    """Write the raster as a PNG (pure zlib): dark rubber blocks on a light groove background."""
    rows = len(grid)
    cols = min(crop_cols or len(grid[0]), len(grid[0]))
    raw = bytearray()
    for y in range(rows * scale):
        raw.append(0)
        r = grid[y // scale]
        for x in range(cols * scale):
            raw += bytes(rubber if r[x // scale] else void)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    w, h = cols * scale, rows * scale
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b""))
