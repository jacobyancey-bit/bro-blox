"""Skin weights from walking distance inside the body (voxels), so an arm hanging beside the jacket never grabs it.
Run with system Python (scipy). args: work_dir figures.json id"""
import sys, json, numpy as np
from scipy import ndimage as nd
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
W, J, ID = sys.argv[1:4]
c = json.load(open(J))['bodies'][ID]; d = np.load(f'{W}/r/{ID}.npz'); P, F = d['P'], d['F']
h = .0036; lo = P.min(0) - 3 * h; n = np.ceil((P.max(0) - lo) / h).astype(int) + 4
# solid voxels: surface samples, then fill
T = P[F]; S = []
for a in range(0, 13):
    for b in range(0, 13 - a): u, v = a / 12, b / 12; S.append(T[:, 0] * (1 - u - v) + T[:, 1] * u + T[:, 2] * v)
I = ((np.concatenate(S) - lo) / h).astype(int); G = np.zeros(n, bool); G[tuple(I.T)] = True
# strictly inside: dropping the surface voxels keeps a sleeve apart from the ribs it rests on
fz, fy, fx = np.zeros(n, bool), np.zeros(n, bool), np.zeros(n, bool)
for z in range(n[2]): fz[:, :, z] = nd.binary_fill_holes(G[:, :, z])
for y in range(n[1]): fy[:, y, :] = nd.binary_fill_holes(G[:, y, :])
for x in range(n[0]): fx[x] = nd.binary_fill_holes(G[x])
V = (fz.astype(int) + fy + fx >= 2) & ~G
lab, _ = nd.label(V, np.ones((3, 3, 3))); big = np.bincount(lab.ravel()); big[0] = 0; V = lab == big.argmax()
FULL = V | G
idx = -np.ones(n, int); vox = np.argwhere(V); idx[tuple(vox.T)] = np.arange(len(vox)); ctr = lo + (vox + .5) * h
# joints: y = middle of the solid at that (x, z)
def yat(x, z):
    k = ((np.array([x, 0, z]) - lo) / h).astype(int); w = np.argwhere(FULL[k[0] - 1:k[0] + 2, :, k[2] - 1:k[2] + 2])
    if not len(w): raise SystemExit(f'{ID}: joint {x:.3f},{z:.3f} is outside the body')
    return lo[1] + (np.median(w[:, 1]) + .5) * h
def j(k, s):
    x, z = c.get(k + ('_r' if s < 0 else ''), c[k]); x, z = s * x / 100, z / 100
    return np.array([x, yat(x, z), z])
Q = {}
for s, t in ((1, 'l'), (-1, 'r')):
    for k, b in dict(hip='thigh', knee='calf', ankle='foot', sho='upperarm', elb='lowerarm', wri='hand', tip='tip').items(): Q[f'{b}_{t}'] = j(k, s)
    a = Q[f'foot_{t}']; m = (np.abs(P[:, 0] - a[0]) < .06) & (P[:, 2] < a[2]); toe = P[m][:, 1].min()
    Q[f'ball_{t}'] = np.array([a[0] + s * .008, a[1] + (toe - a[1]) * .62, c['floor'] / 100 + .018]); Q[f'toe_{t}'] = np.array([a[0] + s * .01, toe, c['floor'] / 100 + .018])
    Q[f'clavicle_{t}'] = np.array([s * .02, 0, 0])
pz, nz = c['pelvis'] / 100, c['neck'] / 100
hy = (Q['thigh_l'][1] + Q['thigh_r'][1]) / 2; ny = c['neck_y'] / 100
for k, f in (('pelvis', 0), ('spine_01', .18), ('spine_02', .42), ('spine_03', .68), ('neck_01', 1)): Q[k] = np.array([0, hy + (ny - hy) * f, pz + (nz - pz) * f])
Q['Head'] = np.array([0, ny - .004, nz + .035]); Q['headtop'] = Q['Head'] + [0, 0, .1]
for t in 'lr': Q[f'clavicle_{t}'][1:] = (Q['spine_03'] * .35 + Q['neck_01'] * .65)[1:]
SEG = {'pelvis': [('pelvis', 'spine_01'), ('thigh_l', 'thigh_r')], 'spine_01': [('spine_01', 'spine_02')], 'spine_02': [('spine_02', 'spine_03')], 'spine_03': [('spine_03', 'neck_01'), ('clavicle_l', 'clavicle_r')], 'neck_01': [('neck_01', 'Head')]}
for t in 'lr':
    for a, b in (('clavicle', 'upperarm'), ('upperarm', 'lowerarm'), ('lowerarm', 'hand'), ('hand', 'tip'), ('thigh', 'calf'), ('calf', 'foot'), ('foot', 'ball'), ('ball', 'toe')): SEG[f'{a}_{t}'] = [(f'{a}_{t}', f'{b}_{t}')]
