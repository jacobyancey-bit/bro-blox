"""Vehicle verification gate, Blender side (contract stage 5).

Run headless:  blender -b -P vehicle_gate_bl.py -- <glb> <out_dir> <spec.json> <clay|look>

Writes <out_dir>/view_*.png (fixed cameras) and <out_dir>/checks.json.
Units: the GLB is in feet; the vehicle front faces -Y, +Z up (factory frame).
Deterministic: no random input, fixed cameras derived from the bounding box,
fixed resolution and samples.
"""
import bpy, bmesh, json, math, sys, os
from mathutils import Vector
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index("--") + 1:]
GLB, OUT, SPEC_PATH, MODE = args[0], args[1], args[2], (args[3] if len(args) > 3 else "clay")
os.makedirs(OUT, exist_ok=True)
SPEC = json.load(open(SPEC_PATH, encoding="utf-8"))
FIT = SPEC["avatar_fit"]
TOL = SPEC["gate"]["contact_tol_ft"]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB, disable_bone_shape=True)  # no invented bone-shape meshes
scene = bpy.context.scene
for o in list(scene.objects):
    if o.name.startswith("Collider"):
        bpy.data.objects.remove(o, do_unlink=True)
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
meshes = [o for o in scene.objects if o.type == "MESH"]


def fam(o):
    return o.name.split(".")[0]


def starts(o, prefixes):
    return any(o.name.startswith(p) for p in prefixes)


# ---- world-space geometry per part ---------------------------------------
GEO = {}
for o in meshes:
    bm = bmesh.new()
    bm.from_object(o, dg)
    bm.transform(o.matrix_world)
    bm.normal_update()
    vs = [v.co.copy() for v in bm.verts]
    if not vs:
        bm.free()
        continue
    lo = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    hi = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    closed = bool(bm.edges) and all(e.is_manifold for e in bm.edges)
    vol = bm.calc_volume(signed=True) if closed else None
    GEO[o.name] = dict(obj=o, bvh=BVHTree.FromBMesh(bm), verts=vs, lo=lo, hi=hi,
                       closed=closed, vol=vol)
    bm.free()

names = list(GEO)
lo_all = Vector((min(GEO[n]["lo"].x for n in names), min(GEO[n]["lo"].y for n in names), min(GEO[n]["lo"].z for n in names)))
hi_all = Vector((max(GEO[n]["hi"].x for n in names), max(GEO[n]["hi"].y for n in names), max(GEO[n]["hi"].z for n in names)))
size = hi_all - lo_all
center = (lo_all + hi_all) / 2

checks, fails = {}, []


def fail(check, msg):
    fails.append(f"{check}: {msg}")


# ---- 1. material slots ---------------------------------------------------
missing = [n for n in names if not GEO[n]["obj"].material_slots
           or any(s.material is None for s in GEO[n]["obj"].material_slots)]
checks["material_slots"] = dict(parts=len(names), missing=missing)
for n in missing:
    fail("material_slots", f"{n} has an empty material slot")

# ---- 2. inverted normals (closed shells: signed volume must be positive) --
inv = [n for n in names if GEO[n]["closed"] and GEO[n]["vol"] is not None and GEO[n]["vol"] < -1e-6]
checks["normals"] = dict(closed=sum(1 for n in names if GEO[n]["closed"]),
                         open=sum(1 for n in names if not GEO[n]["closed"]), inverted=inv)
for n in inv:
    fail("normals", f"{n} is inside-out (signed volume {GEO[n]['vol']:.4f})")


# ---- contact graph -------------------------------------------------------
def boxes_near(a, b, pad):
    A, B = GEO[a], GEO[b]
    return all(A["lo"][i] - pad <= B["hi"][i] and B["lo"][i] - pad <= A["hi"][i] for i in range(3))


