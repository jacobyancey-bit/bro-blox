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

def build_mesh(segs=64):
    bm = bmesh.new()
    # Smooth teardrop/oval bowl (top & bottom shells stitched at rim)
    rings_u = 14
    top_grid, bot_grid = [], []
    for u in range(rings_u + 1):
        t = u / rings_u
        # Wider near front of bowl, tapering smoothly into neck
        rx = 0.024 * math.sin(math.pi * (0.15 + 0.72 * t)) * (1.0 - 0.18 * (t ** 2))
        ry = 0.034 * math.sin(math.pi * (0.12 + 0.76 * t))
        cy = 0.068 + (t - 0.5) * 0.056
        dish = 0.011 * (1.0 - (2.0 * t - 1.0) ** 2)
        thick = 0.0026
        top_row, bot_row = [], []
        for i in range(segs):
            ang = 2.0 * math.pi * i / segs
            x = rx * math.cos(ang)
            y = cy + ry * math.sin(ang)
            radial = math.cos(ang)
            z_base = 0.014 + dish * (0.55 + 0.45 * radial) + 0.004 * (t ** 1.6)
            top_row.append(bm.verts.new((x, y, z_base + thick * 0.5)))
            bot_row.append(bm.verts.new((x, y, z_base - thick * 0.5)))
        top_grid.append(top_row)
        bot_grid.append(bot_row)

    for a, b in zip(top_grid, top_grid[1:]):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((a[i], a[ni], b[ni], b[i]))
    for a, b in zip(bot_grid, bot_grid[1:]):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((a[i], b[i], b[ni], a[ni]))

    # Smooth handle sweeping gently down and slightly back
    handle_rings = []
    steps = 16
    for s in range(steps + 1):
        t = s / steps
        y = 0.036 - t * 0.125
        z = 0.015 - 0.007 * math.sin(math.pi * min(t * 1.15, 1.0)) + 0.006 * (t ** 2)
        w = 0.0052 * (1.0 - 0.22 * t) + 0.0022 * math.sin(math.pi * t)
        h = 0.0022
        pts = [
            (-w, y, z - h),
            (w,  y, z - h),
            (w,  y, z + h),
            (-w, y, z + h),
        ]
        handle_rings.append([bm.verts.new(p) for p in pts])

    for a, b in zip(handle_rings, handle_rings[1:]):
        for i in range(4):
            ni = (i + 1) % 4
            bm.faces.new((a[i], a[ni], b[ni], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("hearth_spoonMesh")
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new("hearth_spoon", mesh)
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