"""
Hearth & Beam - demo scene assembler (inspector steps 4 + 5). Builds one house + its lot from house.py exactly as the
plant designed it: shell (slabs, walls with every opening cut, glazing, ceilings, roof with gutters + downspouts),
every placed product GLB (furniture, kitchen run, MEP devices, yard), then
  - renders the camera stations (rooms, lot, systems close-ups) to .work/inspector/stations/<house>/<station>.png
    plus stations.json (what each station is evidence for), and
  - exports the assembled scene to public/models/demo/<house>.glb for the game walkthrough.

Coordinates: Blender X = house x, Y = house y (front wall y = 0, street toward -Y), Z up, feet. Products face -Y in
their own frame; a placement rot r (house.py ROT: item faces into the room) turns them by 180 + r degrees.

  blender -b --factory-startup --python blender/scripts/demo/assemble_house.py -- <house_id> [--no-render] [--no-export]
"""

import json
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "blender", "scripts", "_shared"))
import house as HS  # noqa: E402

IN = 1 / 12.0
GRADE_AT_WALL, GRADE_FALL = -8 * IN, 6 * IN
MAN = {a["asset_id"]: a for a in json.load(open(os.path.join(ROOT, "assets/catalog_manifest_phase12.json"), encoding="utf-8"))["assets"]}
ROT = {"front": 0, "back": 180, "left": 270, "right": 90}


def args():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    return (a[0] if a and not a[0].startswith("--") else "starter_home"), "--no-render" in a, "--no-export" in a


# ------------------------------------------------------------------ materials + primitives
_M = {}


