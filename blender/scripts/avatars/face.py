"""Where each face keeps its eyes and mouth, how the skin moves, and the patches the live features are drawn on."""
import sys, numpy as np
FACE = {'boy': dict(ex=.0272, ez=.899, mz=.8565), 'girl': dict(ex=.0262, ez=.900, mz=.8590)}
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
MORPHS = ('jaw', 'smile', 'sad', 'pucker', 'puff')
def erase_lips(P, F, ID, smooth):
    """The live mouth replaces the sculpted lips."""
    f = FACE[ID]; k = np.exp(-(P[:, 0] / .019) ** 4 - ((P[:, 2] - f['mz']) / .0095) ** 4) * (P[:, 1] < -.03); return P + (smooth(P, F, len(P), 14) - P) * k[:, None]
def morphs(P, ID):
    f = FACE[ID]; x, y, z = P.T; sx = np.sign(x); ax = np.abs(x); fr = step(.0, -.045, y); g = lambda cx, cz, r: np.exp(-((ax - cx) ** 2 + (z - cz) ** 2) / r ** 2) * fr; o = np.zeros_like(x)
    jaw = step(f['mz'] + .003, f['mz'] - .010, z) * step(.012, -.030, y) * step(.822, .836, z + .25 * np.maximum(0, y + .02)); J = np.stack([o, .0022 * jaw, -.0075 * jaw], 1)
    c, ch = g(.0165, f['mz'] + .001, .010), g(.034, f['mz'] + .0155, .013); S = np.stack([sx * (.0016 * c + .0012 * ch), -.0022 * ch + .0006 * c, .0026 * c + .0018 * ch], 1)
    D = np.stack([sx * -.0004 * c, o, -.0028 * c], 1); m = np.exp(-(x / .014) ** 2 - ((z - f['mz']) / .010) ** 2) * fr; K = np.stack([-x * .28 * m, -.0036 * m, o], 1)
    q = g(.030, f['mz'] + .003, .016); return np.stack([J, S, D, K, np.stack([sx * .0022 * q, -.0050 * q, o], 1)])
def patches(P, F, ID):
    """Eye and mouth patches following the face, a hair above the skin. uv is in thousandths of body height from the feature's middle; eyes are mirrored so +u is always outward. w: 1 left eye, -1 right eye, 0 mouth."""
    T = P[F]; f = FACE[ID]; out = []
    def cast(x, z):
        a, b, c = T[:, 0], T[:, 1], T[:, 2]; d = (b[:, 2] - c[:, 2]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 2] - c[:, 2]); ok = np.abs(d) > 1e-13; d = np.where(ok, d, 1); u = ((b[:, 2] - c[:, 2]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (z - c[:, 2])) / d; v = ((c[:, 2] - a[:, 2]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (z - c[:, 2])) / d; h = ok & (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6); return (u * a[:, 1] + v * b[:, 1] + (1 - u - v) * c[:, 1])[h].min() if h.any() else np.nan
    def patch(cx, cz, u, v, sd, w):
        U, V = np.meshgrid(u, v, indexing='ij'); X, Z = cx + sd * U / 1000, cz + V / 1000; Y = np.array([[cast(a, b) for a, b in zip(r, q)] for r, q in zip(X, Z)]); n, m = U.shape; i, j = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij'); a, b, c, d = i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1; q = np.stack([a, b, c, a, c, d], -1).reshape(-1, 3); q = q[~np.isnan(Y.ravel()[q]).any(1)]; q = q if sd > 0 else q[:, ::-1]; Y = np.nan_to_num(Y)
        Q = np.stack([X, Y - .0009, Z], -1).reshape(-1, 3); out.append((Q, q, np.stack([U.ravel(), V.ravel()], 1), np.full(n * m, w)))
    e = np.linspace(-19, 21, 21)
    for sd in (1, -1): patch(sd * f['ex'], f['ez'], e, np.linspace(-16, 31, 24), sd, sd)
    patch(0, f['mz'], np.linspace(-24, 24, 25), np.linspace(-17, 15, 19), 1, 0)
    k = 0; R = [[], [], [], []]
    for Q, q, uv, w in out: [r.append(v) for r, v in zip(R, (Q, q + k, uv, w))]; k += len(Q)
    return [np.concatenate(r) for r in R]
