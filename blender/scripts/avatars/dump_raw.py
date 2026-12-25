"""Dumps welded meshes with one texture colour per triangle, for the head and hair builders.
args: work_dir then name|file (a .blend holds object Fig; .fbx/.glb are imported)"""
import bpy, bmesh, sys, numpy as np
a = sys.argv[sys.argv.index('--') + 1:]
for s in a[1:]:
    n, f = s.split('|')
    if f.endswith('blend'): bpy.ops.wm.open_mainfile(filepath=f)
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True); (bpy.ops.import_scene.fbx if f.endswith('fbx') else bpy.ops.import_scene.gltf)(filepath=f)
    if n in ('tee', 'girl'):  # faces keep their painted eyes
        import os; exec(open(os.path.join(os.path.dirname(__file__), 'dump_figure.py')).read().split('a = sys.argv')[0]); save_images(bpy.data.objects['Fig'], f'{a[0]}/r/{n}')
    Ps, Fs, Cs, Us, Ms, k = [], [], [], [], [], 0
    for o in [o for o in bpy.data.objects if o.type == 'MESH']:
        o.data.transform(o.matrix_world); mats = [m.name for m in o.data.materials]
        b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.triangulate(b, faces=b.faces[:]); bmesh.ops.remove_doubles(b, verts=b.verts[:], dist=1e-5); b.verts.index_update(); uvl = b.loops.layers.uv.active
        P = np.array([v.co for v in b.verts]); F = np.array([[v.index for v in q.verts] for q in b.faces]); UV = np.array([[l[uvl].uv[:] for l in q.loops] for q in b.faces]); mi = np.array([q.material_index for q in b.faces]); C = np.ones((len(F), 3))
        for i, m in enumerate(o.data.materials):
            im = next((l.from_node.image for q in m.node_tree.nodes if q.type == 'BSDF_PRINCIPLED' for l in q.inputs['Base Color'].links if l.from_node.type == 'TEX_IMAGE'), None)
            if not im: continue
            w, h = im.size; px = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(px); px = px.reshape(h, w, 4); u = UV[mi == i].mean(1) % 1
            C[mi == i] = px[(u[:, 1] * (h - 1)).astype(int), (u[:, 0] * (w - 1)).astype(int), :3]
        Ps.append(P); Fs.append(F + k); Cs.append(C); Us.append(UV); Ms += [mats[i] if mats else '' for i in mi]; k += len(P); b.free()
    np.savez(f'{a[0]}/r/raw_{n}.npz', P=np.concatenate(Ps), F=np.concatenate(Fs), C=np.concatenate(Cs), UV=np.concatenate(Us), M=np.array(Ms)); print('RAW', n, sum(map(len, Ps)), sum(map(len, Fs)))
