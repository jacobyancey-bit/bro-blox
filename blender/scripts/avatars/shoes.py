"""Real shoes, lofted round each sculpted foot: sole, upper, toe cap, tongue, laces, heel. Used by pack.py.
Foot space: u runs heel 0 to toe 1, v is sideways (+ = outside of the foot), z is up; all in foot lengths."""
import numpy as np
from scipy.interpolate import PchipInterpolator as PCH
PI = np.pi
# How high the sculpt's own shoe or bare foot goes before trouser or skin takes over, and which shoe replaces it.
STYLE = {
    'tee': dict(kind='sneaker', hem=.052, upper=(.20, .32, .50), trim=(.93, .92, .88), panel=(.13, .22, .37), sole=(.95, .94, .90), tread=(.62, .42, .24), lace=(.96, .96, .94), rough=.75),
    'tee_f': dict(kind='sneaker', hem=.052, upper=(.93, .92, .90), trim=(.96, .95, .92), panel=(.80, .42, .40), sole=(.96, .95, .92), tread=(.80, .42, .40), lace=(.80, .42, .40), rough=.75),
    'jacket': dict(kind='sneaker', hem=.050, under=1, upper=(.88, .88, .86), trim=(.94, .94, .92), panel=(.24, .31, .43), sole=(.95, .95, .93), tread=(.45, .47, .50), lace=(.97, .97, .96), rough=.7),
    'leather': dict(kind='boot', hem=.095, tuck=.17, upper=(.47, .29, .16), trim=(.36, .21, .115), panel=(.40, .235, .125), sole=(.80, .70, .54), tread=(.16, .13, .11), lace=(.86, .76, .58), rough=.5),
    'pilot': dict(kind='dress', hem=.036, under=1, upper=(.45, .235, .125), trim=(.37, .185, .10), panel=(.41, .21, .11), sole=(.72, .58, .40), tread=(.15, .11, .09), lace=(.30, .15, .08), rough=.28),
    'police': dict(kind='dress', hem=.036, under=1, upper=(.50, .52, .55), trim=(.38, .40, .43), panel=(.43, .45, .48), sole=(.86, .86, .84), tread=(.16, .17, .19), lace=(.90, .90, .88), rough=.42),
}
# side view of the upper: (top u, top z, bottom u, bottom z, half width) from the toe tip back and up to the collar
KEYS = {
    'sneaker': [(.985, .105, .985, .065, .020), (.965, .150, .985, .040, .085), (.920, .183, .945, .030, .128), (.840, .205, .850, .028, .163), (.740, .235, .740, .028, .184), (.640, .283, .620, .028, .184), (.555, .333, .490, .028, .172), (.490, .374, .340, .028, .160), (.450, .400, .180, .028, .158), (.430, .415, .060, .050, .160), (.420, .428, .020, .130, .160), (.417, .440, .034, .240, .154), (.416, .452, .056, .340, .148), (.418, .466, .064, .430, .148)],
    'dress': [(.995, .085, .995, .060, .016), (.980, .118, .995, .040, .070), (.935, .142, .955, .032, .112), (.850, .160, .860, .030, .146), (.740, .190, .740, .030, .166), (.640, .240, .620, .034, .166), (.555, .295, .490, .042, .152), (.490, .335, .340, .048, .142), (.450, .360, .180, .050, .142), (.430, .372, .060, .062, .144), (.420, .380, .026, .130, .143), (.417, .386, .040, .220, .138), (.415, .392, .058, .300, .134), (.415, .398, .062, .365, .134)],
}
KEYS['boot'] = [(a, b * 1.10 + .012, c, d + .010, w * 1.05) for a, b, c, d, w in KEYS['sneaker'][:9]] + [(.446, .475, .050, .070, .164), (.442, .510, .018, .150, .163), (.436, .545, .030, .270, .156), (.432, .580, .046, .400, .152), (.436, .610, .050, .500, .156), (.442, .632, .042, .600, .163)]
# How far up the foot the leg takes over from the ankle joint, in foot lengths: (from, to) for the leg, (from, to, how much) for the shoe.
BEND = {'sneaker': ((.30, .56), (.28, .46, .5)), 'dress': ((.16, .42), (.24, .40, .5)), 'boot': ((.36, .62), (.36, .62, 1.))}
ramp = lambda x, a, b: (lambda q: q * q * (3 - 2 * q))(np.clip((x - a) / (b - a), 0, 1))
def ankle(ID, P, floor, side, was):
    """The ankle joint: the middle of the leg, a quarter of the way along the foot, where a person's is."""
    st = STYLE[ID if ID in STYLE else ID.replace('_f', '')]; o, d, L = fit(P, floor, was, side, st['hem']); n = np.array([-d[1], d[0]]); q = (P[:, :2] - o) / L; m = (P[:, 0] * side > 0) & (np.abs((P[:, 2] - floor) / L - .46) < .05); v = q[m] @ n
    return np.r_[o + (d * .25 + n * (np.percentile(v, 4) + np.percentile(v, 96)) / 2) * L, floor + .40 * L], L, st['kind']
