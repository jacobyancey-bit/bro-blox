"""Head wear, built on the shared skull. Each piece also carries `fit`: how far out hair may come in every direction,
so the game can press hair inside it and let it out naturally at the edge. System Python.
args: work_dir figures.json out_dir"""
import sys, os, json, numpy as np
sys.argv_ = sys.argv; W, J, OUT = sys.argv[1:4]
from scipy import ndimage as nd
CEN = np.array([0, .004, .915]); FT, FP = 48, 37  # fit grid: turn (0 = back, +-pi = front) x tilt -90..90
D = np.radians; PI = np.pi
sys.argv = ['x', W, J, OUT]; src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pack.py')).read(); src = src.replace("for ID in CFG['hair']:", "for ID in ():").replace("for ID, c in CFG['heads'].items():", "for ID, c in ():").replace("for ID, c in sorted(BOD.items(), key=lambda q: q[0] != 'tee'):", "for ID, c in [('tee', CFG['bodies']['tee'])]:").replace("    write(f'{OUT}/body_{ID}.glb'", "    0 and write(f'{OUT}/body_{ID}.glb'")
__file__ = os.path.abspath(__file__); exec(src)
sk = np.load(f'{W}/r/skull.npy')
def form(th, ph):
    """Skull radius in a direction."""
    th, ph = np.broadcast_arrays(np.atleast_1d(th), np.atleast_1d(ph)); a = ((np.asarray(th) + PI) / (2 * PI) * sk.shape[0]) % sk.shape[0]; b = np.clip((np.asarray(ph) + PI / 2) / PI * (sk.shape[1] - 1), 0, sk.shape[1] - 1); return nd.map_coordinates(sk, [a, b], order=1, mode='grid-wrap')
def pt(th, ph, r):
    if np.ndim(th) == 0 and np.ndim(ph) == 0: return pt(np.array([float(th)]), np.array([float(ph)]), np.atleast_1d(r))[0]
    th, ph, r = np.broadcast_arrays(th, ph, r); return CEN + np.stack([np.cos(ph) * np.sin(th), np.cos(ph) * np.cos(th), np.sin(ph)], -1) * r[..., None]
def rim(front, side, back):
    f, s, b = D(front), D(side), D(back); return lambda th: (f + b) / 4 + s / 2 - (f - b) / 2 * np.cos(th) + ((f + b) / 4 - s / 2) * np.cos(2 * th)
class M:
    def __init__(s): s.p, s.f, s.c, s.k = [], [], [], 0
    def add(s, P, F, c=1.0): P = np.asarray(P, float).reshape(-1, 3); s.p.append(P); s.f.append(np.asarray(F) + s.k); s.c.append(np.broadcast_to(np.asarray(c, float), (len(P),) if np.ndim(c) < 2 else (len(P), 3))); s.k += len(P)
    def grid(s, P, c=1.0, wrap=True):
        n, m = P.shape[:2]; i, j = np.meshgrid(np.arange(n if wrap else n - 1), np.arange(m - 1), indexing='ij'); i2 = (i + 1) % n; q = np.stack([i * m + j, i2 * m + j, i2 * m + j + 1, i * m + j + 1], -1).reshape(-1, 4); s.add(P, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), np.broadcast_to(c, (n, m)).ravel() if np.ndim(c) < 3 else c.reshape(-1, 3))
    def ball(s, c, r, col=1.0, n=10, sq=(1, 1, 1)):
        a, b = np.linspace(0, 2 * PI, n * 2, endpoint=False), np.linspace(-PI / 2, PI / 2, n); A, B = np.meshgrid(a, b, indexing='ij'); s.grid(np.asarray(c) + r * np.asarray(sq) * np.stack([np.cos(B) * np.cos(A), np.cos(B) * np.sin(A), np.sin(B)], -1), col)
    def tube(s, C, r, col=1.0, n=10, closed=False, flat=None):
        C = np.asarray(C, float); T = np.roll(C, -1, 0) - np.roll(C, 1, 0) if closed else np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); up = np.array([0, 0, 1.]) if flat is None else flat; A = np.cross(T, up); A /= np.maximum(np.linalg.norm(A, axis=-1, keepdims=True), 1e-6); B = np.cross(A, T); a = np.linspace(0, 2 * PI, n, endpoint=False); r = np.broadcast_to(np.asarray(r, float), (len(C),)) if np.ndim(r) < 2 else np.asarray(r)
        ra, rb = (r, r) if r.ndim < 2 else (r[:, 0], r[:, 1]); P = C[:, None] + A[:, None] * (np.cos(a)[None] * ra[:, None])[..., None] + B[:, None] * (np.sin(a)[None] * rb[:, None])[..., None]; P = np.swapaxes(P, 0, 1)
        if closed: P = np.concatenate([P, P[:, :1]], 1)
        s.grid(P, col)
    def out(s):
        P, F = np.concatenate(s.p), np.concatenate(s.f); C = np.concatenate([np.repeat(c[:, None], 3, 1) if c.ndim < 2 else c for c in s.c]); return P, F, C
