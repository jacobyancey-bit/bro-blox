"""
Detailed foliage (Blender) - the user's tree method (2026-12-21): build the woody structure in large detail, build ONE
leaf per species at full resolution, then shrink and multiply that leaf around the tree.
  leaf_mesh(kind)        one high-detail leaf (oak lobed, maple palmate, birch serrate ovate) as a mesh datablock,
                         modelled at true size with midrib fold, cupping, curl and vein ripple (reads curved, not flat);
                         pine = needle fascicle, spruce = needle-clad shoot
  sprig_mesh(kind)       a twig carrying N scaled copies of that leaf, merged into one mesh datablock
  scatter_sprigs()       places linked duplicates of the sprig (one shared mesh -> the GLB stores the leaf once)
  detailed_skeleton()    root-flared bark trunk + scaffold -> secondary -> tertiary branches; returns twig tips + frames
Units: feet, +Z up. Deterministic (seeded).
"""
from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from lathe import lathe, sweep
import flora

IN = 1 / 12.0

# leaf outlines: (length_in, width_in, lobes, lobe_depth, teeth, tip) - true leaf sizes for the species
LEAF = {
    "oak":   {"len_in": 4.5, "wid_in": 2.6, "lobes": 7, "depth": 0.42, "teeth": 0, "petiole_in": 0.5},
    "maple": {"len_in": 4.0, "wid_in": 4.4, "lobes": 5, "depth": 0.55, "teeth": 3, "petiole_in": 2.0, "palmate": True},
    "birch": {"len_in": 2.6, "wid_in": 1.7, "lobes": 0, "depth": 0.0, "teeth": 22, "petiole_in": 0.6},
}


PART_BLADE, PART_STALK, PART_RIB = 0, 1, 2        # face attribute "part": products split on it; trees ignore it


def _tag_from(bm, n_before, code):
    """Tag every face created after the first n_before faces with `code` (face int layer 'part')."""
    lay = bm.faces.layers.int.get("part") or bm.faces.layers.int.new("part")
    bm.faces.ensure_lookup_table()
    for f in list(bm.faces)[n_before:]:
        f[lay] = code


def _tag(face, code, bm):
    """Tag one face (the 'part' layer must already exist: adding a layer invalidates live BMFace references)."""
    face[bm.faces.layers.int["part"]] = code