class Build:
    def __init__(s): s.V, s.F, s.C, s.n = [], [], [], 0
    def add(s, V, F, c): V = np.asarray(V, float).reshape(-1, 3); s.V.append(V); s.F.append(np.asarray(F) + s.n); s.C.append(np.tile(c, (len(V), 1)) if np.ndim(c) == 1 else np.asarray(c)); s.n += len(V)
    def grid(s, G, c, loop=False):
        a, b = G.shape[:2]; i, j = np.meshgrid(np.arange(a - 1), np.arange(b if loop else b - 1), indexing='ij'); q = lambda i, j: (i * b + j % b); A, B, C, D = q(i, j), q(i, j + 1), q(i + 1, j + 1), q(i + 1, j)
        s.add(G, np.stack([A, B, C, A, C, D], -1).reshape(-1, 3), c)
    def tube(s, P, r, c, n=7, flat=1.0, up=None):
        P = np.asarray(P, float); T = np.gradient(P, axis=0); T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9); U = np.tile([0, 0, 1.], (len(P), 1)) if up is None else up; S = np.cross(T, U); S /= np.maximum(np.linalg.norm(S, axis=1, keepdims=True), 1e-9); U = np.cross(S, T); a = np.arange(n) * 2 * PI / n
        G = P[:, None] + r * (np.cos(a)[None, :, None] * S[:, None] + flat * np.sin(a)[None, :, None] * U[:, None]); s.grid(G, c, True)
        for e, G_ in ((P[0], G[0]), (P[-1], G[-1])): s.add(np.r_[[e], G_], [[0, 1 + q, 1 + (q + 1) % n] for q in range(n)], c)