TH = np.linspace(-PI, PI, 96, endpoint=False)
def cover(rm, pad): return lambda th, ph: np.where(ph >= rm(th) - .02, form(th, ph) + pad, 0)
def dome(m, rm, pad, rows=26, col=1.0, shape=None, thick=.004, top=90):
    s = np.linspace(0, 1, rows); A = np.repeat(TH[:, None], rows, 1); B = rm(TH)[:, None] * (1 - s) + D(top) * s; r = form(A, B) + pad
    if shape is not None: r = r + shape(A, s[None] * np.ones_like(A), B)
    m.grid(pt(A, B, r), col); m.grid(pt(A[:, :6], B[:, :6], r[:, :6] - thick)[:, ::-1], .55); e = np.stack([pt(TH, rm(TH), r[:, 0] - thick), pt(TH, rm(TH) - .012, r[:, 0] - thick / 2), pt(TH, rm(TH), r[:, 0])], 1); m.grid(e, .85); return r
def band(m, mid, h, pad, thick, col=1.0, shape=None):
    a = np.linspace(0, 2 * PI, 16, endpoint=False); B = mid(TH)[:, None] + np.sin(a)[None] * h; A = np.repeat(TH[:, None], 16, 1); r = form(A, B) + pad + thick * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .5
    if shape is not None: r = r + shape(A, a)
    P = np.concatenate([pt(A, B, r), pt(A[:, :1], B[:, :1], r[:, :1])], 1); m.grid(P, col)
HATS = {}
def clear_top(P):
    """How much a flat crown has to rise to stay above the hair inside it."""
    return max(0, CEN[2] + form(np.zeros(1), np.array([PI / 2]))[0] + .021 - P[:, -1, 2].min())
BANDS = {'headband': .8, 'bowband': .8, 'headphones': .8, 'crown': .22, 'flowercrown': .8, 'visor': .3, 'catears': .8, 'earmuffs': .8, 'hairclips': .8, 'backbow': .8, 'partyhat': .5}  # how fast hair springs back beside a band
def hat(name, main, trim, fit, mode='press', col='#3f6b8f'): HATS[name] = (main, trim, fit, mode, col)

# beanie: ribbed knit with a turned-up cuff
m, t = M(), M(); rm = rim(20, 0, -14); rib = lambda A, s, B: .0016 * np.abs(np.sin(A * 34)) * (1 - s ** 6) + .010 * s ** 2.5
dome(m, rm, .0165, 34, 1.0, rib); band(m, lambda th: rm(th) + .13, .16, .020, .0045, .92, lambda A, a: .0018 * np.abs(np.sin(A * 34))); m.ball(CEN + [0, .012, .108], .019, .97, 12); hat('beanie', m, t, cover(rm, .012), col='#a8483c')
# cap: six panels, button, curved peak
m, t = M(), M(); rm = rim(20, 12, -4); dome(m, rm, .0155, 26, 1.0, lambda A, s, B: .003 * np.sin(PI * np.minimum(1, s * 1.2)) - .004 * s ** 3 - .0016 * np.exp(-((np.abs(np.sin(A * 3)) / .05) ** 2)) * (s < .97)); m.ball(CEN + [0, .001, .0925], .006, .9, 8, (1, 1, .5))
def peak(m, rm, pad, length, half, droop, col=1.0, lift=0.0):
    u = np.linspace(-1, 1, 33); v = np.linspace(0, 1, 9); U, V = np.meshgrid(u, v, indexing='ij'); th = PI + U * half; base = pt(th, rm(th) + .01, form(th, rm(th)) + pad); ln = length * np.sqrt(np.clip(1 - np.abs(U) ** 2.6, 0, 1)); o = base + np.stack([U * .012 * V, -ln * V, lift * V - droop * (U ** 2) * V - .010 * V ** 2], -1); m.grid(o, col, False); m.grid((o - [0, 0, .003])[:, ::-1], .7, False); ed = np.concatenate([o[:, -1:], o[:, -1:] - [0, 0, .003]], 1); m.grid(ed, .85, False)
