"""How far each clip puts a body's soles below the floor, so the game can stand it exactly on the ground."""
import numpy as np
CT = {5126: 'f4', 5125: 'u4', 5121: 'u1', 5123: 'u2'}; NC = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}
def q2m(q):
    x, y, z, w = np.asarray(q, float) / np.linalg.norm(q); return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
def lowest(U, raw, nodes, P, jt, ww, ib, steps=12):
    """clip name -> lowest point of the body over the whole clip."""
    def acc(i): a = U['accessors'][i]; v = U['bufferViews'][a['bufferView']]; return np.frombuffer(raw, CT[a['componentType']], a['count'] * NC[a['type']], v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(a['count'], -1)
    H = np.c_[P, np.ones(len(P))]; low = P[:, 1] < np.percentile(P[:, 1], 45); H, J, W = H[low], jt[low], ww[low]; out = {}; ib = ib.reshape(-1, 4, 4).transpose(0, 2, 1)
    for a in U['animations']:
        tr = [(U['nodes'][c['target']['node']]['name'], c['target']['path'], acc(a['samplers'][c['sampler']]['input'])[:, 0], acc(a['samplers'][c['sampler']]['output'])) for c in a['channels']]; end = max(t[2][-1] for t in tr); lo = 9
        for t in np.linspace(0, end, steps):
            o = {(n, p): v[min(np.searchsorted(ti, t), len(ti) - 1)] for n, p, ti, v in tr}; G = {}
            def go(i, M):
                n = nodes[i]; m = np.eye(4); m[:3, :3] = q2m(o.get((n['name'], 'rotation'), n.get('rotation', [0, 0, 0, 1]))); m[:3, 3] = o[('pelvis', 'translation')] if n['name'] == 'pelvis' and ('pelvis', 'translation') in o else n.get('translation', [0, 0, 0]); G[i] = M @ m; [go(c, G[i]) for c in n.get('children', [])]
            go(0, np.eye(4)); M = np.stack([G[1 + k] @ ib[k] for k in range(len(ib))]); lo = min(lo, np.einsum('nk,nkij,nj->ni', W, M[J], H)[:, 1].min())
        out[a['name']] = round(float(lo), 4)
    return out