def _mesh_from_bm(name, bm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    return me


def _outline(kind, t):
    """Half-width of the blade at fraction t (0 petiole .. 1 tip) and angle a in [-1, 1] across; returns radius scale."""
    L = LEAF[kind]
    base = math.sin(math.pi * min(1.0, t) ** 0.85) ** 0.9                 # ovate envelope
    if L["lobes"] and not L.get("palmate"):                               # pinnately lobed (oak)
        lob = 1 - L["depth"] * (0.5 - 0.5 * math.cos(2 * math.pi * L["lobes"] / 2 * t)) * (1 - t * 0.3)
        base *= lob
    if L["teeth"] and not L.get("palmate"):                               # serrate margin (birch)
        base *= 1 - 0.06 * (0.5 + 0.5 * math.cos(2 * math.pi * L["teeth"] * t))
    return base


def leaf_point(kind, u, t):
    """Point on the leaf surface at u (-1 left margin .. 1 right) and t (0 petiole .. 1 tip), feet."""
    L = LEAF[kind]
    ln, wd = L["len_in"] * IN, L["wid_in"] * IN
    if L.get("palmate"):                                          # maple: pointed radial lobes from the petiole
        ang = u * math.pi * 0.66
        ph = (ang / (2 * math.pi * 0.66 / L["lobes"]) + 0.5) % 1.0   # 0..1 across each lobe
        tri = 1 - 2 * abs(ph - 0.5)                                  # triangle wave: 1 at the lobe tip
        lobe = (1 - L["depth"]) + L["depth"] * tri ** 0.75           # V sinuses, pointed tips
        tph = (ph * (2 * L["teeth"] + 1)) % 1.0
        tooth = 1 - 0.06 * abs(tph - 0.5) * 2                        # small marginal teeth
        rr = (ln * 0.95) * lobe * tooth * t * (1.0 - 0.18 * abs(u) ** 2)
        x, y = rr * math.sin(ang) * (wd / ln), rr * math.cos(ang)
    else:
        hw = wd / 2 * _outline(kind, t)
        x, y = u * hw, ln * t
    fold = 0.10 * wd * abs(u) ** 1.2                              # midrib V-fold
    cup = -0.06 * wd * (1 - u * u)                                # blade cups
    curl = 0.12 * ln * t ** 2.2                                   # tip curls down
    vein = 0.008 * wd * math.cos(6 * math.pi * u) * math.sin(math.pi * t)
    return Vector((x, y, fold + cup - curl + vein))


def leaf_bm(kind, nu=None, nv=None):
    """One leaf at true size in a bmesh: blade along +Y from the petiole, width along X, fold/cup along Z.
    The petiole faces carry part=PART_STALK."""
    L = LEAF[kind]
    if nu is None:                                                        # master leaf: fine enough for the lobes/teeth
        nu, nv = (96, 24) if L.get("palmate") else (40, 56)
    bm = bmesh.new()
    grid = [[bm.verts.new(leaf_point(kind, -1 + 2 * i / nu, j / nv)) for i in range(nu + 1)] for j in range(nv + 1)]
    for j in range(nv):
        for i in range(nu):
            q = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]
            if len({tuple(round(c, 6) for c in v.co) for v in q}) >= 3:
                bm.faces.new(q)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    # petiole: short tapered stalk behind the blade
    n0 = len(bm.faces)
    pl = L["petiole_in"] * IN
    pet = []
    for k in range(10):
        a = 2 * math.pi * k / 10
        pet.append([bm.verts.new((0.012 * IN * 6 * math.cos(a) * (1 - 0.3 * s), -pl * (1 - s), 0.012 * IN * 6 * math.sin(a) * (1 - 0.3 * s)))
                    for s in (0.0, 1.0)])
    for k in range(10):
        a, b = pet[k], pet[(k + 1) % 10]
        bm.faces.new([a[0], b[0], b[1], a[1]])
    _tag_from(bm, n0, PART_STALK)
    return bm


def _needle_strip(bm, base, d, length, width, segs=4, fold=0.14):
    """A needle as a shallow V-folded strip (halves ~16 deg off flat, normals < 40 deg apart): reads round, no coarse creases."""
    d = Vector(d).normalized()
    side = d.cross(Vector((0, 0, 1)))
    if side.length < 1e-6:
        side = d.cross(Vector((1, 0, 0)))
    side.normalize()
    up = side.cross(d).normalized()
    prev = None
    for s in range(segs + 1):
        t = s / segs
        c = Vector(base) + d * length * t
        hw = width / 2 * (1 - t) ** 0.6 + width * 0.05
        l = bm.verts.new(c + side * hw)
        m = bm.verts.new(c + up * hw * fold * 2)
        r = bm.verts.new(c - side * hw)
        if prev:
            bm.faces.new([prev[0], prev[1], m, l])
            bm.faces.new([prev[1], prev[2], r, m])
        prev = (l, m, r)



def needle_fascicle_bm(n=2, length_in=4.0, segs=6, ring=12):
    """Pine: n needles bundled in a sheath, splayed slightly (V-strip needles)."""
    bm = bmesh.new()
    ln = length_in * IN
    for k in range(n):
        a = 2 * math.pi * k / n
        _needle_strip(bm, (0, 0, 0), (math.cos(a) * 0.12, 1.0, math.sin(a) * 0.12), ln, 0.06 * IN, segs=segs)
    n0 = len(bm.faces)
    sheath = []
    rings = 3 if ring <= 12 else 6
    for s in range(rings):
        sheath.append([bm.verts.new((0.06 * IN * math.cos(2 * math.pi * q / ring), -0.25 * IN + 0.3 * IN * s / (rings - 1),
                                     0.06 * IN * math.sin(2 * math.pi * q / ring))) for q in range(ring)])
    for ra, rb in zip(sheath, sheath[1:]):
        for q in range(ring):
            bm.faces.new([ra[q], ra[(q + 1) % ring], rb[(q + 1) % ring], rb[q]])
    _tag_from(bm, n0, PART_STALK)
    return bm