peak(m, rm, .015, .086, D(60), .016, 1.0, .012); hat('cap', m, t, cover(rm, .0115), col='#3f6b8f')
# sun hat: wide woven brim, ribbon
m, t = M(), M(); rm = rim(20, 15, 8); wv = lambda A, s, B: .0009 * np.sin(A * 60) * np.sin(s * 60)
dome(m, rm, .0165, 40, 1.0, lambda A, s, B: wv(A, s, B) + .010 * s ** 2); s_ = np.linspace(0, 1, 22); base = pt(TH, rm(TH) + .01, form(TH, rm(TH)) + .015); out = np.stack([np.sin(TH), np.cos(TH), 0 * TH], -1)
br = base[:, None] + out[:, None] * (s_ * .098)[None, :, None] + np.stack([0 * TH[:, None] * s_, 0 * TH[:, None] * s_, -.012 * s_ + (.006 * np.sin(TH * 5) + .004 * np.sin(TH * 3 + 1))[:, None] * s_ ** 2 + .0008 * np.sin(s_ * 80)], -1); m.grid(br); m.grid((br - [0, 0, .0035])[:, ::-1], .75); m.grid(np.stack([br[:, -1] - [0, 0, .0035], br[:, -1]], 1), .9); band(t, lambda th: rm(th) + .13, .10, .0165, .0025); hat('sunhat', m, t, cover(rm, .0115), col='#d9b36a')
# hard hat
m, t = M(), M(); rm = rim(20, 14, 4); dome(m, rm, .021, 30, 1.0, lambda A, s, B: .006 * np.exp(-((np.sin(A) * np.cos(B)) / .10) ** 2) * np.clip(s * 3, 0, 1) + .002 * (np.exp(-((np.abs(np.sin(A) * np.cos(B)) - .30) / .05) ** 2)) * np.clip(s * 3, 0, 1)); base = pt(TH, rm(TH) + .01, form(TH, rm(TH)) + .02); s_ = np.linspace(0, 1, 6); ln = .010 + .026 * np.clip(-np.cos(TH), 0, 1) ** 2; br = base[:, None] + out[:, None] * (ln[:, None] * s_)[..., None] + np.array([0, 0, -.006]) * s_[None, :, None]; m.grid(br); m.grid((br - [0, 0, .004])[:, ::-1], .8); m.grid(np.stack([br[:, -1] - [0, 0, .004], br[:, -1]], 1), .92); hat('hardhat', m, t, cover(rm, .015), col='#e0a82e')
# beret: soft flat crown pulled to one side
m, t = M(), M(); rm = rim(24, 16, 6); s = np.linspace(0, 1, 30); A = np.repeat(TH[:, None], 30, 1); r0 = form(TH, rm(TH)) + .013; bs = pt(TH, rm(TH), r0); cx = np.array([.020, .010, 1.012]); prof_r = np.interp(s, [0, .12, .35, .55, .8, 1], [1, 1.06, 1.42, 1.38, .8, 0]); prof_z = np.interp(s, [0, .12, .35, .55, .8, 1], [0, .10, .45, .85, 1.06, 1.1]); mid = np.array([0, CEN[1], 0]); P = np.zeros((96, 30, 3)); sh = np.clip(s * 2.2, 0, 1)
P[..., :2] = mid[:2] + (bs[:, None, :2] - mid[:2]) * prof_r[None, :, None] + cx[None, None, :2] * sh[None, :, None]; topz = 1.018 - .30 * (P[..., 0]); P[..., 2] = bs[:, None, 2] + (topz - bs[:, None, 2]) * prof_z[None]; P = nd.gaussian_filter1d(P, 1.0, axis=1, mode='nearest'); m.grid(P, 1 - .1 * np.exp(-((s - .45) / .08) ** 2)[None] * np.ones((96, 1))); band(m, lambda th: rm(th) + .03, .06, .011, .003, .8); m.tube([P[0, -1], P[0, -1] + [.002, 0, .012]], .0022, .9, 8); hat('beret', m, t, cover(rm, .0095), col='#a8483c')
# sports headband: shows across the forehead, hair falls over it from the temples back
def front_only(fn): return lambda th, ph: np.where(np.abs(th) > 1.75, fn(th, ph), 0)
def ring_fit(mid, h, pad): return lambda th, ph: np.where(np.abs(ph - mid(th)) < h, form(th, ph) + pad, 0)
m, t = M(), M(); mid = rim(24, 14, -2); band(m, mid, .15, .0135, .0042, 1.0, lambda A, a: .0007 * np.sin(A * 90)); band(t, mid, .035, .0175, .0012); hat('headband', m, t, front_only(ring_fit(mid, .15, .0115)), col='#f0f0ec')
# bow band: over the top, ear to ear
m, t = M(), M(); e = np.linspace(-1, 1, 40) * D(97); q = np.stack([np.sin(e), -.10 * np.ones_like(e) * np.cos(e), np.cos(e)], -1); q /= np.linalg.norm(q, axis=1, keepdims=True); th_, ph_ = np.arctan2(q[:, 0], q[:, 1]), np.arcsin(q[:, 2]); C = pt(th_, ph_, form(th_, ph_) + .019); m.tube(C, np.stack([np.full(40, .0032), np.full(40, .0105)], 1), 1.0, 12, flat=np.array([0, 1., 0]))
b0 = C[27] + (C[27] - CEN) * .06
for sd in (1, -1):
    s = np.linspace(0, 1, 12); L = np.stack([b0[0] + sd * .034 * np.sin(s * PI * .92), b0[1] - .002 + 0 * s, b0[2] + .016 * np.sin(s * 2 * PI) + sd * -.012 * np.sin(s * PI) + .006], -1); m.tube(L, np.stack([np.full(12, .0022), .009 * np.ones(12)], 1), .95, 10, flat=np.array([0, 1., 0]))
