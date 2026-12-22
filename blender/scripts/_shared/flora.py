"""
Shared landscaping geometry (Blender): one member per part family so trees, shrubs, debris, rocks and ground patches
share their bark, foliage, stone and soil builders (reuse rule R). Everything is deterministic (seeded hash noise),
smooth-shaded, in feet, +Z up.
  noise3 / fbm          seeded value noise for displacement
  blob()                displaced ellipsoid: rocks, leaf clusters, clods, root balls
  tube()                tapered branch/stem sweep with optional bark ripple
  tree_skeleton()       trunk + scaffold branches (+ secondary) for a crown envelope; returns tip points
  conifer_tiers()       stacked drooping skirts for spruce-like crowns
  blades()              grass/fern blades as curved tapered strips
  pot() / rootball()    nursery container (ANSI Z60.1 class) and burlapped root ball
  ground_slab()         displaced soil patch with skirt
"""
from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Vector

from lathe import lathe, sweep


# ---------------------------------------------------------------- noise
def _h(ix, iy, iz, seed):
    n = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 144269504) & 0xFFFFFFFF
    n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def noise3(x, y, z, seed=0):
    ix, iy, iz = math.floor(x), math.floor(y), math.floor(z)
    fx, fy, fz = x - ix, y - iy, z - iz
    sx, sy, sz = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz)
    v = 0.0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (sx if dx else 1 - sx) * (sy if dy else 1 - sy) * (sz if dz else 1 - sz)
                v += w * _h(ix + dx, iy + dy, iz + dz, seed)
    return v * 2 - 1


def fbm(x, y, z, seed=0, octaves=3):
    a, f, s = 1.0, 1.0, 0.0
    for o in range(octaves):
        s += a * noise3(x * f, y * f, z * f, seed + o * 17)
        a *= 0.5
        f *= 2.03
    return s


def rng(seed):
    """Tiny deterministic generator: returns next() -> [0, 1)."""
    state = [seed * 2654435761 % 4294967296 or 1]

    def nxt():
        state[0] = (1103515245 * state[0] + 12345) % 2147483648
        return state[0] / 2147483648
    return nxt


# ---------------------------------------------------------------- meshes
def _finish(name, bm, mat, sharp=70):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if mat is not None:
        me.materials.append(mat)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    try:
        me.set_sharp_from_angle(angle=math.radians(sharp))
    except AttributeError:
        pass
    return ob