def mat(name, rgb, rough=0.7, alpha=1.0, emit=0.0):
    if name in _M:
        return _M[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        m.blend_method = "BLEND" if hasattr(m, "blend_method") else None
    if emit:
        b.inputs["Emission Color"].default_value = (*rgb, 1)
        b.inputs["Emission Strength"].default_value = emit
    _M[name] = m
    return m


def box(name, x0, y0, z0, x1, y1, z1, m, coll):
    me = bpy.data.meshes.new(name)
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    me.from_pydata(v, [], f)
    me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


FLOOR_RGB = [("carpet", (0.78, 0.72, 0.62)), ("oak", (0.62, 0.45, 0.28)), ("porcelain", (0.72, 0.72, 0.7)), ("tile", (0.85, 0.82, 0.8)),
             ("checker", (0.85, 0.85, 0.82)), ("vinyl|lvp", (0.6, 0.5, 0.38)), ("concrete", (0.6, 0.6, 0.58)), ("pink", (0.92, 0.75, 0.78))]


def floor_mat(name):
    for k, rgb in FLOOR_RGB:
        if any(t in (name or "") for t in k.split("|")):
            return mat(f"Floor_{k}", rgb, 0.55)
    return mat("Floor_default", (0.65, 0.55, 0.42), 0.6)


def wall_mat(paint):
    h = sum(map(ord, paint or "white")) % 7
    pal = [(0.93, 0.91, 0.86), (0.9, 0.9, 0.88), (0.86, 0.9, 0.93), (0.92, 0.88, 0.82), (0.88, 0.92, 0.87), (0.93, 0.87, 0.86), (0.95, 0.95, 0.94)]
    return mat(f"Paint_{h}", pal[h], 0.85)


# ------------------------------------------------------------------ shell
def shell(h, coll):
    hw = h.d["house_wide"]
    ext_t, int_t = 6.5 * IN, 4.5 * IN
    trim = mat("Trim_White", (0.96, 0.96, 0.94), 0.5)
    glass = mat("Glass", (0.75, 0.85, 0.9), 0.05, alpha=0.3)
    siding = mat("Siding", tuple(h.d["style"].get("siding_color", (0.9, 0.9, 0.88))), 0.8)
    top = {}
    for lv in h.levels:
        z0 = h.floor_z_in(lv) * IN
        zt = z0 + (h.levels[lv].get("wall_ht_in") or h.frame_ht_in(lv)) * IN
        top[lv] = zt
        for rid, r in h.rooms.items():
            if r["level"] != lv:
                continue
            x0, y0, x1, y1 = h.rect(rid)
            f = h.finish(rid)
            dz = -r.get("floor_drop_in", 0) * IN
            box(f"Floor_{rid}", x0, y0, z0 + dz - 0.06, x1, y1, z0 + dz, floor_mat(f.get("floor")), coll)
            box(f"Ceiling_{rid}", x0, y0, z0 + h.ceiling_in(lv) * IN, x1, y1, z0 + h.ceiling_in(lv) * IN + 0.05, mat("Ceiling", (0.96, 0.96, 0.95), 0.9), coll)
    # walls: every merged wall line, openings cut as gaps with headers and sills
    order = sorted(h.levels, key=lambda lv: h.floor_z_in(lv))
    for w in h.merged_walls():
        lv = w["level"]
        z0 = h.floor_z_in(lv) * IN
        zt = top[lv]
        i_lv = order.index(lv)
        if w["exterior"] and i_lv > 0:                              # rim joist band: close the floor framing between levels
            seg_z0 = top[order[i_lv - 1]]
            mm = siding
            if w["axis"] == "x":
                box(f"Rim_{lv}_{w['at']:.1f}_{w['from']:.1f}", w["from"], w["at"] - ext_t / 2, seg_z0, w["to"], w["at"] + ext_t / 2, z0, mm, coll)
            else:
                box(f"Rim_{lv}_{w['at']:.1f}_{w['from']:.1f}", w["at"] - ext_t / 2, w["from"], seg_z0, w["at"] + ext_t / 2, w["to"], z0, mm, coll)
        t = ext_t if w["exterior"] else int_t
        ops = []
        for o in h.openings:
            r = h.rooms[o["room"]]
            if r["level"] != lv:
                continue
            x0, y0, x1, y1 = h.rect(o["room"])
            ax = "x" if o["side"] in ("front", "back") else "y"
            line = {"front": y0, "back": y1, "left": x0, "right": x1}[o["side"]]
            if ax != w["axis"] or abs(line - w["at"]) > 1e-3:
                continue
            a, b, sill, head = h.opening_span(o)
            base = x0 if ax == "x" else y0
            ga, gb = base + a, base + b
            if gb <= w["from"] + 1e-3 or ga >= w["to"] - 1e-3:
                continue
            ops.append((ga, gb, sill * IN, head * IN, o))
        ops.sort(key=lambda q: q[0])
        cur = w["from"]
        m = siding if w["exterior"] else wall_mat(None)

        def seg(a, b, za, zb, nm, mm=m):
            if b - a < 1e-3 or zb - za < 1e-3:
                return
            if w["axis"] == "x":
                box(nm, a, w["at"] - t / 2, za, b, w["at"] + t / 2, zb, mm, coll)
            else:
                box(nm, w["at"] - t / 2, a, za, w["at"] + t / 2, b, zb, mm, coll)
        for i, (ga, gb, sill, head, o) in enumerate(ops):
            seg(cur, ga, z0, zt, f"Wall_{lv}_{w['axis']}{w['at']:.1f}_{i}")
            seg(ga, gb, z0 + head, zt, f"Header_{o['id']}")
            if sill > 0:
                seg(ga, gb, z0, z0 + sill, f"Sill_{o['id']}")
            if o["type"].startswith("window"):
                gl = 0.04
                if w["axis"] == "x":
                    box(f"Glass_{o['id']}", ga, w["at"] - gl, z0 + sill, gb, w["at"] + gl, z0 + head, glass, coll)
                else:
                    box(f"Glass_{o['id']}", w["at"] - gl, ga, z0 + sill, w["at"] + gl, gb, z0 + head, glass, coll)
            if o["type"].startswith("door") and o["type"] != "door_overhead" and w["exterior"]:
                seg(ga, ga + 0.15, z0, z0 + head, f"Casing_{o['id']}_a", trim)
                seg(gb - 0.15, gb, z0, z0 + head, f"Casing_{o['id']}_b", trim)
            cur = max(cur, gb)
        seg(cur, w["to"], z0, zt, f"Wall_{lv}_{w['axis']}{w['at']:.1f}_end")
    return top


def roof(h, top, coll):
    """Gable roof over the house (ridge along x), lower gable over an attached garage; gutters on both eaves, a
    downspout at each eave end with a splash block kicking water away from the foundation."""
    sh = mat("Shingle", tuple(h.d["style"].get("shingle_color", (0.25, 0.25, 0.27))), 0.9)
    gut = mat("Gutter_Alum", (0.95, 0.95, 0.93), 0.4)
    pitch = 6 / 12 if "6_12" in h.d["style"].get("roof", "6_12") else 4 / 12
    fw, fd = h.d["footprint_ft"]
    zt = max(v for k, v in top.items())
    out = []

    def gable(nm, x0, y0, x1, y1, z):
        ov = 1.0
        rise = (y1 - y0) / 2 * pitch
        ym = (y0 + y1) / 2
        me = bpy.data.meshes.new(nm)
        X0, X1, Y0, Y1 = x0 - ov, x1 + ov, y0 - ov, y1 + ov
        zl = z - ov * pitch
        v = [(X0, Y0, zl), (X1, Y0, zl), (X1, ym, z + rise), (X0, ym, z + rise), (X1, Y1, zl), (X0, Y1, zl)]
        me.from_pydata(v, [], [(0, 1, 2, 3), (3, 2, 4, 5)])
        me.materials.append(sh)
        ob = bpy.data.objects.new(nm, me)
        coll.objects.link(ob)
        mod = ob.modifiers.new("t", "SOLIDIFY")
        mod.thickness = 0.4
        # gable-end walls
        gm = bpy.data.meshes.new(nm + "_Gables")
        gv = [(x0, y0, z), (x0, y1, z), (x0, ym, z + rise), (x1, y0, z), (x1, y1, z), (x1, ym, z + rise)]
        gm.from_pydata(gv, [], [(0, 1, 2), (3, 5, 4)])
        gm.materials.append(mat("Siding", (0.9, 0.9, 0.88)))
        go = bpy.data.objects.new(nm + "_Gables", gm)
        coll.objects.link(go)
        for i, yy in enumerate((Y0, Y1)):
            box(f"Gutter_{nm}_{i}", X0, yy - 0.25, zl - 0.45, X1, yy + 0.25, zl, gut, coll)
            for j, xx in enumerate((X0 + 0.3, X1 - 0.3)):
                box(f"Downspout_{nm}_{i}{j}", xx - 0.15, yy - 0.12, 0.3, xx + 0.15, yy + 0.12, zl - 0.45, gut, coll)
                dy = -1.0 if yy < (y0 + y1) / 2 else 1.0
                box(f"Downspout_Elbow_{nm}_{i}{j}", xx - 0.15, min(yy, yy + dy * 0.8), 0.15, xx + 0.15, max(yy, yy + dy * 0.8), 0.45, gut, coll)
                box(f"Splash_Block_{nm}_{i}{j}", xx - 0.5, min(yy + dy * 0.8, yy + dy * 2.8), 0.0, xx + 0.5, max(yy + dy * 0.8, yy + dy * 2.8), 0.15,
                    mat("Concrete", (0.7, 0.7, 0.68)), coll)
        out.append(ob)
    gable("Roof_House", 0, 0, fw, fd, zt)
    h._roof = {"roofs": 1 + len(h.garage_rects()), "gutters": 2 * (1 + len(h.garage_rects())), "downspouts": 4 * (1 + len(h.garage_rects())),
               "splash_blocks": 4 * (1 + len(h.garage_rects())), "pitch": pitch, "overhang_ft": 1.0}
    for gx0, gy0, gx1, gy1 in h.garage_rects():
        gable("Roof_Garage", gx0, gy0, gx1, gy1, top.get("L1", zt))
    return out


# ------------------------------------------------------------------ products
_SRC = {}


def product(pid):
    """Import a product GLB once (hidden collection), return its root objects to copy."""
    if pid in _SRC:
        return _SRC[pid]
    a = MAN.get(pid)
    path = os.path.join(ROOT, a["output_glb"]) if a and a.get("output_glb") else None
    if not path or not os.path.exists(path):
        _SRC[pid] = None
        return None
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path, disable_bone_shape=True)
    new = [o for o in bpy.data.objects if o not in before]
    lib = bpy.data.collections.get("_lib") or bpy.data.collections.new("_lib")
    for o in new:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        lib.objects.link(o)
        if o.name.startswith(("Collider_", "Port_", "Socket_", "Anchor_", "Mount_")) and o.type == "MESH":
            o.hide_render = True
    _SRC[pid] = [o for o in new if o.parent is None]
    return _SRC[pid]


