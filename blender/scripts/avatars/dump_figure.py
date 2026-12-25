"""Cuts the head off a normalised figure and dumps the mesh for weighting. args: work_dir figures.json id..."""
import bpy, bmesh, sys, json, numpy as np
def save_images(o, stem):
    """Base colour and normal map of the figure's one material, as PNG."""
    for n in o.data.materials[0].node_tree.nodes:
        if n.type != 'TEX_IMAGE' or not n.image: continue
        to = [l.to_socket.name for k in n.outputs for l in k.links]; to += [l.to_node.type for k in n.outputs for l in k.links]
        kind = 'col' if 'Base Color' in to else 'nrm' if 'NORMAL_MAP' in to else None
        if not kind: continue
        im = n.image; im.scale(1024, 1024); im.file_format = 'PNG'; im.filepath_raw = f'{stem}_{kind}.png'; im.save()


a = sys.argv[sys.argv.index('--') + 1:]
W, J = a[0], json.load(open(a[1]))['bodies']
for i in a[2:]:
    c = J[i]
    bpy.ops.wm.open_mainfile(filepath=f"{W}/n/{c['src']}.blend")
    o = bpy.data.objects['Fig']; b = bmesh.new(); b.from_mesh(o.data)
    bmesh.ops.remove_doubles(b, verts=b.verts[:], dist=1e-5)  # the files are split along texture seams
    bmesh.ops.triangulate(b, faces=b.faces[:])
    for z, up in ((c['cut'] / 100, True), (c['floor'] / 100, False)):
        if not z: continue
        bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=(0, 0, z), plane_no=(0, 0, 1), clear_outer=up, clear_inner=not up)
    if c.get('mirror'):  # one arm is fused to the hip in the sculpt: use the clean half twice
        bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=(0, 0, 0), plane_no=(1, 0, 0), clear_inner=True)
        bmesh.ops.triangulate(b, faces=b.faces[:])
        bmesh.ops.mirror(b, geom=b.verts[:] + b.edges[:] + b.faces[:], axis='X', merge_dist=.0004, mirror_u=False)
        bmesh.ops.recalc_face_normals(b, faces=b.faces[:])
    # loose bits left by the cut (hair tips, chin)
    seen, best = set(), []
    for v in b.verts:
        if v in seen: continue
        st, comp = [v], []; seen.add(v)
        while st:
            q = st.pop(); comp.append(q)
            for e in q.link_edges:
                w = e.other_vert(q)
                if w not in seen: seen.add(w); st.append(w)
        best.append(comp)
    drop = [v for k in best for v in k if min(q.co.z for q in k) > c['cut'] / 100 - .035 or len(k) < 12]
    bmesh.ops.delete(b, geom=drop, context='VERTS')
    bmesh.ops.triangulate(b, faces=b.faces[:])
    b.to_mesh(o.data); b.free()
    m = o.data
    P = np.array([v.co for v in m.vertices]); F = np.array([p.vertices[:] for p in m.polygons])
    m.calc_loop_triangles()
    uv = m.uv_layers.active.data; UV = np.array([[uv[k].uv[:] for k in p.loop_indices] for p in m.polygons])
    N = np.array([[m.corner_normals[k].vector[:] for k in p.loop_indices] for p in m.polygons])
    np.savez(f'{W}/r/{i}.npz', P=P, F=F, UV=UV, N=N)
    save_images(o, f'{W}/r/{i}')
    bpy.ops.wm.save_as_mainfile(filepath=f'{W}/r/{i}_cut.blend')
    print('DUMP', i, len(P), len(F))
