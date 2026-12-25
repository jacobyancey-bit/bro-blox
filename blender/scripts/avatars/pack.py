"""Writes the game GLBs: bodies on the shared skeleton, heads that sit on its Head joint. System Python.
args: work_dir figures.json out_dir"""
import sys, json, struct, io, numpy as np
import os
from scipy import ndimage as ndi
from PIL import Image, ImageFilter
from scipy.sparse import csr_matrix
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(__file__))
from face import FACE, MORPHS, morphs, patches
from shoes import shoe, normals, ankle, ramp, BEND
from ground import lowest
from neck import neck_polar, neck_normal, AXY
W, J, OUT = sys.argv[1:4]
CFG = json.load(open(J))
raw = open('public/packs/animations/UAL1_Standard.glb', 'rb').read(); L = struct.unpack('<I', raw[12:16])[0]; U = json.loads(raw[20:20 + L]); N = U['nodes']; raw_ual = raw[28 + L:]
def q2m(q):
    x, y, z, w = q; return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
def m2q(m):
    t = np.trace(m)
    if t > 0: s = np.sqrt(t + 1) * 2; q = [(m[2,1]-m[1,2])/s, (m[0,2]-m[2,0])/s, (m[1,0]-m[0,1])/s, s/4]
    else:
        i = int(np.argmax(np.diag(m))); j, k = (i+1) % 3, (i+2) % 3; s = np.sqrt(1 + m[i,i] - m[j,j] - m[k,k]) * 2; q = [0]*4; q[i] = s/4; q[j] = (m[j,i]+m[i,j])/s; q[k] = (m[k,i]+m[i,k])/s; q[3] = (m[k,j]-m[j,k])/s
    q = np.array(q); return q / np.linalg.norm(q)
def swing(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); v = np.cross(a, b); c = a @ b
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)
par = {c: i for i, n in enumerate(N) for c in n.get('children', [])}; name = {n.get('name'): i for i, n in enumerate(N)}
WR, WP = {}, {}
def world(i):
    if i in WR: return
    n = N[i]; r, t = q2m(n.get('rotation', [0, 0, 0, 1])), np.array(n.get('translation', [0, 0, 0]), float); s = np.array(n.get('scale', [1, 1, 1]), float)
    assert np.allclose(s, 1, atol=1e-3), (n['name'], s)
    if i in par: world(par[i]); WR[i] = WR[par[i]] @ r; WP[i] = WP[par[i]] + WR[par[i]] @ t
    else: WR[i], WP[i] = r, t
for i in range(len(N)): world(i)
BONES = ['root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'] + [f'{b}_{t}' for t in 'lr' for b in ('clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball')]
AIM = {f'{a}_{t}': f'{b}_{t}' for t in 'lr' for a, b in (('clavicle', 'upperarm'), ('upperarm', 'lowerarm'), ('lowerarm', 'hand'), ('hand', 'tip'), ('thigh', 'calf'), ('calf', 'foot'), ('foot', 'ball'))}
gl = lambda p: np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1)
u = lambda n: WP[name[n]]
LEG = np.linalg.norm(u('thigh_l') - u('calf_l')) + np.linalg.norm(u('calf_l') - u('foot_l'))
class G:
    def __init__(s): s.b = bytearray(); s.v = []; s.a = []
    def add(s, d, tgt=None):
        while len(s.b) % 4: s.b += b'\0'
        s.v.append({'buffer': 0, 'byteOffset': len(s.b), 'byteLength': len(d), **({'target': tgt} if tgt else {})}); s.b += d; return len(s.v) - 1
    def acc(s, a, ct, ty, tgt=None, mm=False, norm=False):
        s.a.append({'bufferView': s.add(a.tobytes(), tgt), 'componentType': ct, 'count': len(a), 'type': ty, **({'min': a.min(0).tolist(), 'max': a.max(0).tolist()} if mm else {}), **({'normalized': True} if norm else {})}); return len(s.a) - 1
def sparse(g, D):
    i = np.where(np.abs(D).max(1) > 1e-6)[0]; a = {'componentType': 5126, 'count': len(D), 'type': 'VEC3', 'min': np.minimum(D.min(0), 0).tolist(), 'max': np.maximum(D.max(0), 0).tolist(), 'sparse': {'count': len(i), 'indices': {'bufferView': g.add(i.astype(np.uint32).tobytes()), 'componentType': 5125}, 'values': {'bufferView': g.add(D[i].astype(np.float32).tobytes())}}}
    g.a.append(a); return len(g.a) - 1
HOLD = {}
def seat(P, w, names, J):
    """Sitting: the hips fill out behind and below, where a bent leg would otherwise leave them flat."""
    hip = (J['thigh_l'] + J['thigh_r']) / 2; cx = abs(J['thigh_l'][0]); D = np.zeros_like(P); core = sum(w[:, names.index(n)] for n in ('pelvis', 'spine_01', 'thigh_l', 'thigh_r') if n in names)
    back = np.clip((P[:, 1] - hip[1]) / .05, 0, 1); back = back * back * (3 - 2 * back); g = sum(np.exp(-((P[:, 0] - s * cx * .85) / .048) ** 2 - ((P[:, 2] - hip[2] + .022) / .044) ** 2) for s in (1, -1)) * back * np.clip(core, 0, 1)
    D[:, 1] = .022 * g; D[:, 2] = -.012 * g; return D
