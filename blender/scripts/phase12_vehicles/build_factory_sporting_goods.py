"""
Hearth & Beam - sporting goods factory (commercial.sporting_goods line; golden rule G1, night backlog "sporting_goods").

Balls, basketball hoops, goals and team benches from assets/standards/sport_standards.json via _shared/sport.py:
every ball's diameter is its regulation circumference / pi (football: prolate spheroid from its long axis and short
circumference) and its mass is the nominal regulation mass; hoops put the 18 in ring at 10 ft, 6 in off the board;
goals keep the regulation INSIDE opening (frame built outside it); benches seat at 17.5 in. Store brand only.
Panels/seams: basketball channels, soccer pentagon patches (nearest-icosahedron-vertex panels), volleyball 3-strip
panels, tennis/baseball/softball seam on the closed curve x = a cos t + b cos 3t, y = a sin t - b sin 3t,
z = 2 sqrt(ab) sin 2t (exactly on the sphere when a + b = 1).
Game frame: feet, +Z up, origin on the ground at the centre.

Product ids (sport.product_ids()):
  "sport_ball_basketball_7", "sport_ball_basketball_6", "sport_ball_basketball_5", "sport_ball_soccer_5",
  "sport_ball_soccer_4", "sport_ball_soccer_3", "sport_ball_volleyball", "sport_ball_tennis", "sport_ball_baseball",
  "sport_ball_softball_12", "sport_ball_football_9", "sport_ball_kickball_10", "sport_hoop_inground_regulation",
  "sport_hoop_portable_54", "sport_goal_soccer_full", "sport_goal_soccer_youth", "sport_goal_soccer_small",
  "sport_goal_hockey_street", "sport_bench_team_8", "sport_bench_team_15_back"
"""

import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

from hb_helpers import reset_scene, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
from lathe import lathe, sweep  # noqa: E402
import sport  # noqa: E402
import patterns  # noqa: E402  (packed base-colour + normal-map skins: pebble / felt / leather)

FACTORY = "sporting_goods"
PRODUCTS = sport.product_ids()
IN = 1 / 12


# ---------------------------------------------------------------------------- mesh helpers
def _obj(name, bm, mats):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for m in mats:
        me.materials.append(m)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    return ob


def _ico_faces():
    """The 20 icosahedron faces (unit radius): hexagon-panel centres of a truncated-icosahedron soccer ball."""
    ico = bmesh.new()
    bmesh.ops.create_icosphere(ico, subdivisions=1, radius=1.0)
    ico.normal_update()
    faces = [type("F", (), {"normal": f.normal.copy()})() for f in ico.faces]
    ico.free()
    return faces


def sphere_bm(r, subdiv=5):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=r)
    for v in bm.verts:
        v.co = v.co.normalized() * r
    return bm


def seam_curve(r, n=240, b=0.3):
    a = 1 - b
    k = 2 * math.sqrt(a * b)
    return [(r * (a * math.cos(t) + b * math.cos(3 * t)), r * (a * math.sin(t) - b * math.sin(3 * t)), r * k * math.sin(2 * t))
            for t in (2 * math.pi * i / n for i in range(n + 1))]


def great_circle(r, axis, n=160):
    ax = Vector(axis).normalized()
    u = ax.orthogonal().normalized()
    v = ax.cross(u)
    return [tuple(u * (r * math.cos(t)) + v * (r * math.sin(t))) for t in (2 * math.pi * i / n for i in range(n + 1))]