def sample(vs, k=240):
    step = max(1, len(vs) // k)
    return vs[::step]


def gap(a, b):
    """Smallest surface distance between parts a and b (0 when they intersect)."""
    A, B = GEO[a], GEO[b]
    if A["bvh"].overlap(B["bvh"]):
        return 0.0
    d = 1e9
    for v in sample(A["verts"]):
        hit = B["bvh"].find_nearest(v)
        if hit[0] is not None:
            d = min(d, hit[3])
    for v in sample(B["verts"]):
        hit = A["bvh"].find_nearest(v)
        if hit[0] is not None:
            d = min(d, hit[3])
    return d


adj = {n: set() for n in names}
for i, a in enumerate(names):
    for b in names[i + 1:]:
        if boxes_near(a, b, TOL) and gap(a, b) <= TOL:
            adj[a].add(b)
            adj[b].add(a)

roots = [n for n in names if starts(GEO[n]["obj"], SPEC["gate"]["graph_roots"])]
seen, stack = set(roots), list(roots)
while stack:
    for m in adj[stack.pop()]:
        if m not in seen:
            seen.add(m)
            stack.append(m)
floating = []
for n in names:
    if n in seen:
        continue
    near = min((gap(n, m) for m in names if m != n and boxes_near(n, m, 0.5)), default=None)
    floating.append(dict(part=n, nearest_gap_in=None if near is None else round(near * 12, 2)))
checks["floating"] = dict(roots=roots, connected=len(seen), floating=floating)
for f in floating:
    fail("floating", f"{f['part']} is not attached to the body (nearest gap {f['nearest_gap_in']} in)")

# ---- 3. clipping: tyres vs body panels, door vs door ---------------------
body_pre = SPEC["gate"]["arch_panels"]
tyres = [n for n in names if n.startswith("Tire_")]
panels = [n for n in names if starts(GEO[n]["obj"], body_pre)]
arch = []
for t in tyres:
    T = GEO[t]
    top = [v for v in T["verts"] if v.z > (T["lo"].z + T["hi"].z) / 2]
    best, who = 1e9, None
    for p in panels:
        if not boxes_near(t, p, 0.6):
            continue
        if T["bvh"].overlap(GEO[p]["bvh"]):
            best, who = 0.0, p
            break
        for v in sample(top, 400):
            hit = GEO[p]["bvh"].find_nearest(v)
            if hit[0] is not None and hit[3] < best:
                best, who = hit[3], p
    arch.append(dict(tire=t, clearance_in=None if who is None else round(best * 12, 2), panel=who))
min_arch = SPEC["gate"]["min_arch_clearance_in"]
checks["arch_clearance"] = dict(min_in=min_arch, tires=arch)
for a in arch:
    if a["clearance_in"] is not None and a["clearance_in"] < min_arch:
        fail("arch_clearance", f"{a['tire']} {'clips' if a['clearance_in'] == 0 else 'is ' + str(a['clearance_in']) + ' in from'} {a['panel']}")

doors = {}
for n in names:
    if n.startswith("Door_"):
        doors.setdefault(n.split("_")[1][:2], []).append(n)
door_clip = []
keys = sorted(doors)
for i, a in enumerate(keys):
    for b in keys[i + 1:]:
        for pa in doors[a]:
            for pb in doors[b]:
                if GEO[pa]["bvh"].overlap(GEO[pb]["bvh"]):
                    door_clip.append([pa, pb])
checks["door_shut_lines"] = dict(doors=keys, overlaps=door_clip)
for pa, pb in door_clip:
    fail("door_shut_lines", f"{pa} overlaps {pb}")

# ---- 4. cabin envelope (avatar fit) ---------------------------------------
front_sign = -1.0
fb = [n for n in names if n.startswith("Bumper_Front")]
rb = [n for n in names if n.startswith("Bumper_Rear")]
if fb and rb:
    front_sign = -1.0 if GEO[fb[0]]["lo"].y < GEO[rb[0]]["lo"].y else 1.0
FWD = Vector((0, front_sign, 0))
cabin = {}
seat = next((n for n in names if n.startswith("Seat_Driver")), None)
if seat:
    S = GEO[seat]
    hp = bpy.data.objects.get("Mount_Driver")
    if hp:                                  # factory hip point on the cushion top (exact)
        sx, sy, cushion = hp.matrix_world.translation
    else:
        sx, sy = (S["lo"].x + S["hi"].x) / 2, (S["lo"].y + S["hi"].y) / 2
        cushion = S["lo"].z + 0.45 * (S["hi"].z - S["lo"].z)
    out = Vector((1 if sx >= center.x else -1, 0, 0))
    skip = tuple(SPEC["gate"]["cabin_ignore"])

    def cast(origin, d, maxd=12.0):
        o, travelled = origin.copy(), 0.0
        for _ in range(16):
            hit, loc, _n, _i, obj, _m = scene.ray_cast(dg, o, d, distance=maxd - travelled)
            if not hit:
                return None, None
            travelled += (loc - o).length
            if not obj.name.startswith(skip):
                return travelled, obj.name
            o = loc + d * 1e-3
            travelled += 1e-3
        return None, None

    head_top = cushion + FIT["seated_head_above_cushion"]
    probes = {
        "headroom": (Vector((sx, sy, cushion + 0.3)), Vector((0, 0, 1)), FIT["seated_head_above_cushion"] + FIT["headroom_margin"] - 0.3),
        "head_side": (Vector((sx, sy, head_top - 0.45)), out, FIT["head_half_width"] + 0.05),
        "shoulder_side": (Vector((sx, sy, cushion + 2.1)), out, FIT["shoulder_half_width"]),
        "knee_room": (Vector((sx, sy, cushion + 0.35)), FWD, FIT["seated_knee_forward"]),
        "foot_room": (Vector((sx, sy, cushion - 0.6)), FWD, FIT["seated_foot_forward"]),
    }
    for k, (o, d, need) in probes.items():
        dist, who = cast(o, d)
        ok = dist is not None and dist >= need
        cabin[k] = dict(need_in=round(need * 12, 1), have_in=None if dist is None else round(dist * 12, 1), hit=who, ok=ok)
        if not ok:
            fail("cabin", f"{k} needs {need * 12:.1f} in, has {'open' if dist is None else round(dist * 12, 1)} in ({who})")
    cabin["seat"] = dict(x=round(sx, 3), y=round(sy, 3), cushion_z=round(cushion, 3))
else:
    fail("cabin", "no Seat_Driver part")
checks["cabin"] = cabin

# ---- 6b. cabin checklist (class layout lessons, warn-first) -----------------
# A part counts when its bounding-box centre lies in its zone, in a cabin frame: t = 0 at the dash centre, 1 at the
# driver seat centre (fore-aft); w = lateral fraction of the half width, + = driver side (w_abs: either side);
# dz = inches above the dash centre. Zones are rounded class lessons (L2), not a copied layout.
_cls = SPEC.get("_class")
CL = (SPEC["classes"].get(_cls) or {}).get("cabin_checklist") if _cls else None
if CL:
    an = CL["anchors"]
    dash_n, seat_n = an["dash"], an["driver_seat"]
    cl_warn, items = [], {}
    if dash_n in GEO and seat_n in GEO:
        cen = lambda n: (GEO[n]["lo"] + GEO[n]["hi"]) / 2  # noqa: E731
        dc, scn = cen(dash_n), cen(seat_n)
        span_t = scn.y - dc.y
        _bn = [n for n in names if not n.startswith(tuple(SPEC["gate"]["dims_exclude"]))]   # body width without mirrors
        half_w = (max(GEO[n]["hi"].x for n in _bn) - min(GEO[n]["lo"].x for n in _bn)) / 2
        dside = 1.0 if scn.x >= center.x else -1.0
        for key, it in CL["items"].items():
            parts = sorted(n for n in names if n.startswith(tuple(it["prefixes"])))
            inz = []
            for n in parts:
                c = cen(n)
                t = (c.y - dc.y) / span_t
                w_ = (c.x - center.x) / half_w * dside
                dz = (c.z - dc.z) * 12
                okw = (it["w_abs"][0] <= abs(w_) <= it["w_abs"][1]) if "w_abs" in it else (it["w"][0] <= w_ <= it["w"][1])
                if it["t"][0] <= t <= it["t"][1] and okw and it["dz"][0] <= dz <= it["dz"][1]:
                    inz.append(n)
            ok = len(inz) >= it["min"]
            items[key] = dict(found=len(parts), in_zone=len(inz), need=it["min"], ok=ok, parts=inz[:6])
            if not ok:
                cl_warn.append(f"{key}: {len(inz)}/{it['min']} in zone ({len(parts)} found; prefixes {it['prefixes']})")
    else:
        cl_warn.append(f"anchors missing: {[n for n in (dash_n, seat_n) if n not in GEO]}")
    CL_MODE = (SPEC.get("_modes") or {}).get("cabin_checklist") or CL["mode"]   # per-vehicle waiver resolved by vehicle_gate.py
    if CL_MODE == "enforce":
        for m in cl_warn:
            fail("cabin_checklist", m)
    checks["cabin_checklist"] = dict(mode=CL_MODE, items=items, warnings=cl_warn,
                                     present=sum(1 for i in items.values() if i["ok"]), total=len(CL["items"]))

# ---- 5. proportions vs class spec -----------------------------------------
cls = SPEC.get("_class")
body_n = [n for n in names if not n.startswith(tuple(SPEC["gate"]["dims_exclude"]))]
blo = Vector((min(GEO[n]["lo"].x for n in body_n), min(GEO[n]["lo"].y for n in body_n), min(GEO[n]["lo"].z for n in body_n)))
bhi = Vector((max(GEO[n]["hi"].x for n in body_n), max(GEO[n]["hi"].y for n in body_n), max(GEO[n]["hi"].z for n in body_n)))
bs = bhi - blo
dims = dict(length_in=round(bs.y * 12, 1), width_in=round(bs.x * 12, 1), height_in=round(bs.z * 12, 1))
checks["dims"] = dims
if cls:
    for key, (lo_v, hi_v) in SPEC["classes"][cls]["ranges_in"].items():
        v = dims.get(key)
        if v is not None and not (lo_v <= v <= hi_v):
            fail("dims", f"{key} {v} outside {lo_v}-{hi_v} for {cls}")

# ---- renders ---------------------------------------------------------------
R = size.length
views = []


def add_cam(name, loc, target, lens=50, hide=()):
    cam = bpy.data.objects.new(name, bpy.data.cameras.new(name))
    scene.collection.objects.link(cam)
    cam.location = loc
    cam.rotation_euler = (target - loc).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    cam.data.clip_start = 0.05
    views.append((name, cam, hide))


f, side = FWD, Vector((1 if (seat and GEO[seat]["lo"].x >= center.x) else -1, 0, 0))
add_cam("front34", center + (side * 0.9 + f * 1.6 + Vector((0, 0, 0.55))).normalized() * R * 1.25, center)
add_cam("rear34", center + (side * 1.0 - f * 1.5 + Vector((0, 0, 0.6))).normalized() * R * 1.25, center)
add_cam("side", center + side * R * 1.45 + Vector((0, 0, size.z * 0.1)), center, lens=50)
fw = [n for n in tyres if n.startswith("Tire_Front")]
if fw:
    pick = max(fw, key=lambda n: (GEO[n]["lo"].x + GEO[n]["hi"].x) / 2 * side.x)
    wc = (GEO[pick]["lo"] + GEO[pick]["hi"]) / 2
    add_cam("arch", wc + side * 5.0 + f * 1.2 + Vector((0, 0, 0.4)), wc + Vector((0, 0, 0.35)), lens=50)
if seat:
    sc = Vector((cabin["seat"]["x"], cabin["seat"]["y"], cabin["seat"]["cushion_z"] + 1.2))
    cut = tuple(SPEC["gate"]["cabin_cutaway"])
    add_cam("cabin", sc + side * 9.0 + Vector((0, 0, 0.6)), sc, lens=40,
            hide=[n for n in names if n.startswith(cut) and max(GEO[n]["lo"].x * side.x, GEO[n]["hi"].x * side.x) > center.x * side.x + 0.3])
    # driver's-eye view (owner compares it with the cabin reference sheets; advisory)
    eye = Vector((cabin["seat"]["x"], cabin["seat"]["y"], cabin["seat"]["cushion_z"] + FIT["seated_head_above_cushion"] - 0.35)) + FWD * 0.15
    add_cam("driver", eye, eye + FWD * 4.0 + Vector((0, 0, -1.1)), lens=18)
    # avatar envelope proxy: seated head-top box drawn in the cabin shot
    bpy.ops.mesh.primitive_cube_add(size=1)
    env = bpy.context.active_object
    env.name = "_Envelope"
    hw = FIT["shoulder_half_width"]
    env.scale = (hw * 2, 1.0, FIT["seated_head_above_cushion"])
    env.location = (cabin["seat"]["x"], cabin["seat"]["y"], cabin["seat"]["cushion_z"] + FIT["seated_head_above_cushion"] / 2)
    m = bpy.data.materials.new("_Env")
    m.diffuse_color = (0.1, 0.8, 1.0, 1)
    env.data.materials.append(m)
    env.display_type = "WIRE"

scene.render.resolution_x, scene.render.resolution_y = SPEC["gate"]["tile_px"]
w = bpy.data.worlds.new("GateWorld")
scene.world = w
if MODE == "clay":
    scene.render.engine = "BLENDER_WORKBENCH"
    sh = scene.display.shading
    sh.light = "STUDIO"
    sh.color_type = "SINGLE"
    sh.single_color = (0.78, 0.76, 0.72)
    sh.show_cavity = True
    sh.cavity_type = "BOTH"
    sh.show_object_outline = True
    sh.show_backface_culling = False
    scene.display.render_aa = "8"
else:
    eng = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in eng else "BLENDER_EEVEE_NEXT"
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.62, 0.64, 0.68, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 1.0
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 3.0
    sun.rotation_euler = (0.8, 0.2, 0.6)
    scene.collection.objects.link(sun)
    bpy.ops.mesh.primitive_plane_add(size=R * 6, location=(center.x, center.y, lo_all.z))
    floor = bpy.context.active_object
    fm = bpy.data.materials.new("_Floor")
    fm.diffuse_color = (0.5, 0.5, 0.52, 1)
    floor.data.materials.append(fm)
env_obj = bpy.data.objects.get("_Envelope")
for name, cam, hide in views:
    for n in names:
        GEO[n]["obj"].hide_render = n in hide
    if env_obj:
        env_obj.hide_render = name != "cabin"
    scene.camera = cam
    scene.render.filepath = os.path.join(OUT, f"view_{name}.png")
    bpy.ops.render.render(write_still=True)

# ---- 8. blueprint anchoring: orthographic masks + class bands (L2/A2) ---------
# Master template (every vehicle): flat, un-antialiased alpha silhouettes at a fixed px/in from all four blueprint
# angles: mask_<view>_<group>.png (side camera on +X, so the front (-Y) is on the left; front camera on -Y; rear on +Y;
# top camera on +Z with +X right and +Y up), and overhang checks in every view. The reference sheet is never pixel-graded:
# it is only hash-pinned here, and vehicle_gate.py overlays it as an advisory aid. Bands are numeric GLB measurements.
import hashlib
import numpy as np

OG = SPEC["gate"]["ortho_groups"]
PPI = SPEC["gate"]["ortho_ppi"]
VEH = SPEC.get("_vehicle") or {}
grp = dict(lamp=[n for n in names if n.startswith(tuple(OG["lamp"]))],
           tire=[n for n in names if n.startswith(tuple(OG["tire"]))],
           body=[n for n in names if not n.startswith(tuple(OG["not_body"]))])
sil = grp["body"] + grp["lamp"] + grp["tire"]
slo = Vector((min(GEO[n]["lo"].x for n in sil), min(GEO[n]["lo"].y for n in sil), min(GEO[n]["lo"].z for n in sil)))
shi = Vector((max(GEO[n]["hi"].x for n in sil), max(GEO[n]["hi"].y for n in sil), max(GEO[n]["hi"].z for n in sil)))
sc_ = (slo + shi) / 2
pad = 4 / 12
ortho = {}
MT = SPEC["gate"]["master_template"]
AXES = dict(side=Vector((1, 0, 0)), front=Vector((0, -1, 0)), rear=Vector((0, 1, 0)), top=Vector((0, 0, 1)))
ext = shi - slo
for vname in MT["ortho_views"]:
    axis = AXES[vname]
    span_h, span_v = dict(side=(ext.y, ext.z), front=(ext.x, ext.z), rear=(ext.x, ext.z), top=(ext.x, ext.y))[vname]
    rx, ry = round((span_h + 2 * pad) * 12 * PPI), round((span_v + 2 * pad) * 12 * PPI)
    cam = bpy.data.objects.new(f"_Ortho_{vname}", bpy.data.cameras.new(f"_Ortho_{vname}"))
    scene.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = max(rx, ry) / PPI / 12
    cam.data.clip_start, cam.data.clip_end = 0.05, R * 6
    cam.location = sc_ + axis * R * 2
    cam.rotation_euler = (-axis).to_track_quat("-Z", "Y").to_euler()
    ortho[vname] = (cam, rx, ry)
scene.render.engine = "BLENDER_WORKBENCH"
sh = scene.display.shading
sh.light, sh.color_type, sh.single_color = "FLAT", "SINGLE", (1, 1, 1)
sh.show_cavity = sh.show_object_outline = sh.show_shadows = False
scene.display.render_aa = "OFF"
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
masks = {}
for vname, (cam, rx, ry) in ortho.items():
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = rx, ry
    for g, members in grp.items():
        keep = set(members)
        for o in scene.objects:
            if o.type == "MESH":
                o.hide_render = o.name not in keep
        path = os.path.join(OUT, f"mask_{vname}_{g}.png")
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(path)
        px = np.empty(rx * ry * 4, dtype=np.float32)
        img.pixels.foreach_get(px)
        masks[(vname, g)] = px.reshape(ry, rx, 4)[::-1, :, 3] > 0.5   # top row first
        bpy.data.images.remove(img)
checks["ortho"] = dict(ppi=PPI, views={v: [rx, ry] for v, (_, rx, ry) in ortho.items()},
                       masks=sorted(f"mask_{v}_{g}.png" for v, g in masks))

def dilate(m, r):
    """Binary dilation by a disc of radius r px (deterministic shifts)."""
    out, ri = m.copy(), int(math.floor(r))
    H, W = m.shape
    for dy in range(-ri, ri + 1):
        for dx in range(-ri, ri + 1):
            if (dx or dy) and dx * dx + dy * dy <= r * r:
                sh = np.zeros_like(m)
                sh[max(dy, 0):H + min(dy, 0), max(dx, 0):W + min(dx, 0)] = m[max(-dy, 0):H + min(-dy, 0), max(-dx, 0):W + min(-dx, 0)]
                out |= sh
    return out


# overhang, every view: lamps outside the body silhouette by more than the lens rule's tolerance (a lamp pixel's centre
# lies 0.5 px inside its edge, so it counts beyond tolerance_in * PPI + 0.5 px from the body); tyres laterally beyond the
# body's column span (no tolerance). The 0-tolerance lamp count is reported as lamp_outside_px_raw.
OH = MT["overhang"]
tol_px = OH.get("tolerance_in", 0.0) * PPI + 0.5
lamp_out_raw = {v: int((masks[(v, "lamp")] & ~masks[(v, "body")]).sum()) for v in ortho}
lamp_out = {v: int((masks[(v, "lamp")] & ~dilate(masks[(v, "body")], tol_px)).sum()) for v in ortho}
tire_out = {}
for v in ortho:
    if v == "side":
        continue
    cols = np.where(masks[(v, "body")].any(0))[0]
    t = masks[(v, "tire")]
    tire_out[v] = int(t[:, :cols[0]].sum() + t[:, cols[-1] + 1:].sum()) if cols.size else int(t.sum())
oh_warn = []
if sum(lamp_out.values()) > OH["lamp_outside_px_max"]:
    oh_warn.append(f"lamp_outside_px: {sum(lamp_out.values())} lamp px > {OH.get('tolerance_in', 0.0)} in outside the body {lamp_out} "
                   f"> {OH['lamp_outside_px_max']} (raw {sum(lamp_out_raw.values())})")
if sum(tire_out.values()) > OH["tire_outside_px_max"]:
    oh_warn.append(f"tire_outside_px: {sum(tire_out.values())} tyre px beyond the body sides {tire_out} > {OH['tire_outside_px_max']}")
OH_MODE = (SPEC.get("_modes") or {}).get("overhang") or OH["mode"]       # per-vehicle waiver resolved by vehicle_gate.py
if OH_MODE == "enforce":
    for m in oh_warn:
        fail("overhang", m)
checks["overhang"] = dict(mode=OH_MODE, tolerance_in=OH.get("tolerance_in", 0.0), tolerance_px=round(tol_px, 3),
                          lamp_outside_px=lamp_out, lamp_outside_px_raw=lamp_out_raw, tire_outside_px=tire_out, warnings=oh_warn)

# interior feature lines, every view (ADVISORY - never a fail): crease edges (> crease_deg between the two faces), open
# borders and material boundaries of the silhouette parts, sampled every <= 0.7 px, kept where a ray toward the camera
# escapes (occluders = the same silhouette parts), minus a 2 px band on the outer silhouette -> mask_<view>_lines.png
LN = MT.get("lines", {})
crease = math.radians(LN.get("crease_deg", 35))
feat, kinds = [], dict(crease=0, border=0, material=0)
for n in sil:
    o = GEO[n]["obj"]
    bm = bmesh.new()
    bm.from_object(o, dg)
    bm.transform(o.matrix_world)
    bm.normal_update()
    for e in bm.edges:
        lf = e.link_faces
        if len(lf) == 1:
            kinds["border"] += 1
        elif len(lf) == 2 and lf[0].material_index != lf[1].material_index:
            kinds["material"] += 1
        elif len(lf) == 2 and lf[0].normal.length > 0 and lf[1].normal.length > 0 and lf[0].normal.angle(lf[1].normal, 0.0) > crease:
            kinds["crease"] += 1
        elif len(lf) > 2:
            kinds["crease"] += 1
        else:
            continue
        feat.append((e.verts[0].co.copy(), e.verts[1].co.copy()))
    bm.free()
sv_, sp_ = [], []
for n in sil:
    o = GEO[n]["obj"]
    bm = bmesh.new()
    bm.from_object(o, dg)
    bm.transform(o.matrix_world)
    off = len(sv_)
    sv_ += [v.co.copy() for v in bm.verts]
    sp_ += [[off + v.index for v in f.verts] for f in bm.faces]
    bm.free()
sil_bvh = BVHTree.FromPolygons(sv_, sp_)
HV = dict(side=(Vector((0, 1, 0)), Vector((0, 0, 1))), front=(Vector((1, 0, 0)), Vector((0, 0, 1))),
          rear=(Vector((-1, 0, 0)), Vector((0, 0, 1))), top=(Vector((1, 0, 0)), Vector((0, 1, 0))))
ppf = PPI * 12
line_stats = {}
for vname, (cam, rx, ry) in ortho.items():
    axis, (hv, vv) = AXES[vname], HV[vname]
    ch, cv = sc_.dot(hv), sc_.dot(vv)
    S = masks[(vname, "body")] | masks[(vname, "lamp")] | masks[(vname, "tire")]
    band = S & dilate(~S, 2.0)
    lines = np.zeros((ry, rx), bool)
    rays_cast = 0
    for p0, p1 in feat:
        ax, ay = (p0.dot(hv) - ch) * ppf + rx / 2, (cv - p0.dot(vv)) * ppf + ry / 2
        bx_, by_ = (p1.dot(hv) - ch) * ppf + rx / 2, (cv - p1.dot(vv)) * ppf + ry / 2
        ns = max(1, int(math.hypot(bx_ - ax, by_ - ay) / 0.7) + 1)
        for i in range(ns + 1):
            t = i / ns
            col, row = int(ax + (bx_ - ax) * t), int(ay + (by_ - ay) * t)
            if not (0 <= col < rx and 0 <= row < ry) or lines[row, col] or not S[row, col] or band[row, col]:
                continue
            w = p0.lerp(p1, t)
            rays_cast += 1
            if sil_bvh.ray_cast(w + axis * 0.004, axis, R * 4)[0] is None:
                lines[row, col] = True
    img = bpy.data.images.new(f"_lines_{vname}", rx, ry, alpha=True)
    px = np.zeros((ry, rx, 4), np.float32)
    px[..., :3] = 1.0
    px[..., 3] = lines.astype(np.float32)
    img.pixels.foreach_set(px[::-1].ravel())                       # Blender rows are bottom-up
    img.filepath_raw = os.path.join(OUT, f"mask_{vname}_lines.png")
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    line_stats[vname] = dict(px=int(lines.sum()), rays=rays_cast)
checks["lines"] = dict(advisory=True, crease_deg=LN.get("crease_deg", 35), feature_edges=len(feat), kinds=kinds, views=line_stats)

if VEH.get("bands"):
    B, mode = VEH["bands"], VEH.get("bands_mode", "warn")
    meas, band_warn = {}, []

    def band(key, ok, msg):
        if ok:
            return
        if mode == "warn":
            band_warn.append(f"{key}: {msg}")
        else:
            fail("bands", f"{key}: {msg}")

    # reference pins: a wrong file under a pinned name is an integrity error in any mode; an absent (git-ignored)
    # sheet only skips its advisory overlay row - the bands are measured on the GLB, not on the images
    checks["reference"] = []
    for rf in VEH.get("references", []):
        ref = os.path.join(SPEC["_root"], rf["image"])
        if os.path.isfile(ref):
            got = hashlib.sha256(open(ref, "rb").read()).hexdigest()
            checks["reference"].append(dict(image=rf["image"], sha256=got, ok=got == rf["sha256"]))
            if got != rf["sha256"]:
                fail("reference", f"{rf['image']} sha256 {got[:16]} != pinned {rf['sha256'][:16]}")
        else:
            checks["reference"].append(dict(image=rf["image"], sha256=None, ok=None, note="absent (git-ignored); overlay row skipped"))

    # (a) 3-box roof / C-pillar: where the roof panel ends and how long the rear glass runs, as fractions of body length
    L = bs.y
    frac = lambda y: round((y - blo.y) / L, 3)
    roof = [n for n in names if n.startswith("Body_Roof_Panel")]
    rglass = [n for n in names if n.startswith("Glass_Rear")]
    if roof:
        meas["roof_end_frac"] = frac(max(GEO[n]["hi"].y for n in roof))
        lo_b, hi_b = B["roof_end_frac"]
        band("roof_end_frac", lo_b <= meas["roof_end_frac"] <= hi_b, f"{meas['roof_end_frac']} outside {lo_b}-{hi_b}")
        if rglass:
            meas["rear_glass_run_frac"] = round(frac(max(GEO[n]["hi"].y for n in rglass)) - meas["roof_end_frac"], 3)
            lo_b, hi_b = B["rear_glass_run_frac"]
            band("rear_glass_run_frac", lo_b <= meas["rear_glass_run_frac"] <= hi_b,
                 f"{meas['rear_glass_run_frac']} outside {lo_b}-{hi_b}")

    # (b) flush lamps: signed distance of every VISIBLE lamp LENS vertex to the nearest skin panel (+ = proud of the
    # surface). Visible = at least one of 124 fixed rays from it escapes the vehicle (lamps excluded as occluders): a lens
    # back buried behind a crease is not proud of anything. Housings/bezels straddle corners and shut lines where the
    # nearest-face sign is ill-posed, so they are info only; so is the hidden-vertex maximum.
    panels = [n for n in grp["body"] if n.startswith(("Body_", "Bumper_", "Deck_", "Liftgate", "Tailgate")) and "Shut_Line" not in n]
    occ = [n for n in names if not n.startswith(("Lamp_", "Collider", "_"))]
    ov, op = [], []
    for n in occ:
        o = GEO[n]["obj"]
        bm = bmesh.new()
        bm.from_object(o, dg)
        bm.transform(o.matrix_world)
        off = len(ov)
        ov += [v.co.copy() for v in bm.verts]
        op += [[off + v.index for v in f.verts] for f in bm.faces]
        bm.free()
    world_bvh = BVHTree.FromPolygons(ov, op)
    rays = [Vector((i, j, k_)).normalized() for i in range(-2, 3) for j in range(-2, 3) for k_ in range(-2, 3) if (i, j, k_) != (0, 0, 0)]
    visible = lambda v: any(world_bvh.ray_cast(v + d * 0.002, d, R * 4)[0] is None for d in rays)  # noqa: E731

    def proud_of(ln):
        g = GEO[ln]
        near = [p for p in panels if all(GEO[p]["lo"][i] - 0.5 <= g["hi"][i] and g["lo"][i] <= GEO[p]["hi"][i] + 0.5 for i in range(3))]
        sd = []
        for v in g["verts"]:
            best = None
            for p in near:
                loc, nrm, _, dist = GEO[p]["bvh"].find_nearest(v)
                if loc is not None and (best is None or dist < best[0]):
                    best = (dist, (v - loc).dot(nrm))
            if best:
                sd.append((best[1], tuple(v)))
        sd.sort(reverse=True)
        vis = next((d for d, v in sd if d > 0 and visible(Vector(v))), 0.0)     # deterministic: highest visible vertex
        return round(max(vis, 0.0) * 12, 2), round(max([d for d, _ in sd[:1]] + [0.0]) * 12, 2)

    per = {ln: proud_of(ln) for ln in grp["lamp"]}
    lens = {k: v[0] for k, v in per.items() if not k.endswith("_Housing")}
    meas["lamp_proud_in"] = max(lens.values(), default=0.0)
    meas["lamp_proud_by_lens_in"] = dict(sorted(lens.items()))
    meas["lamp_hidden_proud_in_info"] = max((v[1] for k, v in per.items() if not k.endswith("_Housing")), default=0.0)
    meas["lamp_housing_proud_in_info"] = max((v[0] for k, v in per.items() if k.endswith("_Housing")), default=0.0)
    over = {k: v for k, v in sorted(lens.items()) if v > B["lamp_proud_in_max"]}
    band("lamp_proud_in", not over, f"lens(es) proud of the body > {B['lamp_proud_in_max']} in: {over}")

    # (c) fender-flush track: body side at each axle minus the tyre's outer sidewall (inches, + = tyre inboard)
    insets = {}
    for t in sorted({"_".join(n.split("_")[:3]) for n in names if n.startswith("Tire_")}):
        parts = [n for n in names if n.startswith(t + "_")]
        tlo = Vector((min(GEO[n]["lo"].x for n in parts), min(GEO[n]["lo"].y for n in parts), min(GEO[n]["lo"].z for n in parts)))
        thi = Vector((max(GEO[n]["hi"].x for n in parts), max(GEO[n]["hi"].y for n in parts), max(GEO[n]["hi"].z for n in parts)))
        sgn = 1 if (tlo.x + thi.x) / 2 >= center.x else -1
        tire_out = (thi.x if sgn > 0 else -tlo.x) - sgn * center.x
        zc = (tlo.z + thi.z) / 2
        body_x = [sgn * (v.x - center.x) for n in grp["body"] if n.startswith("Body_") for v in GEO[n]["verts"]
                  if tlo.y <= v.y <= thi.y and zc <= v.z <= thi.z + 0.5 and sgn * (v.x - center.x) > 0]
        if body_x:
            insets[t] = round((max(body_x) - tire_out) * 12, 2)
    meas["tire_inset_in"] = insets
    lo_b, hi_b = B["tire_inset_in"]
    bad = {k: v for k, v in insets.items() if not lo_b <= v <= hi_b}
    band("tire_inset_in", not bad, f"{bad} outside {lo_b}-{hi_b}")

    checks["bands"] = dict(mode=mode, measured=meas, bands=B)
    checks["band_warnings"] = band_warn

checks["views"] = [v[0] for v in views]
checks["fails"] = fails
checks["blender"] = bpy.app.version_string
checks["mode"] = MODE
json.dump(checks, open(os.path.join(OUT, "checks.json"), "w", encoding="utf-8"), indent=1)
print("GATE_DONE", len(fails))
