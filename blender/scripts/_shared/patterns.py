"""
Procedural tiling patterns -> image textures (base colour + normal map) packed into the GLB (shared helper, rule R).

Every pattern is a function (u, v grids in [0,1), palette) -> (rgb[N,N,3], height[N,N]) that tiles seamlessly; the height
field becomes a tangent-space normal map. Patterns serve the era wall/floor finishes (pattern factory), fine surface
detail the geometry cannot carry (basketball pebbles, felt nap, leather grain, wood grain) and anything else that needs
a texture. Units: a pattern covers tile_ft x tile_ft of surface; box_uv() maps world feet to UVs so tiles stay to scale.

  img_material(name, pattern, palette, tile_ft=..., res=512, rough=.., normal_strength=..)  -> bpy material
  box_uv(obj, tile_ft)                                                                   -> world-scaled box UVs
"""
from __future__ import annotations

import math

import bpy
import bmesh
import numpy as np

PATTERNS = {}


def pattern(fn):
    PATTERNS[fn.__name__] = fn
    return fn


def _grid(res):
    v, u = np.mgrid[0:res, 0:res] / res
    return u, v


def _mix(a, b, t):
    t = np.clip(t, 0, 1)[..., None]
    return np.asarray(a)[None, None, :] * (1 - t) + np.asarray(b)[None, None, :] * t


def _noise(res, cells, seed=0):
    """Tileable value noise (bilinear over a periodic lattice)."""
    rng = np.random.default_rng(seed)
    lat = rng.random((cells, cells))
    u, v = _grid(res)
    x, y = u * cells, v * cells
    x0, y0 = np.floor(x).astype(int) % cells, np.floor(y).astype(int) % cells
    x1, y1 = (x0 + 1) % cells, (y0 + 1) % cells
    fx, fy = x - np.floor(x), y - np.floor(y)
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a = lat[y0, x0] * (1 - fx) + lat[y0, x1] * fx
    b = lat[y1, x0] * (1 - fx) + lat[y1, x1] * fx
    return a * (1 - fy) + b * fy


def fbm(res, base=4, octaves=4, seed=0):
    out, amp, tot = np.zeros((res, res)), 1.0, 0.0
    for o in range(octaves):
        out += amp * _noise(res, base * 2 ** o, seed + o)
        tot += amp
        amp *= 0.5
    return out / tot


def _grout(d, width):
    """1 inside a tile, 0 in the grout, smooth bevel between."""
    return np.clip(d / max(width, 1e-6), 0, 1)


# ------------------------------------------------------------------ floors / walls
@pattern
def checkerboard(res, pal, n=4, **_):
    u, v = _grid(res)
    c = ((np.floor(u * n) + np.floor(v * n)) % 2)
    gu, gv = (u * n) % 1, (v * n) % 1
    edge = np.minimum(np.minimum(gu, 1 - gu), np.minimum(gv, 1 - gv))
    h = 0.6 + 0.4 * _grout(edge, 0.02)
    rgb = _mix(pal[0], pal[1], c) * (0.95 + 0.05 * fbm(res, 8, 3, 1))[..., None]
    return rgb, h


@pattern
def hex_tile(res, pal, n=8, **_):
    """Hex mosaic (1900s-20s bath floors): offset rows of hexagons, white field with an accent rosette every 11th tile."""
    u, v = _grid(res)
    y = v * n
    xs = u * n + (np.floor(y) % 2) * 0.5
    dx, dy = np.abs((xs % 1) - 0.5), np.abs((y % 1) - 0.5)
    d = np.maximum(dx * 0.866 + dy * 0.5, dy)                  # hexagon metric
    h = 0.5 + 0.5 * _grout(0.47 - d, 0.05)
    accent = ((np.floor(xs) * 7 + np.floor(y) * 3) % 11 == 0).astype(float)
    grout = np.asarray(pal[2] if len(pal) > 2 else (0.75, 0.75, 0.72))
    rgb = np.where((h > 0.55)[..., None], _mix(pal[0], pal[1], accent), grout[None, None, :])
    return rgb, h


@pattern
def subway(res, pal, rows=8, ratio=2, **_):
    u, v = _grid(res)
    y = v * rows
    x = u * rows / ratio + (np.floor(y) % 2) * 0.5
    gx, gy = x % 1, y % 1
    edge = np.minimum(np.minimum(gx, 1 - gx) * ratio, np.minimum(gy, 1 - gy))
    h = 0.45 + 0.55 * _grout(edge, 0.05)
    rgb = np.where((h > 0.5)[..., None], _mix(pal[0], pal[0], 0) * (0.97 + 0.03 * fbm(res, 16, 2, 3))[..., None],
                   np.asarray(pal[1])[None, None, :])
    return rgb, h