def cords(name, segs_list, r, mat, sides=10):
    """Many straight/polyline cords in ONE mesh (nets): each run is a tube with `sides` >= 10 (no coarse facets)."""
    bm = bmesh.new()
    split = []                                                    # break runs at sharp corners (> 30 deg): one tube
    for pts in segs_list:                                         # folding round a corner makes > 40 deg facets
        run = [pts[0]]
        for i in range(1, len(pts) - 1):
            d0 = (Vector(pts[i]) - Vector(pts[i - 1])).normalized()
            d1 = (Vector(pts[i + 1]) - Vector(pts[i])).normalized()
            run.append(pts[i])
            if d0.length > 0 and d1.length > 0 and d0.angle(d1, 0.0) > math.radians(30):
                split.append(run)
                run = [pts[i]]
        run.append(pts[-1])
        split.append(run)
    for pts in split:
        prev = None
        for i, p in enumerate(pts):
            p = Vector(p)
            d = (Vector(pts[min(i + 1, len(pts) - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
            u = d.orthogonal().normalized()
            v = d.cross(u)
            ring = [bm.verts.new(p + (u * math.cos(2 * math.pi * k / sides) + v * math.sin(2 * math.pi * k / sides)) * r) for k in range(sides)]
            if prev:
                for k in range(sides):
                    bm.faces.new([prev[k], prev[(k + 1) % sides], ring[(k + 1) % sides], ring[k]])
            prev = ring
    return _obj(name, bm, [mat])


def tube(name, pts, r, mat, segs=16):
    return sweep(name, pts, r, mat, segs=segs)


def rbox(name, size, center, mat, bevel=0.15):
    """Rounded box: superellipse lathe-free, via a subdivided cube pushed toward a superellipsoid (smooth corners)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=6, use_grid_fill=True)
    sx, sy, sz = (s / 2 for s in size)
    n = 2 / max(0.05, bevel)
    for v in bm.verts:
        p = v.co * 2
        m = (abs(p.x) ** n + abs(p.y) ** n + abs(p.z) ** n) ** (1 / n)
        p = p / m if m > 0 else p
        v.co = Vector((center[0] + p.x * sx, center[1] + p.y * sy, center[2] + p.z * sz))
    return _obj(name, bm, [mat])


# ---------------------------------------------------------------------------- balls
def skin(name, pat, rgb, rough):
    """Ball cover with a real surface: pebble (basketball/kickball), felt nap (tennis), leather grain (others)."""
    return patterns.img_material(name, pat, [rgb], res=512, rough=rough, normal_strength=3.0)


def valve(r, direction, mat):
    """Inflation valve: rubber boss with a needle hole, seated flush in the cover at `direction`."""
    v = lathe("Ball_Valve", [(0.0, 0.0), (0.012 * r, 0.0), (0.03 * r, 0.004 * r), (0.032 * r, 0.012 * r),
                             (0.012 * r, 0.014 * r), (0.006 * r, 0.006 * r), (0.0, 0.006 * r)], mat, segs=32)
    d = Vector(direction).normalized()
    v.rotation_mode = "QUATERNION"
    v.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d)
    v.location = d * (r * 0.996)
    return v


def seam_ribbon(name, bm, panel_of, r, mat, w=None):
    """Seams where panels meet: boundary edges (faces with different panel ids) chained into polylines and laid as a
    shallow V ribbon on the cover (3 verts across: cheap, and no facet turns > 40 deg)."""
    w = w or r * 0.012
    adj = {}
    for e in bm.edges:
        if len(e.link_faces) == 2 and panel_of(e.link_faces[0]) != panel_of(e.link_faces[1]):
            a, b = e.verts[0].index, e.verts[1].index
            adj.setdefault(a, set()).add(b)
            adj.setdefault(b, set()).add(a)
    bm.verts.ensure_lookup_table()
    co = {i: bm.verts[i].co.copy() for i in adj}
    seen, chains = set(), []
    for a in adj:
        for b in adj[a]:
            if (a, b) in seen:
                continue
            chain = [a, b]
            seen |= {(a, b), (b, a)}
            while len(adj[chain[-1]]) == 2:
                nxt = [n for n in adj[chain[-1]] if (chain[-1], n) not in seen]
                if not nxt:
                    break
                seen |= {(chain[-1], nxt[0]), (nxt[0], chain[-1])}
                chain.append(nxt[0])
            chains.append(chain)
    out = bmesh.new()
    for chain in chains:
        pts = [co[i] for i in chain]
        rows = []
        for k, p in enumerate(pts):
            t = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
            n = p.normalized()
            side = t.cross(n).normalized()
            rows.append([out.verts.new(n * r * 1.0015 + side * w), out.verts.new(n * r * 1.0004),
                         out.verts.new(n * r * 1.0015 - side * w)])
        for r0, r1 in zip(rows, rows[1:]):
            for j in range(2):
                out.faces.new((r0[j], r0[j + 1], r1[j + 1], r1[j]))
    return _obj(name, out, [mat])



def build_ball(aid, bid):
    b = sport.ball(bid)
    r = b["dia_in"] / 2 * IN
    kind = b["kind"]
    objs = []
    black = make_mat("Panel_Black", (0.05, 0.05, 0.05, 1), roughness=0.5)
    white = make_mat("Panel_White", (0.92, 0.92, 0.9, 1), roughness=0.45)
    if kind in ("basketball", "kickball"):
        cover = skin(f"Rubber_{kind}", "pebble", b.get("color", (0.85, 0.38, 0.12)), 0.75)
        bm = sphere_bm(r, 5)
        objs.append(_obj("Ball_Body", bm, [cover]))
        patterns.sphere_uv(objs[-1])
        objs.append(valve(r, (0.5, 0.0, 0.866), black))
        if kind == "basketball":                                   # channels: two great circles + two curved lines
            runs = [great_circle(r * 1.004, (0, 0, 1)), great_circle(r * 1.004, (1, 0, 0))]
            for sgn in (1, -1):
                runs.append([(sgn * r * 1.004 * math.cos(0.62) , r * 1.004 * math.sin(0.62) * math.cos(t), r * 1.004 * math.sin(0.62) * math.sin(t))
                             for t in (2 * math.pi * i / 120 for i in range(121))])
            objs.append(cords("Ball_Channels", runs, r * 0.018, black, sides=10))
        else:
            objs.append(cords("Ball_Seam", [great_circle(r * 1.003, (0, 0, 1))], r * 0.012, black, sides=10))
    elif kind == "soccer":
        bm = sphere_bm(r, 5)
        ico = bmesh.new()
        bmesh.ops.create_icosphere(ico, subdivisions=1, radius=1.0)
        centres = [v.co.normalized() for v in ico.verts]
        ico.free()
        # truncated-icosahedron pentagons: around each of the 12 icosahedron vertices c, the panel is bounded by the
        # 5 planes p.(n_k - c) = T (n_k = its neighbours), T at 1/3 of the way to each neighbour (equal edge lengths).
        T = -0.212
        pents = [(c, [n - c for n in centres if 0.3 < c.dot(n) < 0.99]) for c in centres]

        def pent_val(p):
            c, ns = max(pents, key=lambda q: p.dot(q[0]))
            k = max(range(len(ns)), key=lambda i: p.dot(ns[i]))
            return p.dot(ns[k]), ns[k]
        band = 0.06
        for v in bm.verts:                                        # snap verts near a panel edge onto it: clean edges
            p = v.co.normalized()
            val, nk = pent_val(p)
            if abs(val - T) < band:
                p = (p + nk * ((T - val) / nk.length_squared)).normalized()
                v.co = p * r
        for f in bm.faces:
            c = f.calc_center_median().normalized()
            f.material_index = 1 if pent_val(c)[0] < T else 0
        hexes = [f.normal.normalized() for f in _ico_faces()]

        def panel(f):
            c = f.calc_center_median().normalized()
            if pent_val(c)[0] < T:
                return ("p", max(range(12), key=lambda i: c.dot(centres[i])))
            return ("h", max(range(20), key=lambda i: c.dot(hexes[i])))
        seams = seam_ribbon("Ball_Seams", bm, panel, r, make_mat("Seam_Gray", (0.35, 0.35, 0.35, 1), roughness=0.6))
        objs.append(_obj("Ball_Panels", bm, [white, black]))
        objs += [seams, valve(r, (0.0, 0.0, 1.0), black)]
    elif kind == "volleyball":
        blue = make_mat("Panel_Blue", (0.12, 0.3, 0.7, 1), roughness=0.5)
        yel = make_mat("Panel_Yellow", (0.95, 0.8, 0.2, 1), roughness=0.5)
        bm = sphere_bm(r, 5)
        for f in bm.faces:
            c = f.calc_center_median()
            ax = max(range(3), key=lambda i: abs(c[i]))
            other = c[(ax + 1) % 3] / r
            strip = 0 if other < -0.25 else (1 if other < 0.25 else 2)
            f.material_index = (strip + ax) % 3

        def panel(f):
            c = f.calc_center_median()
            ax = max(range(3), key=lambda i: abs(c[i]))
            other = c[(ax + 1) % 3] / r
            return (ax, c[ax] > 0, 0 if other < -0.25 else (1 if other < 0.25 else 2))
        seams = seam_ribbon("Ball_Seams", bm, panel, r, make_mat("Seam_Gray", (0.35, 0.35, 0.35, 1), roughness=0.6))
        objs.append(_obj("Ball_Panels", bm, [white, blue, yel]))
        objs += [seams, valve(r, (0.3, 0.3, 0.9), black)]
    elif kind in ("tennis", "baseball", "softball"):
        col = {"tennis": (0.8, 0.9, 0.25), "baseball": (0.93, 0.92, 0.88), "softball": (0.92, 0.88, 0.25)}[kind]
        cover = skin(f"Cover_{kind}", "felt" if kind == "tennis" else "leather", col, 0.85 if kind == "tennis" else 0.6)
        objs.append(_obj("Ball_Body", sphere_bm(r, 5), [cover]))
        patterns.sphere_uv(objs[-1])
        seam = seam_curve(r * 1.002)
        if kind == "tennis":
            objs.append(cords("Ball_Seam", [seam], r * 0.035, white, sides=10))
        else:                                                      # red double stitches across the seam
            red = make_mat("Stitch_Red", (0.75, 0.1, 0.1, 1), roughness=0.6)
            runs = []
            for i in range(0, len(seam) - 1, 2):
                p, q = Vector(seam[i]), Vector(seam[i + 1])
                d = (q - p).normalized()
                n = p.normalized()
                side = d.cross(n).normalized()
                for sgn in (1, -1):
                    a = p + side * sgn * r * 0.05
                    c = p + side * sgn * r * 0.12 + d * r * 0.03
                    runs.append([tuple(a.normalized() * r * 1.004), tuple(c.normalized() * r * 1.004)])
            objs.append(cords("Ball_Stitches", runs, r * 0.012, red, sides=10))
    elif kind == "football":
        leather = skin("Leather_Brown", "leather", (0.42, 0.2, 0.1), 0.7)
        a = b["long_in"] / 2 * IN
        c = b["dia_in"] / 2 * IN
        prof = [(0.0, -a)] + [(c * math.sin(math.acos(z / a)) ** 0.9, z) for z in (a * (-1 + 2 * i / 40) for i in range(1, 40))] + [(0.0, a)]
        body = lathe("Ball_Body", prof, leather, segs=64)
        body.rotation_euler = (0, math.pi / 2, 0)
        body.location = (0, 0, 0)
        patterns.sphere_uv(body)
        objs.append(body)
        laces = [[(x, 0.0, c * 1.01 + 0.002), (x, 0.0, c * 1.01 + 0.002)] for x in ()]
        runs = [[(-a * 0.35, 0, c * 1.02), (a * 0.35, 0, c * 1.02)]]
        for i in range(8):
            x = -a * 0.28 + a * 0.56 * i / 7
            runs.append([(x, -c * 0.12, c * 1.0), (x, c * 0.12, c * 1.0)])
        objs.append(cords("Ball_Laces", runs + laces, c * 0.035, white, sides=10))
        for s in (-1, 1):                                           # end stripes
            xs = s * a * 0.62
            rr = c * math.sin(math.acos(abs(xs) / a)) ** 0.9 * 1.004
            objs.append(cords(f"Ball_Stripe_{'L' if s < 0 else 'R'}", [[(xs, rr * math.cos(t), rr * math.sin(t)) for t in (2 * math.pi * i / 64 for i in range(65))]], c * 0.05, white, sides=10))
    sx, sy, sz = (x * IN for x in b["size_in"])
    if kind == "football":
        sx, sz = sz, sx
    for o in objs:
        o.location.z += sz / 2
    return objs, (sx, sy, sz), {"ball": bid, "kind": kind, "dia_in": round(b["dia_in"], 3), "mass_lb": round(b["mass_lb"], 3),
                                "regulation_circ_in": b.get("circ_in") or b.get("long_circ_in")}


# ---------------------------------------------------------------------------- hoops
def build_hoop(aid, hid):
    h = sport.hoop(hid)
    steel = make_mat("Steel_Black", (0.08, 0.08, 0.09, 1), roughness=0.4, metallic=0.8)
    board_m = make_mat("Backboard_White", (0.95, 0.96, 0.97, 1), roughness=0.3)
    line = make_mat("Target_Orange", (0.9, 0.35, 0.1, 1), roughness=0.5)
    rim_m = make_mat("Rim_Orange", (0.9, 0.3, 0.05, 1), roughness=0.35, metallic=0.6)
    net_m = make_mat("Net_White", (0.95, 0.95, 0.95, 1), roughness=0.8)
    bw, bh = (x * IN for x in h["board_in"])
    zb = h["board_bottom_in"] * IN
    yb = 0.0                                                      # board face plane y = 0, court toward -Y
    objs = [rbox("Backboard", (bw, 2 * IN, bh), (0, yb + 1 * IN, zb + bh / 2), board_m, bevel=0.08)]
    tw, th = (x * IN for x in h["target_in"])
    zt = zb + 6 * IN
    rect = [(-tw / 2, -0.4 * IN, zt), (tw / 2, -0.4 * IN, zt), (tw / 2, -0.4 * IN, zt + th), (-tw / 2, -0.4 * IN, zt + th), (-tw / 2, -0.4 * IN, zt)]
    border = [(-bw / 2 + 1 * IN, -0.4 * IN, zb + 1 * IN), (bw / 2 - 1 * IN, -0.4 * IN, zb + 1 * IN), (bw / 2 - 1 * IN, -0.4 * IN, zb + bh - 1 * IN),
              (-bw / 2 + 1 * IN, -0.4 * IN, zb + bh - 1 * IN), (-bw / 2 + 1 * IN, -0.4 * IN, zb + 1 * IN)]
    objs.append(cords("Board_Lines", [rect, border], 0.9 * IN, line, sides=10))
    rr = h["rim_id_in"] / 2 * IN + h["rim_tube_in"] / 2 * IN
    zr = h["rim_height_in"] * IN
    yc = -h["rim_center_out_in"] * IN
    ring = [(rr * math.cos(t), yc + rr * math.sin(t), zr) for t in (2 * math.pi * i / 64 for i in range(65))]
    objs.append(cords("Rim", [ring], h["rim_tube_in"] / 2 * IN, rim_m, sides=12))
    objs.append(rbox("Rim_Bracket", (5 * IN, h["rim_to_board_in"] * IN + 1 * IN, 4 * IN), (0, -h["rim_to_board_in"] * IN / 2, zr - 1.5 * IN), rim_m, bevel=0.2))
    runs = []                                                     # 12-loop net, diamond weave tapering to 2/3 width
    nl, net_h = 12, 18 * IN
    for k in range(nl):
        for sgn in (1, -1):
            pts = []
            for j in range(7):
                t = j / 6
                a = 2 * math.pi * (k + sgn * 0.5 * t * 2) / nl
                rad = rr * (1 - 0.35 * t)
                pts.append((rad * math.cos(a), yc + rad * math.sin(a), zr - net_h * t))
            runs.append(pts)
    objs.append(cords("Net", runs, 0.12 * IN, net_m, sides=10))
    ov = h["overhang_in"] * IN
    pr = h["pole_dia_in"] / 2 * IN
    if h["kind"] == "inground":
        top = (0, yb + ov, zb + bh * 0.4)
        objs.append(tube("Pole", [(0, ov, -0.5), (0, ov, top[2] - 1.0), (0, ov - 0.15, top[2] - 0.3), (0, ov - 0.6, top[2])], pr, steel))
        objs.append(tube("Arm_Upper", [(0, ov - 0.6, top[2]), (0, 2.5 * IN, zb + bh * 0.62)], pr * 0.6, steel))
        objs.append(tube("Arm_Lower", [(0, ov - 0.15, top[2] - 0.9), (0, 2.5 * IN, zb + bh * 0.25)], pr * 0.6, steel))
        objs.append(rbox("Pole_Pad", (pr * 2.6, pr * 2.6, 6.0), (0, ov, 3.0), make_mat("Pad_Blue", (0.1, 0.2, 0.5, 1), roughness=0.8), bevel=0.4))
        depth = ov + pr
    else:
        bx, by, bz = (x * IN for x in h["base_in"])
        base_c = (0, ov + by * 0.55, bz / 2)
        objs.append(rbox("Base", (bx, by, bz), base_c, make_mat("Base_Poly_Black", (0.1, 0.1, 0.11, 1), roughness=0.7), bevel=0.35))
        p0 = (0, ov + by * 0.25, bz)
        p1 = (0, ov * 0.35, zb + bh * 0.5)
        objs.append(tube("Pole", [p0, ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2), p1], pr, steel))
        objs.append(tube("Arm", [p1, (0, 2.5 * IN, zb + bh * 0.5)], pr * 0.7, steel))
        for sx in (-1, 1):
            objs.append(tube(f"Wheel_Axle_{sx}", [(sx * bx * 0.42, ov + by * 0.95, 0.25), (sx * bx * 0.48, ov + by * 0.95, 0.25)], 0.22, steel, segs=24))
        # ballast fill cap on the base top (fill with water or sand) + the telescoping height-adjust crank on the pole
        objs.append(tube("Base_Fill_Cap", [(0, ov + by * 0.7, bz - 0.02), (0, ov + by * 0.7, bz + 0.06)], 0.22, steel, segs=32))
        pm = ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2)
        objs.append(rbox("Height_Adjust_Housing", (pr * 2.6, pr * 2.6, 0.5), (0, pm[1] + 0.02, pm[2] - 1.2), steel, bevel=0.3))
        objs.append(tube("Height_Adjust_Handle", [(pr * 1.3, pm[1] + 0.02, pm[2] - 1.2), (pr * 1.3 + 0.35, pm[1] + 0.02, pm[2] - 1.2),
                                                  (pr * 1.3 + 0.35, pm[1] + 0.02, pm[2] - 1.55)], 0.04, steel, segs=16))
        depth = ov + by
    size = (max(bw, 2.0), depth + abs(yc) + rr, zb + bh)
    center = (0, (depth - abs(yc) - rr) / 2, (zb + bh) / 2)
    return objs, size, {"hoop": hid, "rim_height_in": h["rim_height_in"], "rim_id_in": h["rim_id_in"], "board_in": h["board_in"],
                        "rim_center_out_in": h["rim_center_out_in"]}, center


# ---------------------------------------------------------------------------- goals
def build_goal(aid, gid):
    g = sport.goal(gid)
    w, hgt = (x * IN for x in g["inside_in"])
    d_top, d_bot = (x * IN for x in g["depth_in"])
    pr = g["post_dia_in"] / 2 * IN
    frame = make_mat("Frame_White" if g["kind"] == "soccer" else "Frame_Red", ((0.95, 0.95, 0.95, 1) if g["kind"] == "soccer" else (0.8, 0.1, 0.1, 1)), roughness=0.4, metallic=0.4)
    net_m = make_mat("Net_White", (0.92, 0.92, 0.92, 1), roughness=0.85)
    xo, zt = w / 2 + pr, hgt + pr
    bend = pr * 2.5                                               # corner arcs in 10 deg steps (no folded facets)
    arc_l = [(-xo + bend - bend * math.cos(t), 0, zt - bend + bend * math.sin(t)) for t in (math.pi / 2 * k / 9 for k in range(10))]
    arc_r = [(xo - bend + bend * math.cos(t), 0, zt - bend + bend * math.sin(t)) for t in (math.pi / 2 * (9 - k) / 9 for k in range(10))]
    objs = [tube("Frame_Front", [(-xo, 0, 0)] + arc_l + arc_r + [(xo, 0, 0)], pr, frame, segs=20)]
    for sx in (-1, 1):
        objs.append(tube(f"Frame_Side_{sx}", [(sx * xo, d_top, zt), (sx * xo, d_bot, pr * 0.6)], pr * 0.55, frame, segs=16))
        objs.append(tube(f"Frame_Ground_{sx}", [(sx * xo, 0, pr * 0.6), (sx * xo, d_bot, pr * 0.6)], pr * 0.55, frame, segs=16))
    objs.append(tube("Frame_Back", [(-xo, d_bot, pr * 0.6), (xo, d_bot, pr * 0.6)], pr * 0.55, frame, segs=16))
    # CPSC movable-goal guideline: anchor the ground frame -- U-shaped stakes driven over each ground bar
    stake_m = make_mat("Stake_Galv", (0.6, 0.62, 0.64, 1), roughness=0.4, metallic=0.8)
    gr = pr * 0.55
    for sx in (-1, 1):
        for k, yy in enumerate((d_bot * 0.25, d_bot * 0.85)):
            x = sx * xo
            objs.append(tube(f"Ground_Stake_{'L' if sx < 0 else 'R'}{k}", [(x - gr * 1.6, yy, -0.6), (x - gr * 1.6, yy, pr * 0.6 + gr * 1.3),
                                                                       (x + gr * 1.6, yy, pr * 0.6 + gr * 1.3), (x + gr * 1.6, yy, -0.6)],
                             0.02, stake_m, segs=12))
    objs.append(tube("Frame_TopBack", [(-xo, d_top, zt), (xo, d_top, zt)], pr * 0.5, frame, segs=16))
    for sx in (-1, 1):
        objs.append(tube(f"Frame_TopSide_{sx}", [(sx * xo, 0, zt), (sx * xo, d_top, zt)], pr * 0.5, frame, segs=16))
    mesh = 0.5 if w > 10 else 0.33                                # net mesh opening (ft)
    runs = []
    nx = max(4, int(w / mesh))
    for i in range(nx + 1):                                       # back/roof net: verticals from crossbar line to ground bar
        x = -xo + 2 * xo * i / nx
        runs.append([(x, 0, zt), (x, d_top, zt), (x, d_bot, pr * 0.6)])
    for j in range(1, max(2, int(hgt / mesh))):
        t = j / max(2, int(hgt / mesh))
        z = zt * (1 - t) + pr * 0.6 * t
        y = d_top + (d_bot - d_top) * t
        runs.append([(-xo, y, z), (xo, y, z)])
    for sx in (-1, 1):                                            # side nets
        for j in range(1, max(2, int(hgt / mesh))):
            t = j / max(2, int(hgt / mesh))
            z = zt * (1 - t) + pr * 0.6 * t
            runs.append([(sx * xo, 0, z), (sx * xo, d_top + (d_bot - d_top) * t, z)])
    objs.append(cords("Net", runs, max(0.06 * IN, pr * 0.06), net_m, sides=10))
    return objs, (2 * xo + 2 * pr, d_bot + pr, zt + pr), {"goal": gid, "inside_in": g["inside_in"], "depth_in": g["depth_in"]}, (0, d_bot / 2, (zt + pr) / 2)


# ---------------------------------------------------------------------------- benches
def build_bench(aid, bid):
    b = sport.bench(bid)
    L = b["len_in"] * IN
    zh = b["seat_h_in"] * IN
    dd = b["seat_d_in"] * IN
    alu = make_mat("Aluminum_Brushed", (0.75, 0.77, 0.8, 1), roughness=0.35, metallic=0.9)
    steel = make_mat("Steel_Powder_Green", (0.12, 0.3, 0.2, 1), roughness=0.5, metallic=0.5)
    objs = [rbox("Seat_Plank", (L, dd, 2 * IN), (0, 0, zh - 1 * IN), alu, bevel=0.25)]
    nlegs = 2 + int(L / 6.0)
    for i in range(nlegs):
        x = -L / 2 + 0.6 + (L - 1.2) * i / (nlegs - 1)
        objs.append(tube(f"Leg_{i}", [(x, -dd * 0.9, 0.05), (x, -dd * 0.4, zh * 0.55), (x, 0, zh - 2 * IN), (x, dd * 0.4, zh * 0.55), (x, dd * 0.9, 0.05)], 0.9 * IN, steel))
        objs.append(rbox(f"Foot_{i}a", (3 * IN, 3 * IN, 1 * IN), (x, -dd * 0.9, 0.04), steel, bevel=0.4))
        objs.append(rbox(f"Foot_{i}b", (3 * IN, 3 * IN, 1 * IN), (x, dd * 0.9, 0.04), steel, bevel=0.4))
        if b["back"]:
            objs.append(tube(f"Back_Post_{i}", [(x, dd * 0.4, zh * 0.55), (x, dd * 0.65, zh + 0.6), (x, dd * 0.75, zh + 1.25)], 0.8 * IN, steel))
    if b["back"]:
        objs.append(rbox("Back_Plank", (L, 2 * IN, 6 * IN), (0, dd * 0.78, zh + 1.05), alu, bevel=0.25))
    objs.append(tube("Stretcher", [(-L / 2 + 0.6, 0, zh * 0.4), (L / 2 - 0.6, 0, zh * 0.4)], 0.7 * IN, steel))
    hgt = zh + (1.4 if b["back"] else 0)
    return objs, (L, 2 * dd * 0.9 + 0.3, hgt), {"bench": bid, "seat_h_in": b["seat_h_in"], "len_in": b["len_in"]}, (0, 0, hgt / 2)


# ---------------------------------------------------------------------------- driver
def build(aid):
    kind, key = PRODUCTS[aid]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    if kind == "ball":
        objs, size, sheet = build_ball(aid, key)
        center = (0, 0, size[2] / 2)
    else:
        objs, size, sheet, center = {"hoop": build_hoop, "goal": build_goal, "bench": build_bench}[kind](aid, key)
    for o in objs:
        parent_to(o, root)
    finish(root, aid, size, center)
    sheet.update({"factory": FACTORY, "standards": ["assets/standards/sport_standards.json (FIBA/NFHS, IFAB, FIVB, ITF, MLB, USA Softball)"]})
    write_product_sheet(aid, sheet)


def _builder(aid):
    fn = lambda: build(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} sporting goods.")


if __name__ == "__main__":
    main()