def curl(P, w, names, J, t):
    """Fingers wrapped round a handle: they bend toward the palm past the knuckles, and the thumb comes over them."""
    m = w[:, names.index('hand_' + t)] > .55; h, tip = J['hand_' + t], J['tip_' + t]; a = tip - h; D = np.zeros_like(P); q = P[m] - h; a = a / np.linalg.norm(a); s = q @ a; L = np.percentile(s, 99); f = s > .45 * L; r = q - s[:, None] * a; r0 = r[(s > .15 * L)].mean(0); _, _, V = np.linalg.svd(r[s > .15 * L] - r0, full_matrices=False)
    V = np.array([v - (v @ a) * a for v in V[:2]]); b = V[0] / np.linalg.norm(V[0]); n = np.cross(a, b); n *= np.sign(-n[0] * (1 if t == 'l' else -1)) or 1; b *= np.sign(-b[1]) or 1  # n into the palm, b toward the thumb (forward)
    u, z = (r - r0) @ b, (r - r0) @ n; wide = np.percentile(np.abs(u[(s > .75 * L)]), 95) if (s > .75 * L).sum() > 5 else .012; thumb = np.clip((u - wide * 1.12) / (wide * .35), 0, 1) * np.clip((s / L - .08) / .15, 0, 1); s0, R = .50 * L, .0165
    p = np.maximum(s - s0, 0) / R; p = np.minimum(p, 3.0); far = np.maximum(s - s0 - 3.0 * R, 0); c = s0 + R * np.sin(p); s1 = np.where(s > s0, c - z * np.sin(p) + far * np.cos(p), s); z1 = np.where(s > s0, R * (1 - np.cos(p)) + z * np.cos(p) + far * np.sin(p), z)
    HOLD[t] = (h + a * s0 + r0 + n * R, a, b, n)  # the middle of the hole the closed fingers make, and which way they point
    # thumb: folds across under the fingers
    th = 1.15; u0 = wide * .9; ut, zt = u0 + (u - u0) * np.cos(th) - z * np.sin(th) * .3, z + (u - u0) * np.sin(th); st = s + .15 * L * np.clip((u - u0) / .03, 0, 1)
    U1, Z1, S1 = u * (1 - thumb) + ut * thumb, z1 * (1 - thumb) + zt * thumb, s1 * (1 - thumb) + st * thumb; k = w[m, names.index('hand_' + t)][:, None]; D[m] = ((S1 - s)[:, None] * a + (U1 - u)[:, None] * b + (Z1 - z)[:, None] * n) * k; print('  grip', t, 'hand', round(L, 4), 'wide', round(float(wide), 4), 'thumb', int((thumb > .5).sum())); return D
def hsv(im):
    a = np.asarray(im.convert('HSV')).astype(float); return a[..., 0] * 360 / 255, a[..., 1] / 255, a[..., 2] / 255
def skin_mask(im):
    h, s, v = hsv(im); return ((h > 6) & (h < 36) & (s > .13) & (s < .6) & (v > .5)).astype(np.uint8) * 255
def raster(F, UV, val, size=1024):
    from PIL import ImageDraw
    m = Image.new('L', (size, size)); d = ImageDraw.Draw(m)
    for t, x in zip(UV, val):
        if x: d.polygon([(p[0] * size, (1 - p[1]) * size) for p in t], fill=255, outline=255)
    return np.asarray(m)
def posmap(F, UV, S, size=1024):
    """Where each painted texel sits on the body."""
    M = np.full((size, size, 3), np.nan)
    for f, t in zip(F, UV):
        q = np.stack([t[:, 0] * size - .5, (1 - t[:, 1]) * size - .5], 1); lo = np.maximum(np.floor(q.min(0)).astype(int) - 1, 0); hi = np.minimum(np.ceil(q.max(0)).astype(int) + 2, size); x, y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1]))
        a, b, c = q; det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(det) < 1e-9 or not x.size: continue
        u_ = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / det; v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / det; w = 1 - u_ - v; e = 1.5 / max(np.sqrt(abs(det)), 1); m = (u_ > -e) & (v > -e) & (w > -e); bc = np.clip(np.stack([u_[m], v[m], w[m]], 1), 0, 1); M[y[m], x[m]] = (bc / bc.sum(1, keepdims=True)) @ S[f]
    return M