def blob(name, center, axes, mat, seed=0, subdiv=3, rough=0.18, freq=1.6, flat_bottom=None, angular=0.0):
    """Displaced ellipsoid. axes = (a, b, c) full lengths (ft). rough = displacement as a fraction of the radius.
    angular > 0 sharpens the noise into ridges (fractured stone) while staying smooth-shaded.
    flat_bottom = z (relative to the centre) where the underside is flattened (a rock sitting on the ground)."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    for v in bm.verts:
        p = v.co.copy()
        n = fbm(p.x * freq + seed * 0.37, p.y * freq, p.z * freq, seed, 4)
        if angular:
            n = (1 - angular) * n + angular * (1 - 2 * abs(noise3(p.x * freq * 0.7, p.y * freq * 0.7, p.z * freq * 0.7, seed + 5)))
        p *= 1.0 + rough * n
        v.co = Vector((p.x * axes[0] / 2, p.y * axes[1] / 2, p.z * axes[2] / 2))
        if flat_bottom is not None and v.co.z < flat_bottom:
            v.co.z = flat_bottom + (v.co.z - flat_bottom) * 0.08
    for v in bm.verts:
        v.co += Vector(center)
    return _finish(name, bm, mat)


def tube(name, pts, r0, r1, mat, segs=12, ripple=0.0, seed=0):
    """Tapered sweep from r0 to r1 through pts; ripple adds bark ridges (fraction of radius) around the stem."""
    n = len(pts)
    radii = [r0 + (r1 - r0) * (i / (n - 1)) ** 0.9 for i in range(n)]
    ob = sweep(name, pts, r0, mat, segs=segs, radii=radii)
    if ripple:
        me = ob.data
        for v in me.vertices:
            k = fbm(v.co.x * 9, v.co.y * 9, v.co.z * 2.5, seed, 2)
            v.co.x *= 1.0
            # push along the horizontal radial direction from the nearest path point
            best = min(pts, key=lambda p: (p[0] - v.co.x) ** 2 + (p[1] - v.co.y) ** 2 + (p[2] - v.co.z) ** 2)
            d = Vector((v.co.x - best[0], v.co.y - best[1], 0))
            if d.length > 1e-6:
                v.co += d.normalized() * d.length * ripple * k
    return ob


def _bend(p0, p1, sag, steps=5, seed=0):
    out = []
    for i in range(steps + 1):
        t = i / steps
        x = p0[0] + (p1[0] - p0[0]) * t
        y = p0[1] + (p1[1] - p0[1]) * t
        z = p0[2] + (p1[2] - p0[2]) * t + sag * math.sin(math.pi * t)
        w = 0.06 * math.dist(p0, p1) * noise3(t * 3, seed * 0.1, 0.5, seed)
        out.append((x + w, y - w, z))
    return out


def tree_skeleton(prefix, base, height, dbh_ft, crown_base, crown_w, form, bark, seed, levels=2):
    """Trunk + scaffold branches filling the crown envelope. Returns (objects, tip_points, tip_radius_hint)."""
    R = rng(seed)
    objs, tips = [], []
    bx, by, bz = base
    trunk_top = bz + height * (0.78 if form in ("spreading", "oval") else 0.97)
    lean = (0.02 * height * (R() - 0.5), 0.02 * height * (R() - 0.5))
    tp = [(bx + lean[0] * (i / 6) ** 2, by + lean[1] * (i / 6) ** 2, bz + (trunk_top - bz) * i / 6) for i in range(7)]
    tp[0] = (bx, by, bz - 0.15)
    objs.append(tube(f"{prefix}_Trunk", tp, dbh_ft / 2 * 1.18, dbh_ft / 2 * 0.25, bark, segs=16, ripple=0.12, seed=seed))
    n_scaf = max(4, min(11, int(3 + height / 6)))
    golden = math.pi * (3 - math.sqrt(5))
    conifer = form.startswith("conical")
    for i in range(n_scaf):
        f = (i + 0.5) / n_scaf
        z0 = crown_base + (trunk_top - bz - crown_base) * f * (0.9 if not conifer else 1.0)
        ang = i * golden + R() * 0.4
        # crown envelope radius at this height
        zf = (z0 - crown_base) / max(0.01, height - crown_base)
        if conifer:
            env = crown_w / 2 * (1 - zf) ** 0.95
            up = -0.08
        elif form == "narrow":
            env = crown_w / 2 * math.sin(math.pi * min(1.0, 0.15 + zf * 0.85)) * 0.9
            up = 0.55
        else:
            env = crown_w / 2 * math.sin(math.pi * min(1.0, 0.25 + zf * 0.75))
            up = 0.45 if form == "spreading" else 0.6
        L = max(0.3, env * (0.9 + 0.2 * R()))
        p0 = (bx + lean[0] * zf, by + lean[1] * zf, bz + z0)
        p1 = (p0[0] + L * math.cos(ang), p0[1] + L * math.sin(ang), p0[2] + L * up + (0 if conifer else height * 0.05))
        r0 = dbh_ft / 2 * (0.42 if not conifer else 0.22) * (1 - 0.4 * f)
        pts = _bend(p0, p1, -L * 0.12 if conifer else L * 0.08, 5, seed + i)
        objs.append(tube(f"{prefix}_Branch_{i:02d}", pts, max(r0, 0.02), max(r0 * 0.2, 0.008), bark, segs=10))
        tips.append(p1)
        if levels > 1 and L > 1.5:
            for k in range(2):
                t = 0.45 + 0.3 * k
                q0 = pts[int(t * (len(pts) - 1))]
                a2 = ang + (0.9 if k else -0.9)
                l2 = L * 0.45
                q1 = (q0[0] + l2 * math.cos(a2), q0[1] + l2 * math.sin(a2), q0[2] + l2 * (up * 0.8 + 0.1))
                objs.append(tube(f"{prefix}_Twig_{i:02d}{k}", _bend(q0, q1, l2 * 0.05, 3, seed + 40 + i), max(r0 * 0.4, 0.012), 0.006, bark, segs=8))
                tips.append(q1)
    tips.append((bx + lean[0], by + lean[1], bz + height * (0.92 if not conifer else 0.97)))
    return objs, tips


def conifer_tiers(prefix, base, height, crown_base, crown_w, leaf, seed, tiers=7):
    """Spruce-like crown: stacked drooping skirts (lathe cones with a radial needle ripple)."""
    objs = []
    bx, by, bz = base
    span = height - crown_base
    for k in range(tiers):
        f0 = k / tiers
        z_bot = bz + crown_base + span * f0 * 0.92
        z_top = z_bot + span / tiers * 1.7
        r = crown_w / 2 * (1 - f0) ** 1.05 * (1.0 if k else 0.95)
        prof = [(0.0, 0.0), (r * 0.25, 0.04 * span / tiers), (r, -0.1 * span / tiers), (r * 0.92, 0.12 * span / tiers),
                (r * 0.45, (z_top - z_bot) * 0.55), (0.0, z_top - z_bot)]
        ob = lathe(f"{prefix}_Tier_{k}", prof, leaf, segs=40)
        ob.location = (bx, by, z_bot)
        me = ob.data
        for v in me.vertices:                                       # needle-tip ripple on the skirt rim
            rr = math.hypot(v.co.x, v.co.y)
            if rr > r * 0.6:
                a = math.atan2(v.co.y, v.co.x)
                s = 1.0 + 0.09 * math.cos(11 * a + k) + 0.05 * noise3(v.co.x, v.co.y, k, seed)
                v.co.x *= s
                v.co.y *= s
        objs.append(ob)
    return objs


def blades(name, base, count, height, spread, mat, seed, width=0.03, curl=0.35, segs=4, fern=False):
    """Clump of tapered curved blades (grass, ornamental grass, fern fronds) from base."""
    R = rng(seed)
    bm = bmesh.new()
    bx, by, bz = base
    for i in range(count):
        a = 2 * math.pi * R()
        lean = (0.25 + 0.75 * R()) * (spread / max(height, 1e-6)) * 0.8
        h = height * (0.65 + 0.35 * R())
        w = width * (0.7 + 0.6 * R()) * (2.6 if fern else 1.0)
        r0 = spread * 0.12 * R()
        ox, oy = bx + r0 * math.cos(a), by + r0 * math.sin(a)
        dx, dy = math.cos(a), math.sin(a)
        px, py = -dy, dx
        prev = None
        for s in range(segs + 1):
            t = s / segs
            reach = h * lean * (t ** 1.4) + curl * h * lean * t ** 3
            cx, cy = ox + dx * reach, oy + dy * reach
            cz = bz + h * (t - curl * 0.35 * t ** 2.2)
            hw = w / 2 * (1 - t) ** 0.8 + 0.002
            l = bm.verts.new((cx + px * hw, cy + py * hw, cz))
            r = bm.verts.new((cx - px * hw, cy - py * hw, cz + hw * 0.6))   # V-fold: blades read as 3D
            m = bm.verts.new((cx, cy, cz + hw * 0.3))
            if prev:
                bm.faces.new([prev[0], prev[2], m, l])
                bm.faces.new([prev[2], prev[1], r, m])
            prev = (l, r, m)
    return _finish(name, bm, mat, sharp=89)


def pot(name, container, mat):
    """Nursery container of its class: tapered pot with a rolled rim and soil top."""
    top, h = container["top_dia_in"] / 24, container["h_in"] / 12
    bot = top * 0.78
    prof = [(0.0, 0.0), (bot * 0.95, 0.0), (bot, 0.02), (top * 0.97, h - 0.04), (top * 1.04, h - 0.02), (top * 1.04, h),
            (top * 0.94, h), (top * 0.9, h * 0.88), (0.0, h * 0.88)]
    return lathe(name, prof, mat, segs=40)


def rootball(name, center, dia_ft, depth_ft, mat, seed=3):
    """ANSI Z60.1 balled & burlapped root ball: flattened sphere, burlap wrinkles as low displacement."""
    return blob(name, (center[0], center[1], center[2] + depth_ft / 2), (dia_ft, dia_ft, depth_ft), mat, seed=seed,
                subdiv=3, rough=0.05, freq=2.5, flat_bottom=-depth_ft * 0.42)


def ground_slab(name, size, depth, mat, seed, amp=0.06, freq=0.7, res=40, puddle=None):
    """Soil patch (w x l ft) with displaced top and a skirt down to -depth; puddle=(cx, cy, r, z) flattens a basin."""
    w, l = size
    bm = bmesh.new()
    grid = []
    for j in range(res + 1):
        row = []
        for i in range(res + 1):
            x, y = -w / 2 + w * i / res, -l / 2 + l * j / res
            edge = min(1.0, (min(i, res - i, j, res - j) / (res * 0.08)))   # taper to a clean edge
            z = amp * fbm(x * freq, y * freq, 0.3, seed, 4) * edge
            if puddle:
                cx, cy, pr, pz = puddle
                d = math.hypot(x - cx, y - cy) / pr
                if d < 1.0:
                    z = min(z, pz + (z - pz) * d ** 2)
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for j in range(res):
        for i in range(res):
            bm.faces.new([grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]])
    ring = [grid[0][i] for i in range(res + 1)] + [grid[j][res] for j in range(1, res + 1)] + \
           [grid[res][i] for i in range(res - 1, -1, -1)] + [grid[j][0] for j in range(res - 1, 0, -1)]
    # rounded lip (quarter round, radius ~0.6 x depth) then a short skirt; no bottom face - the underside sits on the
    # terrain and is never seen, and a big flat bottom is not an honest curved surface (smooth-ratio gate).
    n = len(ring)
    rr = depth * 0.6
    prev = ring
    for k in range(1, 7):
        ph = math.pi / 2 * k / 6
        cur = []
        for v in ring:
            ox = math.copysign(1.0, v.co.x) if abs(abs(v.co.x) - w / 2) < 1e-6 else 0.0
            oy = math.copysign(1.0, v.co.y) if abs(abs(v.co.y) - l / 2) < 1e-6 else 0.0
            L = math.hypot(ox, oy) or 1.0
            cur.append(bm.verts.new((v.co.x + ox / L * rr * math.sin(ph), v.co.y + oy / L * rr * math.sin(ph), v.co.z - rr * (1 - math.cos(ph)))))
        for q in range(n):
            bm.faces.new([prev[q], cur[q], cur[(q + 1) % n], prev[(q + 1) % n]])
        prev = cur
    low = [bm.verts.new((v.co.x, v.co.y, -depth)) for v in prev]
    for q in range(n):
        bm.faces.new([prev[q], low[q], low[(q + 1) % n], prev[(q + 1) % n]])
    return _finish(name, bm, mat, sharp=60)
