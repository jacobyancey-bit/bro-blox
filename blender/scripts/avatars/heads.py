"""Real sculpted heads with their own necks, and hair as separate closed 3D pieces. System Python.
args: work_dir figures.json. Reads r/raw_*.npz, writes r/head_*.npz and r/hair_*.npz.
Head space = % of figure height / 100, same as the tee body, so the neck runs on from the shoulders unbroken."""
import sys, os, json, numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from scipy import ndimage as nd
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
W, J = sys.argv[1:3]; CFG = json.load(open(J))
def raw(n): d = np.load(f'{W}/r/raw_{n}.npz'); return d['P'], d['F'], d['C'], d['UV'], d['M']
def comps(F, n):
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]]]); return connected_components(coo_matrix((np.ones(len(e)), e.T), shape=(n, n)), directed=False)[1]
def compact(P, F, *per):
    u, i = np.unique(F, return_inverse=True); return (P[u], i.reshape(F.shape), *[x[u] for x in per])
def normals(P, F):
    n = np.zeros_like(P); f = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for k in range(3): np.add.at(n, F[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
def border(F):
    """Directed open edges, a->b in face order."""
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); s = {tuple(x) for x in e.tolist()}; return np.array([x for x in s if (x[1], x[0]) not in s])
def smooth(x, F, n, k):
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); A = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(n, n)).tocsr(); d = np.maximum(np.asarray(A.sum(1)).ravel(), 1)
    for _ in range(k): x = .5 * x + .5 * (A @ x) / (d[:, None] if x.ndim > 1 else d)
    return x
from face import FACE, erase_lips, morphs
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
CEN = np.array([0, .004, .915])  # middle of the skull
SK = {}
from neck import neck_grid, neck_polar, neck_normal, AXY
for ID, c in CFG['heads'].items():
    P, F, C, UV, _ = raw(c['src']); cen = P[F].mean(1); mx, mn = C.max(1), C.min(1)
    skin = (C[:, 0] > .55) & (C[:, 0] > C[:, 2] * 1.1)
    keep = (np.abs(cen[:, 0]) < .1) & ((cen[:, 2] > c['neck_z']) | (skin & (cen[:, 2] > .78)))
    F, UV = F[keep], UV[keep]; lab = comps(F, len(P)); big = np.bincount(lab[F[:, 0]]).argmax(); k = lab[F[:, 0]] == big; F, UV = F[k], UV[k]
    # the neck carries on down inside the clothes
    E = border(F); mid = P[E].mean(1); E = E[mid[:, 2] < c['neck_z'] + .02]; ring = np.unique(E); base = P[ring]; ax = np.array([0, np.median(base[:, 1]), 0]); pt = UV.reshape(-1, 2)[np.argmin(np.linalg.norm(P[F.ravel()] - [0, base[:, 1].max(), c['neck_z'] + .015], axis=1))]
    P = P - normals(P, F) * (.0045 * (1 - step(.002, .012, cKDTree(base).query(P)[0])))[:, None]; base = P[ring]  # its lower edge dives under the collar
    prev = {v: v for v in ring}
    for dz, sc in ((.006, .9), (.02, .84), (.045, .84)):
        new = base.copy(); new[:, :2] = ax[:2] + (base[:, :2] - ax[:2]) * sc; new[:, 2] -= dz; ids = len(P) + np.arange(len(ring)); P = np.concatenate([P, new]); nx = dict(zip(ring, ids))
        q = np.array([[prev[b], prev[a], nx[a]] for a, b in E] + [[prev[b], nx[a], nx[b]] for a, b in E]); F = np.concatenate([F, q]); UV = np.concatenate([UV, np.broadcast_to(pt, (len(q), 3, 2))]); prev = nx
    u, i = np.unique(F, return_inverse=True); P, F = P[u], i.reshape(F.shape)
    if 'shift' in c: P = P + np.array(c['shift'])
    if ID == 'boy': NECK = neck_grid(P); np.save(f'{W}/r/neck.npy', NECK)
    else:  # the base of every neck is the same, so every collar fits every head
        r, tgt, _ = neck_polar(P, NECK); m = (1 - step(.806, .842, P[:, 2] - .3 * np.minimum(0, P[:, 1]))) * (r < .06); f = 1 + m * (tgt / np.maximum(r, 1e-6) - 1); P[:, 0] *= f; P[:, 1] = AXY + (P[:, 1] - AXY) * f
    P = erase_lips(P, F, ID, smooth)
    N = normals(P, F); full = P.copy()
    # the scalp sits a little lower than the sculpt's bald skull, because everyone wears hair
    t = P[:, 2] - .62 * P[:, 1]
    scalp = step(.945, .965, P[:, 2] + .25 * P[:, 1]) ; scalp = np.maximum(scalp, step(.022, .034, P[:, 1]) * step(.868, .885, P[:, 2]))
    P = P - (P - CEN) * (scalp * .07)[:, None]; N = normals(P, F); m = (1 - step(.822, .848, P[:, 2] - .45 * np.minimum(0, P[:, 1])))[:, None]; N = N * (1 - m) + neck_normal(P) * m
    w_head = step(.828, .868, t); w_sp = 1 - step(.79, .822, t); WT = np.stack([w_sp, np.clip(1 - w_head - w_sp, 0, 1), w_head], 1); WT /= WT.sum(1, keepdims=True)
    np.savez(f'{W}/r/head_{ID}.npz', P=P, F=F, UV=UV, N=N[F], W=WT, D=morphs(P, ID)); SK[ID] = (full, F, normals(full, F)); print('HEAD', ID, len(F), P.min(0).round(3), P.max(0).round(3))