def template(kind, st):
    """One left shoe in foot space."""
    K = np.array(KEYS[kind]); x = np.linspace(0, 1, len(K)); f = PCH(x, K); mid = lambda u: -.030 * np.clip((u - .45) / .5, 0, 1.1) ** 1.5 + .008 * np.exp(-((u - .7) / .15) ** 2); under = st.get('under')
    def surf(s, a, o=0.):
        """Point on the upper. s: 0 toe, 1 collar. a: 0 top, pi bottom."""
        s, a = np.broadcast_arrays(np.asarray(s, float), np.asarray(a, float)); q = f(np.clip(s, 0, 1)); T, B, w = q[..., :2], q[..., 2:4], q[..., 4]; c, n = np.cos(a), np.sin(a); e = np.clip((.8 - s) / .2, 0, 1)
        up = np.sign(c) * np.abs(c) ** (1 - .35 * e * (c < 0)); sd = np.sign(n) * np.abs(n) ** (1 - .38 * e * (c < 0) - .06); p = (T + B) / 2 + (T - B) / 2 * up[..., None]
        v = sd * w * (1 - .14 * e * np.clip(c, 0, 1)); d = T - B; L = np.maximum(np.linalg.norm(d, axis=-1), 1e-6); d = d / L[..., None]; nrm = np.stack([d[..., 0] * c, n, d[..., 1] * c], -1); nrm = nrm / np.maximum(np.linalg.norm(nrm, axis=-1, keepdims=True), 1e-6)
        return np.stack([p[..., 0], v + mid(p[..., 0]), p[..., 1]], -1) + nrm * np.asarray(o)[..., None]
    b = Build(); A = np.linspace(0, 2 * PI, 37)[:-1]; S = np.linspace(0, 1, 30); G = surf(S[:, None], A[None]); tip = np.tile(G[:1].mean(1, keepdims=True), (1, 36, 1)); rim = G[-1]; ctr = rim.mean(0)
    pad = .014 if kind != 'dress' else .007; lip = [rim + [0, 0, pad * .8] + (rim - ctr) * .0, rim * .93 + ctr * .07 + [0, 0, pad], rim * .86 + ctr * .14 + [0, 0, pad * .3], rim * .82 + ctr * .18 - [0, 0, .06]]
    up = np.array(st['upper']); inner = up * .55; G = np.concatenate([tip, G, np.array(lip)]); C = np.tile(up, (len(G), 36, 1)); C[-1] = inner * .6; C[-2] = inner; b.grid(G, C.reshape(-1, 3), True)
    def panel(s0, s1, a0, a1, o, c, n=14, m=12):
        """A raised piece of leather on the upper, its edges turned down."""
        s = np.linspace(0, 1, n)[:, None]; t = np.linspace(0, 1, m)[None]; ss = s0 + (s1 - s0) * s; lo, hi = a0(ss) if callable(a0) else a0, a1(ss) if callable(a1) else a1; aa = lo + (hi - lo) * t; O = np.full(np.broadcast_shapes(s.shape, t.shape), o); O[[0, -1]] = -.004; O[:, [0, -1]] = -.004; b.grid(surf(ss + 0 * t, aa, O), c)
    def seam(s, a, c, r=.0032, o=.004): b.tube(surf(s, a, o), r, c, 5)
    ln = lambda *p: np.concatenate([np.linspace(p[i], p[i + 1], 9)[(i > 0):] for i in range(len(p) - 1)])
    trim, pan, lace = (np.array(st[q]) for q in ('trim', 'panel', 'lace')); stitch = pan * .7 + .1 if kind != 'dress' else pan * .5
    lo, hi = (.44, .80) if kind != 'boot' else (.40, .97); n = {'sneaker': 5, 'boot': 7, 'dress': 3}[kind]
    if kind == 'dress': lo = .52
    if kind != 'dress': panel(.0, .215, -.62 * PI, .62 * PI, .010, trim if kind == 'sneaker' else pan, 10, 22)
    else: seam(np.full(25, .235), np.linspace(-.62 * PI, .62 * PI, 25), stitch, .004, .001)
    for sd in (1, -1):
        e0, e1 = lambda s, sd=sd: sd * (.40 - .06 * (s - lo) / (hi - lo)), lambda s, sd=sd: sd * (1.02 - .22 * np.sin(PI * np.clip((s - lo) / (hi - lo), 0, 1)))
        panel(lo - .04, hi + .02, e0, e1, .009, pan, 16, 9)
        if kind == 'sneaker': t_ = np.linspace(0, 1, 26); seam(.36 + .46 * t_, sd * (2.05 * (1 - t_) ** 2 + 2 * 1.0 * t_ * (1 - t_) + 1.85 * t_ ** 2), trim, .009, .002)
        if kind == 'boot': seam(np.linspace(.44, .70, 14), sd * np.linspace(1.9, 1.35, 14), stitch, .004, .002)
    panel(.78, .955 if kind != 'boot' else .86, .66 * PI, 1.34 * PI, .009, pan, 12, 16)  # heel
    b.grid(surf(np.linspace(lo - .02, 1, 14)[:, None], np.linspace(-.44, .44, 9)[None], .006 + 0 * np.ones((14, 9))), up * .82 if kind == 'sneaker' else up)
    if kind != 'dress':  # tongue standing up out of the collar, and a pull loop at the heel
        q = surf(np.ones(9), np.linspace(-.62, .62, 9), .004); h = np.array([0, .02, .045, .06, .062, .045, .01])[:, None, None]; bk = np.array([0, .000, .004, .010, .020, .026, .026])[:, None, None]; arch = (1 - np.linspace(-1, 1, 9) ** 4)[None, :, None]; b.grid(q[None] + h * arch * [.18, 0, 1] - bk * [1, 0, 0], up * .82 if kind == 'sneaker' else up)
        a = np.linspace(-.1, 1.0, 9) * PI; p = surf(np.array([.985]), np.array([PI]), .004)[0]; b.tube(p + np.stack([-.016 * np.sin(a), 0 * a, .022 * -np.cos(a) + .004], 1), .0085, pan, 6, .45)
    row = np.linspace(lo + .01, hi - .01, n); W = .50; t = np.linspace(-1, 1, 11)
    for i, s in enumerate(row):
        for sd in (1, -1): p = surf(np.array([s]), np.array([sd * W]), .011)[0]; a = np.linspace(0, 2 * PI, 9); b.tube(np.stack([p[0] + .009 * np.cos(a), p[1] + .006 * np.sin(a), p[2] + .004 * np.sin(a) * -sd], 1), .0035, trim * .8, 4)
        b.tube(surf(np.full(11, s), t * W, .016 + .006 * (1 - t ** 2)), .0085, lace, 6, .6)
        if i < n - 1 and kind != 'dress':
            for sd in (1, -1): b.tube(surf(s + (row[1] - row[0]) * (t + 1) / 2, sd * t * W, .017 + .008 * (1 - t ** 2) + .003 * sd), .0075, lace, 6, .6)
    k = surf(np.array([hi]), np.array([0.]), .026)[0]; z = .9 if kind == 'sneaker' else .7
    for sd in (1, -1):  # the bow
        a = np.linspace(0, 1, 13); b.tube(k + z * np.stack([.050 * np.sin(PI * a) * np.cos(PI * a * .9) + .020 * a, sd * (.085 * np.sin(PI * a * .98)), -.045 * np.sin(PI * a) ** 2 + .008 * np.sin(2 * PI * a)], 1), .0075, lace, 6, .7)
        b.tube(k + z * np.stack([.075 * a, sd * (.070 * a + .012 * np.sin(PI * a)), -.052 * a ** 1.3 + .010 * np.sin(PI * a)], 1), .0065, lace, 6, .8)
    b.tube(k + np.stack([np.linspace(-.012, .012, 5), 0 * np.arange(5), 0 * np.arange(5)], 1), .012 * z, lace, 7)
    # the sole: an outline all round, thick at the heel, turned up a little at the toe
    m = 40; g = np.linspace(0, 1, m); uu = .5 - .5 * np.cos(PI * g); hw = PCH([0, .03, .10, .22, .42, .60, .72, .84, .93, .975, 1], np.array([0, .078, .134, .160, .158, .180, .192, .180, .140, .086, 0]) * {'sneaker': 1.04, 'boot': 1.10, 'dress': .92}[kind]); half = hw(uu); ov = {'sneaker': 1.02, 'boot': 1.035, 'dress': 1.015}[kind]
    ring = lambda k_, z_: np.concatenate([np.stack([(uu - .5) * k_ * ov + .5, half * k_ + mid(uu), z_(uu)], 1), np.stack([(uu - .5) * k_ * ov + .5, -half * k_ + mid(uu), z_(uu)], 1)[::-1][1:-1]])
    rock = lambda u_: .030 * np.clip((u_ - .78) / .22, 0, 1) ** 2; heel = lambda u_: np.clip((.32 - u_) / .015, 0, 1); T = {'sneaker': (0, .066, .072), 'boot': (.034, .040, .086), 'dress': (.034, .022, .058)}[kind]
    bot = lambda u_: rock(u_) + T[0] * (1 - heel(u_)); top = lambda u_: rock(u_) * .9 + T[2] + (.012 if kind == 'sneaker' else 0) * np.clip((u_ - .85) / .1, 0, 1)
    sole, tread = np.array(st['sole']), np.array(st['tread']); lv = [(.94, lambda u_: bot(u_), tread), (.99, lambda u_: bot(u_) + .006, tread), (1.0, lambda u_: bot(u_) + .016, tread), (1.0, lambda u_: bot(u_) * .5 + top(u_) * .5 - .012, sole), (.985, lambda u_: bot(u_) * .5 + top(u_) * .5 - .009, sole * .8), (1.0, lambda u_: bot(u_) * .5 + top(u_) * .5 - .005, sole), (1.0, lambda u_: top(u_) - .008, sole), (.975, top, sole), (.90, top, sole)]
    R = np.array([ring(k_, z_) for k_, z_, _ in lv]); b.grid(R, np.concatenate([np.tile(c, (R.shape[1], 1)) for *_, c in lv]), True)
    for q, c in ((0, tread), (len(lv) - 1, sole)):  # closed underneath and on top
        r = R[q]; e = len(uu); o_ = np.r_[0, np.arange(len(r) - 1, e - 1, -1), e - 1]; b.grid(np.stack([r[:e], r[o_]], 1), c)
    if kind != 'dress':  # bars of tread, seen when the foot lifts
        for u0 in np.arange(.36 if kind == 'boot' else .08, .92, .07): y = np.linspace(-.80, .80, 7) * hw(u0); b.tube(np.stack([u0 + .02 * np.abs(np.linspace(-1, 1, 7)), y + mid(u0), bot(np.full(7, u0)) - .001], 1), .010, tread * .75, 4, .5)
    V, F, C = np.concatenate(b.V), np.concatenate(b.F), np.concatenate(b.C); V[:, 2] -= V[:, 2].min()
    if under:  # the heel stays inside the trouser leg
        q = np.clip((V[:, 2] - .20) / .10, 0, 1) * np.clip((.5 - V[:, 0]) / .2, 0, 1); V[:, 0] += q * .035; V[:, 1] *= 1 - .10 * q
    return V, F, C, surf