def sheet(pid):
    f = os.path.join(ROOT, "assets", "built", pid, f"{pid}.product.json")       # promoted product sheet
    return json.load(open(f, encoding="utf-8")) if os.path.exists(f) else {}


def place(pid, coll, x, y, z, rot=0, mode="bottom", scale_x=1.0, tag=""):
    """mode: bottom (min z = z), top (max z = z, ceiling items), center (bbox centre z = z, wall devices)."""
    roots = product(pid)
    if not roots:
        return None
    holder = bpy.data.objects.new(f"P_{pid}{tag}", None)
    coll.objects.link(holder)

    def copy(o, parent):
        c = o.copy()
        coll.objects.link(c)
        c.parent = parent
        for ch in o.children:
            copy(ch, c)
    for r in roots:
        copy(r, holder)
    holder.scale = (scale_x, 1, 1)
    holder.rotation_euler = (0, 0, math.radians(180 + rot))
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in holder.children_recursive if o.type == "MESH" and not o.hide_render for c in o.bound_box]
    if not pts:
        return holder
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    cz = {"bottom": lo.z, "top": hi.z, "center": (lo.z + hi.z) / 2}[mode]
    holder.location = (x - (lo.x + hi.x) / 2, y - (lo.y + hi.y) / 2, z - cz)
    return holder