# ---- hair
def cyl_grid(P):
    """Outer surface below the head, by turn and height, for hair that hangs."""
    d = P - CEN; a = np.round((np.arctan2(d[:, 0], d[:, 1]) + np.pi) / (2 * np.pi) * 72).astype(int) % 72; b = np.round((P[:, 2] - .5) / .012).astype(int); ok = (b >= 0) & (b < 40)
    g = np.zeros((72, 40)); np.maximum.at(g, (a[ok], b[ok]), np.hypot(d[ok, 0], d[ok, 1])); m = np.tile(g > 0, (3, 1)); i = nd.distance_transform_edt(~m, sampling=(1, 2), return_indices=True)[1]
    return nd.gaussian_filter(np.tile(g, (3, 1))[tuple(i)], (1.2, 1.2))[72:144]
def hang(g, cy, th, z1, wid, h, lift, R, ph0, nseg=15):
    """A long lock: over the skull from tilt ph0, then down the hanging hair to height z1."""
    A = at(g, np.full(8, th), np.radians(np.linspace(ph0, 0, 8))); z = np.linspace(CEN[2] - .012, z1, 16); wa = R.uniform(-.07, .07) + .03 * np.sin(z * 34 + th * 7); t2 = th + wa * np.linspace(0, 1, 16)
    r = nd.map_coordinates(cy, [((t2 + np.pi) / (2 * np.pi) * 72) % 72, (z - .5) / .012], order=1, mode='grid-wrap'); B = np.stack([np.sin(t2) * r, CEN[1] + np.cos(t2) * r, z], 1); C_ = np.concatenate([A, B]); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C_, axis=0), axis=1))]
    u_ = np.linspace(0, L[-1], nseg); c = np.stack([np.interp(u_, L, C_[:, k]) for k in range(3)], 1); out = c - CEN; low = c[:, 2] < CEN[2]; out[low, 2] = 0; return ribbon(c, out, wid, h, lift, .003, (.5, .85, 1, .95, .6, 0))
NT, NP = 180, 120
def shell(P):
    """Outer surface of a hair piece seen from the middle of the skull: radius by turn and tilt."""
    d = P - CEN; r = np.linalg.norm(d, axis=1); th = np.arctan2(d[:, 0], d[:, 1]); ph = np.arcsin(d[:, 2] / np.maximum(r, 1e-9))  # th 0 = back
    a = np.round((th + np.pi) / (2 * np.pi) * NT).astype(int) % NT; b = np.clip(np.round((ph + np.pi / 2) / np.pi * (NP - 1)).astype(int), 0, NP - 1)
    g = np.zeros((NT, NP)); np.maximum.at(g, (a, b), r); m = g > 0
    i = nd.distance_transform_edt(np.tile(~m, (3, 1)), return_indices=True)[1]; g3 = np.tile(g, (3, 1))[tuple(i)]
    return nd.gaussian_filter(g3, (3, 2.5))[NT:2 * NT]
