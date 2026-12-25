"""
Hearth & Beam - marine hull factory (industrial.marine line; golden rule G1, night backlog "marine").

Complete boats less motor, lofted from the SAME parametric lines the hydrostatics use (blender/scripts/_shared/marine.py
reading assets/standards/marine_standards.json): the hull you see is the hull whose loaded draft, freeboard and USCG
persons capacity the Plant tests check. Hull classes are rounded archetypes (L2); materials and skin gauges come from
the SSOT; mass = skin area x gauge x density x structure factor.
Open hulls: lofted outer skin + transom, solidified inward. Decked hulls (kayak): hull + crowned deck in one closed loft.
Fittings by class: thwart seats, center console + sole + leaning post, canoe seats + yoke, kayak seat pad + hatch,
dinghy rig (mast, boom, cambered sail, rudder, tiller, centreboard trunk). Rub rails swept along the sheer.
Game frame: feet, +Z up, bow toward -Y; origin at mid-length on the centreline, keel bottom at z = 0.
Sockets: Socket_Transom (outboard clamp: transom top centre), Socket_Bow (bow eye), Socket_Trailer (keel at the bunk
line), Socket_Seat_<n>.
"""

import math
import os
import sys
import bmesh
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to, add_beveled_box, add_cylinder  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
from lathe import sweep  # noqa: E402
import marine  # noqa: E402

FACTORY = "marine_hull"
PRODUCTS = {
    "mar_boat_jon_12": "jon_12",
    "mar_boat_fishing_16": "fishing_16",
    "mar_boat_center_console_20": "center_console_20",
    "mar_boat_canoe_16": "canoe_16",
    "mar_boat_kayak_12": "kayak_12",
    "mar_boat_dinghy_12": "dinghy_12",
}
NS, NH = 48, 36           # stations along the length, points per half-section (>= 6 per bottom rib)
SHARP_DEG = 40.0


def _gy(h, s):
    """Hull station fraction (0 transom .. 1 bow) -> game Y (bow toward -Y)."""
    return -(s - 0.5) * h["length_ft"]


def _finish_mesh(ob, solid_t=None):
    if solid_t:
        mod = ob.modifiers.new("Skin", "SOLIDIFY")
        mod.thickness, mod.offset, mod.use_rim = solid_t, -1.0, True
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier=mod.name)
    ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
    try:
        ob.data.set_sharp_from_angle(angle=math.radians(SHARP_DEG))   # chines, transom and rim stay crisp
    except AttributeError:
        pass
    return ob


def _orient_out(bm, h):
    """Make face normals point away from the hull centreline/keel (open meshes defeat recalc)."""
    bm.normal_update()
    score = 0.0
    for f in bm.faces:
        c = f.calc_center_median()
        score += f.normal.x * c.x + f.normal.z * (c.z - h["depth_ft"]) * 0.2
    if score < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])


def hull_mesh(name, h, mat):
    L, decked, double = h["length_ft"], bool(h.get("decked")), h["bow"] == "double"
    ss = [i / NS for i in range(NS + 1)]
    bm = bmesh.new()
    rings = []
    for j, s in enumerate(ss):
        half = marine.section(h, s, NH)
        pinch = (j == NS and h["bow"] == "pointed") or (double and j in (0, NS))
        if pinch:
            half = [(0.0, z) for _, z in half]                 # stem / stern post: both sides meet on the centreline
        ring = [(-y, z) for y, z in reversed(half)] + half[1:]  # port sheer -> keel -> starboard sheer
        if decked:                                             # crowned deck back across, starboard -> port
            b, sz = (0.0 if pinch else half[-1][0]), half[-1][1]
            crown = 0.12 * (0.0 if pinch else 1.0)
            ring += [(b - 2 * b * k / 10, sz + crown * (1 - (1 - 2 * k / 10) ** 2)) for k in range(1, 10)]
        rings.append([bm.verts.new((x, _gy(h, s), z)) for x, z in ring])
    loop = decked
    for a, b in zip(rings, rings[1:]):
        m = len(a)
        for k in range(m if loop else m - 1):
            q = [a[k], a[(k + 1) % m], b[(k + 1) % m], b[k]]
            if len({v.co.to_tuple(6) for v in q}) >= 3:
                bm.faces.new(q)
    if not double and not decked:
        bm.faces.new(rings[0])                                  # transom panel
        if h["bow"] == "pram":
            bm.faces.new(rings[-1])                             # pram bow panel
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-5)
    if decked:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    else:
        _orient_out(bm, h)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(mat)
    vis_t = max(h["skin_in"] / 12, 0.045 if h["material"] == "aluminum_5052" else 0.07)
    return _finish_mesh(ob, None if decked else vis_t)