def normals(V, F):
    _, inv = np.unique(np.round(V, 5), axis=0, return_inverse=True); inv = inv.ravel(); n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = np.zeros((inv.max() + 1, 3)); [np.add.at(N, inv[F[:, q]], n) for q in range(3)]; N = N[inv]; return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
def outward(V, F):
    """Every closed or open piece faces away from its own middle line."""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    k, lab = connected_components(coo_matrix((np.ones(len(F) * 2), (np.r_[F[:, 0], F[:, 1]], np.r_[F[:, 1], F[:, 2]])), shape=(len(V),) * 2), False); F = F.copy(); n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); c = V[F].mean(1); fl = lab[F[:, 0]]
    core = np.array([.5, 0, .12]); mid = np.zeros((k, 3)); np.add.at(mid, lab, V); mid /= np.bincount(lab)[:, None]; big = np.bincount(lab) > 400; thin = np.zeros((k, 3)); s = np.zeros(k); np.add.at(s, fl, (n * (c - np.where((np.linalg.norm(mid - core, axis=1) > .0)[:, None] & ~big[:, None], mid, core)[fl])).sum(1)); bad = s[fl] < 0; F[bad] = F[bad][:, ::-1]; return F
def fit(P, floor, ankle, side, hem):
    """Where the sculpt's foot is: heel point, unit direction to the toe, length."""
    m = (P[:, 0] * side > 0) & (P[:, 2] - floor < min(.03, hem)); Q = P[m][:, :2]; a = ankle[:2]; d = np.array([0, -1.])
    for _ in range(12): t = (Q - a) @ d; far = Q[t > np.percentile(t, 88)].mean(0); back = Q[t < np.percentile(t, 12)].mean(0); d = far - back; d /= np.linalg.norm(d)
    t = (Q - a) @ d; n = np.array([-d[1], d[0]]); v = (Q - a) @ n; c = (np.percentile(v, 98) + np.percentile(v, 2)) / 2; L = t.max() - t.min(); return a + d * t.min() + n * c * .8, d, L