HEM = {'jacket': .522, 'tee': .532, 'tee_f': .545, 'leather': .505, 'pilot': .440, 'police': .505}
def trousers(ID, P, F, UV, w, names, col):
    """Which cloth is trousers: below the hem of the top, settled by colour right at the edge."""
    hem = HEM.get(ID) or HEM[ID.replace('_f', '')]; arm = w[:, [i for i, n in enumerate(names) if n.startswith(('upperarm', 'lowerarm', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky'))]].sum(1)[F].max(1) > .3
    z = P[F][..., 2]; low = raster(F, UV, (z.max(1) < hem - .02) & ~arm) > 0; near = (z.max(1) >= hem - .02) & (z.min(1) < hem + .025) & ~arm; M = posmap(F[near], UV[near], P); m = low.astype(float); ok = ~np.isnan(M[..., 0]); h = M[..., 2]
    top = np.median(col[raster(F, UV, (z.min(1) > hem + .02) & (z.max(1) < hem + .08) & ~arm & (P[F][..., 1].mean(1) > 0)) > 0].astype(float), 0); leg = np.median(col[raster(F, UV, (z.min(1) > .3) & (z.max(1) < .4) & ~arm) > 0].astype(float), 0)
    c = np.asarray(Image.fromarray(col).filter(ImageFilter.GaussianBlur(1.2))).astype(float); far = np.linalg.norm(top - leg); byc = np.linalg.norm(c - leg, axis=2) < np.linalg.norm(c - top, axis=2)
    p = h < hem; e = np.abs(h - hem) < .018
    if far > 22: p = np.where(e, byc, p)
    m[ok] = p[ok]; print('  trousers', ID, 'colour step', round(float(far)), 'texels', int(m.sum()))
    im = Image.fromarray((m * 255).astype(np.uint8)); return np.asarray(im.filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(.8)))
def neckline(col, sm, M):
    """One clean, smooth line where the neck meets the cloth, and no skin colour spilled onto the cloth."""
    a = np.asarray(col).astype(float).copy(); sm = sm.copy(); ok = ~np.isnan(M[..., 0]); yx = np.argwhere(ok); S = M[ok]; r, tgt, _ = neck_polar(S, NECK); near = (S[:, 2] > .715) & (S[:, 2] < .85) & (np.hypot(S[:, 0], S[:, 1] - AXY) < .095); yx, S, r, tgt = yx[near], S[near], r[near], tgt[near]
    if len(S) < 400: return col, sm, None, None
    sk = sm[yx[:, 0], yx[:, 1]] > 0; sk &= sk[cKDTree(S).query(S, k=40)[1]].mean(1) > .55; th = np.arctan2(S[:, 0], AXY - S[:, 1]); B = 90; bi = ((th + np.pi) / (2 * np.pi) * B).astype(int) % B; line = np.array([np.percentile(S[sk & (bi == i)][:, 2], 8) if (sk & (bi == i)).sum() > 12 else np.nan for i in range(B)]); good = ~np.isnan(line)
    if good.sum() < 20: return col, sm, None, None
    line = np.interp(np.arange(B), np.where(good)[0], line[good], period=B); line = ndi.median_filter(line, 7, mode='wrap'); line = ndi.gaussian_filter1d(line, 2.5, mode='wrap'); L = np.interp(((th + np.pi) / (2 * np.pi) * B - .5), np.arange(B), line, period=B)
    lum = a[yx[:, 0], yx[:, 1]].mean(1); inner = r < tgt + .0035; toskin = ~sk & inner & (S[:, 2] > L) & ((lum > 60) | (r < tgt + .0022)) & (cKDTree(S[sk]).query(S)[0] < .006); tocloth = (sm[yx[:, 0], yx[:, 1]] > 0) & ((S[:, 2] <= L) | ~sk)
    cl = ~sk & (S[:, 2] < L + .002) & (lum > 60); hs, ss, _v = hsv(Image.fromarray(a[yx[:, 0], yx[:, 1]][None].astype(np.uint8))); red = (((hs[0] < 40) | (hs[0] > 335)) & (ss[0] > .07)); clean = cl & ~red
    a[yx[toskin][:, 0], yx[toskin][:, 1]] = SKIN; sm[yx[toskin][:, 0], yx[toskin][:, 1]] = 255
    dye = None
    if clean.sum() > 50:
        t = cKDTree(S[clean]); src = a[yx[clean][:, 0], yx[clean][:, 1]]; spill = tocloth | (~sk & red & ~toskin & (lum > 50)); d_, i_ = t.query(S[spill], k=8); a[yx[spill][:, 0], yx[spill][:, 1]] = src[i_].mean(1); sm[yx[spill][:, 0], yx[spill][:, 1]] = 0
        lc = lum[clean]; best = np.where(clean)[0][np.argsort(np.abs(lc - np.percentile(lc, 60 if np.percentile(lc, 95) < 170 else 92)))[:40]]; dye = yx[best[np.argmin(np.abs(S[best][:, 2] - L[best]))]]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), sm, line, dye
def collar(line, dye, back, cKD, P, jt, ww, S, inside):
    """A ribbed edge along the neckline of a T-shirt."""
    B = len(line); th = (np.arange(B) + .5) / B * 2 * np.pi - np.pi; dr = lambda z: np.stack([np.sin(th) * .05, AXY - np.cos(th) * .05, z], 1); rt = neck_polar(dr(line), NECK)[1]; sr, st = np.hypot(S[:, 0], S[:, 1] - AXY), np.arctan2(S[:, 0], AXY - S[:, 1])
    for q in range(B): m = (np.abs(np.angle(np.exp(1j * (st - th[q])))) < .09) & (np.abs(S[:, 2] - line[q] + .001) < .005) & (sr < rt[q] + .014); rt[q] = max(rt[q], np.percentile(sr[m], 80)) if m.sum() > 1 else rt[q]
    rt = ndi.gaussian_filter1d(ndi.maximum_filter1d(rt, 3, mode='wrap'), 2, mode='wrap') - .010 * inside * np.clip((np.abs(th) - 1.5) / .5, 0, 1); a = np.arange(10) * np.pi / 5; V = np.stack([np.stack([np.sin(th) * (rt + .0010 + .0034 * np.cos(q)), AXY - np.cos(th) * (rt + .0010 + .0034 * np.cos(q)), line - .0014 + .0052 * np.sin(q)], 1) for q in a], 1); n = np.stack([np.stack([np.sin(th) * np.cos(q), -np.cos(th) * np.cos(q), 0 * th + np.sin(q) * .7], 1) for q in a], 1)
    i, j = np.meshgrid(np.arange(B), np.arange(10), indexing='ij'); A, C, D, E = i * 10 + j, (i + 1) % B * 10 + j, (i + 1) % B * 10 + (j + 1) % 10, i * 10 + (j + 1) % 10; F = np.stack([A, C, D, A, D, E], -1).reshape(-1, 3); V, n = V.reshape(-1, 3), n.reshape(-1, 3)
    if (np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]) * n[F[:, 0]]).sum() < 0: F = F[:, ::-1]
    q = back(V).astype(np.float32); c = cKD(P).query(back(np.repeat(np.stack([np.sin(th) * rt, AXY - np.cos(th) * rt, line], 1), 10, 0)))[1]; m = gl(n); return q, (m / np.linalg.norm(m, axis=1, keepdims=True)).astype(np.float32), np.tile([(dye[1] + .5) / 1024, 1 - (dye[0] + .5) / 1024], (len(q), 1)), jt[c], ww[c], (F + len(P)).astype(np.uint32).ravel()
