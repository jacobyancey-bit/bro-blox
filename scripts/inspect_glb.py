import json
import sys
from pathlib import Path
import bpy

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
glb_paths = [Path(p) for p in argv]

out = []
for p in glb_paths:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    info = {"path": str(p), "exists": p.is_file(), "bytes": p.stat().st_size if p.is_file() else 0}
    if not p.is_file():
        out.append(info)
        continue

    bpy.ops.import_scene.gltf(filepath=str(p))
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    verts = sum(len(o.data.vertices) for o in meshes)
    polys = sum(len(o.data.polygons) for o in meshes)
    smooth_polys = sum(sum(1 for poly in o.data.polygons if poly.use_smooth) for o in meshes)
    mats = sorted({m.name for o in meshes for m in o.data.materials if m})

    xs, ys, zs = [], [], []
    for o in meshes:
        for c in o.bound_box:
            mw = o.matrix_world @ bpy.mathutils.Vector(c) if hasattr(bpy, "mathutils") else None
            xs.append(c[0]); ys.append(c[1]); zs.append(c[2])
    _ = mw
    dims = [
        round(max(xs) - min(xs), 4) if xs else 0.0,
        round(max(ys) - min(ys), 4) if ys else 0.0,
        round(max(zs) - min(zs), 4) if zs else 0.0,
    ]

    info.update({
        "mesh_count": len(meshes),
        "vertices": verts,
        "polygons": polys,
        "smooth_shaded_ratio": round(smooth_polys / polys, 3) if polys else 0.0,
        "materials": mats,
        "bbox_xyz": dims,
    })
    out.append(info)

Path("final_check.json").write_text(json.dumps(out, indent=2), encoding="utf-8")
for row in out:
    print(row)
