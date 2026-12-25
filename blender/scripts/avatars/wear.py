"""Glasses, earrings and face jewelry, shaped on each face by measuring its surface. System Python.
args: work_dir figures.json out_dir. Part one is frame or metal, part two is lens or gem."""
import sys, os
_src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hats.py')).read(); exec(_src[:_src.index("def rim(front")] + _src[_src.index("class M:"):_src.index("TH = np.linspace")] + _src[_src.index("def smooth_normals"):_src.index("def orient")])
EYE = {'boy': (.0272, .899), 'girl': (.0262, .900)}
for H in ('boy', 'girl'):
    d = np.load(f'{W}/r/head_{H}.npz'); P, F = d['P'], d['F']; T3 = P[F]
    def cast(o, v):
        """First surface point from o along v."""
        e1, e2 = T3[:, 1] - T3[:, 0], T3[:, 2] - T3[:, 0]; h = np.cross(np.broadcast_to(v, e2.shape), e2); a = (e1 * h).sum(1); ok = np.abs(a) > 1e-12; f = np.where(ok, 1 / np.where(ok, a, 1), 0); s = o - T3[:, 0]; u = f * (s * h).sum(1); q = np.cross(s, e1); w_ = f * (q @ v); t = f * (e2 * q).sum(1); hit = ok & (u >= -1e-6) & (w_ >= -1e-6) & (u + w_ <= 1 + 1e-6) & (t > 0); return o + v * t[hit].min() if hit.any() else None
    face = lambda x, z: cast(np.array([x, -.3, z]), np.array([0, 1., 0])); side = lambda y, z, s=1: cast(np.array([.3 * s, y, z]), np.array([-1. * s, 0, 0]))
    ex, ez = EYE[H]; ear = P[(np.abs(P[:, 0]) > .0555) & (P[:, 2] > .86) & (P[:, 2] < .93)]; lobe = ear[ear[:, 2] < np.percentile(ear[:, 2], 6)].copy(); lobe[:, 0] = np.abs(lobe[:, 0]); lobe = lobe.mean(0); eary, earz = ear[:, 1].mean(), np.percentile(ear[:, 2], 92)
    A = np.linspace(0, 2 * PI, 48, endpoint=False); front = min(face(x, z)[1] for x in np.linspace(-.045, .045, 13) for z in np.linspace(ez - .012, ez + .014, 7)) - .0035; print(H, 'eye', ex, ez, 'front', round(front, 4), 'lobe', lobe.round(4), 'ear', round(eary, 3), round(earz, 3))
    se = lambda a, n: (np.sign(np.cos(a)) * np.abs(np.cos(a)) ** (2 / n), np.sign(np.sin(a)) * np.abs(np.sin(a)) ** (2 / n))
    def outline(kind):
        if kind == 'round': c, s = np.cos(A), np.sin(A); return .0185 * c, .0185 * s
        if kind == 'square': c, s = se(A, 5); return .0195 * c, .0145 * s
        if kind == 'teardrop': c, s = se(A, 2.6); k = 1 - .16 * s; return .0205 * c * k * .98 + .0018 * (s < 0) * -s, .0175 * s - .002
        if kind == 'cateye': c, s = se(A, 2.5); return .0200 * c + .0025 * np.clip(s, 0, 1) * np.clip(c, 0, 1), .0138 * s + .0085 * np.clip(c, 0, 1) ** 2 * np.clip(s, -.2, 1)
        c, s = se(A, 3.2); return .0245 * c, .0150 * s - .001 + .002 * c
    wrapy = lambda x: front + .20 * np.clip(np.abs(x) - .018, 0, 1) ** 1.4 * 3.2
    items = {}
    for kind, tr in (('round', .0013), ('square', .0021), ('teardrop', .0012), ('cateye', .0023), ('sport', .0015)):
        m, t = M(), M(); ox, oz = outline(kind); cx = max(ex, .0285) if kind != 'sport' else .0262
        for sd in (1, -1):
            x = sd * (cx + ox); z = ez + oz - .0005; C = np.stack([x, wrapy(x), z], 1); m.tube(C, np.stack([np.full(48, tr), np.full(48, tr * 1.1)], 1), 1.0, 8, True)
            r_ = np.linspace(0, 1, 6)[None]; X = sd * (cx + ox[:, None] * r_); L = np.stack([X, wrapy(X) - .0012 * (1 - r_ ** 2) * np.ones_like(X), ez + oz[:, None] * r_ - .0005], -1); t.grid(L)
            xo = sd * (cx + ox.max()); zo = ez + .006; ys = np.linspace(wrapy(xo), eary + .004, 14); hx = []
            for y in ys[1:]: p = side(y, min(zo + .002, earz), sd); hx.append(abs(p[0]) + .0022 if p is not None else abs(xo))
            hx = np.maximum.accumulate(np.r_[abs(xo) + .001, hx]); hx = np.minimum(np.maximum(hx, abs(xo)), .0635); hook = [[sd * (hx[-1] + .0005), eary + .010, zo - .004], [sd * (hx[-1] - .0005), eary + .0145, zo - .014]]; m.tube(np.r_[[[xo, wrapy(xo), zo - .001]], np.stack([sd * hx, ys, np.full(14, zo)], 1), hook], np.stack([np.full(17, .0010), np.full(17, .0019 if kind in ('square', 'cateye', 'sport') else .0011)], 1), 1.0, 8)
        gx = cx - np.abs(ox.min()); bz = ez + (.0065 if kind != 'round' else .004); xs = np.linspace(-gx - .001, gx + .001, 9); m.tube(np.stack([xs, front - .0012 * (1 - (xs / gx) ** 2), bz + .0022 * (1 - (xs / gx) ** 2)], 1), tr * 1.05, 1.0, 8)
        if kind == 'teardrop': xs = np.linspace(-gx - .004, gx + .004, 9); m.tube(np.stack([xs, front + 0 * xs, np.full(9, ez + .0145)], 1), tr, 1.0, 8)
        items['glasses_' + kind] = (m, t)
    star = lambda c, r, sd: None
    for kind in ('stud', 'hoop', 'drop', 'star'):
        m, t = M(), M()
        for sd in (1, -1):
            q = lobe * [sd, 1, 1] + [sd * .0012, 0, .001]
            if kind == 'stud': m.ball(q, .0026, 1, 8, (.6, 1, 1)); t.ball(q + [sd * .0012, 0, 0], .0021, 1, 8)
            if kind == 'hoop': a = np.linspace(0, 2 * PI, 36, endpoint=False); m.tube(q + [sd * .001, 0, -.0095] + np.stack([.0015 * sd * np.sin(a), .0095 * np.sin(a), .0095 * np.cos(a)], 1), .0011, 1, 8, True); t.ball(q + [sd * .001, 0, -.019], .0018, 1, 7)
            if kind == 'drop': m.ball(q, .0017, 1, 7); m.tube([q, q - [0, 0, .004], q - [0, 0, .009]], .0006, 1, 6); t.ball(q - [0, 0, .0125], .0033, 1, 10, (.75, .75, 1.35))
            if kind == 'star':
                a = np.arange(10) * PI / 5; r = np.where(np.arange(10) % 2 == 0, .0055, .0024); ring = np.stack([0 * a, r * np.sin(a), r * np.cos(a)], 1) + q - [0, 0, .003]; V = np.r_[ring, [q - [0, 0, .003] + [sd * .0018, 0, 0], q - [0, 0, .003] - [sd * .0010, 0, 0]]]; m.add(V, [[i, (i + 1) % 10, c] for i in range(10) for c in (10, 11)]); t.ball(q + [sd * .001, 0, .0035], .0012, 1, 6)
        items['earrings_' + kind] = (m, t)
    nose = P[P[:, 1].argmin()]; nz = nose[2] - .0015; wing = face(.0062, nz)
    m, t = M(), M(); m.ball(wing, .0014, 1, 7); t.ball(wing + [.0002, -.0008, 0], .0012, 1, 7); items['jewelry_nosestud'] = (m, t)
    m, t = M(), M(); a = np.linspace(0, 2 * PI, 28, endpoint=False); m.tube(wing + [.0004, -.0002, -.0026] + np.stack([.0022 * np.cos(a) * .5, -.0022 * np.cos(a), .0030 * np.sin(a)], 1), .00055, 1, 6, True); t.ball(wing + [0, -.0012, -.0052], .0009, 1, 6); items['jewelry_nosering'] = (m, t)
    m, t = M(), M(); b1, b2 = face(.040, ez + .0225), face(.0415, ez + .0165); m.tube([b1, (b1 + b2) / 2 - [0, .0012, 0], b2], .0006, 1, 6); t.ball(b1 - [0, .0006, 0], .0014, 1, 7); t.ball(b2 - [0, .0006, 0], .0014, 1, 7); items['jewelry_browbar'] = (m, t)
    m, t = M(), M(); c = face(0, ez + .029); m.ball(c, .0040, 1, 10, (1, .4, 1.25)); t.ball(c - [0, .0008, 0], .0031, 1, 10, (1, .6, 1.3)); [t.ball(face(x, ez + .0285 - abs(x) * .25), .0013, 1, 7) for x in (-.012, -.0075, .0075, .012)]; items['jewelry_forehead'] = (m, t)
    m, t = M(), M()
    for sd in (1, -1):
        for k, (x, z, r) in enumerate(((.034, -.0165, .0017), (.039, -.0145, .0013), (.0435, -.011, .0010))): q = face(sd * x, ez + z); m.ball(q, r * .9, 1, 6); t.ball(q - [0, .0004, 0], r, 1, 7)
    items['jewelry_cheeks'] = (m, t)
    for n, (m, t) in items.items():
        g = G(); prims = []
        for q in (m, t): P_, F_, C_ = q.out(); prims.append({'attributes': {'POSITION': g.acc(toh(P_), 5126, 'VEC3', 34962, True), 'NORMAL': g.acc(unit(smooth_normals(P_, F_)), 5126, 'VEC3', 34962)}, 'indices': g.acc(F_.astype(np.uint32).ravel(), 5125, 'SCALAR', 34963), 'material': 0})
        write(f'{OUT}/{n}_{H}.glb', g, [{'name': n, 'mesh': 0}], {'name': 'Wear', 'primitives': prims}, None, None, None, None, {})