def shoe(ID, P, floor, ankles):
    """Both shoes for a body, and the body with its own feet tucked away. Returns V, F, C, weights to the ball joint, side per vertex, new P, keep-face test."""
    st = STYLE[ID if ID in STYLE else ID.replace('_f', '')]; V0, F0, C0, surf = template(st['kind'], st); F0 = outward(V0, F0); out = []; P = P.copy(); hem = st['hem']; low = np.zeros(len(P), bool); BW = np.full(len(P), np.nan)
    ball = lambda u: (lambda q: q * q * (3 - 2 * q))(np.clip((u - .58) / .20, 0, 1))
    for i, (side, an) in enumerate(zip((1, -1), ankles)):
        o, d, L = fit(P, floor, an, side, hem); L *= 1.04; o = o - d * .02 * L; n = np.array([-d[1], d[0]]); n = n if n[0] * side > 0 else -n
        X = np.c_[o + (V0[:, :1] * d + V0[:, 1:2] * n) * L, V0[:, 2] * L + floor]; F = F0 if d[0] * n[1] - d[1] * n[0] > 0 else F0[:, ::-1]; out.append((X, F, C0, ball(V0[:, 0]), np.full(len(X), i)))
        # the old foot shrinks to a last inside the shoe
        m = (P[:, 0] * side > 0) & (P[:, 2] - floor < hem); q = (P[m][:, :2] - o) / L; u, v, z = q @ d, q @ n, (P[m][:, 2] - floor) / L; hh = hem / L; f = np.clip((hh - z) / (.08 * hh), 0, 1); u2, v2, z2 = np.clip(.5 + (u - .5) * .82, .10, .86), np.clip(v * .72, -.11, .11), np.clip(z, .09, .15); u, v, z = u + (u2 - u) * f, v + (v2 - v) * f, z + (z2 - z) * f; P[m] = np.c_[o + (u[:, None] * d + v[:, None] * n) * L, z * L + floor]; low |= m; BW[m] = np.where(f > .5, ball(u), np.nan)
        if 'tuck' in st:  # the trouser leg goes down inside the boot
            m = (P[:, 0] * side > 0) & (P[:, 2] - floor >= hem) & (P[:, 2] - floor < st['tuck']); q = P[m]; c = np.r_[o + d * L * .245, 0]; s_ = np.clip((st['tuck'] - q[:, 2] + floor) / .045, 0, 1); s_ = s_ * s_ * (3 - 2 * s_); k_ = 1 - .16 * s_; a_ = q[:, :2].mean(0); q[:, :2] = a_ + (q[:, :2] - a_) * k_[:, None] + (c[:2] - a_) * s_[:, None]; P[m] = q
        print('  shoe', ID, 'LR'[i], 'length', round(L, 4), 'turn', round(float(np.degrees(np.arctan2(d[0], -d[1]))), 1), 'verts', len(X))
    k = np.cumsum([0] + [len(x[0]) for x in out]); V = np.concatenate([x[0] for x in out]); F = np.concatenate([x[1] + a for x, a in zip(out, k)]); return V, F, np.concatenate([x[2] for x in out]), np.concatenate([x[3] for x in out]), np.concatenate([x[4] for x in out]), P, low, st, BW