def unify(P, F, UV, NN, extra=()):
    k = np.concatenate([P[F.ravel()], UV.reshape(-1, 2), NN.reshape(-1, 3)], 1); _, i, inv = np.unique(np.round(k, 4), axis=0, return_index=True, return_inverse=True)
    return F.ravel()[i], UV.reshape(-1, 2)[i], NN.reshape(-1, 3)[i], inv.ravel().astype(np.uint32)
def write(path, g, nodes, mesh, skin, col, nrm, mask, extras):
    ims = []
    for im, f in () if col is None else ((col, 'JPEG'), (nrm, 'JPEG'), (mask, 'PNG')):
        b = io.BytesIO(); im.save(b, f, **({'quality': 90} if f == 'JPEG' else {'optimize': True})); ims.append({'bufferView': g.add(b.getvalue()), 'mimeType': 'image/' + f.lower()})
    j = {'asset': {'version': '2.0', 'generator': 'hearth-avatars'}, 'extensionsUsed': [], 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': nodes, 'meshes': mesh if isinstance(mesh, list) else [mesh], 'accessors': g.a, 'bufferViews': g.v,
         'images': ims, 'samplers': [{'magFilter': 9729, 'minFilter': 9987}], 'textures': [{'source': i, 'sampler': 0} for i in range(3)],
         # the tint mask rides in the emissive slot with a zero factor: R skin, G hair, B clothes
         'materials': [{'name': 'Avatar', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': .82}, 'normalTexture': {'index': 1, 'scale': .7}, 'emissiveTexture': {'index': 2}, 'emissiveFactor': [0, 0, 0], 'doubleSided': True}] + ([{'name': 'Shoes', 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': extras['gloss']}, 'doubleSided': True}] if 'gloss' in extras else []),
         **({'skins': [skin]} if skin else {}), 'extras': extras}
    del j['extensionsUsed']
    if col is None: [j.pop(q) for q in ('images', 'samplers', 'textures')]; j['materials'] = [{'name': 'Hair', 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': .55}, 'doubleSided': True}]
    while len(g.b) % 4: g.b += b'\0'
    j['buffers'] = [{'byteLength': len(g.b)}]; t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4)
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(t) + len(g.b)) + struct.pack('<I4s', len(t), b'JSON') + t + struct.pack('<I4s', len(g.b), b'BIN\0') + bytes(g.b))
    print(path, len(extras.get('balls', [])), round((28 + len(t) + len(g.b)) / 1e6, 2), 'MB')
SKIN = np.array([246, 205, 182.])
def even_skin(im, m):
    """Moves this figure's skin to the shared tone, so hands, neck and face always match."""
    a = np.asarray(im.convert('RGB')).astype(float); s = m > 0
    if s.sum() > 500: a[s] = np.clip(a[s] * (SKIN / np.median(a[s], 0)), 0, 255)
    return Image.fromarray(a.astype(np.uint8))
