import argparse
import math
import sys
from pathlib import Path
import bmesh
import bpy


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


def make_mug_body(outer_r=0.042, wall=0.005, height=0.095, segs=64):
    bm = bmesh.new()
    inner_r = outer_r - wall

    outer_bot, outer_top = [], []
    inner_bot, inner_top = [], []

    for i in range(segs):
        ang = (2.0 * math.pi * i) / segs
        c, s = math.cos(ang), math.sin(ang)
        outer_bot.append(bm.verts.new((outer_r * c, outer_r * s, 0.0)))
        outer_top.append(bm.verts.new((outer_r * c, outer_r * s, height)))
        inner_bot.append(bm.verts.new((inner_r * c, inner_r * s, wall)))
        inner_top.append(bm.verts.new((inner_r * c, inner_r * s, height)))

    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((outer_bot[i], outer_bot[ni], outer_top[ni], outer_top[i]))
        bm.faces.new((inner_top[i], inner_top[ni], inner_bot[ni], inner_bot[i]))
        bm.faces.new((outer_top[i], outer_top[ni], inner_top[ni], inner_top[i]))
        bm.faces.new((outer_bot[ni], outer_bot[i], inner_bot[i], inner_bot[ni]))

    bm.faces.new(list(reversed(outer_bot)))
    bm.faces.new(inner_bot)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new("MugBodyMesh")
    bm.to_mesh(mesh)
    bm.free()

    for poly in mesh.polygons:
        poly.use_smooth = True

    obj = bpy.data.objects.new("MugBody", mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def make_handle(radius_z=0.028, radius_x=0.022, tube_r=0.0055, z_center=0.0475, x_attach=0.038, segs=48, tube_segs=24):
    bm = bmesh.new()
    rings = []

    for i in range(segs):
        t = math.pi * (i / (segs - 1))
        cx = x_attach + math.sin(t) * radius_x
        cz = z_center + math.cos(t) * radius_z

        tx = math.cos(t) * radius_x
        tz = -math.sin(t) * radius_z
        length = math.hypot(tx, tz) or 1.0
        tx, tz = tx / length, tz / length
        nx, nz = -tz, tx

        ring = []
        for j in range(tube_segs):
            phi = (2.0 * math.pi * j) / tube_segs
            cp, sp = math.cos(phi), math.sin(phi)
            vx = cx + (nx * cp) * tube_r
            vy = sp * tube_r
            vz = cz + (nz * cp) * tube_r
            ring.append(bm.verts.new((vx, vy, vz)))
        rings.append(ring)

    for i in range(segs - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(tube_segs):
            nj = (j + 1) % tube_segs
            bm.faces.new((r0[j], r1[j], r1[nj], r0[nj]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new("MugHandleMesh")
    bm.to_mesh(mesh)
    bm.free()

    for poly in mesh.polygons:
        poly.use_smooth = True

    obj = bpy.data.objects.new("MugHandle", mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def main():
    args = parse_args()
    out = Path(args.output).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)

    mat = make_ceramic_material()
    body = make_mug_body()
    handle = make_handle()

    for obj in (body, handle):
        obj.data.materials.append(mat)

    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    handle.select_set(True)
    bpy.context.view_layer.objects.active = body

    bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", use_selection=True)


if __name__ == "__main__":
    main()