def spruce_shoot_bm(length_in=5.0, needles=36):
    """Spruce: a shoot with short stiff needles all round (bottlebrush, V-strip needles)."""
    bm = bmesh.new()
    ln = length_in * IN
    R = flora.rng(7)
    for k in range(needles):
        t = (k + 0.5) / needles
        a = k * 2.39996
        d = (math.cos(a) * 0.8, 0.55, math.sin(a) * 0.8)
        nl = 0.7 * IN * (0.8 + 0.4 * R()) * (1 - 0.4 * t)
        _needle_strip(bm, (0, ln * t, 0), d, nl, 0.05 * IN, segs=3)
    n0 = len(bm.faces)
    stem = []
    for s in range(5):
        stem.append([bm.verts.new((0.05 * IN * math.cos(2 * math.pi * q / 12) * (1 - 0.5 * s / 4), ln * s / 4, 0.05 * IN * math.sin(2 * math.pi * q / 12) * (1 - 0.5 * s / 4)))
                     for q in range(12)])
    for ra, rb in zip(stem, stem[1:]):
        for q in range(12):
            bm.faces.new([ra[q], ra[(q + 1) % 12], rb[(q + 1) % 12], rb[q]])
    _tag_from(bm, n0, PART_STALK)
    return bm


def unit_bm(kind, res="high"):
    """res='high' = the master leaf (product / close-up); 'mid' = the copy shrunk onto sprigs (vertex budget)."""
    if kind == "pine":
        return needle_fascicle_bm(segs=104, ring=24) if res == "high" else needle_fascicle_bm()
    if kind == "spruce":
        return spruce_shoot_bm(needles=56 if res == "high" else 16)
    if res == "high":
        return leaf_bm(kind)
    return leaf_bm(kind, nu=24, nv=6) if LEAF[kind].get("palmate") else leaf_bm(kind, nu=10, nv=12)


def leaf_mesh(kind, name=None):
    """The high-detail single leaf (or fascicle / shoot) as a reusable mesh datablock."""
    return _mesh_from_bm(name or f"Leaf_{kind}", unit_bm(kind))


def sprig_mesh(kind, leaves=10, twig_len_ft=0.9, scale=1.0, seed=1, name=None):
    """A twig with `leaves` copies of the high-detail leaf (shrunk by `scale`), merged into one shared mesh."""
    src = unit_bm(kind, "mid")
    bm = bmesh.new()
    R = flora.rng(seed)
    # twig along +Y
    rings = []
    for s in range(6):
        t = s / 5
        rad = 0.018 * (1 - 0.6 * t) * max(scale, 0.5)
        rings.append([bm.verts.new((rad * math.cos(2 * math.pi * q / 12), twig_len_ft * t, rad * math.sin(2 * math.pi * q / 12) + 0.03 * twig_len_ft * math.sin(math.pi * t)))
                      for q in range(12)])
    for ra, rb in zip(rings, rings[1:]):
        for q in range(12):
            bm.faces.new([ra[q], ra[(q + 1) % 12], rb[(q + 1) % 12], rb[q]])
    for k in range(leaves):
        t = 0.25 + 0.75 * (k + 0.5) / leaves
        side = 1 if k % 2 else -1
        roll = side * (0.9 + 0.4 * R())
        m = (Matrix.Translation((0, twig_len_ft * t, 0.03 * twig_len_ft * math.sin(math.pi * t)))
             @ Matrix.Rotation(side * (0.7 + 0.35 * R()), 4, "Z")
             @ Matrix.Rotation(roll * 0.35, 4, "Y")
             @ Matrix.Rotation(-0.25 - 0.2 * R(), 4, "X")
             @ Matrix.Scale(scale * (0.75 + 0.35 * R() if kind not in ("pine", "spruce") else 1.0), 4))
        vmap = {}
        for v in src.verts:
            vmap[v] = bm.verts.new(m @ v.co)
        for f in src.faces:
            bm.faces.new([vmap[v] for v in f.verts])
    if kind in ("pine", "spruce"):                                        # terminal tuft/shoot at the twig tip
        m = Matrix.Translation((0, twig_len_ft, 0)) @ Matrix.Scale(scale * 1.2, 4)
        vmap = {v: bm.verts.new(m @ v.co) for v in src.verts}
        for f in src.faces:
            bm.faces.new([vmap[v] for v in f.verts])
    src.free()
    return _mesh_from_bm(name or f"Sprig_{kind}", bm)