m.ball(b0 + [0, 0, .005], .0075, .85, 9); hat('bowband', m, t, lambda th, ph: np.where((np.abs(np.arcsin(np.clip(np.cos(ph) * np.cos(th) + .10 * np.sin(ph), -1, 1))) < .14) & (ph > -.05), form(th, ph) + .0155, 0), col='#c06a86')
# bandana: folded cloth tied at the nape
m, t = M(), M(); rm = rim(27, 14, -16); fold = lambda A, s, B: .0016 * np.sin(A * 5 + s * 9) * np.sin(PI * s) + .0022 * np.exp(-((s - .12) / .05) ** 2) + .0012 * np.sin(s * 26 + 2 * np.cos(A)) * (np.cos(A) > .2)
dome(m, rm, .012, 34, 1.0, fold, .003); kn = pt(0, D(-15), form(0, D(-15)) + .016); m.ball(kn, .0105, .9, 10, (1.25, .8, .8))
for sd in (1, -1): s = np.linspace(0, 1, 12); m.tube(np.stack([kn[0] + sd * (.006 + .020 * s), kn[1] + .008 * np.sin(s * PI) + .006 * s, kn[2] - .052 * s], -1), np.stack([.0022 * (1.1 - s * .4), .0115 * np.sin(PI * (.18 + .75 * s))], 1), .95 - .1 * s[None] * np.ones((10, 1)), 10, flat=np.array([1., 0, 0]))
for k in range(26):
    a = k * 2.39996; z = .18 + .8 * ((k + .5) / 26); th_ = np.arctan2(np.cos(a), np.sin(a)); ph_ = np.arcsin(z)
    if ph_ > rm(th_) + .12: q = pt(th_, ph_, form(th_, ph_) + .0128); t.ball(q, .0042, 1, 7, (1, 1, 1))
hat('bandana', m, t, cover(rm, .008), col='#a8483c')
# head wrap: crossed folds gathered high, all hair inside
m, t = M(), M(); rm = rim(21, -4, -32)
def wrap(A, s, B):
    f = np.abs(np.angle(np.exp(1j * (A - PI)))); d = s * 5.0 + 1.1 * np.minimum(f, 1.6); sd = np.sign(np.sin(A)); k = np.where((np.floor(d + .5 * (sd > 0)) % 2) == 0, 1, .8)
    return .004 + .0065 * np.abs(np.sin((s * 5.0 + 1.1 * np.minimum(f, 1.6)) * PI)) ** .55 * np.clip(1.25 - s, 0, 1) * k + .030 * np.exp(-((A) / 1.0) ** 2 - ((B - .62) / .62) ** 2)
dome(m, rm, .013, 64, 1.0, wrap)
for sd in (1, -1):  # two broad bands twist over each other above the forehead
    s = np.linspace(-1, 1, 40); th_ = PI + sd * s * 1.45; ph_ = D(33) + D(17) * np.sin(s * PI / 2) + D(4) * np.cos(s * PI / 2); C = pt(th_, ph_, form(th_, ph_) + .019 + .007 * np.exp(-(s / .25) ** 2) * (1 if sd > 0 else .35)); nrm_ = C - CEN; nrm_ /= np.linalg.norm(nrm_, axis=1, keepdims=True); T_ = np.gradient(C, axis=0); T_ /= np.linalg.norm(T_, axis=1, keepdims=True); m.tube(C, np.stack([.0165 * (1 - .45 * np.exp(-(s / .22) ** 2)), .0075 * np.ones(40)], 1), .97, 14, flat=nrm_)
