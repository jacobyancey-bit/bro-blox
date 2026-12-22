"""
assemble.py — put parts together where they truly mount, one step at a time, and measure every joint.

    blender --background --factory-startup --python-exit-code 1 \
        --python blender/scripts/audit/assemble.py -- assets/assembly/sedan_reference.json --out report.json [--glb assembled.glb]

Assembly JSON:
  {"name": "...", "root": "<asset_id>",
   "steps": [{"part": "<asset_id>", "attach_to": "<placed_id>.<Socket_X>", "touches": ["<placed_id>", ...]}]}
  - the part's Anchor_Mount empty (or its origin when it has none) is aligned to the socket
  - "touches": parts it must physically contact (default: the part owning the socket)
  - "as": instance name when the same asset is fitted more than once (wheel_FL ...); later steps refer to it
  - "should_touch": parts it ought to connect to but whose connector isn't modelled yet -> reported as "warn"
  - "complete": true at the top level marks a whole vehicle (test_line.py then gates every band)

Per step it measures, against already-placed parts (colliders excluded):
  gap_ft          smallest distance to each part it must touch (0 when touching/overlapping)
  penetration_ft  deepest vertex of the new part inside ANY placed part, and vice versa (nearest-face normal test)
  offenders       which objects clip, with depth
GLBs come from public/models/phase12_vehicles/<id>.glb unless --source work (latest .work/attempts build).
"""
import json
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[3]
COLLIDER_PREFIXES = ("Collider_", "UCX_", "COL_")
TOUCH_TOL = 0.03       # ft: joint counts as touching
CLIP_TOL = 0.03        # ft: deeper than this is clipping
MAX_SAMPLES = 4000


def args():
    argv = sys.argv[sys.argv.index("--") + 1:]
    opts = {"spec": Path(argv[0]), "out": None, "glb": None, "source": "public"}
    for flag in ("--out", "--glb", "--source"):
        if flag in argv:
            opts[flag[2:]] = argv[argv.index(flag) + 1]
    return opts


def glb_for(asset_id: str, source: str) -> Path:
    if source == "work":
        attempts = sorted((ROOT / ".work/attempts" / asset_id).glob("attempt_*/" + asset_id + ".glb"),
                          key=lambda p: p.stat().st_mtime)
        if attempts:
            return attempts[-1]
    return ROOT / "public/models/phase12_vehicles" / f"{asset_id}.glb"


def import_part(asset_id: str, source: str):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(glb_for(asset_id, source)), disable_bone_shape=True)  # no invented bone-shape meshes
    new = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in new if o.parent is None]
    holder = bpy.data.objects.new(f"ASM_{asset_id}", None)
    bpy.context.scene.collection.objects.link(holder)
    for r in roots:
        r.parent = holder
    return holder, new


def find(objs, prefix):
    """Imported names may get .001 suffixes; match on the base name."""
    for o in objs:
        if o.name == prefix or o.name.split(".")[0] == prefix:
            return o
    return None