def scatter_sprigs(prefix, mesh, frames, mat, seed=0):
    """Linked duplicates of one sprig mesh at each (position, direction) frame. Returns the objects."""
    if mat is not None and not mesh.materials:
        mesh.materials.append(mat)
    R = flora.rng(seed)
    out = []
    for i, (p, d) in enumerate(frames):
        ob = bpy.data.objects.new(f"{prefix}_{i:03d}", mesh)
        bpy.context.collection.objects.link(ob)
        dv = Vector(d).normalized() if Vector(d).length > 1e-6 else Vector((0, 1, 0))
        q = dv.to_track_quat("Y", "Z")
        ob.rotation_mode = "QUATERNION"
        ob.rotation_quaternion = q @ Matrix.Rotation((R() - 0.5) * 1.2, 4, "Y").to_quaternion()
        ob.location = p
        out.append(ob)
    return out


def _bend(p0, p1, sag, steps, seed):
    out = []
    for i in range(steps + 1):
        t = i / steps
        w = 0.05 * math.dist(p0, p1) * flora.noise3(t * 3, seed * 0.13, 0.5, seed)
        out.append((p0[0] + (p1[0] - p0[0]) * t + w, p0[1] + (p1[1] - p0[1]) * t - w,
                    p0[2] + (p1[2] - p0[2]) * t + sag * math.sin(math.pi * t)))
    return out