def furnish(h, coll):
    n = miss = 0
    lv_z = {lv: h.floor_z_in(lv) * IN for lv in h.levels}
    for p in h.placements():
        if p["layer"] == "group" or not p.get("product"):
            continue
        z = lv_z[p["level"]] + p["z_in"] * IN - h.rooms[p["room"]].get("floor_drop_in", 0) * IN * (p["room"] in h.rooms)
        ok = place(p["product"], coll, p["x"], p["y"], z, p["rot"], tag=f"_{p['room']}_{p['k']}")
        n += 1 if ok else 0
        miss += 0 if ok else 1
    K = h.kitchen()
    kz = lv_z[h.rooms[K["room"]]["level"]]
    for i, pc in enumerate(K["pieces"]):
        if not pc.get("product") or pc["product"].startswith(("home_dishwasher", "home_range", "home_fridge")):
            continue                                               # appliances are furnish placements
        sx = pc["w_in"] / 3.0 if "filler" in pc["product"] else 1.0
        z = kz + (pc.get("z_in", 0) or 0) * IN
        ok = place(pc["product"], coll, pc["center"][0], pc["center"][1], z, ROT[pc["wall"]], scale_x=sx, tag=f"_k{i}")
        n += 1 if ok else 0
        miss += 0 if ok else 1
    for d in h.electrical()["devices"]:
        if not d.get("product"):
            continue
        z = lv_z[d["level"]] + d["z_in"] * IN
        mode = "top" if d["kind"] in ("light", "fan", "alarm") and d["z_in"] > 60 else "center"
        if d["kind"] in ("light", "fan", "alarm") and d["z_in"] > 60:
            z = lv_z[d["level"]] + h.ceiling_in(d["level"]) * IN
            drop = sheet(d["product"]).get("ceiling_drop_in")
            if drop is not None:                                   # recessed cans: housing above the ceiling, trim below
                mode, z = "bottom", z - drop * IN
        ok = place(d["product"], coll, d["x"], d["y"], z, ROT.get(d.get("wall"), 0), mode=mode, tag=f"_{d['id']}")
        n += 1 if ok else 0
        miss += 0 if ok else 1
    return n, miss


def openings(h, coll):
    """Door, window and cased-opening units (millwork factory) in every opening, centred in the wall."""
    n = miss = 0
    for o in h.openings:
        pid = h.opening_product(o)
        x0, y0, x1, y1 = h.rect(o["room"])
        a, b, sill, head = h.opening_span(o)
        mid = (a + b) / 2
        x, y = {"front": (x0 + mid, y0), "back": (x0 + mid, y1), "left": (x0, y0 + mid), "right": (x1, y0 + mid)}[o["side"]]
        r = h.rooms[o["room"]]
        z = h.floor_z_in(r["level"]) * IN + sill * IN - (r.get("floor_drop_in", 0) * IN if o["type"] == "door_overhead" else 0)
        below = sheet(pid).get("below_origin_in", 0.0)
        ok = place(pid, coll, x, y, z - below * IN, ROT[o["side"]], tag=f"_{o['id']}")
        n += 1 if ok else 0
        miss += 0 if ok else 1
    return n, miss