hat('headwrap', m, t, cover(rm, .010), 'tuck', '#c08a3a')
# crown
m, t = M(), M(); rm = rim(34, 32, 28); s = np.linspace(0, 1, 9); b0_ = pt(TH, rm(TH), form(TH, rm(TH)) + .021); n = 8; tooth = np.abs(((TH + PI) / (2 * PI) * n) % 1 - .5) * 2; hgt = .020 + .030 * tooth ** 1.3; wall = b0_[:, None] + (out[:, None] * .10 + np.array([0, 0, 1.])) * (hgt[:, None] * s)[..., None]; m.grid(wall); m.grid((wall - out[:, None] * .003)[:, ::-1], .7); m.grid(np.stack([wall[:, -1] - out * .003, wall[:, -1]], 1)); m.tube(b0_ + [0, 0, .003], .0042, .9, 8, True)
for k in range(n): i = int(k * 96 / n); (m.ball(wall[i, -1] + [0, 0, .003], .0050, 1, 8)); j = (i + 6) % 96; t.ball(wall[j, 4] + out[j] * .001, .0044, 1, 8, (1, 1, 1))
hat('crown', m, t, ring_fit(lambda th: rm(th) + .05, .10, .0165), col='#e3b63c')
# flower crown
m, t = M(), M(); mid = rim(32, 24, 14); c0 = pt(TH, mid(TH), form(TH, mid(TH)) + .018)
for k in range(3): m.tube(c0 + np.stack([.003 * np.cos(TH * 9 + k * 2.1) * np.sin(TH), .003 * np.cos(TH * 9 + k * 2.1) * np.cos(TH), .003 * np.sin(TH * 9 + k * 2.1)], -1), .0020, .35, 6, True)
cols = np.array([[.95, .45, .55], [1, .85, .45], [.98, .95, .92], [.75, .6, .95]])
for k in range(18):
    i = int(k * 96 / 18); q, o = c0[i] + out[i] * .003 + [0, 0, .002], out[i]; big = 1.25 if k % 3 == 0 else .85; tn = np.cross(o, [0, 0, 1.]); 
    for f in range(6): a = f * PI / 3 + k; v = tn * np.cos(a) + np.array([0, 0, 1.]) * np.sin(a); t.ball(q + v * .0072 * big + o * .002, .0056 * big, np.tile(cols[k % 4], (12 * 6, 1)).reshape(12, 6, 3), 6, tuple(.35 + .65 * (1 - np.abs(o))))
    t.ball(q + o * .0045, .0036 * big, np.tile([1, .75, .2], (72, 1)).reshape(12, 6, 3), 6)
hat('flowercrown', m, t, ring_fit(mid, .08, .0145), col='#5f8f4a')
# headphones
m, t = M(), M(); e = np.linspace(-1, 1, 44) * D(94); q = np.stack([np.sin(e), 0 * e, np.cos(e)], -1); th_, ph_ = np.arctan2(q[:, 0], q[:, 1]), np.arcsin(q[:, 2]); C = pt(th_, ph_, np.maximum(form(th_, ph_), .066 + .012 * np.cos(e)) + .022); m.tube(C, np.stack([np.full(44, .0042), np.full(44, .0105)], 1), 1.0, 12, flat=np.array([0, 1., 0])); t.tube(C[8:-8] - (C[8:-8] - CEN) * .055, np.stack([np.full(28, .0045), np.full(28, .0088)], 1), 1.0, 10, flat=np.array([0, 1., 0]))
for sd in (1, -1): c_ = CEN + [sd * .083, 0, -.010]; m.ball(c_, .029, 1, 16, (.42, 1, 1.12)); t.ball(c_ - [sd * .010, 0, 0], .0265, 1, 14, (.42, 1, 1.12)); t.ball(c_ + [sd * .0108, 0, 0], .012, 1, 10, (.2, 1, 1))
hat('headphones', m, t, lambda th, ph: np.where((np.abs(np.arcsin(np.clip(np.cos(ph) * np.cos(th), -1, 1))) < .13) & (ph > .1), form(th, ph) + .0165, np.where((np.cos(ph) * np.abs(np.sin(th)) > .93) & (ph < .35) & (ph > -.5), np.maximum(form(th, ph), .066) + .002, 0)), col='#3a3d44')

# uniform caps: stiff band, flared top, shiny peak, plain badge
def uniform(name, col, band_col, flare, tall, badge):
    m, t = M(), M(); rm = rim(20, 13, 2); b0 = pt(TH, rm(TH), form(TH, rm(TH)) + .014); s = np.linspace(0, 1, 26); o = out[:, None]; up = np.clip(-np.cos(TH), -1, 1)[:, None]
    rr = np.interp(s, [0, .02, .30, .34, .62, .72, .80, 1], [0, .001, .0015, .002, flare, flare * 1.05, flare * .8, 0]); zz = np.interp(s, [0, .02, .30, .34, .62, .72, .80, 1], [0, 0, .024, .026, .045, .051, .055, .056]) * (1 + tall * up)
    ctr = np.array([0, CEN[1], 0]); shrink = np.interp(s, [0, .76, 1], [1, 1, 0]); P = np.zeros((96, 26, 3)); P[..., :2] = ctr[:2] + (b0[:, None, :2] - ctr[:2]) * shrink[None, :, None]; P += o * (rr * np.where(s > .76, shrink, 1))[None, :, None]; lvl = b0[:, 2].mean() * .55 + b0[:, 2] * .45; P[..., 2] = b0[:, None, 2] * (1 - np.clip(s * 1.6, 0, 1)) + lvl[:, None] * np.clip(s * 1.6, 0, 1) + zz; P[..., 2] = np.where(s[None] > .8, P[..., 2] * (1 - (s[None] - .8) / .2 * .0) , P[..., 2]); P[:, -1] = P[:, -1].mean(0); P[..., 2] += (clear_top(P) + .006) * np.clip((s - .50) / .30, 0, 1)[None] ** .6; m.grid(P, 1.0); band(t, lambda th: rm(th) + .15, .13, .0145, .0022, np.tile(np.array(band_col, float), (96 * 17, 1)).reshape(96, 17, 3))
    v = M(); peak(v, rm, .015, .050, D(60), .022); vp, vf, _ = v.out(); t.add(vp, vf, np.tile([.05, .05, .06], (len(vp), 1))); q = P[0, 13]; f = -1.0
    for r_, c_ in badge: t.ball(np.array([0, P[0, 10, 1] - .001, P[0, 10, 2] + .004]), r_, np.tile(c_, (200, 1)).reshape(20, 10, 3), 10, (1, .28, 1.1))
    hat(name, m, t, cover(rm, .0105), col=col)