NECK = np.load(f'{W}/r/neck.npy'); BOD = {**CFG['bodies'], **{k + '_f': {**v, 'tex': k} for k, v in CFG['bodies'].items() if k + '_f' not in CFG['bodies']}}
HIDE = 9
BOD = {k: v for k, v in BOD.items() if not k.endswith('_f_f')}
for ID, c in sorted(BOD.items(), key=lambda q: q[0] != 'tee'):
    d = dict(np.load(f'{W}/r/{ID}.npz')); w = np.load(f'{W}/r/{ID}_w.npz')
    w = dict(w); W_ = w['W'].copy(); nm_ = list(w['names']); w['JP'] = w['JP'].copy(); FL_ = c['floor'] / 100
    for t, sg in (('l', 1), ('r', -1)):  # the ankle bends where a person's does, and trouser or skin above it follows the shin
        ji = list(w['joints']).index('foot_' + t); was = w['JP'][ji].copy(); w['JP'][ji], FOOT, KIND = ankle(ID, d['P'].astype(float), FL_, sg, was); print('  ankle', ID, t, 'moved', np.round((w['JP'][ji] - was) / FOOT, 2))
        z_ = (d['P'][:, 2] - FL_) / FOOT; m = (d['P'][:, 0] * sg > 0) & (z_ < .9); a_ = ramp(z_[m], *BEND[KIND][0]); W_[m] = 0; W_[m, nm_.index('calf_' + t)] = a_; W_[m, nm_.index('foot_' + t)] = 1 - a_
    JP_ = dict(zip(w['joints'], w['JP'])); SV, SF, SC, SB, SS, P1, low_, sty, BW_ = shoe(ID, d['P'].astype(float), c['floor'] / 100, [JP_['foot_l'], JP_['foot_r']])
    q_ = ~np.isnan(BW_); W_[q_] = 0
    for t, sg in (('l', 1), ('r', -1)): m = q_ & (d['P'][:, 0] * sg > 0); W_[m, nm_.index('ball_' + t)] = BW_[m]; W_[m, nm_.index('foot_' + t)] = 1 - BW_[m]
    w['W'] = W_
    fz_ = d['P'][d['F']][..., 2].max(1) - c['floor'] / 100; keep = ~(low_[d['F']].any(1) if 'tuck' in sty else low_[d['F']].all(1))
    if sty.get('under'):  # what is left of the sculpted shoe is told from the trousers by its colour
        im_ = np.asarray(Image.open(f'{W}/r/{c.get("tex", ID)}_col.png').convert('RGB').resize((1024, 1024))).astype(float).max(2); uv_ = d['UV'].reshape(-1, 3, 2); smp = np.stack([im_[np.clip(((1 - q[:, 1]) * 1023).astype(int), 0, 1023), np.clip((q[:, 0] * 1023).astype(int), 0, 1023)] for q in [uv_.mean(1)] + [uv_[:, h] * .7 + uv_.mean(1) * .3 for h in range(3)]]).max(0); leg_ = (fz_ > .12) & (fz_ < .25); keep &= ~((fz_ < .10) & (smp > np.percentile(smp[leg_], 90) + max(4, .9 * (np.percentile(smp[leg_], 90) - np.percentile(smp[leg_], 50))))); rgb_ = np.asarray(Image.open(f'{W}/r/{c.get("tex", ID)}_col.png').convert('RGB').resize((1024, 1024))).astype(float); q = uv_.mean(1); hue = rgb_[np.clip(((1 - q[:, 1]) * 1023).astype(int), 0, 1023), np.clip((q[:, 0] * 1023).astype(int), 0, 1023)]; hue = hue[:, 2] - hue[:, 1]; hm_ = np.median(hue[leg_]); keep &= ~((fz_ < .07) & (hue < hm_ * .45)) if hm_ > 8 else True; print('  trousers', hm_, np.percentile(smp[leg_], [10, 50, 90]), 'dropped', (~keep).sum())
    if sty.get('under'):  # a clean straight hem that covers the top of the shoe
        hem_ = {'dress': .33, 'sneaker': .41}[KIND] * FOOT; cz_ = d['P'][d['F']][..., 2] - FL_; lost = ~keep & (cz_.mean(1) > hem_); print('  hem', round(hem_, 3), 'old shoe left above it', lost.sum(), np.round(np.percentile(cz_.mean(1)[lost], [50, 90, 100]) / FOOT, 2) if lost.any() else '')
        keep = cz_.max(1) > hem_ + 1e-6; keep &= ~(lost & (cz_.mean(1) < hem_ * 1.02)); vz = P1[:, 2] - FL_; on = np.zeros(len(P1), bool); on[d['F'][keep].ravel()] = True; m = on & (d['P'][:, 2] - FL_ < hem_ + .004) ; P1 = P1.copy(); P1[m] = d['P'][m]; P1[m, 2] = FL_ + hem_ - .002
    d['P'] = P1.astype(d['P'].dtype); nF = len(d['F']); d['UV'], d['N'] = d['UV'].reshape(nF, 3, 2)[keep], d['N'].reshape(nF, 3, 3)[keep]; d['F'] = d['F'][keep]
    Q = dict(zip(w['joints'], gl(w['JP'])))
    k = LEG / (np.linalg.norm(Q['thigh_l'] - Q['calf_l']) + np.linalg.norm(Q['calf_l'] - Q['foot_l']))
    if ID == 'tee': TEE = (Q['Head'].copy(), k, w['JP'][list(w['joints']).index('Head')])
    fl = np.array([0, c['floor'] / 100, 0]); off = np.array([0, 0, Q['pelvis'][2]]) 
    pos = lambda p: (p - fl - off) * k
    Q = {a: pos(b) for a, b in Q.items()}; Q['root'] = np.zeros(3)
    S, R = {}, {}
    for b in BONES:
        i = name[b]; pa = N[par[i]]['name']; s0 = S.get(pa, np.eye(3)); s = s0
        if b in AIM:
            t = AIM[b]; du = (u(t) - u(b)) if not t.startswith('tip') else (u(f'middle_01_{b[-1]}') - u(b)); s = swing(s0 @ du, Q[t] - Q[b]) @ s0
            if b.startswith('foot'): s = s0 if False else s
        S[b] = s; R[b] = s @ WR[i]
    nodes = [{'name': 'Avatar', 'children': [1, 2 + len(BONES) - 1]}]; 
    for b in BONES:
        i = name[b]; pa = N[par[i]]['name']; root = b == 'root'; pr, pp = (np.eye(3), np.zeros(3)) if root else (R[pa], Q[pa])
        nodes.append({'name': b, 'translation': (pr.T @ (Q[b] - pp)).tolist(), 'rotation': m2q(pr.T @ R[b]).tolist(), 'children': [1 + BONES.index(x) for x in BONES if N[par[name[x]]]['name'] == b]})
    for n in nodes:
        if not n.get('children'): n.pop('children', None)
    nodes.append({'name': 'Body', 'mesh': 0, 'skin': 0}); nodes.append({'name': 'Shoes', 'mesh': 1, 'skin': 0}); nodes[0]['children'] = [1, len(nodes) - 2, len(nodes) - 1]
    vi, uv, nn, idx = unify(d['P'], d['F'], d['UV'], d['N'])
    g = G(); P = pos(gl(d['P']))[vi].astype(np.float32); NN = gl(nn); NN = (NN / np.maximum(np.linalg.norm(NN, axis=1, keepdims=True), 1e-6)).astype(np.float32)
    WW = w['W'][vi]; nm = [n for n in w['names']]; o = np.argsort(-WW, 1)[:, :4]; jt = np.array([BONES.index(n) for n in nm], np.uint8)[o]; ww = np.take_along_axis(WW, o, 1).astype(np.float32); ww /= ww.sum(1, keepdims=True); jt[ww == 0] = 0
    ib = np.stack([np.linalg.inv(np.block([[R[b], Q[b][:, None]], [np.zeros((1, 3)), np.ones((1, 1))]])).T for b in BONES]).astype(np.float32).reshape(-1, 16)
    col = Image.open(f'{W}/r/{c.get("tex", ID)}_col.png').convert('RGB'); nrm = Image.open(f'{W}/r/{c.get("tex", ID)}_nrm.png').convert('RGB'); sm = skin_mask(col)
    # fit the collar round the shared neck: cloth outside it, the sculpt's own neck stump inside it
    raw = d['P'][vi]; S = (raw - w['JP'][list(w['joints']).index('Head')]) * k / TEE[1] + TEE[2]; dark = sm[np.clip(((1 - uv[:, 1]) * 1023).astype(int), 0, 1023), np.clip((uv[:, 0] * 1023).astype(int), 0, 1023)] > 0
    near = (S[:, 2] > .75) & (np.hypot(S[:, 0], S[:, 1] - AXY) < .075); r, tgt, _ = neck_polar(S, NECK); top = np.clip((S[:, 2] - .755) / .02, 0, 1)
    ci = np.where(near & ~dark)[0]; dist, ni = cKDTree(S[ci]).query(S, k=6); wt = 1 / (dist + 1e-4); push = np.where(near & ~dark, np.maximum(0, tgt + .001 - r), 0); own = r + np.where(dark, (push[ci][ni] * wt).sum(1) / wt.sum(1), push)
    b = np.clip((dist[:, 0] - .002) / .007, 0, 1) * dark; b = b * b * (3 - 2 * b); hi = np.clip((S[:, 2] - .826) / .008, 0, 1)
    want = own * (1 - b) + np.minimum(own, tgt * (.985 - .25 * hi)) * b; f = np.where(near, 1 + top * (want / np.maximum(r, 1e-6) - 1), 1)
    m = (near * dark * np.clip(dist[:, 0] / .006, 0, 1) * top)[:, None]; NN = (NN * (1 - m) + gl(neck_normal(S)) * m); NN = (NN / np.maximum(np.linalg.norm(NN, axis=1, keepdims=True), 1e-6)).astype(np.float32)
    dx = np.stack([S[:, 0] * (f - 1), (S[:, 1] - AXY) * (f - 1), 0 * f], 1) * TEE[1]; P = (P + gl(dx)).astype(np.float32)
    if 'tuck' in sty:  # the sculpted boot tops become trouser cloth
        fz = d['P'][d['F']][..., 2] - c['floor'] / 100; zone = raster(d['F'], d['UV'], fz.min(1) < sty['tuck'] + .02) > 0; ref = raster(d['F'], d['UV'], (fz.min(1) > .20) & (fz.max(1) < .30)) > 0; a = np.asarray(col).copy(); l = a.mean(2); t_ = np.median(a[ref], 0); a[zone & (l < t_.mean() * .8)] = t_; col = Image.fromarray(a)
    if ID.startswith('leather'):  # red light from the statue's hair on the collar
        h, sa, v = hsv(col); a = np.asarray(col).copy(); r = ((h < 20) | (h > 330)) & (sa > .5) & (sm == 0); a[r] = (a[r].mean(1) * .4)[:, None].astype(np.uint8); col = Image.fromarray(a)
    cz = d['P'][d['F']]; nk = (raster(d['F'], d['UV'], (cz[..., 2].min(1) > .77) & (np.abs(cz[..., 0]).max(1) < .06)) > 0) & (sm > 0)
    col = even_skin(col, sm); S0 = (d['P'] - w['JP'][list(w['joints']).index('Head')]) * k / TEE[1] + TEE[2]; q_ = S0[d['F']]; pick = (q_[..., 2].max(1) > .713) & (np.hypot(q_[..., 0], q_[..., 1] - AXY).min(1) < .097); col, sm, line, dye = neckline(col, sm, posmap(d['F'][pick], d['UV'][pick], S0)); nk &= sm > 0; a = np.asarray(col).copy(); a[nk] = SKIN; col = Image.fromarray(a); legs = trousers(ID, d['P'].astype(float) - [0, 0, c['floor'] / 100], d['F'], d['UV'], w['W'], nm, np.asarray(col)); mask = Image.fromarray(np.stack([sm, np.minimum(legs, 255 - sm), 255 - sm], -1))
    sw = (P, NN, uv, jt, ww, idx); bodyP = P
    if ID.split('_')[0] in ('jacket', 'tee', 'leather') and dye is not None: jh = w['JP'][list(w['joints']).index('Head')]; e = collar(line, dye, lambda q: pos(gl((q - TEE[2]) * TEE[1] / k + jh)), cKDTree, P, jt, ww, S + dx / TEE[1], ID[:3] != 'tee'); P, NN, uv, jt, ww, idx = [np.concatenate([x_, y_.astype(x_.dtype)]) for x_, y_ in zip(sw, e)]
    if line is not None: HIDE = min(HIDE, line.min() - .003); print(ID, 'neckline', line.min().round(4), line.max().round(4))
    prim = {'attributes': {'POSITION': g.acc(P, 5126, 'VEC3', 34962, True), 'NORMAL': g.acc(NN, 5126, 'VEC3', 34962), 'TEXCOORD_0': g.acc(np.stack([uv[:, 0], 1 - uv[:, 1]], 1).astype(np.float32), 5126, 'VEC2', 34962), 'JOINTS_0': g.acc(jt, 5121, 'VEC4', 34962), 'WEIGHTS_0': g.acc(ww, 5126, 'VEC4', 34962)}, 'indices': g.acc(idx, 5125, 'SCALAR', 34963), 'material': 0}
    SP = pos(gl(SV)).astype(np.float32); SN = gl(normals(SV, SF)).astype(np.float32); sj = np.zeros((len(SP), 4), np.uint8); sw_ = np.zeros((len(SP), 4), np.float32)
    for q, t in enumerate('lr'): m = SS == q; sj[m, 0], sj[m, 1] = BONES.index('foot_' + t), BONES.index('ball_' + t); c_ = BEND[KIND][1][2] * ramp((SV[m, 2] - FL_) / FOOT, *BEND[KIND][1][:2]); sj[m, 2] = BONES.index('calf_' + t); sw_[m, 0], sw_[m, 1], sw_[m, 2] = (1 - SB[m]) * (1 - c_), SB[m] * (1 - c_), c_
    lin = np.where(SC <= .04045, SC / 12.92, ((SC + .055) / 1.055) ** 2.4).astype(np.float32)
    shoes = {'attributes': {'POSITION': g.acc(SP, 5126, 'VEC3', 34962, True), 'NORMAL': g.acc(SN, 5126, 'VEC3', 34962), 'COLOR_0': g.acc(lin, 5126, 'VEC3', 34962), 'JOINTS_0': g.acc(sj, 5121, 'VEC4', 34962), 'WEIGHTS_0': g.acc(sw_, 5126, 'VEC4', 34962)}, 'indices': g.acc(SF.astype(np.uint32).ravel(), 5125, 'SCALAR', 34963), 'material': 1}
    prim['targets'] = [{'POSITION': sparse(g, np.concatenate([(gl(curl(d['P'].astype(float), w['W'], nm, JP_, t)) * k)[vi], np.zeros((len(P) - len(vi), 3))]).astype(np.float32))} for t in 'lr'] + [{'POSITION': sparse(g, np.concatenate([(gl(seat(d['P'].astype(float), w['W'], nm, JP_)) * k)[vi], np.zeros((len(P) - len(vi), 3))]).astype(np.float32))}]
    hold = {t: [np.round(R['hand_' + t].T @ v, 5).tolist() for v in (pos(gl(HOLD[t][0])) - Q['hand_' + t], gl(HOLD[t][1]), gl(HOLD[t][2]), gl(HOLD[t][3]))] for t in 'lr'}
    LOW = lowest(U, raw_ual, nodes, np.concatenate([P, SP]).astype(float), np.concatenate([jt, sj]), np.concatenate([ww, sw_]), ib)
    skin = {'joints': list(range(1, 1 + len(BONES))), 'skeleton': 1, 'inverseBindMatrices': g.acc(ib, 5126, 'MAT4')}
    balls = []; bd = np.argmax(w['W'], 1)[vi]; P = bodyP; Hh = Q['Head']; hp = P - Hh; st = .034 * k
    for y in np.arange(-.40 * k, -.03 * k, st):
        for x in np.arange(-8, 9) * st:
            m = (np.abs(hp[:, 0] - x) < st * .55) & (np.abs(hp[:, 1] - y) < st * .55)
            if m.sum() < 4: continue
            z0, z1 = hp[m, 2].min(), hp[m, 2].max(); rr = min((z1 - z0) / 2, .05 * k)
            if rr < .008 * k: continue
            for cz in ({z0 + rr, z1 - rr} if z1 - z0 > 2.2 * rr else {(z0 + z1) / 2}):
                q = np.array([x, y, cz]) + Hh; v = np.where(m)[0]; v = v[np.argsort(np.abs(P[v, 2] - (q[2] + (rr if cz > (z0 + z1) / 2 else -rr))))[:7]]; bn = nm[np.bincount(bd[v]).argmax()]; bi = BONES.index(bn); balls.append([bi, *np.round(R[bn].T @ (q - Q[bn]), 4).tolist(), round(float(rr), 4)])
    write(f'{OUT}/body_{ID}.glb', g, nodes, [{'name': 'Body', 'primitives': [prim], 'weights': [0, 0, 0], 'extras': {'targetNames': ['grip_l', 'grip_r', 'seat']}}, {'name': 'Shoes', 'primitives': [shoes]}], skin, col, nrm, mask, {'neck': Q['Head'].tolist(), 'unitsPerHeight': k, 'balls': balls, 'bones': BONES, 'low': LOW, 'gloss': sty['rough'], 'hold': hold})
