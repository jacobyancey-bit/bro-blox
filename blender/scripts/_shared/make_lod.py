"""LOD1 maker (rule D5 / zoneStreaming 'lod' tier): decimate a promoted GLB to a triangle target, keeping names,
materials and empties. blender -b --factory-startup --python make_lod.py -- <in.glb> <out.glb> <target_tris>

Each mesh keeps its share of the budget (ratio = target / total, floored at 0.05 so small parts never vanish);
colliders and sockets are kept untouched; the far tier has no collision, but the file stays drop-in compatible."""
import sys

import bpy

argv = sys.argv[sys.argv.index("--") + 1:]
src, dst, target = argv[0], argv[1], int(argv[2])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src, disable_bone_shape=True)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH" and not o.name.startswith("Collider_")]


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


total = sum(tris(o) for o in meshes)
ratio = max(0.05, min(1.0, target / max(1, total)))
for o in meshes:
    if o.data.users > 1:
        o.data = o.data.copy()
    m = o.modifiers.new("LOD", "DECIMATE")
    m.decimate_type = "COLLAPSE"
    m.ratio = ratio
    m.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=m.name)
after = sum(tris(o) for o in meshes)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_apply=True, export_yup=True)
print(f"LOD1 {src} -> {dst}: {total} -> {after} tris (ratio {ratio:.3f})")