@pattern
def _latewood(x, board, warp):
    """Natural grain: thin dark latewood lines (not 50 % zebra bands) at a per-board ring spacing and phase, warped by
    noise, over a soft low-frequency figure."""
    hsh = (np.sin(board * 12.9898 + 4.1) * 43758.5453) % 1.0
    freq = 2.5 + 2.5 * hsh
    s = np.sin((x * freq + warp * 1.6 + hsh * 7.0) * math.pi * 2) * 0.5 + 0.5
    return np.clip((s - 0.68) / 0.32, 0, 1) ** 1.4, hsh


def wood_strip(res, pal, boards=6, **_):
    """Strip flooring / paneling: boards along v with staggered butt joints, latewood grain per board."""
    u, v = _grid(res)
    b = np.floor(u * boards)
    gu = (u * boards) % 1
    off = (b * 0.37) % 1
    jv = (v + off) % 1
    warp = fbm(res, 2, 3, 5)
    late, hsh = _latewood(gu, b + np.floor(jv * 0 + (v + off)), warp)
    figure = fbm(res, 3, 3, 21)
    tone = 0.82 + 0.18 * hsh
    edge = np.minimum(np.minimum(gu, 1 - gu) * 4, np.minimum(jv, 1 - jv) * 12)
    h = 0.55 + 0.06 * (1 - late) + 0.39 * _grout(edge, 0.03)
    rgb = _mix(pal[1], pal[0], 0.15 + 0.3 * figure + 0.45 * late) * tone[..., None]
    return rgb, h


@pattern
def wood_paneling(res, pal, grooves=8, **_):
    u, v = _grid(res)
    gu = (u * grooves) % 1
    grain = fbm(res, 2, 3, 9)
    streak, _ = _latewood(gu, np.floor(u * grooves), grain * 2.0)
    h = 0.7 + 0.3 * _grout(np.minimum(gu, 1 - gu), 0.04) - 0.05 * streak
    rgb = _mix(pal[1], pal[0], 0.3 + 0.7 * streak) * (0.9 + 0.1 * ((np.floor(u * grooves) * 0.618) % 1))[..., None]
    return rgb, h


@pattern
def knotty_pine(res, pal, **_):
    rgb, h = wood_strip(res, pal, boards=5)
    u, v = _grid(res)
    rng = np.random.default_rng(11)
    for _k in range(7):
        cx, cy, r = rng.random(), rng.random(), 0.02 + 0.02 * rng.random()
        dx = np.minimum(np.abs(u - cx), 1 - np.abs(u - cx))
        dy = np.minimum(np.abs(v - cy), 1 - np.abs(v - cy)) * 0.6
        d = np.sqrt(dx * dx + dy * dy)
        k = np.clip(1 - d / r, 0, 1)
        rgb = rgb * (1 - 0.6 * k[..., None]) + np.asarray(pal[2] if len(pal) > 2 else (0.25, 0.14, 0.07)) * 0.6 * k[..., None]
        h = h - 0.1 * k
    return rgb, h


@pattern
def parquet(res, pal, n=4, slats=4, **_):
    u, v = _grid(res)
    cu, cv = np.floor(u * n), np.floor(v * n)
    gu, gv = (u * n) % 1, (v * n) % 1
    flip = (cu + cv) % 2 == 1
    along = np.where(flip, gv, gu)
    s = (along * slats) % 1
    edge = np.minimum(np.minimum(s, 1 - s) / slats * 6, np.minimum(np.minimum(gu, 1 - gu), np.minimum(gv, 1 - gv)) * 3)
    grain = fbm(res, 16, 3, 4)
    h = 0.55 + 0.45 * _grout(edge, 0.04)
    rgb = _mix(pal[1], pal[0], 0.4 + 0.4 * grain + 0.2 * ((np.floor(along * slats) * 0.618) % 1))
    return rgb, h


