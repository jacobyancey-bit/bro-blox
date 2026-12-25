"""Plays every game move on every outfit and measures how deep hands, forearms and hair go into the body.
Usage: python clip_check.py avatars_dir [outfit...]  Prints inches at game height; writes clip_report_<outfit>.json to .work/avatars."""
import sys, json, struct, re, numpy as np
from scipy.spatial import cKDTree
D = sys.argv[1]; FT = 5.25
def glb(p):
    r = open(p, 'rb').read(); n = struct.unpack('<I', r[12:16])[0]; return json.loads(r[20:20 + n]), r[28 + n:]
def acc(j, b, i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = {5126: 'f4', 5121: 'u1', 5123: 'u2', 5125: 'u4'}[a['componentType']]; k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
    o = v.get('byteOffset', 0) + a.get('byteOffset', 0); return np.frombuffer(b, t, a['count'] * k, o).reshape(a['count'], k)
def q2m(q): x, y, z, w = q; return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
rules = open('src/engine/avatarRules.ts').read(); MOVES = dict(re.findall(r"(\w+): '(\w+)'", rules[rules.index('MOVES = {'):rules.index('} as const', rules.index('MOVES = {'))]))
UJ, UB = glb('public/packs/animations/UAL1_Standard.glb'); AN = {a['name']: a for a in UJ['animations']}
def tracks(name):
    a = AN[name]; o = {}
    for c in a['channels']: s = a['samplers'][c['sampler']]; o[(UJ['nodes'][c['target']['node']]['name'], c['target']['path'])] = (acc(UJ, UB, s['input'])[:, 0], acc(UJ, UB, s['output']))
    return o
def norms(P, F):
    n = np.zeros_like(P); f = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for k in range(3): np.add.at(n, F[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
hairs = {}  # hair is moved by the game's physics, so it is measured in the running game
j, b = glb(f'{D}/head_boy.glb'); TOP = acc(j, b, j['meshes'][0]['primitives'][0]['attributes']['POSITION'])[:, 1].max()
for o in sys.argv[2:]:
    j, b = glb(f'{D}/body_{o}.glb'); pr = j['meshes'][0]['primitives'][0]; A = pr['attributes']; P = acc(j, b, A['POSITION']).astype(float); J = acc(j, b, A['JOINTS_0']); Wt = acc(j, b, A['WEIGHTS_0']).astype(float); F = acc(j, b, pr['indices'])[:, 0].reshape(-1, 3).astype(int)
    _, inv = np.unique(np.round(P, 4), axis=0, return_inverse=True); inv = inv.ravel(); first = np.unique(inv, return_index=True)[1]; P, J, Wt, F = P[first], J[first], Wt[first], inv[F]
    sk = j['skins'][0]; IB = acc(j, b, sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1); N = j['nodes']; names = [N[i]['name'] for i in sk['joints']]; par = {c: i for i, n in enumerate(N) for c in n.get('children', [])}
    def pose(tr, t, room=0):
        W = {}
        def w(i):
            if i in W: return W[i]
            n = N[i]; T = np.array(n.get('translation', [0, 0, 0]), float); q = np.array(n.get('rotation', [0, 0, 0, 1]), float)
            for path in ('rotation', 'translation'):
                if tr and (n.get('name'), path) in tr and (path == 'rotation' or n['name'] == 'pelvis'):
                    ti, v = tr[(n['name'], path)]; k = min(np.searchsorted(ti, t), len(ti) - 1)
                    if path == 'rotation': q = v[k] / np.linalg.norm(v[k])
                    else: T = v[k]
            m = np.eye(4); m[:3, :3] = q2m(q); m[:3, 3] = T; g = (w(par[i]) if i in par else np.eye(4)) @ m
            if room and n.get('name', '').startswith('upperarm'):  # elbow out, about the chest's own forward line
                ax = W[sp][:3, :3] @ SF; a = np.radians(room) * (1 if n['name'].endswith('_l') else -1); K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); g = g.copy(); g[:3, :3] = (np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K) @ g[:3, :3]
            W[i] = g; return g
        G = np.stack([w(i) for i in sk['joints']]); M = G @ IB; H = np.c_[P, np.ones(len(P))]; return np.einsum('vk,vkij,vj->vi', Wt, M[J], H)[:, :3], G
    main = np.array(names)[J[np.arange(len(P)), Wt.argmax(1)]]; trunk = np.isin(main, ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head']); arm = np.array([n.startswith(('hand', 'lowerarm')) for n in main]); leg = np.array([n.startswith(('thigh', 'calf')) for n in main]); sho = trunk | np.array([n.startswith(('clavicle', 'upperarm')) for n in main])
    hi = names.index('Head'); sp = next(i for i in sk['joints'] if N[i]['name'] == 'spine_03'); SF = np.array([0, 0, 1.]); R0, G0 = pose(None, 0); SF = G0[names.index('spine_03')][:3, :3].T @ [0, 0, 1.]; B3 = [names.index(x) for x in ('spine_03', 'neck_01', 'Head')]; inch = FT * 12 / (G0[hi][1, 3] + TOP)
    def depth(q, S, n, reach): d, i = cKDTree(S).query(q, k=4); s = (((q[:, None] - S[i]) * n[i]).sum(2)); near = d[:, 0] < reach; return np.where(near & (s < 0).all(1), np.minimum(-s.max(1), d[:, 0]), 0)
    rep = {}
    def hair_at(h, G):
        hp, hw = hairs[h]; low = hp[:, 1] < .02; q = hp[low] + G0[hi][:3, 3]; M = np.stack([G[k] @ np.linalg.inv(G0[k]) for k in B3]); return np.einsum('vk,kij,vj->vi', hw[low], M, np.c_[q, np.ones(len(q))])[:, :3]
    n0 = norms(R0, F); base = {h: depth(hair_at(h, G0), R0[sho], n0[sho], .1) for h in hairs}
    for mv, cl in MOVES.items():
        tr = tracks(cl); ts = np.linspace(0, max(t[0][-1] for t in tr.values()), 14)
        tried = []
        for room in (0, 4, 8, 12, 16, 20, 25, 30):
            best = {'arm_body': 0, 'arm_leg': 0}
            for t in ts:
                V, G = pose(tr, t, room); n = norms(V, F)
                for k, s in (('arm_body', trunk), ('arm_leg', leg)): best[k] = max(best[k], np.percentile(depth(V[arm], V[s], n[s], .12), 99.5) * inch)
            tried.append((best['arm_body'] + .03 * room, room, best))
            if best['arm_body'] <= .5: break
        else: _, room, best = min(tried, key=lambda x: x[0])  # none is clean: least depth for least spread
        for h in hairs: best[f'hair_{h}'] = 0
        for t in ts:
            V, G = pose(tr, t, room); n = norms(V, F)  # hair: how much deeper than when standing straight, where short hair tucks into the nape
            for h in hairs: best[f'hair_{h}'] = max(best[f'hair_{h}'], np.percentile(np.maximum(0, depth(hair_at(h, G), V[sho], n[sho], .1) - base[h]), 98) * inch)
        rep[mv] = {'room': room, **{k: round(float(v), 2) for k, v in best.items()}}
    ks = ['room'] + list(best)
    json.dump(rep, open(f'.work/avatars/clip_report_{o}.json', 'w')); print('\n' + o.ljust(12) + ' '.join(k.replace('hair_', 'h:')[:8].rjust(8) for k in ks))
    for mv, r in rep.items(): print(mv.ljust(12) + ' '.join(f'{r[k]:8.2f}' for k in ks))
