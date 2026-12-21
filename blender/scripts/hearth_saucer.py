import argparse, math, sys
from pathlib import Path
import bmesh, bpy

def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--output", required=True)
    return p.parse_args(argv)

def make_ceramic_material(name="HearthCeramic", color=(0.76, 0.71, 0.63, 1.0)):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = 0.28
    return mat

def build_mesh(segs=56):
    # Compact saucer profile: narrower radius + recessed mug-seat ring + soft lip
    profile = [
        (0.000, 0.000),
        (0.052, 0.000),
        (0.062, 0.003),
        (0.092, 0.010),
        (0.102, 0.019),
        (0.105, 0.023),
        (0.099, 0.024),
        (0.092, 0.017),
        (0.064, 0.010),
        (0.048, 0.007),
        (0.000, 0.008),
    ]
    bm = bmesh.new()
    rings = [
        [
            bm.verts.new((
                r * math.cos(2.0 * math.pi * i / segs),
                r * math.sin(2.0 * math.pi * i / segs),
                z,
            ))
            for i in range(segs)
        ]
        for r, z in profile
    ]
    for a, b in zip(rings, rings[1:]):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((a[i], a[ni], b[ni], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("hearth_saucerMesh")
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new("hearth_saucer", mesh)
    bpy.context.collection.objects.link(obj)
    return obj

def export_selected_glb(objs, out_path: Path):
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=str(out_path), export_format="GLB", use_selection=True)

def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = make_ceramic_material()
    obj = build_mesh()
    obj.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    export_selected_glb([obj], Path(args.output).resolve())

if __name__ == "__main__":
    main()