uniform('pilotcap', '#1f2740', [.85, .65, .25], .019, .30, [(.0085, [.9, .7, .28])]); uniform('officercap', '#232a3c', [.10, .11, .15], .015, .42, [(.0105, [.80, .82, .86])])

# more head wear
def brimmed(name, rmv, pad, crown, brim, curl, ribbon, col, thick=.0032, band_h=.13):
    m, t = M(), M(); rm = rim(*rmv); s = np.linspace(0, 1, 34); b0 = pt(TH, rm(TH), form(TH, rm(TH)) + pad); lvl = np.median(b0[:, 2]); top, P = crown(TH[:, None], s[None], b0, lvl); P[..., 2] += clear_top(P) * np.clip(s * 1.6, 0, 1)[None]; m.grid(P); v = np.linspace(0, 1, 18); base = pt(TH, rm(TH) + .01, form(TH, rm(TH)) + pad - .001)
    B = base[:, None] + out[:, None] * (v * brim)[None, :, None]; B[..., 2] += curl(TH[:, None], v[None]); m.grid(B, .97); m.grid((B - [0, 0, thick])[:, ::-1], .7); m.grid(np.stack([B[:, -1] - [0, 0, thick], B[:, -1]], 1), .85)
    if ribbon: band(t, lambda th: rm(th) + band_h, band_h * .75, pad, .0024)
    hat(name, m, t, cover(rm, pad - .0045), col=col)
def tapered(widths, heights, dent=None):
    def f(A, s, b0, lvl):
        c = np.array([0, CEN[1]]); w = np.interp(s, np.linspace(0, 1, len(widths)), widths); h = np.interp(s, np.linspace(0, 1, len(heights)), heights); P = np.zeros((96, s.shape[1], 3)); P[..., :2] = c + (b0[:, None, :2] - c) * w[..., None]; P[..., 2] = b0[:, None, 2] * (1 - np.clip(s * 2, 0, 1)) + lvl * np.clip(s * 2, 0, 1) + h
        if dent is not None: P[..., 2] += dent(P)
        return None, P
    return f