def part_tree(objs):
    """One BVH per part (all its meshes merged) + face->object map + sampled vertices."""
    deps = bpy.context.evaluated_depsgraph_get()
    verts, polys, owner, pts, boxes = [], [], [], [], {}
    for o in objs:
        if o.type != "MESH" or o.name.split(".")[0].startswith(COLLIDER_PREFIXES):
            continue
        bm = bmesh.new()
        bm.from_object(o, deps)
        bm.transform(o.matrix_world)
        base = len(verts)
        if bm.verts:
            nm = o.name.split(".")[0]
            lo = [min(v.co[i] for v in bm.verts) for i in range(3)]
            hi = [max(v.co[i] for v in bm.verts) for i in range(3)]
            if nm in boxes:
                lo = [min(lo[i], boxes[nm][0][i]) for i in range(3)]
                hi = [max(hi[i], boxes[nm][1][i]) for i in range(3)]
            boxes[nm] = (lo, hi)
        verts.extend(v.co.copy() for v in bm.verts)
        for f in bm.faces:
            polys.append([base + v.index for v in f.verts])
            owner.append(o.name.split(".")[0])
        step = max(1, len(bm.verts) // 400)
        bm.verts.ensure_lookup_table()
        name = o.name.split(".")[0]
        pts.extend((name, bm.verts[i].co.copy()) for i in range(0, len(bm.verts), step))
        bm.free()
    tree = BVHTree.FromPolygons(verts, polys) if polys else None
    stride = max(1, len(pts) // MAX_SAMPLES)
    return {"tree": tree, "owner": owner, "pts": pts[::stride], "boxes": boxes}


def inside_depth(p, box):
    """How deep p sits inside an axis-aligned box (0 when outside). Caps normal-test depth:
    a point can't penetrate an object deeper than it is inside that object's bounds. Without this,
    a point in a hole/opening whose nearest face is a back-facing edge bevel reports huge false clips."""
    lo, hi = box
    d = min(min(p[i] - lo[i], hi[i] - p[i]) for i in range(3))
    return max(0.0, d)


def measure(a, b):
    """(gap, max_penetration, offenders) between two parts."""
    gap = float("inf")
    worst = []
    for src, dst in ((a, b), (b, a)):
        if dst["tree"] is None:
            continue
        for name, p in src["pts"]:
            loc, normal, idx, dist = dst["tree"].find_nearest(p)
            if loc is None:
                continue
            gap = min(gap, dist)
            if dist > CLIP_TOL and (p - loc).dot(normal) < 0:
                other = dst["owner"][idx]
                depth = min(dist, inside_depth(p, dst["boxes"][other]))
                if depth > CLIP_TOL:
                    worst.append((depth, name, other))
    worst.sort(reverse=True)
    seen, offenders = set(), []
    for d, x, y in worst:
        key = tuple(sorted((x, y)))
        if key in seen:
            continue
        seen.add(key)
        offenders.append({"a": key[0], "b": key[1], "depth_ft": round(d, 3)})
        if len(offenders) >= 6:
            break
    return (0.0 if gap == float("inf") else gap), (worst[0][0] if worst else 0.0), offenders


def attach(part, socket, source):
    """Import `part` and align its Anchor_Mount (or origin) to `socket`. Returns its objects."""
    holder, objs = import_part(part, source)
    bpy.context.view_layer.update()
    anchor = find(objs, "Anchor_Mount")
    anchor_m = anchor.matrix_world.copy() if anchor else Matrix.Identity(4)
    holder.matrix_world = socket.matrix_world @ anchor_m.inverted()
    bpy.context.view_layer.update()
    return objs


def place_parts(spec, source="public"):
    """Place every part of an assembly spec (no measuring). Returns ({id: objs}, [missing socket msgs])."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _h, root_objs = import_part(spec["root"], source)
    placed, missing = {spec["root"]: root_objs}, []
    bpy.context.view_layer.update()
    for step in spec["steps"]:
        parent_id, socket_name = step["attach_to"].split(".", 1)
        socket = find(placed.get(parent_id, []), socket_name)
        if socket is None:
            missing.append(f"{socket_name} not found on {parent_id}")
            continue
        placed[step.get("as", step["part"])] = attach(step["part"], socket, source)
    return placed, missing


def instance_assets(spec):
    """{instance id: asset id} for every placed part."""
    return {spec["root"]: spec["root"], **{s.get("as", s["part"]): s["part"] for s in spec["steps"]}}


def main():
    o = args()
    spec = json.loads(o["spec"].read_text(encoding="utf-8"))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    placed = {}
    root_holder, root_objs = import_part(spec["root"], o["source"])
    placed[spec["root"]] = root_objs
    bpy.context.view_layer.update()
    report = {"name": spec["name"], "root": spec["root"], "steps": [], "ok": True}
    trees = {}

    for i, step in enumerate(spec["steps"], 1):
        asset = step["part"]
        part = step.get("as", asset)
        parent_id, socket_name = step["attach_to"].split(".", 1)
        socket = find(placed[parent_id], socket_name)
        row = {"step": i, "part": part, "attach_to": step["attach_to"], "status": "ok"}
        if socket is None:
            row.update(status="fail", reason=f"{socket_name} not found on {parent_id}")
            report["steps"].append(row)
            report["ok"] = False
            continue
        objs = attach(asset, socket, o["source"])
        placed[part] = objs

        new_b = part_tree(objs)
        touches = step.get("touches", [parent_id])
        soft = step.get("should_touch", [])
        joints = []
        for other_id, other_objs in placed.items():
            if other_id == part:
                continue
            gap, pen, offenders = measure(new_b, trees.setdefault(other_id, part_tree(other_objs)))
            must = other_id in touches
            j = {"with": other_id, "must_touch": must, "gap_ft": round(gap, 3), "penetration_ft": round(pen, 3),
                 "offenders": offenders, "status": "ok"}
            if must and gap > TOUCH_TOL:
                j["status"] = "gap"
            elif other_id in soft and gap > TOUCH_TOL:
                j["status"] = "warn"
                j["note"] = "should connect; connector not modelled yet"
            if pen > CLIP_TOL:
                j["status"] = "clip"
            joints.append(j)
            if j["status"] not in ("ok", "warn"):
                row["status"] = "fail"
        row["joints"] = joints
        report["steps"].append(row)
        report["ok"] &= row["status"] == "ok"
        print(f"[assemble] step {i} {part} -> {step['attach_to']}: {row['status']}")

    if o["out"]:
        Path(o["out"]).parent.mkdir(parents=True, exist_ok=True)
        Path(o["out"]).write_text(json.dumps(report, indent=2), encoding="utf-8")
    if o["glb"]:
        bpy.ops.export_scene.gltf(filepath=str(o["glb"]), export_format="GLB")
    print(f"[assemble] {spec['name']}: {'OK' if report['ok'] else 'FAIL'}")


if __name__ == "__main__":
    main()