def at(g, th, ph):
    a = ((th + np.pi) / (2 * np.pi) * NT) % NT; b = np.clip((ph + np.pi / 2) / np.pi * (NP - 1), 0, NP - 1); r = nd.map_coordinates(g, [a, b], order=1, mode='grid-wrap')
    return CEN + np.stack([np.cos(ph) * np.sin(th), np.cos(ph) * np.cos(th), np.sin(ph)], -1) * r[..., None]
def lock(g, th0, ph0, ph1, wid, h, lift, sway, flick, nseg=9):
    """One lock: rooted at (th0, ph0), falls to ph1, ridged down the middle, pointed at the tip."""
    s = np.linspace(0, 1, nseg); ph = ph0 + (ph1 - ph0) * s; th = th0 + sway * s ** 1.6 + .035 * np.sin(s * 5 + th0 * 9) * s
    c = at(g, th, ph); out = c - CEN; return ribbon(c, out, wid, h, lift, flick)
def ribbon(c, out, wid, h, lift, flick, taper=(.55, .9, 1, .72, .3, 0)):
    """Solid lock along the points c, bulging along out."""
    nseg = len(c); s = np.linspace(0, 1, nseg); out = out / np.linalg.norm(out, axis=1, keepdims=True); tan = np.gradient(c, axis=0); tan /= np.linalg.norm(tan, axis=1, keepdims=True); side = np.cross(tan, out); side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9)
    shape = np.interp(s, [0, .18, .4, .7, .9, 1], taper)
    off = -h * .5 + (h * .5 + lift) * step(0, .35, s) + flick * step(.55, 1, s)
    rows = []
    for u, v in ((-1, -.9), (-.45, .4), (.1, 1), (1, -.9), (0, -1.2)): rows.append(c + side * (u * wid * shape)[:, None] + out * (off + v * h * np.maximum(shape, .02))[:, None])
    P = np.stack(rows, 1).reshape(-1, 3); m = 5; F = []
    for i in range(nseg - 1):
        for k in range(m):
            a, b = i * m + k, i * m + (k + 1) % m; F += [[a, b, a + m], [b, b + m, a + m]]
    F = np.array(F); fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); cc = c.repeat(m, 0)[F[:, 0]]
    if ((P[F].mean(1) - cc) * fn).sum() < 0: F = F[:, ::-1]
    return P, F, np.clip(.72 + .38 * s, 0, 1.1).repeat(m) * np.tile([.6, .92, 1.12, .6, .5], nseg), np.stack([np.tile([0, .55, 1.1, 2, 2.6], nseg) * wid * 60, np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]).repeat(m) * 9], 1)
def locks(g, c, seed=5):
    R = np.random.default_rng(seed); out = []; D = np.radians
    for ph0, ph1, n, wid, h, lift, flick in c['rows']:
        lim = D(c['span']); st = 2 * lim / n; o = R.uniform(-.2, .2)
        for i in range(n):
            th = -lim + st * (i + .5) + R.uniform(-.18, .18) * st
            sw = R.uniform(-.16, .16) + .1 * np.sign(R.uniform(-1, 1)); q = R.uniform(.82, 1.2)
            out.append(lock(g, th, D(ph0 + R.uniform(-6, 6)), D(ph1 + R.uniform(-6, 5)), wid * q, h * R.uniform(.85, 1.2), lift + R.uniform(0, .0015), sw, flick * R.uniform(.6, 1.4)))
    return out