brimmed('buckethat', (18, 10, 2), .016, tapered([1, .97, .94, .91, .86, .5, 0], [0, .025, .048, .068, .078, .081, .081]), .046, lambda A, v: -.034 * v ** 1.1 + .0006 * np.sin(v * 50), False, '#2f6b5e')
brimmed('westernhat', (20, 15, 8), .016, tapered([1, .98, .95, .92, .84, .45, 0], [0, .032, .062, .088, .100, .101, .101], lambda P: -.017 * np.exp(-(P[..., 0] / .016) ** 2) * np.clip((P[..., 2] - 1.0) / .03, 0, 1)), .080, lambda A, v: .040 * np.abs(np.sin(A)) ** 2.4 * v ** 1.8 - .012 * np.abs(np.cos(A)) * v, True, '#7a4a28')
brimmed('tophat', (24, 20, 14), .0165, tapered([1, .97, .96, .97, 1.02, 1.0, 0], [0, .04, .075, .105, .128, .1285, .1285]), .034, lambda A, v: .012 * np.abs(np.sin(A)) ** 2 * v ** 2, True, '#22242c')
brimmed('boater', (24, 20, 14), .0165, tapered([1, .99, .98, .98, .97, .96, 0], [0, .015, .032, .048, .056, .0565, .0565]), .052, lambda A, v: .0007 * np.sin(v * 60) + 0 * A, True, '#e0c38a')
# chef hat: tall band, soft pleated top
m, t = M(), M(); rm = rim(26, 22, 16); s = np.linspace(0, 1, 44); b0 = pt(TH, rm(TH), form(TH, rm(TH)) + .015); lvl = np.median(b0[:, 2]); w = np.interp(s, [0, .3, .42, .6, .75, .88, 1], [1, 1.0, 1.18, 1.42, 1.38, .9, 0]); h = np.interp(s, [0, .3, .42, .6, .75, .88, 1], [0, .045, .062, .088, .112, .124, .118]); pl = 1 + .045 * np.sin(TH * 14)[:, None] * np.clip((s - .3) * 5, 0, 1) * np.clip((1 - s) * 4, 0, 1); P = np.zeros((96, 44, 3)); c2 = np.array([0, CEN[1]]); P[..., :2] = c2 + (b0[:, None, :2] - c2) * (w * pl)[..., None]; k_ = np.clip(s * 4, 0, 1); P[..., 2] = b0[:, None, 2] * (1 - k_) + lvl * k_ + h; P = nd.gaussian_filter1d(P, 1.2, axis=1, mode='nearest'); m.grid(P); hat('chefhat', m, t, cover(rm, .0105), col='#f4f2ec')
# party hat
m, t = M(), M(); s = np.linspace(0, 1, 24); a = TH; cc_ = CEN + np.array([0, -.004, .084]); P = np.stack([cc_[0] + .046 * (1 - s) * np.sin(a)[:, None], cc_[1] + .046 * (1 - s) * np.cos(a)[:, None], cc_[2] + .118 * s + 0 * a[:, None]], -1); m.grid(P); [t.ball(cc_ + [0, 0, .118] + .008 * np.array([np.cos(q * 2.4) * np.sin(q), np.sin(q * 2.4) * np.sin(q), np.cos(q)]), .0062, 1, 6) for q in np.linspace(0, 3, 12)]; t.tube(P[:, 0] + [0, 0, .001], .0028, 1, 8, True); hat('partyhat', m, t, lambda th, ph: np.where(ph > D(66), form(th, ph) + .012, 0), col='#5b3f8c')
# visor
m, t = M(), M(); mid = rim(24, 16, 6); band(m, mid, .17, .0125, .003); peak(m, lambda th: mid(th) - .10, .0145, .080, D(58), .016, 1.0, .010); hat('visor', m, t, ring_fit(mid, .17, .0085), col='#1f6f7a')
# bands that go over the top: cat ears, ear muffs
def over(m, tilt, pad, w1, w2, end=97, n=44):
    e = np.linspace(-1, 1, n) * D(end); q = np.stack([np.sin(e), -tilt * np.cos(e), np.cos(e)], -1); q /= np.linalg.norm(q, axis=1, keepdims=True); a, b = np.arctan2(q[:, 0], q[:, 1]), np.arcsin(q[:, 2]); C = pt(a, b, form(a, b) + pad); m.tube(C, np.stack([np.full(n, w1), np.full(n, w2)], 1), 1.0, 12, flat=np.array([0, 1., 0])); return C
over_fit = lambda tilt, w, pad: lambda th, ph: np.where((np.abs(np.arcsin(np.clip(np.cos(ph) * np.cos(th) + tilt * np.sin(ph), -1, 1))) < w) & (ph > -.05), form(th, ph) + pad, 0)
m, t = M(), M(); C = over(m, .08, .0185, .0026, .0062)
for sd in (1, -1):
    b = C[22 + sd * 9]; o = (b - CEN) / np.linalg.norm(b - CEN); v = np.linspace(0, 1, 14); a = np.linspace(0, 2 * PI, 28, endpoint=False); sidev = np.cross(o, [0, 1., 0]); w = .021 * (1 - v) ** .72
    for q, k, dy in ((m, 1, 0), (t, .66, -.0042)): q.grid(b - o * .004 + sidev * (np.cos(a)[:, None] * w * k)[..., None] + np.array([0, 1., 0]) * (np.sin(a)[:, None] * w * .28 * k + dy * (1 - v * .5))[..., None] + o * (v * .040 * (1 if k == 1 else .84) + (0 if k == 1 else .003))[None, :, None])
hat('catears', m, t, over_fit(.08, .10, .0145), col='#2a2a33')
m, t = M(), M(); over(m, 0, .0215, .0030, .0070, 90)
for sd in (1, -1):
    c_ = CEN + [sd * .078, .002, -.008]; m.ball(c_, .0235, .8, 14, (.45, 1, 1)); R_ = np.random.default_rng(4)
    for k in range(150): z_ = 1 - 2 * (k + .5) / 150; q_ = k * 2.39996; u_ = np.array([z_ * .62, np.sqrt(1 - z_ * z_) * np.cos(q_), np.sqrt(1 - z_ * z_) * np.sin(q_)]); t.ball(c_ + u_ * .0245, .0052 + .0014 * R_.random(), .8 + .2 * R_.random(), 4)