core = c.get('core', .55) * c['sho'][0] / 100
B = [Q[k][2] for k in ('pelvis', 'spine_01', 'spine_02', 'spine_03')] + [Q['upperarm_l'][2] + .005]
BAND = {'pelvis': (B[0] - .03, B[1]), 'spine_01': (B[1], B[2]), 'spine_02': (B[2], B[3]), 'spine_03': (B[3], B[4])}
# neighbour graph
E = []
for o in [(1, 0, 0), (0, 1, 0), (0, 0, 1), (1, 1, 0), (1, -1, 0), (1, 0, 1), (1, 0, -1), (0, 1, 1), (0, 1, -1)]:
    q = vox + o; ok = ((q >= 0) & (q < n)).all(1); k = np.where(ok)[0]; r = idx[tuple(q[k].T)]; g = r >= 0
    E.append((k[g], r[g], np.full(g.sum(), h * np.linalg.norm(o))))
a, b, w = (np.concatenate(x) for x in zip(*E)); GR = coo_matrix((w, (a, b)), shape=(len(vox),) * 2).tocsr()
from scipy.spatial import cKDTree
kd = cKDTree(ctr); VN = np.zeros_like(P); fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
for q in range(3): np.add.at(VN, F[:, q], fn)
VN /= np.maximum(np.linalg.norm(VN, axis=1, keepdims=True), 1e-12)
vn = kd.query(P - VN * h * 1.8)[1]; names = list(SEG); D = np.zeros((len(P), len(names)))
for i, nme in enumerate(names):
    pts = np.concatenate([Q[a] + (Q[b] - Q[a]) * np.linspace(0, 1, 40)[:, None] for a, b in SEG[nme]])
    src = np.unique(kd.query(pts)[1])
    if nme in BAND:  # the trunk is thick: its bones pull from the whole core, so cloth on the ribs never follows an arm
        z0, z1 = BAND[nme]; src = np.union1d(src, np.where((np.abs(ctr[:, 0]) < core) & (ctr[:, 2] >= z0) & (ctr[:, 2] < z1))[0])
    dd = dijkstra(GR, directed=False, indices=src, min_only=True); D[:, i] = np.where(np.isfinite(dd), dd, 9)[vn]
M = 1 / np.maximum(D, .004) ** 5
M /= M.sum(1, keepdims=True)
# smooth over the surface so bends stay soft
ed = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); 
# seams: join vertices at the same place
_, inv = np.unique(np.round(P, 5), axis=0, return_inverse=True); inv = inv.ravel(); k = inv.max() + 1
A = coo_matrix((np.ones(len(ed) * 2), (np.r_[inv[ed[:, 0]], inv[ed[:, 1]]], np.r_[inv[ed[:, 1]], inv[ed[:, 0]]])), shape=(k, k)).tocsr(); A.data[:] = 1; deg = np.maximum(A.sum(1).A1 if hasattr(A.sum(1), 'A1') else np.asarray(A.sum(1)).ravel(), 1)
U = np.zeros((k, len(names))); np.add.at(U, inv, M); U /= np.bincount(inv)[:, None]
for _ in range(7): U = .5 * U + .5 * (A @ U) / deg[:, None]
U /= U.sum(1, keepdims=True); M = U[inv]
o = np.argsort(-M, 1)[:, :4]; R = np.zeros_like(M); np.put_along_axis(R, o, np.take_along_axis(M, o, 1), 1); R[R < .02] = 0; R /= R.sum(1, keepdims=True)
np.savez(f'{W}/r/{ID}_w.npz', W=R, names=np.array(names), joints=np.array(list(Q)), JP=np.array(list(Q.values())))
print('W', ID, 'voxels', len(vox), 'reach', (D.min(1) < 1).mean().round(4), {k: v.round(3).tolist() for k, v in Q.items() if k in ('hand_l', 'foot_l', 'ball_l', 'neck_01')})
