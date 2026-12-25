"""Female cut of an outfit: the same clothes, taken in at the shoulders, waist and sleeves and eased at the hips, so they
sit on the female figure. Uses the outfit's own skin weights, so nothing tears. System Python. args: work_dir id"""
import sys, numpy as np
W, ID = sys.argv[1:3]
d = dict(np.load(f'{W}/r/{ID}.npz')); w = dict(np.load(f'{W}/r/{ID}_w.npz')); P = d['P']; names = list(w['names']); JN = list(w['joints']); J = dict(zip(JN, w['JP'])); WT = w['W']
Z = [0, .10, .45, .50, .55, .60, .645, .70, .76, .79, .815, 1]
RX = lambda z: np.interp(z, Z, [.95, .95, 1, 1.03, 1.03, .95, .87, .87, .86, .88, 1, 1])  # girl figure against boy figure, by height
RY = lambda z: np.interp(z, Z, [.95, .95, 1, 1.0, .98, .92, .88, .93, .95, .95, 1, 1])
yc = J['spine_02'][1]
def trunk(p): q = p.copy(); q[..., 0] *= RX(p[..., 2]); q[..., 1] = yc + (p[..., 1] - yc) * RY(p[..., 2]); return q
J2 = {}
for k, v in J.items():
    if k.startswith(('upperarm', 'clavicle')): J2[k] = trunk(v)
    elif k.startswith(('lowerarm', 'hand', 'tip')): s = k[-1]; J2[k] = v + (trunk(J['upperarm_' + s]) - J['upperarm_' + s]) * 1.15
    else: J2[k] = v.copy()
def limb(p, a, b, r):
    """Moved with its joints and made slimmer about its own line."""
    ax = J[b] - J[a]; L = np.linalg.norm(ax); ax = ax / L; t = (p - J[a]) @ ax; rad = p - J[a] - t[:, None] * ax; a2 = J2[b] - J2[a]; return J2[a] + t[:, None] * (a2 / L) + rad * r
out = np.zeros_like(P); nxt = {'upperarm': 'lowerarm', 'lowerarm': 'hand', 'hand': 'tip', 'thigh': 'calf', 'calf': 'foot'}; thin = {'upperarm': .86, 'lowerarm': .85, 'hand': .88, 'thigh': .98, 'calf': .93}
for i, n in enumerate(names):
    m = WT[:, i] > 0; b, s = (n[:-2], n[-2:]) if n[-2:] in ('_l', '_r') else (n, '')
    if not m.any(): continue
    q = limb(P[m], n, nxt[b] + s, thin[b]) if b in nxt else P[m] if b in ('foot', 'ball') else trunk(P[m]); out[m] += WT[m, i:i + 1] * q
d['P'] = out; F = d['F']; f = np.cross(out[F[:, 1]] - out[F[:, 0]], out[F[:, 2]] - out[F[:, 0]]); f0 = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); _, inv = np.unique(np.round(P, 5), axis=0, return_inverse=True); inv = inv.ravel(); vn, v0 = np.zeros((inv.max() + 1, 3)), np.zeros((inv.max() + 1, 3))
for k in range(3): np.add.at(vn, inv[F[:, k]], f); np.add.at(v0, inv[F[:, k]], f0)
u = lambda x: x / np.maximum(np.linalg.norm(x, axis=-1, keepdims=True), 1e-9); d['N'] = u(d['N'] + (u(vn) - u(v0))[inv][F]); w['JP'] = np.array([J2[k] for k in JN])
np.savez(f'{W}/r/{ID}_f.npz', **d); np.savez(f'{W}/r/{ID}_f_w.npz', **w); print('FEMALE', ID, np.abs(out - P).max().round(4))