T = TEE  # heads and hair are stored about the tee body's Head joint
toh = lambda p: ((gl(p) - T[0]) * T[1]).astype(np.float32)
unit = lambda n: (gl(n) / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)).astype(np.float32)
for ID, c in CFG['heads'].items():
    d = dict(np.load(f'{W}/r/head_{ID}.npz')); q_ = d['P'].astype(float); t_ = np.clip((HIDE - q_[:, 2]) / .012, 0, 1)[:, None]; q_[:, :2] = [0, AXY] + (q_[:, :2] - [0, AXY]) * (1 - .16 * t_); d['P'] = q_; P = toh(d['P']);  # below every neckline the skin tucks inside the shirt
    vi, uv, nn, idx = unify(P, d['F'], d['UV'], d['N']); g = G(); src = c['src']
    col = Image.open(f'{W}/r/{src}_col.png').convert('RGB'); nrm = Image.open(f'{W}/r/{src}_nrm.png').convert('RGB'); sm = skin_mask(col); col = even_skin(col, sm); cz = d['P'][d['F']]; nk = raster(d['F'], d['UV'], cz[..., 2].max(1) < .835) > 0; a = np.asarray(col).copy(); a[nk] = SKIN; sm = np.where(nk, 255, sm).astype(np.uint8); col = Image.fromarray(a)
    # painted eyes, brows and lips come off: the live ones are drawn over clean skin
    fc = FACE[ID]; ce = cz.mean(1); ax_ = np.abs(ce[:, 0]); ft = (ce[:, 1] < -.02) & (((np.abs(ax_ - fc['ex']) < .021) & (ce[:, 2] > fc['ez'] - .017) & (ce[:, 2] < fc['ez'] + .034)) | ((ax_ < .024) & (np.abs(ce[:, 2] - fc['mz']) < .013))); er = raster(d['F'], d['UV'], ft) > 0; er = ndi.binary_dilation(er, iterations=2)
    a = np.asarray(col).astype(float); fs = sm > 0; a[fs] = a[fs] * .22 + SKIN * .78; a[er] = SKIN; a = a.astype(np.uint8); col = Image.fromarray(a); sm = np.where(er, 255, sm).astype(np.uint8); a = np.asarray(nrm.resize(col.size)).copy(); a[er] = [128, 128, 255]; nrm = Image.fromarray(a)
    mask = Image.fromarray(np.stack([sm, np.zeros_like(sm), np.zeros_like(sm)], -1)); w = d['W'][vi].astype(np.float32)
    prim = {'attributes': {'POSITION': g.acc(P[vi], 5126, 'VEC3', 34962, True), 'NORMAL': g.acc(unit(nn), 5126, 'VEC3', 34962), 'TEXCOORD_0': g.acc(np.stack([uv[:, 0], 1 - uv[:, 1]], 1).astype(np.float32), 5126, 'VEC2', 34962),
        '_BEND': g.acc(w, 5126, 'VEC3', 34962)}, 'indices': g.acc(idx, 5125, 'SCALAR', 34963), 'material': 0}
    tg = lambda D, i: [{'POSITION': g.acc((gl(q) * T[1])[i].astype(np.float32), 5126, 'VEC3', 34962, True)} for q in D]
    prim['targets'] = tg(d['D'], vi); FP, FF, FU, FW = patches(d['P'], d['F'], ID); j_ = {'attributes': {'POSITION': g.acc(toh(FP), 5126, 'VEC3', 34962, True), 'NORMAL': g.acc(np.tile(np.array([[0, .1, 1]], np.float32), (len(FP), 1)), 5126, 'VEC3', 34962), 'TEXCOORD_0': g.acc(FU.astype(np.float32), 5126, 'VEC2', 34962), '_EYE': g.acc(FW.astype(np.float32), 5126, 'SCALAR', 34962), '_BEND': g.acc(np.tile(np.array([[0, 0, 1]], np.float32), (len(FP), 1)), 5126, 'VEC3', 34962)}, 'indices': g.acc(FF.astype(np.uint32).ravel(), 5125, 'SCALAR', 34963), 'targets': tg(morphs(FP, ID), slice(None))}
    write(f'{OUT}/head_{ID}.glb', g, [{'name': 'Head_' + ID, 'children': [1, 2]}, {'name': 'Skin', 'mesh': 0}, {'name': 'Features', 'mesh': 1}], [{'name': 'Skin', 'primitives': [prim], 'weights': [0] * 5}, {'name': 'Features', 'primitives': [j_], 'weights': [0] * 5}], None, col, nrm, mask, {'morphs': MORPHS})