@pattern
def herringbone(res, pal, n=2, k=4, **_):
    """True herringbone: 1 x k planks laid in the L-shaped staircase (cell m = (x + y) mod 2k: m < k is a plank running
    +x, m >= k a plank running +y), rotated 45 deg so the rows read as the classic zigzag. Seamless: the texture spans
    whole lattice periods, and plank colours hash a period-invariant plank id."""
    u, v = _grid(res)
    A, B = u * 2 * k * n, v * 2 * k * n
    x, y = (A + B) / 2, (A - B) / 2
    cx, cy = np.floor(x), np.floor(y)
    fx, fy = x - cx, y - cy
    m = (cx + cy) % (2 * k)
    horiz = m < k
    px = np.where(horiz, cx - m, cx)
    py = np.where(horiz, cy, cy - (m - k))
    # distance to the plank outline: across the width + at the two butt ends
    across = np.where(horiz, np.minimum(fy, 1 - fy), np.minimum(fx, 1 - fx))
    along = np.where(horiz, np.where(m == 0, fx, np.where(m == k - 1, 1 - fx, 1.0)),
                     np.where(m == k, fy, np.where(m == 2 * k - 1, 1 - fy, 1.0)))
    edge = np.minimum(across, along)
    h = 0.55 + 0.45 * _grout(edge, 0.07)
    P = 2 * k * n
    sid, did = (px + py) % P, (px - py) % P
    tone = (np.sin(sid * 12.9898 + did * 78.233) * 43758.5453) % 1.0
    grain = 0.5 + 0.5 * np.sin((np.where(horiz, fy, fx) * 9 + tone * 6) * np.pi)
    rgb = _mix(pal[1], pal[0], 0.25 + 0.5 * tone + 0.15 * grain * fbm(res, 16, 3, 2))
    return rgb, h


@pattern
def terrazzo(res, pal, **_):
    u, v = _grid(res)
    rgb = np.ones((res, res, 3)) * np.asarray(pal[0])
    h = np.full((res, res), 0.6)
    rng = np.random.default_rng(3)
    chips = list(pal[1:]) or [(0.4, 0.4, 0.4)]
    for i in range(260):
        cx, cy, r = rng.random(), rng.random(), 0.004 + 0.012 * rng.random()
        dx = np.minimum(np.abs(u - cx), 1 - np.abs(u - cx))
        dy = np.minimum(np.abs(v - cy), 1 - np.abs(v - cy))
        m = (dx * dx + dy * dy) < r * r * (0.6 + 0.4 * rng.random())
        rgb[m] = chips[i % len(chips)]
        h[m] = 0.62
    return rgb, h


@pattern
def shag(res, pal, **_):
    n1, n2 = fbm(res, 32, 3, 21), fbm(res, 64, 2, 22)
    h = 0.3 + 0.7 * (n1 * 0.5 + n2 * 0.5)
    rgb = _mix(pal[1], pal[0], h)
    return rgb, h


@pattern
def berber_carpet(res, pal, **_):
    u, v = _grid(res)
    loops = (np.sin(u * 2 * math.pi * 48) * np.sin(v * 2 * math.pi * 48)) * 0.5 + 0.5
    fleck = fbm(res, 64, 2, 31) > 0.68
    h = 0.4 + 0.6 * loops
    rgb = np.where(fleck[..., None], np.asarray(pal[1])[None, None, :], np.asarray(pal[0])[None, None, :]) * (0.85 + 0.15 * loops)[..., None]
    return rgb, h


@pattern
def damask(res, pal, n=2, **_):
    u, v = _grid(res)
    x, y = (u * n) % 1 - 0.5, (v * n) % 1 - 0.5
    ax = np.abs(x)
    r = np.sqrt(ax * ax + y * y)
    th = np.arctan2(y, ax)
    motif = (np.cos(th * 5) * 0.12 + 0.28 > r) & (r > 0.05) | ((np.abs(y + 0.3) < 0.04) & (ax < 0.15))
    leaf = np.abs(np.sin(ax * 18) * 0.1 + 0.2 - np.abs(y)) < 0.025
    m = (motif | leaf).astype(float)
    h = 0.5 + 0.08 * m
    rgb = _mix(pal[0], pal[1], m * 0.85)
    return rgb, h


@pattern
def floral_wallpaper(res, pal, n=3, **_):
    u, v = _grid(res)
    m = np.zeros((res, res))
    for ox, oy in ((0, 0), (0.5, 0.5)):
        x, y = ((u * n + ox) % 1) - 0.5, ((v * n + oy) % 1) - 0.5
        r, th = np.sqrt(x * x + y * y), np.arctan2(y, x)
        petal = r < 0.16 * (0.55 + 0.45 * np.abs(np.cos(th * 2.5)))
        center = r < 0.04
        m = np.maximum(m, petal * 1.0)
        m = np.where(center, 2.0, m)
    stem = (np.abs(((u * n * 2) % 1) - 0.5 - 0.1 * np.sin(v * n * 2 * math.pi)) < 0.015) & (m == 0)
    rgb = np.ones((res, res, 3)) * np.asarray(pal[0])
    rgb[m == 1] = pal[1]
    rgb[m == 2] = pal[2] if len(pal) > 2 else (0.9, 0.75, 0.2)
    rgb[stem] = (0.3, 0.45, 0.28)
    h = 0.5 + 0.03 * (m > 0)
    return rgb, h