hat('earmuffs', m, t, lambda th, ph: np.where((np.abs(np.arcsin(np.clip(np.cos(ph) * np.cos(th), -1, 1))) < .10) & (ph > .1), form(th, ph) + .0165, 0), col='#5a4038')
# hair clips and a big bow at the back
m, t = M(), M()
for k, (a, b) in enumerate(((2.25, .72), (2.18, .56), (2.10, .40))): q0_ = pt(a, b, form(a, b) + .0235); q1_ = pt(a - .42, b - .05, form(a - .42, b - .05) + .0235); s = np.linspace(0, 1, 10)[:, None]; m.tube(q0_ * (1 - s) + q1_ * s, np.stack([np.full(10, .0014), np.full(10, .0034)], 1), 1, 8); t.ball(q0_, .0045, 1, 8, (1, 1, 1))
hat('hairclips', m, t, lambda th, ph: np.where((np.abs(th - 1.95) < .35) & (np.abs(ph - .55) < .3), form(th, ph) + .0205, 0), col='#d8a437')
m, t = M(), M(); b0 = pt(0, .30, form(0, .30) + .024)
for sd in (1, -1):
    s = np.linspace(0, 1, 18); m.tube(np.stack([b0[0] + sd * .052 * np.sin(s * PI * .96), b0[1] + .006 + .004 * np.sin(s * PI), b0[2] + .020 * np.sin(s * 2 * PI) - .004 * s], -1), np.stack([np.full(18, .0030), .0135 * (.55 + .45 * np.sin(s * PI))], 1), 1, 12, flat=np.array([0, 1., 0])); m.tube(np.stack([b0[0] + sd * (.006 + .026 * s), b0[1] + .006 + .010 * np.sin(s * 2), b0[2] - .066 * s], -1), np.stack([np.full(18, .0018), .012 * (.6 + .4 * s)], 1), .9, 10, flat=np.array([0, 1., 0]))
m.ball(b0 + [0, .009, 0], .0095, .9, 10, (1.1, .8, 1)); hat('backbow', m, t, lambda th, ph: np.where((np.abs(th) < .28) & (np.abs(ph - .30) < .22), form(th, ph) + .021, 0), col='#8c2438')

def smooth_normals(P, F):
    _, i = np.unique(np.round(P, 6), axis=0, return_inverse=True); i = i.ravel(); n = np.zeros((i.max() + 1, 3)); f = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for k in range(3): np.add.at(n, i[F[:, k]], f)
    return n[i]
def orient(P, F):
    """Faces out: decided part by part from the signed distance to the part's middle is wrong for thin shells, so the game draws both sides."""
    return F
gt = np.linspace(-PI, PI, FT, endpoint=False); gp = np.linspace(-PI / 2, PI / 2, FP); GA, GB = np.meshgrid(gt, gp, indexing='ij')
def fit_grid(fn, spring=.115):
    g = fn(GA, GB); on = g > 0; dirs = pt(GA, GB, np.ones_like(GA)) - CEN; Q = dirs[on]; R = g[on]; d = dirs.reshape(-1, 3) @ Q.T; i = d.argmax(1); ang = np.arccos(np.clip(d[np.arange(len(d)), i], -1, 1)).reshape(g.shape); lim = np.where(on, g, R[i].reshape(g.shape) + np.maximum(0, ang - D(5 if spring < .2 else 1)) * spring); return lim, on
def cloth_uv(P):
    q = P - CEN; a = np.abs(np.arctan2(q[:, 0], q[:, 1])); rr = np.hypot(q[:, 0], q[:, 1]); return np.stack([a * 6 / PI * 1.0, (q[:, 2] - .55 * np.maximum(0, .075 - rr) * -1 - .6 * np.maximum(0, rr - .08)) * 26], 1).astype(np.float32)
def ship(ID, parts, fn, mode, col):
    lim, on = fit_grid(fn, BANDS.get(ID, .115)); g = G(); prims = []
    for k, (P, F, C) in enumerate(parts):
        N_ = unit(smooth_normals(P, F)); cc = np.clip(np.c_[C, np.ones(len(C))] * 255, 0, 255).astype(np.uint8); prims.append({'attributes': {'POSITION': g.acc(toh(P), 5126, 'VEC3', 34962, True), 'NORMAL': g.acc(N_, 5126, 'VEC3', 34962), 'COLOR_0': g.acc(cc, 5121, 'VEC4', 34962, norm=True), 'TEXCOORD_0': g.acc(cloth_uv(P), 5126, 'VEC2', 34962)}, 'indices': g.acc(F.astype(np.uint32).ravel(), 5125, 'SCALAR', 34963), 'material': 0})
    write(f'{OUT}/hat_{ID}.glb', g, [{'name': 'Hat_' + ID, 'mesh': 0}], {'name': 'Hat', 'primitives': prims}, None, None, None, None, {'mode': mode, 'color': col, 'parts': len(prims), 'center': toh(CEN[None])[0].tolist(), 'grid': [FT, FP], 'fit': np.round(lim * T[1], 4).ravel().tolist(), 'on': on.astype(int).ravel().tolist(), 'skull': np.round(form(GA, GB) * T[1], 4).ravel().tolist()})
for ID, (m, t, fn, mode, col) in HATS.items(): ship(ID, [m.out()] + ([t.out()] if t.k else []), fn, mode, col)