for ID in CFG['hair']:
    d = np.load(f'{W}/r/hair_{ID}.npz'); h = json.load(open(f'{W}/r/hair_{ID}.json')); g = G(); cc = np.clip(d['C'] / 1.15 * 255, 0, 255).astype(np.uint8)
    prim = {'attributes': {'POSITION': g.acc(toh(d['P']), 5126, 'VEC3', 34962, True), 'NORMAL': g.acc(unit(d['N']), 5126, 'VEC3', 34962), 'COLOR_0': g.acc(np.stack([cc, cc, cc, 255 - d['T'].astype(np.uint8)], 1), 5121, 'VEC4', 34962, norm=True), 'TEXCOORD_0': g.acc(d['U'].astype(np.float32), 5126, 'VEC2', 34962), '_JI': g.acc(d['J'].astype(np.uint8), 5121, 'VEC4', 34962), '_JW': g.acc(d['W'].astype(np.float32), 5126, 'VEC4', 34962)}, 'indices': g.acc(d['F'].astype(np.uint32).ravel(), 5125, 'SCALAR', 34963), 'material': 0}
    write(f'{OUT}/hair_{ID}.glb', g, [{'name': 'Hair_' + ID, 'mesh': 0}], {'name': 'Hair', 'primitives': [prim]}, None, None, None, None, {'stiff': h['stiff'], 'chains': [{'p': toh(np.array(q['p'])).round(5).tolist(), 'r': (np.array(q['r']) * T[1]).round(5).tolist(), 'lay': q['lay']} for q in h['chains']]})