def lot(h, coll):
    ox, oy = h.d["house_origin_on_lot_ft"]
    lw, ld = h.d["lot_ft"]
    # finish grade (IRC R401.3): 8 in below the first floor at the foundation, falling 6 in over the first 10 ft
    blocks = [(0.0, 0.0) + tuple(h.d["footprint_ft"])] + [g for g in h.garage_rects()]

    def gz(x, y):
        d = min(math.hypot(max(b[0] - x, 0, x - b[2]), max(b[1] - y, 0, y - b[3])) for b in blocks)
        return GRADE_AT_WALL - GRADE_FALL * min(d, 10.0) / 10.0
    conc = mat("Concrete", (0.7, 0.7, 0.68))
    for k, (x0, y0, x1, y1) in enumerate(blocks):                   # exposed foundation wall down to below grade
        t = 8 * IN
        for j, (a0, b0, a1, b1) in enumerate(((x0, y0 - t / 2, x1, y0 + t / 2), (x0, y1 - t / 2, x1, y1 + t / 2),
                                             (x0 - t / 2, y0, x0 + t / 2, y1), (x1 - t / 2, y0, x1 + t / 2, y1))):
            box(f"Foundation_{k}_{j}", a0, b0, -1.6, a1, b1, 0.0, conc, coll)
    nx, ny = int(lw), int(ld)
    me = bpy.data.meshes.new("Ground_Lot")
    verts = [(-ox + i * lw / nx, -oy + j * ld / ny, gz(-ox + i * lw / nx, -oy + j * ld / ny)) for j in range(ny + 1) for i in range(nx + 1)]
    faces = [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx)]
    me.from_pydata(verts, [], faces)
    me.materials.append(mat("Lawn", (0.33, 0.5, 0.24), 0.95))
    coll.objects.link(bpy.data.objects.new("Ground_Lot", me))
    h._grade = {"at_wall_in": round(-GRADE_AT_WALL * 12, 1), "fall_first_10ft_in": round(GRADE_FALL * 12, 1),
                "sample": {f"{d} ft": round(gz(-d - 0.001, h.d["footprint_ft"][1] / 2) * 12, 2) for d in (0, 5, 10, 15)}}
    box("Street", -ox - 20, -oy - 30, -0.32, lw - ox + 20, -oy, -0.04, mat("Asphalt", (0.18, 0.18, 0.19), 0.9), coll)
    gx = [g for g in h.garage_rects()]
    if gx:
        g = gx[0]
        box("Driveway", g[0] + 1, -oy, -0.6, g[2] - 1, g[1], -0.36, mat("Concrete", (0.7, 0.7, 0.68)), coll)
    n = 0
    for it in h.d["yard"]["items"]:
        at = it.get("at")
        if at is None:
            continue
        for q in (at if isinstance(at[0], list) else [at]):
            if place(it["p"], coll, q[0] - ox, q[1] - oy, 0.0, 0, tag=f"_yard{n}"):
                n += 1
    # address numbers on the front wall beside the entry (IRC R319), 5.5 ft up, facing the street
    door = next((o for o in h.openings if o["type"].startswith("door_entry")), None)
    if door:
        x0, y0, *_ = h.rect(door["room"])
        a, b, *_ = h.opening_span(door)
        place("yard_house_numbers", coll, x0 + b + 1.2, -0.35, 5.5, 180, mode="center", tag="_address")
    return n


# ------------------------------------------------------------------ camera stations
def stations(h):
    st = []
    fw, fd = h.d["footprint_ft"]
    eye = 5.0
    for rid, r in h.rooms.items():
        x0, y0, x1, y1 = h.rect(rid)
        z = h.floor_z_in(r["level"]) * IN + eye
        if min(x1 - x0, y1 - y0) < 3:
            continue
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        st.append({"id": f"room_{rid}", "loc": (x0 + 0.8, y0 + 0.8, z), "look": (cx + (x1 - x0) * 0.2, cy + (y1 - y0) * 0.2, z - 1.2), "lens": 14,
                   "evidence": ["L2.punch"] + (["L3.garage"] if r.get("outbuilding") else []), "room": rid})
        st.append({"id": f"room_{rid}_back", "loc": (x1 - 0.8, y1 - 0.8, z), "look": (cx - (x1 - x0) * 0.2, cy - (y1 - y0) * 0.2, z - 1.2), "lens": 14,
                   "evidence": ["L2.punch"], "room": rid})
    wh = next((p for p in h.placements() if p["product"].startswith("plumb_water_heater")), None)
    if wh:
        z = h.floor_z_in(wh["level"]) * IN
        fx, fy = {0: (0, 1), 180: (0, -1), 90: (-1, 0), 270: (1, 0)}[wh["rot"] % 360]
        st.append({"id": "sys_water_heater", "loc": (wh["x"] + fx * 4.5, wh["y"] + fy * 4.5, z + 4.0), "look": (wh["x"], wh["y"], z + 2.0), "lens": 24,
                   "evidence": ["L3.whtp"], "room": wh["room"]})
    for g in h.garage_rects():
        st.append({"id": "sys_garage_separation", "loc": (g[2] - 1.2, g[1] + 2.0, 5.2), "look": (g[0], (g[1] + g[3]) / 2, 3.8), "lens": 18,
                   "evidence": ["L3.garage"], "room": "garage"})
    st += [{"id": "ext_street", "loc": (fw / 2, -38, 5.5), "look": (fw / 2, fd / 2, 6), "lens": 28, "evidence": ["L4.address", "L3.sop_roof"]},
           {"id": "ext_front_left", "loc": (-18, -18, 8), "look": (fw / 2, fd / 2, 6), "lens": 24, "evidence": ["L3.sop_roof", "L4.grade"]},
           {"id": "ext_back_right", "loc": (fw + 18, fd + 22, 8), "look": (fw / 2, fd / 2, 6), "lens": 24, "evidence": ["L3.sop_roof", "L4.grade"]},
           {"id": "ext_address_close", "loc": (fw / 2, -10, 5.5), "look": (fw / 2, 0, 5.5), "lens": 30, "evidence": ["L4.address"]}]
    return st


