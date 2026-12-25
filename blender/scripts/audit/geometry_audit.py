"""
geometry_audit.py — measured geometry checks on exported GLBs (what the game actually loads).

    blender --background --factory-startup --python-exit-code 1 \
        --python blender/scripts/audit/geometry_audit.py -- a.glb [b.glb ...] --out audit.json

Per GLB it reports (collision proxies excluded):
  counts      meshes, verts, tris, sockets
  broken      nan_verts, zero_area_faces, non_manifold_edges
  shading     smooth_ratio (by face area), coarse_smooth_edge_ratio (length-weighted share of smooth
              edges whose dihedral angle > COARSE_DEG: visible faceting on "smooth" curves)
  islands     loose-part clusters (bbox contact with tolerance) and the largest gap between clusters
  bbox        size, min corner (origin check)
Gating is done by the caller (auto_build_loop.geometry_failures) so thresholds live in one place.
"""
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

COLLIDER_PREFIXES = ("Collider_", "UCX_", "COL_")
COARSE_DEG = 40.0
FACET_MIN_DEG = 1.0        # OVR-002: flat neighbours closer than this are one planar panel
COARSE_DEG_FLAT = 40.0     # OVR-002: flat neighbours beyond this meet at an intended crease


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = Path("geometry_audit.json")
    if "--out" in argv:
        i = argv.index("--out")
        out = Path(argv[i + 1])
        argv = argv[:i] + argv[i + 2:]
    return [Path(p) for p in argv], out


def bbox_of(points):
    xs, ys, zs = zip(*points)
    return (Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs))))


def bbox_gap(a, b) -> float:
    d = [max(0.0, max(a[0][i], b[0][i]) - min(a[1][i], b[1][i])) for i in range(3)]
    return math.sqrt(sum(x * x for x in d))