@pattern
def atomic(res, pal, n=3, **_):
    """1950s starbursts + boomerangs on a pastel ground."""
    u, v = _grid(res)
    rgb = np.ones((res, res, 3)) * np.asarray(pal[0])
    rng = np.random.default_rng(50)
    for i in range(n * n * 2):
        cx, cy = rng.random(), rng.random()
        dx = (u - cx + 0.5) % 1 - 0.5
        dy = (v - cy + 0.5) % 1 - 0.5
        r, th = np.sqrt(dx * dx + dy * dy), np.arctan2(dy, dx)
        if i % 2 == 0:                                               # starburst: 8 thin rays + dot
            rays = (np.abs(np.sin(th * 4)) < 0.08) & (r < 0.07)
            rgb[rays | (r < 0.008)] = pal[1]
        else:                                                        # boomerang: thick arc
            arc = (np.abs(r - 0.05) < 0.012) & (np.cos(th - rng.random() * 6.28) > 0.2)
            rgb[arc] = pal[2] if len(pal) > 2 else pal[1]
    return rgb, np.full((res, res), 0.5)


@pattern
def geometric_supergraphic(res, pal, **_):
    """1970s concentric arcs/stripes."""
    u, v = _grid(res)
    r = np.sqrt(u * u + v * v) * 3
    band = np.floor(r * 2) % len(pal)
    rgb = np.asarray(pal)[band.astype(int)]
    return rgb, np.full((res, res), 0.5)


@pattern
def country_plaid(res, pal, n=4, **_):
    u, v = _grid(res)
    su = ((u * n) % 1 < 0.22).astype(float) + ((u * n * 3) % 1 < 0.08) * 0.5
    sv = ((v * n) % 1 < 0.22).astype(float) + ((v * n * 3) % 1 < 0.08) * 0.5
    t = np.clip((su + sv) / 2, 0, 1)
    rgb = _mix(pal[0], pal[1], t * 0.8)
    weave = (np.sin(u * 2 * math.pi * 128) * np.sin(v * 2 * math.pi * 128)) * 0.5 + 0.5
    return rgb * (0.93 + 0.07 * weave)[..., None], 0.5 + 0.05 * weave


@pattern
def sponge_paint(res, pal, **_):
    n = fbm(res, 6, 5, 41)
    rgb = _mix(pal[0], pal[1], (n - 0.35) * 2.5)
    return rgb, 0.5 + 0.03 * n


@pattern
def shiplap(res, pal, boards=6, **_):
    u, v = _grid(res)
    gv = (v * boards) % 1
    h = 0.7 + 0.3 * _grout(np.minimum(gv, 1 - gv) * 3, 0.05)
    rgb = np.ones((res, res, 3)) * np.asarray(pal[0]) * (0.97 + 0.03 * fbm(res, 8, 3, 6))[..., None]
    rgb[h < 0.75] = np.asarray(pal[0]) * 0.55
    return rgb, h


@pattern
def beadboard(res, pal, beads=12, **_):
    u, v = _grid(res)
    gu = (u * beads) % 1
    bead = np.cos((gu - 0.5) * math.pi) ** 0.5
    groove = _grout(np.minimum(gu, 1 - gu), 0.04)
    h = 0.4 + 0.4 * bead * groove + 0.2 * groove
    return np.ones((res, res, 3)) * np.asarray(pal[0]) * (0.88 + 0.12 * h)[..., None], h


@pattern
def plaster_smooth(res, pal, **_):
    n = fbm(res, 8, 5, 61)
    return np.ones((res, res, 3)) * np.asarray(pal[0]) * (0.97 + 0.03 * n)[..., None], 0.5 + 0.04 * n


@pattern
def brick(res, pal, rows=8, **_):
    rgb, h = subway(res, [pal[0], pal[1] if len(pal) > 1 else (0.7, 0.7, 0.68)], rows=rows, ratio=2.7)
    return rgb * (0.85 + 0.25 * fbm(res, 16, 3, 71))[..., None], h - 0.05 * fbm(res, 32, 2, 72)


# ------------------------------------------------------------------ fine surface detail (balls, cloth, leather)
@pattern
def pebble(res, pal, n=64, **_):
    """Basketball cover: dense round pebbles (domes on a hex lattice)."""
    u, v = _grid(res)
    y = v * n
    x = u * n + (np.floor(y) % 2) * 0.5
    dx, dy = (x % 1) - 0.5, (y % 1) - 0.5
    d = np.sqrt(dx * dx + dy * dy)
    h = np.clip(1 - d / 0.45, 0, 1) ** 0.6
    return np.ones((res, res, 3)) * np.asarray(pal[0]) * (0.9 + 0.1 * h)[..., None], h