def detailed_skeleton(prefix, base, height, dbh_ft, crown_base, crown_w, form, bark, seed, levels=3):
    """Woody structure in detail: flared, bark-rippled trunk; scaffold branches on the golden angle filling the crown
    envelope; secondary and tertiary branches. Returns (objects, frames) where frames = [(tip, direction)] for sprigs."""
    R = flora.rng(seed)
    objs, frames = [], []
    bx, by, bz = base
    conifer = form.startswith("conical")
    trunk_top = bz + height * (0.8 if form in ("spreading", "oval") else 0.98)
    lean = (0.015 * height * (R() - 0.5), 0.015 * height * (R() - 0.5))
    tp = [(bx + lean[0] * (i / 10) ** 2, by + lean[1] * (i / 10) ** 2, bz + (trunk_top - bz) * i / 10) for i in range(11)]
    tp[0] = (bx, by, bz - 0.2)
    objs.append(flora.tube(f"{prefix}_Trunk", tp, dbh_ft / 2 * 1.12, dbh_ft / 2 * 0.18, bark, segs=24, ripple=0.1, seed=seed))
    flare = lathe(f"{prefix}_RootFlare", [(0.0, -0.1), (dbh_ft * 1.05, -0.1), (dbh_ft * 0.8, 0.05), (dbh_ft * 0.62, dbh_ft * 0.35),
                                          (dbh_ft * 0.56, dbh_ft * 0.9), (0.0, dbh_ft * 0.9)], bark, segs=32)
    for v in flare.data.vertices:                                       # buttress lobes
        a = math.atan2(v.co.y, v.co.x)
        s = 1 + 0.18 * max(0.0, math.cos(5 * a + seed)) * max(0.0, 1 - v.co.z / (dbh_ft * 0.9))
        v.co.x *= s
        v.co.y *= s
    flare.location = (bx, by, bz)
    objs.append(flare)
    golden = math.pi * (3 - math.sqrt(5))
    n_scaf = max(5, min(14, int(4 + height / 4))) if not conifer else max(6, min(28, int(height / 2.6)))  # conifer whorls
    for i in range(n_scaf):
        f = (i + 0.5) / n_scaf
        z0 = crown_base + (trunk_top - bz - crown_base) * f * (0.92 if not conifer else 1.0)
        zf = (z0 - crown_base) / max(0.01, height - crown_base)
        if conifer:
            env, up = crown_w / 2 * (1 - zf) ** 0.95, -0.1
        elif form == "narrow":
            env, up = crown_w / 2 * math.sin(math.pi * min(1.0, 0.15 + zf * 0.85)) * 0.9, 0.6
        else:
            env, up = crown_w / 2 * math.sin(math.pi * min(1.0, 0.25 + zf * 0.75)), (0.42 if form == "spreading" else 0.58)
        ang = i * golden + R() * 0.35
        L = max(0.35, env * (0.9 + 0.2 * R()))
        p0 = (bx + lean[0] * zf, by + lean[1] * zf, bz + z0)
        p1 = (p0[0] + L * math.cos(ang), p0[1] + L * math.sin(ang), p0[2] + L * up + (0 if conifer else height * 0.04))
        r0 = max(dbh_ft / 2 * (0.4 if not conifer else 0.2) * (1 - 0.45 * f), 0.025)
        pts = _bend(p0, p1, (-0.12 if conifer else 0.07) * L, 7, seed + i)
        objs.append(flora.tube(f"{prefix}_Scaffold_{i:02d}", pts, r0, r0 * 0.22, bark, segs=14, ripple=0.06, seed=seed + i))
        frames.append((p1, (p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])))
        if conifer:                                                  # needles clothe the whole limb, not just its tip
            for q in pts[2:-1]:
                frames.append((q, (p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2] - 0.2 * L)))
        if levels < 2 or L < 1.0:
            continue
        n2 = 3 if L > 4 else 2
        for k in range(n2):
            t = 0.35 + 0.5 * k / max(1, n2 - 1)
            q0 = pts[int(t * (len(pts) - 1))]
            a2 = ang + (0.8 + 0.3 * R()) * (1 if k % 2 else -1)
            l2 = L * (0.5 - 0.1 * k)
            q1 = (q0[0] + l2 * math.cos(a2), q0[1] + l2 * math.sin(a2), q0[2] + l2 * (up * 0.7 + 0.12))
            p2 = _bend(q0, q1, l2 * 0.05, 4, seed + 31 * i + k)
            r2 = max(r0 * 0.42, 0.012)
            objs.append(flora.tube(f"{prefix}_Branch_{i:02d}{k}", p2, r2, r2 * 0.25, bark, segs=10))
            frames.append((q1, (q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2])))
            if levels < 3 or l2 < 0.8:
                continue
            for m in range(2):
                s0 = p2[2 + m]
                a3 = a2 + (0.9 if m else -0.9)
                l3 = l2 * 0.42
                s1 = (s0[0] + l3 * math.cos(a3), s0[1] + l3 * math.sin(a3), s0[2] + l3 * (up * 0.5 + 0.18))
                objs.append(flora.tube(f"{prefix}_Twig_{i:02d}{k}{m}", [s0, ((s0[0] + s1[0]) / 2, (s0[1] + s1[1]) / 2, (s0[2] + s1[2]) / 2 + l3 * 0.04), s1],
                                       max(r2 * 0.4, 0.008), 0.005, bark, segs=10))
                frames.append((s1, (s1[0] - s0[0], s1[1] - s0[1], s1[2] - s0[2])))
                # sprigs also along the twig, not only at its tip
                mid = ((s0[0] + s1[0]) / 2, (s0[1] + s1[1]) / 2, (s0[2] + s1[2]) / 2)
                frames.append((mid, (math.cos(a3 + 1.2), math.sin(a3 + 1.2), 0.3)))
    top = (bx + lean[0], by + lean[1], bz + height * 0.97)
    frames.append((top, (0, 0, 1)))
    return objs, frames