def render(h, hid, st, top):
    out = os.path.join(ROOT, ".work", "inspector", "stations", hid)
    os.makedirs(out, exist_ok=True)
    sc = bpy.context.scene
    for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT", "CYCLES"):
        try:
            sc.render.engine = eng
            break
        except Exception:
            continue
    if sc.render.engine == "CYCLES":
        sc.cycles.samples = 24
    sc.render.resolution_x, sc.render.resolution_y = 960, 540
    sc.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("Sky") if not sc.world else sc.world
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.7, 0.8, 0.95, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.35
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 4.0
    sun.rotation_euler = (math.radians(50), 0, math.radians(30))
    sc.collection.objects.link(sun)
    for rid, r in h.rooms.items():                                  # one soft ceiling light per room for interior stations
        x0, y0, x1, y1 = h.rect(rid)
        L = bpy.data.lights.new(f"Room_{rid}", "AREA")
        L.energy = 60 * (x1 - x0) * (y1 - y0) / 100
        L.size = max(1.0, min(x1 - x0, y1 - y0) * 0.6)
        o = bpy.data.objects.new(f"RoomLight_{rid}", L)
        o.location = ((x0 + x1) / 2, (y0 + y1) / 2, h.floor_z_in(r["level"]) * IN + h.ceiling_in(r["level"]) * IN - 0.3)
        sc.collection.objects.link(o)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    roofs = [o for o in bpy.data.objects if o.name.startswith(("Roof_", "Ceiling_"))]
    for s in st:
        interior = s["id"].startswith(("room_", "sys_"))
        lvl = h.rooms[s["room"]]["level"] if s.get("room") in h.rooms else None
        for o in bpy.data.objects:                                   # interior: hide the roof + upper levels so daylight + the room lights read
            if o.name.startswith("Roof_"):
                o.hide_render = interior
        cam.data.lens = s["lens"]
        cam.location = s["loc"]
        d = Vector(s["look"]) - Vector(s["loc"])
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(out, s["id"] + ".png")
        bpy.ops.render.render(write_still=True)
        s["png"] = os.path.relpath(sc.render.filepath, ROOT).replace("\\", "/")
        s["level"] = lvl
    json.dump({"house": hid, "stations": st, "grade": getattr(h, "_grade", None), "roof": getattr(h, "_roof", None)}, open(os.path.join(out, "stations.json"), "w", encoding="utf-8"), indent=1)
    return out


def main():
    hid, no_render, no_export = args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    h = HS.load(hid)
    coll = bpy.data.collections.new(f"house_{hid}")
    bpy.context.scene.collection.children.link(coll)
    top = shell(h, coll)
    roof(h, top, coll)
    n, miss = furnish(h, coll)
    no, mo = openings(h, coll)
    n, miss = n + no, miss + mo
    ny = lot(h, coll)
    lib = bpy.data.collections.get("_lib")
    print(f"[assemble] {hid}: products placed {n}, missing GLB {miss}, yard {ny}")
    st = stations(h)
    if not no_export:
        dst = os.path.join(ROOT, "public", "models", "demo", f"{hid}.glb")
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        for o in bpy.data.objects:
            o.select_set(False)
        for o in coll.all_objects:
            o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=dst, use_selection=True, export_apply=True)
        print(f"[assemble] exported {dst}")
    if lib:
        for o in lib.objects:
            o.hide_render = True
    if not no_render:
        out = render(h, hid, st, top)
        print(f"[assemble] {len(st)} stations -> {out}")


if __name__ == "__main__":
    main()
