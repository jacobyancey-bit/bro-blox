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

checks["views"] = [v[0] for v in views]
checks["fails"] = fails
checks["blender"] = bpy.app.version_string
checks["mode"] = MODE
json.dump(checks, open(os.path.join(OUT, "checks.json"), "w", encoding="utf-8"), indent=1)
print("GATE_DONE", len(fails))