def cluster(boxes, tol):
    parent = list(range(len(boxes)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i in range(len(boxes)):
        for j in range(i + 1, len(boxes)):
            if bbox_gap(boxes[i], boxes[j]) <= tol:
                parent[find(i)] = find(j)
    groups = {}
    for i in range(len(boxes)):
        groups.setdefault(find(i), []).append(i)
    return list(groups.values())


def audit(path: Path) -> dict:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    info = {"path": str(path), "exists": path.is_file()}
    if not path.is_file():
        return info
    bpy.ops.import_scene.gltf(filepath=str(path), disable_bone_shape=True)  # skinned GLBs: no bone-shape Icosphere in the audit
    return audit_scene(list(bpy.context.scene.objects), info)


def audit_scene(objs, info: dict | None = None) -> dict:
    """Audit the given scene objects (used on imported GLBs and at build time before export)."""
    info = {} if info is None else info
    info.setdefault("exists", True)
    bpy.context.view_layer.update()
    meshes = [o for o in objs if o.type == "MESH" and not o.name.startswith(COLLIDER_PREFIXES)]
    info["sockets"] = sorted(o.name for o in objs if o.name.startswith("Socket_"))
    info["socket_transforms"] = {
        o.name: {"loc": [round(c, 4) for c in o.matrix_world.translation],
                 "rot": [round(c, 4) for c in o.matrix_world.to_euler()]}
        for o in objs if o.name.startswith(("Socket_", "Anchor_", "Mount_"))
    }
    info["colliders"] = sorted(o.name for o in objs if o.type == "MESH" and o.name.startswith(COLLIDER_PREFIXES))
    info["meshes"] = len(meshes)
    info["materials"] = sorted({m.name for o in meshes for m in o.data.materials if m})

    verts = tris = nan_verts = zero_faces = non_manifold = 0
    area_total = area_smooth = area_faceted = 0.0
    smooth_len = coarse_len = 0.0
    part_boxes, part_owner = [], []
    deps = bpy.context.evaluated_depsgraph_get()

    for obj in meshes:
        mw = obj.matrix_world
        bm = bmesh.new()
        bm.from_object(obj, deps)
        bm.transform(mw)
        bm.verts.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        bm.normal_update()
        verts += len(bm.verts)
        tris += sum(len(f.verts) - 2 for f in bm.faces)
        nan_verts += sum(1 for v in bm.verts if any(math.isnan(c) or math.isinf(c) for c in v.co))
        flat_edges: dict = {}                       # OVR-002: flat faces keyed by position-rounded edges
        for f in bm.faces:
            a = f.calc_area()
            area_total += a
            if f.smooth:
                area_smooth += a
            elif a >= 1e-10:
                for e in f.edges:
                    k = tuple(sorted(tuple(round(c, 4) for c in v.co) for v in e.verts))
                    flat_edges.setdefault(k, []).append(f.index)
            if a < 1e-10:
                zero_faces += 1
        faceted_faces = set()                       # flat face next to a flat face at a shallow angle = faceting
        for fl in flat_edges.values():
            for i in range(len(fl)):
                for j in range(i + 1, len(fl)):
                    fa, fb = bm.faces[fl[i]], bm.faces[fl[j]]
                    ang = math.degrees(fa.normal.angle(fb.normal, 0.0))
                    if FACET_MIN_DEG < ang < COARSE_DEG_FLAT:
                        faceted_faces.update((fl[i], fl[j]))
        area_faceted += sum(bm.faces[i].calc_area() for i in faceted_faces)
        for e in bm.edges:
            lf = e.link_faces
            if len(lf) != 2:
                non_manifold += 1
                continue
            if lf[0].smooth and lf[1].smooth and e.smooth:
                ln = e.calc_length()
                smooth_len += ln
                if math.degrees(lf[0].normal.angle(lf[1].normal, 0.0)) > COARSE_DEG:
                    coarse_len += ln
        # loose parts -> bboxes
        seen = set()
        for v in bm.verts:
            if v.index in seen:
                continue
            stack, pts = [v], []
            seen.add(v.index)
            while stack:
                cur = stack.pop()
                pts.append(cur.co.copy())
                for e in cur.link_edges:
                    o = e.other_vert(cur)
                    if o.index not in seen:
                        seen.add(o.index)
                        stack.append(o)
            if pts:
                part_boxes.append(bbox_of(pts))
                part_owner.append(obj.name)
        bm.free()

    info.update({"verts": verts, "tris": tris, "nan_verts": nan_verts, "zero_area_faces": zero_faces,
                 "non_manifold_edges": non_manifold,
                 "smooth_ratio": round(area_smooth / area_total, 4) if area_total else 0.0,
                 "coarse_smooth_edge_ratio": round(coarse_len / smooth_len, 4) if smooth_len else 0.0,
                 # OVR-002: shading of curved surfaces only - honest flat panels (bounded by creases) are excluded
                 "smooth_ratio_curved": round(area_smooth / (area_smooth + area_faceted), 4) if area_smooth + area_faceted else 1.0})
    if not part_boxes:
        info.update({"bbox_size": [0, 0, 0], "islands": 0, "max_island_gap": 0.0})
        return info

    lo = Vector((min(b[0].x for b in part_boxes), min(b[0].y for b in part_boxes), min(b[0].z for b in part_boxes)))
    hi = Vector((max(b[1].x for b in part_boxes), max(b[1].y for b in part_boxes), max(b[1].z for b in part_boxes)))
    diag = (hi - lo).length
    tol = max(0.01 * diag, 0.005)
    groups = cluster(part_boxes, tol)
    gboxes = [bbox_of([c for i in g for c in part_boxes[i]]) for g in groups]
    # largest gap = for each cluster, its distance to the nearest other cluster; take the max
    max_gap = 0.0
    if len(gboxes) > 1:
        for i, a in enumerate(gboxes):
            max_gap = max(max_gap, min(bbox_gap(a, b) for j, b in enumerate(gboxes) if j != i))
    center = (lo + hi) * 0.5
    mtol = max(0.05 * diag, 0.02)

    def mirrored(box, axis):
        a, b = box[0].copy(), box[1].copy()
        a[axis], b[axis] = 2 * center[axis] - box[1][axis], 2 * center[axis] - box[0][axis]
        return (a, b)

    def same(b1, b2):
        return all(abs(b1[k][i] - b2[k][i]) <= mtol for k in (0, 1) for i in range(3))

    unpaired = []
    if len(gboxes) > 1:
        for i, g in enumerate(gboxes):
            gap = min(bbox_gap(g, o) for j, o in enumerate(gboxes) if j != i)
            if gap <= tol:
                continue
            explained = False
            for axis in (0, 1):
                m = mirrored(g, axis)
                on_plane = same(m, g)
                partner = any(same(m, o) for j, o in enumerate(gboxes) if j != i)
                if partner or on_plane:
                    explained = True
                    break
            if not explained:
                c = (g[0] + g[1]) * 0.5
                members = groups[i]
                others = [k for j, grp in enumerate(groups) if j != i for k in grp]
                near_k = min(others, key=lambda k: min(bbox_gap(part_boxes[m], part_boxes[k]) for m in members))
                unpaired.append({"center": [round(x, 3) for x in c],
                                 "size": [round(x, 3) for x in (g[1] - g[0])], "gap": round(gap, 4),
                                 "objects": sorted({part_owner[m] for m in members}),
                                 "nearest": part_owner[near_k]})
    info["detached_unpaired"] = unpaired
    info.update({
        "bbox_size": [round(c, 4) for c in (hi - lo)],
        "bbox_min": [round(c, 4) for c in lo],
        "diag": round(diag, 4),
        "loose_parts": len(part_boxes),
        "islands": len(groups),
        "max_island_gap": round(max_gap, 4),
        "max_island_gap_rel": round(max_gap / diag, 4) if diag else 0.0,
    })
    return info


def main():
    paths, out = parse_args()
    rows = [audit(p) for p in paths]
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(rows, indent=2), encoding="utf-8")
    print(f"[geometry_audit] {len(rows)} GLB(s) -> {out}")


if __name__ == "__main__":
    main()