# ------------------------------------------------------------------ palms (same method: one master unit, multiplied)
def _grid_faces(bm, grid):
    for j in range(len(grid) - 1):
        for i in range(len(grid[0]) - 1):
            q = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]
            if len({tuple(round(c, 7) for c in v.co) for v in q}) == 4:
                bm.faces.new(q)


def _tube_rings(bm, pts, radii, sides=12):
    """Open tapered tube through pts (parallel-transport frames) added to bm."""
    P = [Vector(p) for p in pts]
    n = len(P)
    tans = [(P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized() for i in range(n)]
    nrm = tans[0].cross(Vector((0, 0, 1)))
    if nrm.length < 1e-6:
        nrm = tans[0].orthogonal()
    nrm.normalize()
    rings = []
    for i, (p, t) in enumerate(zip(P, tans)):
        if i:
            nrm = (nrm - t * nrm.dot(t)).normalized()
        bn = t.cross(nrm).normalized()
        rings.append([bm.verts.new(p + nrm * radii[i] * math.cos(2 * math.pi * k / sides) + bn * radii[i] * math.sin(2 * math.pi * k / sides))
                      for k in range(sides)])
    for a, b in zip(rings, rings[1:]):
        for k in range(sides):
            bm.faces.new([a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]])
    return rings