_f = SK['boy'][0]; _f = _f[(_f[:, 2] > .85) & ((np.abs(_f[:, 0]) < .0585) | (_f[:, 2] > .925))]; SKULL = np.maximum(shell(_f), .055); np.save(f'{W}/r/skull.npy', SKULL)
for ID, c in CFG['hair'].items():
    P, F, C, UV, M = raw(c['src']); cen = P[F].mean(1); mx, mn = C.max(1), C.min(1); sat = (mx - mn) / np.maximum(mx, 1e-6)
    pick = c['pick']
    keep = {'all': np.ones(len(F), bool), 'dark': mx < .42, 'colour': (sat > .22) | (mx < .5), 'red': (C[:, 0] > .15) & (C[:, 1] < C[:, 0] * .62) & (C[:, 2] < C[:, 0] * .62), 'part': M == 'Hair'}[pick]
    if 'min_z' in c: keep &= cen[:, 2] > c['min_z']
    if 'face' in c: x, z0, z1, y = c['face']; keep &= ~((np.abs(cen[:, 0]) < x) & (cen[:, 2] > z0) & (cen[:, 2] < z1) & (cen[:, 1] < y))
    F, C = F[keep], C[keep]; lab = comps(F, len(P))[F[:, 0]]; n = np.bincount(lab); k = n[lab] > c.get('scrap', 60); F, C = F[k], C[k]
    P, F = compact(P, F)
    s = np.array(c['scale']) * np.ones(3); P = (P - np.array(c['from'])) * s + np.array(c['to']); R = np.random.default_rng(11)
    tails = np.abs(P[:, 0]) > c['tails'] if 'tails' in c else np.zeros(len(P), bool); cap = P[~tails]
    skull = SK['boy'][0]; g = np.maximum(shell(cap), shell(skull[skull[:, 2] > .86]) * (np.linspace(-90, 90, NP) > -35) + .003); th = np.arctan2(P[:, 0] - CEN[0], P[:, 1] - CEN[1])
    ao = np.linalg.norm(P - CEN, axis=1) / np.maximum(np.linalg.norm(at(g, th, np.arcsin(np.clip((P[:, 2] - CEN[2]) / np.linalg.norm(P - CEN, axis=1), -1, 1))) - CEN, axis=1), 1e-6)
    col = np.where(tails, .85, np.clip(.3 + .65 * ao, .4, .95)); parts = [(P, F, col, np.stack([np.abs(th) * 5, P[:, 2] * 9], 1))]; on = [-1]
    if 'rows' in c: k_ = locks(g, c); parts += k_; on += [-1] * len(k_)
    if 'hang' in c:  # hanging hair is built from long overlapping locks, all round the back and sides
        cy = cyl_grid(P); z1 = P[:, 2].min()
        for ph0, frac, n, wid, h, lift in c['hang']:
            lim = np.radians(c['span'])
            for i in range(n): t0 = -lim + 2 * lim * (i + .5 + R.uniform(-.25, .25)) / n; parts.append(hang(g, cy, t0, CEN[2] - (CEN[2] - z1) * frac * R.uniform(.88, 1.03), wid * R.uniform(.8, 1.2), h, lift + R.uniform(0, .0015), R, ph0 + R.uniform(-5, 5))); on.append(-1)
    chains = []
    if 'tails' in c:
        for sd in (1, -1):
            T = P[tails & (P[:, 0] * sd > 0)]; zt, zb = np.percentile(T[:, 2], 97), T[:, 2].min(); zz = np.linspace(zt, zb + .004, 9); ctr = np.array([T[np.abs(T[:, 2] - z) < .02].mean(0) * [1, 1, 0] + [0, 0, z] for z in zz]); for_ = np.stack([np.interp(-T[:, 2], -zz, ctr[:, k]) for k in range(3)], 1); v0_ = ctr[0] - CEN; l0 = np.linalg.norm(v0_); hd_ = at(SKULL, np.arctan2(v0_[:1], v0_[1:2]), np.arcsin(v0_[2:] / l0))[0] - CEN; sh_ = v0_ / l0 * min(0, np.linalg.norm(hd_) + .017 - l0); knot = .30 + .70 * step(zt - .004, zt - .040, T[:, 2]); T = for_ + (T - for_) * np.stack([.7 * knot, .7 * knot, 0 * knot + 1], 1) + sh_; ctr = ctr + sh_; zz = zz + sh_[2]; zt += sh_[2]; P[tails & (P[:, 0] * sd > 0)] = T; rr = np.array([np.percentile(np.linalg.norm((T - q)[np.abs(T[:, 2] - q[2]) < .015][:, :2], axis=1), 75) for q in ctr]); ci = len(chains); chains.append((ctr, np.clip(rr * .6, .004, .014)))
            tie = ctr[0] * .55 + ctr[1] * .45; ta, tb = np.meshgrid(np.arange(20) * np.pi / 10, np.arange(7) * np.pi * 2 / 7, indexing='ij'); rt_ = rr[1] * .42 + .0035 * np.cos(tb); tp = np.stack([tie[0] + rt_ * np.cos(ta), tie[1] + rt_ * np.sin(ta), tie[2] + .0045 * np.sin(tb)], -1).reshape(-1, 3); ia, ib = np.meshgrid(np.arange(20), np.arange(7), indexing='ij'); e0, e1, e2, e3 = ia * 7 + ib, (ia + 1) % 20 * 7 + ib, (ia + 1) % 20 * 7 + (ib + 1) % 7, ia * 7 + (ib + 1) % 7; parts.append((tp, np.stack([e0, e1, e2, e0, e2, e3], -1).reshape(-1, 3), np.full(140, .30), np.zeros((140, 2)))); on.append(ci)  # hair tie
            for i in range(72):  # locks wound round the tail
                al = i * 2.39996; s_ = np.linspace(R.uniform(.0, .3), R.uniform(.75, 1), 13); q = np.stack([np.interp(s_ * 8, range(9), ctr[:, k]) for k in range(3)], 1); an = al + 1.1 * s_; r_ = np.interp(s_ * 8, range(9), rr) * step(-.09, .14, s_); o_ = np.stack([np.cos(an), np.sin(an), 0 * an], 1); parts.append(ribbon(q + o_ * r_[:, None] * .86 * (1 - .45 * s_[:, None] ** 3), o_, .0036, .0027, .0004 + .0016 * (i % 3), -.002)); on.append(ci)
            rt = ctr[0] - CEN; rt /= np.linalg.norm(rt)
            for i, e in enumerate(np.linspace(-62, 100, 58)):  # hair combed from the parting to the tail
                e = np.radians(e + R.uniform(-2, 2)); d0 = np.array([sd * .03, np.cos(e), np.sin(e)]); s_ = np.linspace(0, 1, 10)[:, None]; d_ = d0 * (1 - s_) + rt * s_ + np.array([0, .25, 0]) * s_ * (1 - s_) * np.cos(e); d_ /= np.linalg.norm(d_, axis=1, keepdims=True)
                q = at(g, np.arctan2(d_[:, 0], d_[:, 1]), np.arcsin(d_[:, 2])); parts.append(ribbon(q, q - CEN, .0048, .003, .0012, 0, (.7, .95, 1, .85, .6, .35))); on.append(-1)
    if c.get('cap', True):  # an under-layer that follows the scalp, so no bald patch can ever show
        SP, SF, SN = SK['boy']; hl = lambda p: (p[:, 2] + .3 * p[:, 1] > .952) | ((p[:, 1] > .028) & (p[:, 2] > .866))
        cf = SF[hl(SP[SF].mean(1))]; cp, cf, cn = compact(SP, cf, SN); parts.append((cp + cn * .0012, cf, np.full(len(cp), .55), np.stack([np.abs(cp[:, 0]) * 60, cp[:, 2] * 9], 1))); on.append(-1)
    k = 0; PP, FF, CC, NN, UU, OO = [], [], [], [], [], []
    for (p, f, q, uv), o in zip(parts, on): PP.append(p); FF.append(f + k); CC.append(q); NN.append(normals(p, f)); UU.append(uv); OO.append(np.full(len(p), o)); k += len(p)
    P, F, col, N, U, own = map(np.concatenate, (PP, FF, CC, NN, UU, OO))
    if 'tight' in c:  # combed close to the head, so bands and crowns can sit on it
        v_ = P - CEN; r_ = np.linalg.norm(v_, axis=1); ph_ = np.arcsin(np.clip(v_[:, 2] / r_, -1, 1)); rs = np.linalg.norm(at(SKULL, np.arctan2(v_[:, 0], v_[:, 1]), ph_) - CEN, axis=1) + .005; m_ = (own == -1) & (r_ > rs); q = np.where(m_, step(-.5, .1, ph_), 0); P = CEN + v_ * (1 + q * (np.where(m_, (rs + (r_ - rs) * c['tight']) / r_, 1) - 1))[:, None]
    fr = (P[:, 1] < CEN[1] - .02) & (np.abs(P[:, 0]) < .040) & (own == -1); zl = np.percentile(P[fr][:, 2], .5)  # the fringe stops above the eyes, so every feeling can be seen
    if zl < .914: q = (1 - step(.036, .050, np.abs(P[:, 0]))) * step(CEN[1] - .008, CEN[1] - .03, P[:, 1]) * (own == -1); P[:, 2] += np.maximum(0, .952 - P[:, 2]) * (1 - (.952 - .914) / (.952 - zl)) * q
    nt = len(chains); own[(np.abs(P[:, 0]) > c.get('tails', 9)) & (own < 0)] = -2
    tag = np.where((own == 0) if nt else False, 1, np.where((own == 1) if nt else False, 2, 0)); tag = np.where(own == -2, np.where(P[:, 0] > 0, 1, 2), tag); tag[k - len(cp):] = 3  # 1, 2 pigtails, 3 scalp layer: hats treat these their own way
    # joints: chains of points the game lets swing. Everything above them stays with the head.
    nt = len(chains); zt, nk = c['swing']; zb = np.percentile(P[own == -1][:, 2], .3); ang = np.radians(c.get('ring', [-125, -84, -56, -28, 0, 28, 56, 84, 125])); th = np.arctan2(P[:, 0], P[:, 1] - CEN[1]); ring = own == -1
    for a_ in ang:
        pts, rad = [], []
        for z in np.linspace(zt, zb, nk):
            m = ring & (np.abs(P[:, 2] - z) < .012) & (np.abs(np.angle(np.exp(1j * (th - a_)))) < .3)
            if m.sum() > 3: q = P[m]; r_ = np.hypot(q[:, 0], q[:, 1] - CEN[1]); ra, rb = np.percentile(r_, [15, 85]); pts.append([np.sin(a_) * (ra + rb) / 2, CEN[1] + np.cos(a_) * (ra + rb) / 2, z]); rad.append(float(np.clip((rb - ra) / 2, .004, .009)))
            elif pts: pts.append([pts[-1][0], pts[-1][1], z]); rad.append(.004)
            else: pts.append([np.sin(a_) * .06, CEN[1] + np.cos(a_) * .06, z]); rad.append(.004)
        chains.append((np.array(pts), np.array(rad)))
    start = np.r_[0, np.cumsum([len(q[0]) - 1 for q in chains])]; WT = np.zeros((len(P), 1 + start[-1]))
    def along(m, ci, w, u):
        n = len(chains[ci][0]) - 1; u = np.clip(u, 0, n - 1e-4); hd = 1 - step(.15, 1, u); v = np.clip(u - .5, 0, n - 1); i0 = np.floor(v).astype(int); f = v - i0; i1 = np.minimum(i0 + 1, n - 1); np.add.at(WT, (m, 0), w * hd); np.add.at(WT, (m, 1 + start[ci] + i0), w * (1 - hd) * (1 - f)); np.add.at(WT, (m, 1 + start[ci] + i1), w * (1 - hd) * f)
    for sd, ci in ((1, 0), (-1, 1)) if nt else ():
        m = np.where((own == ci) | ((own == -2) & (P[:, 0] * sd > 0)))[0]; ctr = chains[ci][0]; along(m, ci, np.ones(len(m)), np.interp(-P[m, 2], -ctr[:, 2], np.arange(len(ctr))))
    m = np.where(ring)[0]; t_ = th[m]; j1 = np.clip(np.searchsorted(ang, t_), 1, len(ang) - 1); j0 = j1 - 1; f = np.clip((t_ - ang[j0]) / (ang[j1] - ang[j0]), 0, 1); f = np.where(np.abs(ang[j1] - ang[j0]) > .56, np.round(f), f); u_ = (zt - P[m, 2]) / (zt - zb) * (nk - 1)
    along(m, nt + j0, 1 - f, u_) if False else [along(m[j0 == q], nt + q, (1 - f)[j0 == q], u_[j0 == q]) for q in range(len(ang) - 1)]; [along(m[j1 == q], nt + q, f[j1 == q], u_[j1 == q]) for q in range(1, len(ang))]
    o4 = np.argsort(-WT, 1)[:, :4]; w4 = np.take_along_axis(WT, o4, 1); w4 /= w4.sum(1, keepdims=True); o4[w4 == 0] = 0
    np.savez(f'{W}/r/hair_{ID}.npz', P=P, F=F, N=N, C=col, T=tag, U=U, J=o4, W=w4); json.dump({'stiff': c['stiff'], 'chains': [{'p': np.round(p, 5).tolist(), 'r': np.round(r, 5).tolist(), 'lay': lay} for (p, r), lay in zip(chains, [[.12 * (1 if i == 0 else -1), .0, 1.0] for i in range(nt)] + [[float(np.sin(a_)) * .35, 0, 1.0] if abs(a_) > 1.8 else [float(np.sin(a_)) * .3, 0, -1.0] for a_ in ang])]}, open(f'{W}/r/hair_{ID}.json', 'w'))
    print('HAIR', ID, 'tris', len(F), 'joints', WT.shape[1], P.min(0).round(3), P.max(0).round(3))