def inner_half_width(h, s, z, wall=0.06):
    """Half-breadth of the hull interior at height z (for seats, sole, thwarts)."""
    half = marine.section(h, s, NH)
    for (y1, z1), (y2, z2) in zip(half, half[1:]):
        if z1 <= z <= z2:
            f = 0 if z2 == z1 else (z - z1) / (z2 - z1)
            return max(0.05, y1 + f * (y2 - y1) - wall)
    return max(0.05, half[-1][0] - wall)


def rub_rails(h, mat, r=0.045):
    out = []
    for side in (-1, 1):
        path = []
        for i in range(NS + 1):
            s = i / NS
            if h["bow"] == "double" and (i in (0, NS)):
                continue
            path.append((side * marine.half_beam(h, s), _gy(h, s), marine.sheer_z(h, s)))
        out.append(sweep(f"Trim_RubRail_{'P' if side < 0 else 'S'}", path, r, mat, segs=16))
    return out


def thwart(name, h, s, z, depth, mat):
    w = 2 * inner_half_width(h, s, z)
    return add_beveled_box(name, (w, depth, 0.12), (0, _gy(h, s), z), mat, 0.03, 3)


def sole(h, s0, s1, z, mat, cols=10):
    """Deck sole following the hull interior at height z, crowned to drain outboard (sole_crown_in at the centreline)."""
    crown = h.get("sole_crown_in", 0.5) / 12
    bm = bmesh.new()
    rows = []
    for i in range(25):
        s = s0 + (s1 - s0) * i / 24
        w = inner_half_width(h, s, z, wall=0.1)
        rows.append([bm.verts.new((x, _gy(h, s), z + crown * (1 - (x / w) ** 2)))
                     for x in (-w + 2 * w * k / cols for k in range(cols + 1))])
    for a, b in zip(rows, rows[1:]):
        for k in range(cols):
            bm.faces.new([a[k], b[k], b[k + 1], a[k + 1]])
    me = bpy.data.meshes.new("Body_Sole")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("Body_Sole", me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(mat)
    return _finish_mesh(ob, 0.08)


def sail(h, mast_y, foot_z, mast_ft, boom_ft, mat, nu=14, nv=10):
    """Cambered mainsail: luff on the mast, foot on the boom, 8% chord belly (a flat sheet would be a bad sail)."""
    bm = bmesh.new()
    grid = []
    head = foot_z + mast_ft * 0.82
    for i in range(nu + 1):
        u = i / nu                                   # 0 foot .. 1 head
        z = foot_z + (head - foot_z) * u
        chord = boom_ft * (1 - u) + 0.25
        row = []
        for k in range(nv + 1):
            v = k / nv
            row.append(bm.verts.new((0.08 * chord * math.sin(math.pi * v), mast_y + chord * v, z)))
        grid.append(row)
    for a, b in zip(grid, grid[1:]):
        for k in range(nv):
            bm.faces.new([a[k], a[k + 1], b[k + 1], b[k]])
    me = bpy.data.meshes.new("Accent_Sail")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("Accent_Sail", me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(mat)
    return _finish_mesh(ob, 0.02)


def build_boat(aid):
    hid = PRODUCTS[aid]
    h = marine.hull(hid)
    S = marine.spec()
    rep = marine.report(hid)
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = S["materials"][h["material"]]
    skin = make_mat(f"Hull_{h['material']}", tuple(m["rgba"]), roughness=m["roughness"], metallic=m["metallic"])
    trim = make_mat("Trim_Vinyl_Black", (0.08, 0.08, 0.09, 1), roughness=0.5)
    wood = make_mat("Seat_Marine_Ply", (0.58, 0.43, 0.27, 1), roughness=0.7)
    cushion = make_mat("Seat_Vinyl_White", (0.92, 0.92, 0.9, 1), roughness=0.45)
    objs = [hull_mesh("Body_Hull", h, skin)] + rub_rails(h, trim)
    L, D = h["length_ft"], h["depth_ft"]
    sockets = [("Socket_Bow", (0, _gy(h, 0.985), marine.sheer_z(h, 0.985) - 0.25)),
               ("Socket_Trailer", (0, _gy(h, 0.35), 0.0))]
    seats = []
    if h["shape"] == "hard_chine" and not h.get("console"):
        for i, s in enumerate((0.18, 0.5, 0.8)):
            seats.append(thwart(f"Body_Seat_{i}", h, s, D * 0.72, 0.9, skin))
    if h.get("console"):
        zs = 0.85
        objs.append(sole(h, 0.04, 0.86, zs, skin))
        ch = 3.9                                               # console stands ~4 ft above the sole (helm height)
        objs += [add_beveled_box("Body_Console", (2.6, 2.2, ch), (0, _gy(h, 0.5), zs + ch / 2), skin, 0.45, 6),
                 add_beveled_box("Accent_Windscreen", (2.4, 0.08, 1.1), (0, _gy(h, 0.5) - 1.05, zs + ch + 0.45), trim, 0.03, 3),
                 add_cylinder("Hardware_Wheel", 0.55, 0.1, (0, _gy(h, 0.5) + 1.15, zs + ch - 0.6), (math.radians(65), 0, 0), trim, 40)]
        objs[-1].rotation_euler = (math.radians(65), 0, 0)
        post_y = _gy(h, 0.36)
        objs += [add_cylinder("Hardware_LeanPost", 0.12, 2.2, (0, post_y, zs + 1.1), (0, 0, 0), skin, 32)]
        seats.append(add_beveled_box("Body_LeanPad", (2.2, 1.0, 0.5), (0, post_y, zs + 2.45), cushion, 0.15, 4))
    if hid == "canoe_16":
        for i, s in enumerate((0.15, 0.85)):
            seats.append(thwart(f"Body_Seat_{i}", h, s, D * 0.7, 0.7, wood))
        objs.append(thwart("Body_Yoke", h, 0.5, marine.sheer_z(h, 0.5) - 0.12, 0.35, wood))
    if hid == "kayak_12":
        top = marine.sheer_z(h, 0.45) + 0.1
        seats.append(add_beveled_box("Body_SeatPad", (1.3, 1.6, 0.18), (0, _gy(h, 0.42), top), trim, 0.07, 4))
        objs.append(add_cylinder("Hardware_Hatch", 0.45, 0.08, (0, _gy(h, 0.75), marine.sheer_z(h, 0.75) + 0.12), (0, 0, 0), trim, 40))
    if h.get("rig"):
        rig = h["rig"]
        mast_y = _gy(h, 0.72)
        spar = make_mat("Spar_Aluminum", (0.8, 0.81, 0.83, 1), roughness=0.3, metallic=0.9)
        cloth = make_mat("Sail_Dacron", (0.96, 0.95, 0.9, 1), roughness=0.6)
        boom_z = marine.sheer_z(h, 0.72) + 2.4
        objs += [add_cylinder("Hardware_Mast", 0.085, rig["mast_ft"], (0, mast_y, rig["mast_ft"] / 2 + 0.2), (0, 0, 0), spar, 32),
                 add_cylinder("Hardware_Boom", 0.07, rig["boom_ft"], (0, mast_y + rig["boom_ft"] / 2, boom_z),
                              (math.pi / 2, 0, 0), spar, 32),
                 sail(h, mast_y, boom_z + 0.1, rig["mast_ft"], rig["boom_ft"], cloth),
                 add_beveled_box("Body_CBTrunk", (0.25, 3.0, 0.9), (0, _gy(h, 0.55), 0.6), skin, 0.06, 3),
                 add_beveled_box("Hardware_Rudder", (0.1, 1.1, 2.2), (0, _gy(h, 0.0) + 0.55, 0.3), skin, 0.04, 3),
                 add_cylinder("Hardware_Tiller", 0.05, 3.2, (0, _gy(h, 0.0) - 1.4, marine.sheer_z(h, 0.0) + 0.25),
                              (math.pi / 2, 0, 0), wood, 24)]
        for i, s in enumerate((0.3, 0.5)):
            seats.append(thwart(f"Body_Seat_{i}", h, s, D * 0.68, 0.8, wood))
    for i, o in enumerate(seats):
        sockets.append((f"Socket_Seat_{i}", (0, o.location.y, o.location.z + 0.1)))
    objs += seats
    if h.get("transom_shaft"):
        sockets.append(("Socket_Transom", (0, _gy(h, 0.0), marine.sheer_z(h, 0.0))))
    for name, loc in sockets:
        objs.append(add_empty(name, loc))
    for o in objs:
        parent_to(o, root)
    top = max(marine.sheer_z(h, s / NS) for s in range(NS + 1)) + (h["rig"]["mast_ft"] if h.get("rig") else 0.3)
    if h.get("console"):
        top = max(top, 0.85 + 3.9 + 1.1)
    size, center = (h["beam_ft"] + 0.1, L, top), (0, 0, top / 2)
    finish(root, aid, size, center)
    write_product_sheet(aid, {
        "factory": FACTORY, "hull": hid, "class": h["name"], "material": h["material"],
        "mass_lb": rep["loaded_lb"]["hull"], "dims_ft": {"loa": L, "beam": h["beam_ft"], "depth": D},
        "hydrostatics": rep,
        "interfaces": {"transom_in": rep.get("transom_in"), "motor_class": h.get("motor"), "persons": rep["persons"]},
        "standards": ["33 CFR 183 persons capacity (L x B / 15)", "outboard shaft classes 15/20/25 in",
                      "Archimedes: loaded draft from the hull lines (fresh water 62.4 lb/ft^3)"]})


def _builder(aid):
    fn = lambda: build_boat(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} boats.")


if __name__ == "__main__":
    main()