def pinna_bm(length_in=30.0, width_in=1.6, res="high"):
    """Feather-palm leaflet (pinna) at true size: lanceolate blade along +Y, rounded induplicate V (cupped, not
    creased, so neighbouring faces stay well under the 40 deg coarse limit), gentle droop toward the tip."""
    nu, nv = (48, 9) if res == "high" else (10, 3)
    L, W = length_in * IN, width_in * IN
    bm = bmesh.new()
    bm.faces.layers.int.new("part")                                   # before any face: new layers invalidate refs
    grid = []
    for j in range(nu + 1):
        t = j / nu
        hw = W / 2 * max(0.05, (math.sin(math.pi * min(1.0, t * 1.04)) ** 0.7) * (1 - 0.35 * t))
        row = []
        for i in range(nv + 1):
            u = -1 + 2 * i / nv
            z = 0.22 * W * u * u - 0.10 * L * t ** 2                  # cup + droop
            if abs(u) < 1.5 / nv:                                     # raised midrib along the fold
                z += 0.03 * W * (1 - t)
            row.append(bm.verts.new((u * hw, L * t, z)))
        grid.append(row)
    mid = nv // 2
    for j in range(len(grid) - 1):
        for i in range(nv):
            q = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]
            if len({tuple(round(c, 7) for c in v.co) for v in q}) == 4:
                f = bm.faces.new(q)
                if j < max(1, nu // 24):                              # pulvinus: the leaflet's stalk on the rachis
                    _tag(f, PART_STALK, bm)
                elif i == mid:
                    _tag(f, PART_RIB, bm)
    return bm


def fan_leaf_bm(petiole_ft=3.0, blade_dia_ft=4.0, segments=60, res="high", spread_deg=125):
    """Costapalmate fan leaf at true size: petiole along +Y, pleated fan blade (ridge/valley per segment, folds
    kept shallow), outer ~30% of each segment split at the valleys, outer segments drooping."""
    if res != "high":
        segments = max(18, segments // 2)
    sps = 4 if res == "high" else 2                                   # samples per segment: pleat = smooth cosine wave
    na, nr = sps * segments + 1, (16 if res == "high" else 6)
    R0, th = blade_dia_ft / 2, math.radians(spread_deg)
    dth = 2 * th / segments
    amp = 0.07 if sps == 4 else 0.03                                  # adjacent faces stay < 40 deg apart
    bm = bmesh.new()
    bm.faces.layers.int.new("part")
    pts = [(0, petiole_ft * s / 8, 0.04 * petiole_ft * math.sin(math.pi * s / 8)) for s in range(9)]
    rp = 0.045 * petiole_ft / 3
    _tube_rings(bm, pts, [rp * (1 - 0.35 * s / 8) for s in range(9)], sides=10)
    _tag_from(bm, 0, PART_STALK)
    cy = petiole_ft
    grid = []
    for j in range(nr + 1):
        s = 0.06 + 0.94 * j / nr
        row = []
        for i in range(na):
            a = -th + 2 * th * i / (na - 1)
            wave = math.cos(2 * math.pi * i / sps)                    # +1 ridge .. -1 valley
            valley = max(0.0, -wave)
            notch = 0.3 * max(0.0, min(1.0, (s - 0.68) / 0.32)) * valley
            r = R0 * s * (1 - notch) * (0.8 + 0.2 * math.cos(a * 0.8))
            pleat = amp * r * dth * wave
            droop = -0.32 * R0 * (r / R0) ** 2 * (0.35 + 0.65 * abs(a) / th)
            costa = -0.18 * r * abs(math.sin(a))                      # blade bends down along the costa
            row.append(bm.verts.new((r * math.sin(a), cy + 0.25 * R0 * s + r * math.cos(a) * 0.85, pleat + droop + costa)))
        grid.append(row)
    for j in range(len(grid) - 1):                                    # pleat ridges = the ribs of each segment
        for i in range(na - 1):
            q = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]
            if len({tuple(round(c, 7) for c in v.co) for v in q}) == 4:
                f = bm.faces.new(q)
                if i % sps == 0:
                    _tag(f, PART_RIB, bm)
    return bm


def palm_unit_mesh(kind, name=None, **kw):
    """Master palm unit as a mesh: kind 'pinna' (coconut leaflet) or 'fan' (fan leaf)."""
    bm = pinna_bm(**kw) if kind == "pinna" else fan_leaf_bm(**kw)
    return _mesh_from_bm(name or f"Leaf_palm_{kind}", bm)


def frond_mesh(length_ft, pinnae_per_side, pinna_len_in, pinna_wid_in, scale=1.0, arch=0.25, seed=1, name=None,
               res="mid"):
    """Feather frond: arching rachis along +Y carrying 2 x pinnae_per_side copies of the master pinna, shrunk by
    `scale` (stage) - short at the base and tip, longest mid-frond, angled forward and hanging slightly."""
    R = flora.rng(seed)
    src = pinna_bm(pinna_len_in, pinna_wid_in, res=res)
    bm = bmesh.new()
    L = length_ft
    def rach(t):
        return Vector((0.0, L * t * (1 - 0.15 * arch * t), L * (0.18 * t - arch * t * t)))
    pts = [rach(i / 30) for i in range(31)]
    r0 = 0.055 * L / 16 * 1.0
    _tube_rings(bm, pts, [r0 * (1.6 - 1.4 * (i / 30) ** 0.7) if i < 3 else r0 * (1.1 - 0.95 * (i / 30)) for i in range(31)], sides=12)
    _tag_from(bm, 0, PART_STALK)
    src_lay = src.faces.layers.int.get("part")
    for k in range(pinnae_per_side):
        t = 0.1 + 0.88 * (k + 0.5) / pinnae_per_side
        p = rach(t)
        tan = (rach(min(1.0, t + 0.01)) - rach(max(0.0, t - 0.01))).normalized()
        lk = (0.4 + 0.6 * math.sin(math.pi * min(1.0, (t - 0.05) / 0.9)) ** 0.8) * scale
        for side in (-1, 1):
            m = (Matrix.Translation(p)
                 @ tan.to_track_quat("Y", "Z").to_matrix().to_4x4()
                 @ Matrix.Rotation(side * math.radians(62 + 8 * R()), 4, "Z")   # out to the side, swept forward
                 @ Matrix.Rotation(math.radians(-14 - 10 * t), 4, "X")         # hanging a little
                 @ Matrix.Rotation(side * math.radians(8), 4, "Y")
                 @ Matrix.Scale(lk, 4))
            vmap = {v: bm.verts.new(m @ v.co) for v in src.verts}
            for f in src.faces:
                nf = bm.faces.new([vmap[v] for v in f.verts])
                if src_lay is not None:
                    _tag(nf, f[src_lay], bm)
    src.free()
    return _mesh_from_bm(name or "Frond", bm)