@pattern
def felt(res, pal, **_):
    n = fbm(res, 48, 3, 81)
    return _mix(pal[0], pal[1] if len(pal) > 1 else pal[0], n), n


@pattern
def leather(res, pal, **_):
    n = fbm(res, 24, 4, 91)
    cells = np.abs(n - 0.5) < 0.03
    h = 0.6 - 0.2 * cells
    return np.ones((res, res, 3)) * np.asarray(pal[0]) * (0.92 + 0.08 * n)[..., None], h


# ------------------------------------------------------------------ images + material
def _normal_from_height(h, strength):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * strength
    nz = 1.0 / np.sqrt(gx * gx + gy * gy + 1)
    return np.stack([(-gx * nz) * 0.5 + 0.5, (-gy * nz) * 0.5 + 0.5, nz * 0.5 + 0.5], -1)


def _image(name, rgb, colorspace):
    res = rgb.shape[0]
    img = bpy.data.images.new(name, res, res, alpha=False, float_buffer=False, is_data=(colorspace == "Non-Color"))
    img.colorspace_settings.name = colorspace       # before the pixels: changing it later regenerates a blank buffer
    px = np.ones((res, res, 4), dtype=np.float32)
    px[..., :3] = np.clip(rgb, 0, 1)
    img.pixels.foreach_set(px.ravel())
    img.update()
    img.file_format = "PNG"
    img.pack()
    return img


def img_material(name, pat, palette, res=512, rough=0.6, metal=0.0, normal_strength=4.0, **kw):
    """Principled material with a packed base-colour + normal-map image; the glTF exporter embeds both."""
    rgb, h = PATTERNS[pat](res, [tuple(c) for c in palette], **kw)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    col = nt.nodes.new("ShaderNodeTexImage")
    col.image = _image(f"{name}_BaseColor", rgb, "sRGB")
    nt.links.new(col.outputs["Color"], bsdf.inputs["Base Color"])
    nor = nt.nodes.new("ShaderNodeTexImage")
    nor.image = _image(f"{name}_Normal", _normal_from_height(h, normal_strength * res / 128), "Non-Color")
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(nor.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    m.diffuse_color = (*np.clip(rgb.reshape(-1, 3).mean(0), 0, 1), 1.0)
    return m


def box_uv(obj, tile_ft=2.0):
    """World-scaled box projection: each face takes the two axes of its dominant normal; 1 tile = tile_ft feet."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv = bm.loops.layers.uv.verify()
    mw = obj.matrix_world
    for f in bm.faces:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        a, b = [(1, 2), (0, 2), (0, 1)][ax]
        for lp in f.loops:
            co = mw @ lp.vert.co
            lp[uv].uv = (co[a] / tile_ft, co[b] / tile_ft)
    bm.to_mesh(me)
    bm.free()


def sphere_uv(obj):
    """Equirectangular UVs for balls (pebble / felt / leather patterns)."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        us = []
        for lp in f.loops:
            x, y, z = lp.vert.co.normalized()
            us.append((0.5 + math.atan2(y, x) / (2 * math.pi), 0.5 + math.asin(max(-1, min(1, z))) / math.pi))
        lo = min(u for u, _ in us)
        for lp, (uu, vv) in zip(f.loops, us):
            if uu - lo > 0.5:                      # seam fix
                uu -= 1.0
            lp[uv].uv = (uu * 4, vv * 2)           # 4x2 repeats keep pebbles round-ish
    bm.to_mesh(me)
    bm.free()


def planar_uv(obj, tile_ft=2.0, drop_axis=None):
    """One planar projection for the whole mesh (drops the object's thinnest axis unless given). No UV seams, so the
    exporter keeps shared vertex normals across the eased edges (per-face box UVs split every edge and read as faceted
    to the smooth-shading gate). Use for slabs, panels and swatches; box_uv for chunky solids."""
    me = obj.data
    if drop_axis is None:
        dims = obj.dimensions
        drop_axis = min(range(3), key=lambda i: dims[i])
    a, b = [(1, 2), (0, 2), (0, 1)][drop_axis]
    bm = bmesh.new()
    bm.from_mesh(me)
    uv = bm.loops.layers.uv.verify()
    mw = obj.matrix_world
    for f in bm.faces:
        for lp in f.loops:
            co = mw @ lp.vert.co
            lp[uv].uv = (co[a] / tile_ft, co[b] / tile_ft)
    bm.to_mesh(me)
    bm.free()
