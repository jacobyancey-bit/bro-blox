"""
Avatar body model (pure Python, no Blender) from assets/standards/avatar_standards.json.

Kids game: every part is a smooth neutral mannequin form lofted from superellipse sections. Section values between
keys are interpolated with a monotone cubic (PCHIP), so the surface never bulges past its key sections - the
kid-safe envelope test checks that numerically. Parts meet at SEAM rings (same centre, radii, vertex count and skin
weights on both sides) so any part, and any outfit fitted to the seams, swaps without gaps; the shoulder and hip are
domed sockets tucked into the torso/pelvis. Skin weights use the UAL1 bone names the animation library already drives.

Frame: feet, +Z up, origin on the floor between the feet, character faces -Y; its left is +X.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]

LIMBS = ("upperarm", "forearm", "thigh", "shin")
HAND_STYLES = ("mitten", "four", "five")
PAIRED = {  # seam -> (proximal part, distal part)
    "head_base": ("neck", "head"), "neck": ("torso", "neck"), "waist": ("torso", "pelvis"),
    "elbow": ("upperarm", "forearm"), "wrist": ("forearm", "hand"), "knee": ("thigh", "shin"), "ankle": ("shin", "foot"),
}


def spec() -> dict:
    return json.loads((ROOT / "assets/standards/avatar_standards.json").read_text(encoding="utf-8"))


def classes() -> list[str]:
    return [k for k in spec()["classes"] if not k.startswith("_")]


# ---------------------------------------------------------------------------- math
def _add(a, b, s=1.0):
    return tuple(a[i] + b[i] * s for i in range(3))


def _norm(a):
    L = math.sqrt(sum(x * x for x in a)) or 1.0
    return tuple(x / L for x in a)


def pchip(xs, ys, x, flat_ends=False):
    """Monotone cubic Hermite (Fritsch-Carlson): no overshoot between keys. flat_ends = zero slope at both ends, so two
    parts meeting at a seam ring share a tangent there (continuous normals, no crease)."""
    n = len(xs)
    if x <= xs[0]:
        return ys[0]
    if x >= xs[-1]:
        return ys[-1]
    h = [xs[i + 1] - xs[i] for i in range(n - 1)]
    d = [(ys[i + 1] - ys[i]) / h[i] for i in range(n - 1)]
    m = [0.0] * n
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, n - 1):
        if d[i - 1] * d[i] <= 0:
            m[i] = 0.0
        else:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    for i in (0, n - 1):                                    # keep end slopes from overshooting
        j = 0 if i == 0 else n - 2
        if m[i] * d[j] <= 0:
            m[i] = 0.0
        elif abs(m[i]) > 3 * abs(d[j]):
            m[i] = 3 * d[j]
    if flat_ends:
        m[0] = m[-1] = 0.0
    k = max(i for i in range(n - 1) if xs[i] <= x)
    t = (x - xs[k]) / h[k]
    t2, t3 = t * t, t * t * t
    return ((2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * h[k] * m[k]
            + (-2 * t3 + 3 * t2) * ys[k + 1] + (t3 - t2) * h[k] * m[k + 1])


def superellipse(rx, ry, n, k, count):
    """Point k of `count` on |x/rx|^n + |y/ry|^n = 1 (n = 2 ellipse; larger = boxier, still smooth)."""
    a = 2 * math.pi * k / count
    c, s = math.cos(a), math.sin(a)
    return (rx * math.copysign(abs(c) ** (2 / n), c), ry * math.copysign(abs(s) ** (2 / n), s))


# ---------------------------------------------------------------------------- skeleton + seams
def frame(cls: str) -> dict:
    """Joints (bone heads), seam rings and sizes for one body class."""
    S = spec()
    C = S["classes"][cls]
    H = C["height_ft"]
    hh = H / C["heads"]
    z = {k: v * H for k, v in C["landmarks"].items()}
    W = {k: v * hh for k, v in C["widths"].items()}
    D = {k: v * hh for k, v in C["depths"].items()}
    R = {k: v * hh for k, v in C["radii"].items()}
    a = math.radians(S["rest_pose"]["arm_down_deg"])
    split = S["proportion_split"]
    arm = C["arm_len"] * hh
    L = {"upperarm": arm * split["upperarm"], "forearm": arm * split["forearm"], "hand": C["hand_len"] * hh,
         "foot": C["foot_len"] * hh}
    J = {"pelvis": (0, 0, z["hip"]), "spine_01": (0, 0, z["waist"]), "spine_02": (0, 0, z["chest"]),
         "spine_03": (0, 0, (z["chest"] + z["shoulder"]) / 2), "neck_01": (0, 0, z["neck_base"]),
         "Head": (0, 0, z["chin"] + 0.05 * hh)}
    for side, sx in (("l", 1), ("r", -1)):
        J[f"clavicle_{side}"] = (sx * 0.12 * hh, 0, z["shoulder"] - 0.05 * hh)
        sh = (sx * (W["shoulder"] / 2 - R["upperarm"] * 0.9), 0, z["shoulder"] - R["upperarm"] * 0.6)
        d = (sx * math.sin(a), 0, -math.cos(a))
        J[f"upperarm_{side}"] = sh
        J[f"lowerarm_{side}"] = _add(sh, d, L["upperarm"])
        J[f"hand_{side}"] = _add(J[f"lowerarm_{side}"], d, L["forearm"])
        hx = sx * W["hip"] * 0.22
        J[f"thigh_{side}"] = (hx, 0, (z["hip"] + z["crotch"]) / 2)
        J[f"calf_{side}"] = (hx, 0, z["knee"])
        J[f"foot_{side}"] = (hx, 0, z["ankle"])
        J[f"ball_{side}"] = (hx, -L["foot"] * 0.55, 0.03 * H)
    seams = {
        "head_base": {"c": (0, 0, z["chin"] + 0.04 * hh), "axis": (0, 0, 1), "rx": R["neck"], "ry": R["neck"], "n": 2.0},
        "neck": {"c": (0, 0, z["neck_base"]), "axis": (0, 0, 1), "rx": R["neck"] * 1.06, "ry": R["neck"] * 1.06, "n": 2.0},
        "waist": {"c": (0, 0, z["waist"]), "axis": (0, 0, -1), "rx": W["waist"] / 2, "ry": D["waist"] / 2, "n": 2.4},
    }
    for side, sx in (("l", 1), ("r", -1)):
        d = (sx * math.sin(a), 0, -math.cos(a))
        seams[f"shoulder_{side}"] = {"c": J[f"upperarm_{side}"], "axis": d, "rx": R["upperarm"], "ry": R["upperarm"], "n": 2.0, "socket": True}
        seams[f"elbow_{side}"] = {"c": J[f"lowerarm_{side}"], "axis": d, "rx": R["elbow"], "ry": R["elbow"], "n": 2.0}
        seams[f"wrist_{side}"] = {"c": J[f"hand_{side}"], "axis": d, "rx": R["wrist"], "ry": R["wrist"], "n": 2.0}
        seams[f"hip_{side}"] = {"c": J[f"thigh_{side}"], "axis": (0, 0, -1), "rx": R["thigh"], "ry": R["thigh"], "n": 2.0, "socket": True}
        seams[f"knee_{side}"] = {"c": J[f"calf_{side}"], "axis": (0, 0, -1), "rx": R["knee"], "ry": R["knee"], "n": 2.0}
        seams[f"ankle_{side}"] = {"c": J[f"foot_{side}"], "axis": (0, 0, -1), "rx": R["ankle"], "ry": R["ankle"], "n": 2.0}
    return {"cls": cls, "H": H, "hh": hh, "z": z, "W": W, "D": D, "R": R, "L": L, "joints": J, "seams": seams,
            "ring": S["seam"]["ring_verts"], "arm_dir": {"l": (math.sin(a), 0, -math.cos(a)), "r": (-math.sin(a), 0, -math.cos(a))}}


# ---------------------------------------------------------------------------- parts as key sections
def _sec(c, axis, rx, ry, n=2.0, up=(0, -1, 0)):
    return {"c": tuple(c), "axis": _norm(axis), "rx": rx, "ry": ry, "n": n, "up": up}


def _from_seam(s):
    return _sec(s["c"], s["axis"], s["rx"], s["ry"], s["n"])


def part(cls: str, pid: str) -> dict:
    """Key sections along one part (+ caps). pid like 'torso', 'upperarm_l', 'hand_four_r', 'foot_l'.
    Returns {sections, cap_start, cap_end, seams: {name: 'start'|'end'}, bone, weights: [(t, {bone: w})], extras}."""
    F = frame(cls)
    z, W, D, R, J, hh = F["z"], F["W"], F["D"], F["R"], F["joints"], F["hh"]
    sm = F["seams"]
    up = (0, 0, 1)
    if pid == "torso":
        sh = W["shoulder"] / 2
        secs = [_from_seam(dict(sm["waist"], axis=up)),
                _sec((0, 0, z["chest"]), up, W["chest"] / 2, D["chest"] / 2, 2.6),
                _sec((0, 0, z["chest"] + 0.55 * (z["shoulder"] - z["chest"])), up, sh * 0.93, D["chest"] / 2 * 0.95, 2.7),
                _sec((0, 0, z["shoulder"]), up, sh * 0.84, D["chest"] / 2 * 0.8, 2.8),
                _sec((0, 0, (z["shoulder"] + z["neck_base"]) / 2 + 0.02 * hh), up, sh * 0.5, D["chest"] / 2 * 0.55, 2.3),
                _from_seam(sm["neck"])]
        return {"sections": secs, "cap_start": "open", "cap_end": "open", "seams": {"waist": "start", "neck": "end"},
                "bone": "spine_02", "weights": [(0.0, {"pelvis": 0.5, "spine_01": 0.5}), (0.3, {"spine_01": 1.0}),
                                                (0.55, {"spine_02": 1.0}), (0.8, {"spine_03": 1.0}),
                                                (1.0, {"spine_03": 0.5, "neck_01": 0.5})]}
    if pid == "pelvis":
        dn = (0, 0, -1)
        secs = [_from_seam(sm["waist"]),
                _sec((0, 0, z["hip"]), dn, W["hip"] / 2, D["hip"] / 2, 2.5),
                _sec((0, 0, z["crotch"]), dn, W["hip"] / 2 * 0.86, D["hip"] / 2 * 0.8, 2.3)]
        return {"sections": secs, "cap_start": "open", "cap_end": ("dome", 0.16 * hh), "seams": {"waist": "start"},
                "bone": "pelvis", "weights": [(0.0, {"pelvis": 0.5, "spine_01": 0.5}), (0.4, {"pelvis": 1.0}), (1.0, {"pelvis": 1.0})]}
    if pid == "neck":
        a, b = sm["neck"], sm["head_base"]
        mid = _add(a["c"], _add(b["c"], a["c"], -1.0), 0.5)
        secs = [_from_seam(a), _sec(mid, up, R["neck"] * 0.98, R["neck"] * 0.98), _from_seam(b)]
        return {"sections": secs, "cap_start": "open", "cap_end": "open", "seams": {"neck": "start", "head_base": "end"},
                "bone": "neck_01", "weights": [(0.0, {"spine_03": 0.5, "neck_01": 0.5}), (0.5, {"neck_01": 1.0}),
                                               (1.0, {"neck_01": 0.5, "Head": 0.5})]}
    if pid == "head":
        c0 = sm["head_base"]["c"][2]
        top = F["H"]
        k = [(c0, 0, R["neck"], R["neck"], 2.0), (z["chin"] + 0.16 * hh, -0.05 * hh, 0.3 * hh, 0.36 * hh, 2.2),
             (z["chin"] + 0.42 * hh, -0.02 * hh, 0.385 * hh, 0.44 * hh, 2.3), (z["chin"] + 0.66 * hh, 0.0, 0.395 * hh, 0.45 * hh, 2.2)]
        secs = [_sec((0, y, zz), up, rx, ry, n) for zz, y, rx, ry, n in k]
        return {"sections": secs, "cap_start": "open", "cap_end": ("dome", top - k[-1][0]), "seams": {"head_base": "start"},
                "bone": "Head", "weights": [(0.0, {"neck_01": 0.5, "Head": 0.5}), (0.25, {"Head": 1.0}), (1.0, {"Head": 1.0})],
                "extras": {"ear_sockets": {"l": (0.39 * hh, 0.02 * hh, z["chin"] + 0.48 * hh), "r": (-0.39 * hh, 0.02 * hh, z["chin"] + 0.48 * hh)},
                           "face_socket": (0, -0.45 * hh, z["chin"] + 0.45 * hh)}}
    base, side = pid.rsplit("_", 1)
    sx = 1 if side == "l" else -1
    if base == "upperarm":
        s0, s1 = sm[f"shoulder_{side}"], sm[f"elbow_{side}"]
        mid = _add(s0["c"], _add(s1["c"], s0["c"], -1.0), 0.45)
        secs = [_from_seam(s0), _sec(mid, s0["axis"], R["upperarm"] * 0.94, R["upperarm"] * 0.9), _from_seam(s1)]
        return {"sections": secs, "cap_start": ("dome", R["upperarm"] * 1.05), "cap_end": "open",
                "seams": {f"shoulder_{side}": "start", f"elbow_{side}": "end"}, "bone": f"upperarm_{side}",
                "weights": [(0.0, {f"upperarm_{side}": 1.0}), (0.7, {f"upperarm_{side}": 1.0}),
                            (1.0, {f"upperarm_{side}": 0.5, f"lowerarm_{side}": 0.5})]}
    if base == "forearm":
        s0, s1 = sm[f"elbow_{side}"], sm[f"wrist_{side}"]
        mid = _add(s0["c"], _add(s1["c"], s0["c"], -1.0), 0.3)
        secs = [_from_seam(s0), _sec(mid, s0["axis"], R["elbow"] * 1.06, R["elbow"] * 1.0), _from_seam(s1)]
        return {"sections": secs, "cap_start": "open", "cap_end": "open",
                "seams": {f"elbow_{side}": "start", f"wrist_{side}": "end"}, "bone": f"lowerarm_{side}",
                "weights": [(0.0, {f"upperarm_{side}": 0.5, f"lowerarm_{side}": 0.5}), (0.3, {f"lowerarm_{side}": 1.0}),
                            (0.75, {f"lowerarm_{side}": 1.0}), (1.0, {f"lowerarm_{side}": 0.5, f"hand_{side}": 0.5})]}
    if base == "thigh":
        s0, s1 = sm[f"hip_{side}"], sm[f"knee_{side}"]
        mid = _add(s0["c"], _add(s1["c"], s0["c"], -1.0), 0.4)
        secs = [_from_seam(s0), _sec(mid, s0["axis"], R["thigh"] * 0.88, R["thigh"] * 0.9), _from_seam(s1)]
        return {"sections": secs, "cap_start": ("dome", R["thigh"]), "cap_end": "open",
                "seams": {f"hip_{side}": "start", f"knee_{side}": "end"}, "bone": f"thigh_{side}",
                "weights": [(0.0, {f"thigh_{side}": 1.0}), (0.7, {f"thigh_{side}": 1.0}),
                            (1.0, {f"thigh_{side}": 0.5, f"calf_{side}": 0.5})]}
    if base == "shin":
        s0, s1 = sm[f"knee_{side}"], sm[f"ankle_{side}"]
        mid = _add(s0["c"], _add(s1["c"], s0["c"], -1.0), 0.32)
        secs = [_from_seam(s0), _sec(mid, s0["axis"], R["knee"] * 1.1, R["knee"] * 1.12), _from_seam(s1)]
        return {"sections": secs, "cap_start": "open", "cap_end": "open",
                "seams": {f"knee_{side}": "start", f"ankle_{side}": "end"}, "bone": f"calf_{side}",
                "weights": [(0.0, {f"thigh_{side}": 0.5, f"calf_{side}": 0.5}), (0.3, {f"calf_{side}": 1.0}),
                            (0.8, {f"calf_{side}": 1.0}), (1.0, {f"calf_{side}": 0.5, f"foot_{side}": 0.5})]}
    if base == "foot":
        s0 = sm[f"ankle_{side}"]
        c1 = (s0["c"][0], 0.0, s0["c"][2] * 0.4)
        secs = [_from_seam(s0), _sec(c1, (0, 0, -1), R["ankle"] * 1.08, R["ankle"] * 1.15)]
        Lf = F["L"]["foot"]
        hgt = s0["c"][2] * 0.95
        sole = {"c": (s0["c"][0], -Lf * 0.22, hgt / 2), "len": Lf, "w": R["ankle"] * 2.5, "h": hgt}
        return {"sections": secs, "cap_start": "open", "cap_end": "closed_into_sole", "seams": {f"ankle_{side}": "start"},
                "bone": f"foot_{side}", "weights": [(0.0, {f"calf_{side}": 0.5, f"foot_{side}": 0.5}), (0.35, {f"foot_{side}": 1.0}),
                                                   (1.0, {f"foot_{side}": 1.0})], "extras": {"sole": sole}}
    if base.startswith("hand"):
        style = base.split("_", 1)[1]
        s0 = sm[f"wrist_{side}"]
        d = s0["axis"]
        Lh = F["L"]["hand"]
        palm_w, palm_t = 0.46 * Lh, 0.21 * Lh                # palm width runs along Y (thumb forward, palm to body)
        palm_len = Lh * (0.78 if style == "mitten" else 0.5)
        secs = [_from_seam(s0), _sec(_add(s0["c"], d, palm_len * 0.35), d, palm_t / 2 * 1.05, palm_w / 2, 2.6),
                _sec(_add(s0["c"], d, palm_len), d, palm_t / 2, palm_w / 2 * 0.96, 2.8)]
        nf = spec()["hands"][style]["fingers"]
        fingers = []
        end = _add(s0["c"], d, palm_len)
        for i in range(nf):
            u = (i - (nf - 1) / 2) / max(1, nf - 1)
            fl = Lh * (0.5 - 0.12 * abs(u) * (1 if u > 0 else 1.4)) * (1.05 if nf == 3 else 1.0)
            p0 = _add(end, (0, 1, 0), u * palm_w * 0.72)
            p0 = _add(p0, d, -0.04 * Lh)
            fd = _norm(_add(d, (0, 1, 0), u * 0.12))
            fingers.append({"p0": p0, "p1": _add(p0, fd, fl), "r": palm_w / (nf * 1.75) * (0.95 if nf == 4 else 1.0)})
        tb = _add(s0["c"], d, palm_len * (0.28 if style == "mitten" else 0.35))
        tb = _add(tb, (0, -1, 0), palm_w * 0.38)
        td = _norm(_add(d, (0, -1, 0), 1.5 if style == "mitten" else 0.9))   # mitten thumb stands clear of the paddle
        fingers.append({"p0": tb, "p1": _add(tb, td, Lh * 0.36), "r": palm_w * 0.19, "thumb": True})
        return {"sections": secs, "cap_start": "open", "cap_end": ("dome", palm_w * (0.42 if style == "mitten" else 0.12)),
                "seams": {f"wrist_{side}": "start"}, "bone": f"hand_{side}",
                "weights": [(0.0, {f"lowerarm_{side}": 0.5, f"hand_{side}": 0.5}), (0.3, {f"hand_{side}": 1.0}), (1.0, {f"hand_{side}": 1.0})],
                "extras": {"fingers": fingers, "socket_hand": _add(s0["c"], d, palm_len * 0.6), "style": style}}
    raise KeyError(pid)


def part_ids() -> list[str]:
    out = ["head", "neck", "torso", "pelvis"]
    for side in ("l", "r"):
        out += [f"upperarm_{side}", f"forearm_{side}", f"thigh_{side}", f"shin_{side}", f"foot_{side}"]
        out += [f"hand_{s}_{side}" for s in HAND_STYLES]
    return out


# ---------------------------------------------------------------------------- dense sampling (shared by factory + tests)
def sample(p: dict, per_span: int = 8) -> list[dict]:
    """Dense sections along a part: positions by arc parameter, radii/exponent by PCHIP (no bulges past keys)."""
    ks = p["sections"]
    if len(ks) < 2:
        return list(ks)
    cum = [0.0]
    for a, b in zip(ks, ks[1:]):
        cum.append(cum[-1] + math.dist(a["c"], b["c"]))
    T = [c / cum[-1] for c in cum]
    out = []
    n = per_span * (len(ks) - 1)
    for i in range(n + 1):
        t = i / n
        sec = {"t": t}
        for key in ("rx", "ry", "n"):
            sec[key] = pchip(T, [k[key] for k in ks], t, flat_ends=True)
        sec["c"] = tuple(pchip(T, [k["c"][j] for k in ks], t) for j in range(3))
        j = max(q for q in range(len(ks) - 1) if T[q] <= t) if t < 1 else len(ks) - 2
        f = (t - T[j]) / max(1e-9, T[j + 1] - T[j])
        sec["axis"] = _norm(tuple(ks[j]["axis"][q] * (1 - f) + ks[j + 1]["axis"][q] * f for q in range(3)))
        sec["up"] = ks[0]["up"]
        out.append(sec)
    return out


def weight_at(p: dict, t: float) -> dict:
    """Skin weights at arc parameter t (linear between the part's weight keys)."""
    ws = p["weights"]
    if t <= ws[0][0]:
        return dict(ws[0][1])
    for (t0, w0), (t1, w1) in zip(ws, ws[1:]):
        if t <= t1:
            f = (t - t0) / max(1e-9, t1 - t0)
            out = {}
            for b in set(w0) | set(w1):
                out[b] = w0.get(b, 0) * (1 - f) + w1.get(b, 0) * f
            return {b: w for b, w in out.items() if w > 1e-6}
    return dict(ws[-1][1])


def seam_ring(cls: str, name: str) -> list[tuple]:
    """World positions of a seam ring's vertices (both parts emit exactly these)."""
    F = frame(cls)
    s = F["seams"][name]
    return ring_points(s["c"], s["axis"], s["rx"], s["ry"], s["n"], F["ring"])


def basis(axis, up=(0, -1, 0)):
    """(u, v) perpendicular to axis; u follows `up` projected (front, -Y) so x/y radii map consistently."""
    ax = _norm(axis)
    dot = sum(up[i] * ax[i] for i in range(3))
    u = tuple(up[i] - ax[i] * dot for i in range(3))
    if math.sqrt(sum(x * x for x in u)) < 1e-6:
        u = (1, 0, 0)
    u = _norm(u)
    v = (ax[1] * u[2] - ax[2] * u[1], ax[2] * u[0] - ax[0] * u[2], ax[0] * u[1] - ax[1] * u[0])
    return u, v


def ring_points(c, axis, rx, ry, n, count, up=(0, -1, 0)):
    """rx runs across the body (v ~ X for a vertical axis), ry front-back (u ~ -Y)."""
    u, v = basis(axis, up)
    pts = []
    for k in range(count):
        px, py = superellipse(rx, ry, n, k, count)
        pts.append(tuple(c[i] + v[i] * px + u[i] * py for i in range(3)))
    return pts


def ring_from_v(axis):
    """Phase lock so every ring starts on the same side (+v)."""
    return basis(axis)[1]


# ---------------------------------------------------------------------------- checks used by the test line
def envelope_bulge(cls: str, pid: str) -> float:
    """Largest overshoot of the dense rx/ry past the neighbouring key sections (fraction of the key radius)."""
    p = part(cls, pid)
    ks = p["sections"]
    dense = sample(p, 16)
    cum = [0.0]
    for a, b in zip(ks, ks[1:]):
        cum.append(cum[-1] + math.dist(a["c"], b["c"]))
    T = [c / cum[-1] for c in cum]
    worst = 0.0
    for s in dense:
        j = max(q for q in range(len(ks) - 1) if T[q] <= s["t"]) if s["t"] < 1 else len(ks) - 2
        for key in ("rx", "ry"):
            hi = max(ks[j][key], ks[j + 1][key])
            worst = max(worst, (s[key] - hi) / hi)
    return worst


def fold_free(cls: str, pid: str) -> bool:
    """Key sections advance along the part (no section behind the previous one = no folded, creased surface)."""
    ks = part(cls, pid)["sections"]
    for a, b in zip(ks, ks[1:]):
        step = tuple(b["c"][i] - a["c"][i] for i in range(3))
        if sum(step[i] * a["axis"][i] for i in range(3)) <= 1e-4:
            return False
    return True


def arm_span(cls: str) -> float:
    F = frame(cls)
    J = F["joints"]
    tip = _add(J["hand_l"], F["arm_dir"]["l"], F["L"]["hand"])
    sh = J["upperarm_l"]
    reach = abs(sh[0]) + math.dist(sh, tip)
    return 2 * reach


def report(cls: str) -> dict:
    F = frame(cls)
    S = spec()
    hh = F["hh"]
    head = part(cls, "head")
    head_h = F["H"] - head["sections"][0]["c"][2] + (head["sections"][0]["c"][2] - F["z"]["chin"])
    return {"cls": cls, "height_ft": F["H"], "head_ft": hh, "head_h_measured": head_h, "heads": F["H"] / head_h,
            "arm_span_ratio": arm_span(cls) / F["H"], "skin": S["skin_material"],
            "parts": part_ids(), "fold_free": all(fold_free(cls, p) for p in part_ids()), "max_bulge": max(envelope_bulge(cls, p) for p in ("torso", "pelvis", "head", "neck"))}


def cage(layer: str) -> dict:
    c = spec()["fit_cages"][layer]
    return {"layer": layer, "offset_ft": c["offset_in"] / 12, "thickness_ft": c["thickness_in"] / 12, "covers": c["covers"]}
