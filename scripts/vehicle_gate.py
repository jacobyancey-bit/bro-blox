#!/usr/bin/env python3
"""Vehicle verification gate (contract stage 5).

    python scripts/vehicle_gate.py car_sedan_4door [more ids] [--mode clay|look]

For each id: renders the deterministic contact sheet (front 3/4, rear 3/4, side,
low wheel-arch close-up, cabin cutaway with the avatar envelope) and runs the
auto-fail checks (material slots, inside-out shells, floating parts, tyre/panel
clipping and arch clearance, door overlaps, cabin envelope, class dimensions).
Writes .work/vehicle_gate/<id>/sheet_<mode>.png and report_<mode>.json (with
parameters, input hashes and seed) and exits 1 if any vehicle fails.

Blueprint anchoring (vehicles block of the class spec): the Blender side hash-pins the
reference sheet, renders orthographic masks and measures the class bands (roof / C-pillar,
flush lamps, fender-flush track). bands_mode "warn" records band_warnings in the report and
ledger without failing; "enforce" turns them into fails. overlay_ortho.png and its IoU are
advisory aids only (A2): the reference is never pixel-graded (L2).

    --vision   advisory local VLM (Ollama, localhost only) yes/no review of overlay_ortho.png,
               cached per image hash; a "no" is flagged only where the numeric band also warns.
"""
import argparse, base64, hashlib, json, os, subprocess, sys, time, urllib.request
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
BLENDER = "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe"
BL_SCRIPT = ROOT / "blender/scripts/qa/vehicle_gate_bl.py"
SPEC = ROOT / "assets/standards/vehicle_class_specs.json"
FIT = ROOT / "assets/standards/avatar_fit.json"
FACTORY = ROOT / "blender/scripts/phase12_vehicles/build_factory_transport.py"
LEDGER = ROOT / "assets/plant/vehicle_gate_ledger.json"
GOLDEN = ROOT / "assets/plant/vehicle_golden.json"
BLUEPRINT_LOCK = ROOT / "assets/plant/blueprint_lock.json"
LEDGER_ABOUT = "Vehicle verification gate results (scripts/vehicle_gate.py, clay mode). Written by the gate; do not hand-edit."
SEED = 0  # the gate uses no randomness; logged so a future sampled check stays reproducible


# Text files are hashed with CRLF -> LF so a Windows checkout (core.autocrlf) hashes like the committed LF blob;
# binary files (.glb, .png, ...) are hashed as raw bytes.
TEXT_SUFFIXES = frozenset({".json", ".py", ".md", ".txt", ".yml", ".yaml", ".ts", ".tsx", ".csv"})


def sha(p):
    data = Path(p).read_bytes()
    if Path(p).suffix.lower() in TEXT_SUFFIXES:
        data = data.replace(b"\r\n", b"\n")
    return hashlib.sha256(data).hexdigest()[:16]


def class_of(spec, vid):
    for name, c in spec["classes"].items():
        if vid in c["ids"]:
            return name
    return None


def effective_mode(spec, vid, check):
    """warn | enforce for one vehicle: the spec's mode (overhang: global master template; cabin_checklist: its class),
    or 'warn' where gate.mode_waivers.<check> names the vehicle. A Tier-1 class master can never be waived."""
    if check == "overhang":
        mode = spec["gate"]["master_template"]["overhang"]["mode"]
    elif check == "cabin_checklist":
        cls = class_of(spec, vid)
        cl = (spec["classes"].get(cls) or {}).get("cabin_checklist") if cls else None
        if not cl:
            return None
        mode = cl["mode"]
    else:
        raise ValueError(check)
    waived = vid in spec["gate"].get("mode_waivers", {}).get(check, {})
    masters = {c.get("tier1") for c in spec["classes"].values()}
    if waived and vid in masters:
        raise SystemExit(f"{vid}: a Tier-1 class master cannot be waived from {check} enforcement")
    return "warn" if waived else mode


def font(size):
    for f in ("C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf"):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            pass
    return ImageFont.load_default()


def compose(out, vid, checks, mode, tile):
    tw, th = tile
    nv = len(checks["views"])
    cols = 3 if nv <= 5 else 4                 # 5 views + summary = 3 x 2; 6-7 views + summary = 4 x 2
    sheet = Image.new("RGB", (tw * cols, th * 2 + 40), (24, 24, 28))
    d = ImageDraw.Draw(sheet)
    ok = not checks["fails"]
    d.text((12, 8), f"{vid}  [{mode}]  {'PASS' if ok else 'FAIL'}", font=font(22),
           fill=(120, 220, 140) if ok else (240, 110, 100))
    for i, v in enumerate(checks["views"][:2 * cols - 1]):
        im = Image.open(out / f"view_{v}.png").convert("RGB")
        x, y = (i % cols) * tw, 40 + (i // cols) * th
        sheet.paste(im, (x, y))
        d.text((x + 8, y + 6), v, font=font(18), fill=(255, 255, 255))
    # sixth tile: the check summary
    x, y = (cols - 1) * tw + 14, 40 + th + 10
    lines = [f"dims {checks['dims']['length_in']} x {checks['dims']['width_in']} x {checks['dims']['height_in']} in"]
    arch = [a["clearance_in"] for a in checks["arch_clearance"]["tires"] if a["clearance_in"] is not None]
    if arch:
        lines.append(f"arch clearance min {min(arch)} in")
    for k, c in checks["cabin"].items():
        if k != "seat":
            lines.append(f"{k}: {c['have_in']} / {c['need_in']} in {'ok' if c['ok'] else 'FAIL'}")
    if "cabin_checklist" in checks:
        cc = checks["cabin_checklist"]
        lines.append(f"cabin checklist [{cc['mode']}]: {cc['present']}/{cc['total']} present")
    lines.append(f"floating {len(checks['floating']['floating'])}, inverted {len(checks['normals']['inverted'])}, "
                 f"no material {len(checks['material_slots']['missing'])}")
    lines += ["", f"{len(checks['fails'])} fail(s)"] + [f"- {m}" for m in checks["fails"][:8]]
    for ln in lines:
        d.text((x, y), ln[:70], font=font(15), fill=(230, 230, 230))
        y += 20
    sheet.save(out / f"sheet_{mode}.png")


def run(vid, mode):
    glb = ROOT / f"public/models/phase12_vehicles/{vid}.glb"
    out = ROOT / f".work/vehicle_gate/{vid}"
    out.mkdir(parents=True, exist_ok=True)
    spec = json.loads(SPEC.read_text(encoding="utf-8"))
    fit = json.loads(FIT.read_text(encoding="utf-8"))
    spec["avatar_fit"] = {k[:-3] if k.endswith("_ft") else k: v for k, v in fit.items() if not k.startswith("_")}
    spec["_class"] = class_of(spec, vid)
    spec["_vehicle"] = spec.get("vehicles", {}).get(vid)
    spec["_root"] = str(ROOT)
    spec["_modes"] = {c: effective_mode(spec, vid, c) for c in ("overhang", "cabin_checklist")}
    merged = out / "spec_merged.json"
    merged.write_text(json.dumps(spec, indent=1), encoding="utf-8")
    t0 = time.time()
    p = subprocess.run([BLENDER, "-b", "--factory-startup", "-P", str(BL_SCRIPT), "--", str(glb), str(out), str(merged), mode],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    if "GATE_DONE" not in p.stdout:
        print(p.stdout[-3000:], p.stderr[-2000:])
        raise SystemExit(f"{vid}: blender gate crashed")
    checks = json.loads((out / "checks.json").read_text(encoding="utf-8"))
    compose(out, vid, checks, mode, spec["gate"]["tile_px"])
    advisory = overlay(out, spec["_vehicle"], checks)
    lines = overlay_lines(out, spec["_vehicle"], checks, spec["gate"]["master_template"].get("lines", {}))
    if advisory is not None and lines is not None:
        advisory["line_audit"] = lines
    report = dict(id=vid, mode=mode, cls=spec["_class"], passed=not checks["fails"], fails=checks["fails"],
                  checks=checks, band_warnings=checks.get("band_warnings", []), advisory=advisory,
                  seconds=round(time.time() - t0, 1),
                  params=dict(seed=SEED, tile_px=spec["gate"]["tile_px"], contact_tol_ft=spec["gate"]["contact_tol_ft"],
                              min_arch_clearance_in=spec["gate"]["min_arch_clearance_in"], blender=checks["blender"]),
                  inputs=dict(glb=sha(glb), factory=sha(FACTORY), spec=sha(SPEC), avatar_fit=sha(FIT), gate=sha(BL_SCRIPT)))
    (out / f"report_{mode}.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    if mode == "clay":                       # committed ledger: what tests/test_vehicle_gate.py holds promotion to
        led = json.loads(LEDGER.read_text(encoding="utf-8")) if LEDGER.exists() else {"_about": LEDGER_ABOUT}
        led[vid] = dict(passed=report["passed"], fails=len(report["fails"]), glb=report["inputs"]["glb"],
                        spec=report["inputs"]["spec"], gate=report["inputs"]["gate"], factory=report["inputs"]["factory"],
                        avatar_fit=report["inputs"]["avatar_fit"], seed=SEED, dims=checks["dims"],
                        date=time.strftime("%Y-%m-%d %H:%M"))
        oh = checks["overhang"]
        led[vid].update(overhang_mode=oh["mode"], overhang_warnings=oh["warnings"])
        if "cabin_checklist" in checks:
            led[vid].update(cabin_checklist_mode=checks["cabin_checklist"]["mode"], cabin_warnings=checks["cabin_checklist"]["warnings"])
        if "bands" in checks:              # warn-mode bands: recorded so they can be flipped to enforce after promotion
            led[vid].update(bands_mode=checks["bands"]["mode"], band_warnings=checks["band_warnings"])
        LEDGER.write_text(json.dumps(led, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    return report


def _alpha(path):
    return Image.open(path).convert("RGBA").getchannel("A").point(lambda a: 255 if a > 127 else 0)


def _colfill(m):
    """Fill each column between its first and last set pixel: outer silhouette, glass and arch holes closed."""
    a = np.array(m) > 0
    rows = np.arange(a.shape[0])[:, None]
    has = a.any(0)
    top = np.where(has, a.argmax(0), 0)
    bot = np.where(has, a.shape[0] - 1 - a[::-1].argmax(0), -1)
    return Image.fromarray(((rows >= top) & (rows <= bot)).astype(np.uint8) * 255)


def _ref_view(ref, rf, view):
    """Reference crop -> (column-filled silhouette, white-background greyscale crop), both trimmed to the silhouette and
    oriented like our masks (front on the left in side and top views)."""
    crop = ref.crop(tuple(rf["views"][view]))
    if crop.mode in ("RGBA", "LA", "P"):                    # transparent sheets: lines on white, never on black
        crop = Image.alpha_composite(Image.new("RGBA", crop.size, (255, 255, 255, 255)), crop.convert("RGBA"))
    rgb = crop.convert("RGB")
    a = np.array(rgb).astype(int)
    r, g, b = np.moveaxis(a, 2, 0)
    on = ((b > 90) & (b > r + 25) & (b > g + 5) & (r < 140)) if rf["mask"] == "blue_fill" else (a.mean(2) < 200)
    m = Image.fromarray(on.astype(np.uint8) * 255)
    gray = rgb.convert("L")
    bb = m.getbbox()
    if bb:
        m, gray = m.crop(bb), gray.crop(bb)
    m = _colfill(m)
    faces = rf.get(f"{view}_faces", "left") if view in ("side", "top") else "left"
    if faces in ("up", "down"):                              # vertical top view: turn the front to the left, then column-fill
        t = Image.Transpose.ROTATE_270 if faces == "down" else Image.Transpose.ROTATE_90
        m, gray = _colfill(m.transpose(t)), gray.transpose(t)
    elif faces == "right":
        m, gray = m.transpose(Image.Transpose.FLIP_LEFT_RIGHT), gray.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    return m, gray


def _ref_mask(ref, rf, view):
    return _ref_view(ref, rf, view)[0]


def _shift_or(m, r):
    """Binary dilation of a bool array by a disc of radius r px (deterministic)."""
    out, ri = m.copy(), int(np.floor(r))
    H, W = m.shape
    for dy in range(-ri, ri + 1):
        for dx in range(-ri, ri + 1):
            if (dx or dy) and dx * dx + dy * dy <= r * r:
                sh = np.zeros_like(m)
                sh[max(dy, 0):H + min(dy, 0), max(dx, 0):W + min(dx, 0)] = m[max(-dy, 0):H + min(-dy, 0), max(-dx, 0):W + min(-dx, 0)]
                out |= sh
    return out


def interior_edges(gray, sil, scales=(0, 1, 2), threshold=48, band_px=2):
    """Multi-scale interior edges of a reference view: |gradient| > threshold of the greyscale crop after a Gaussian
    blur at each scale (union), kept inside the silhouette and outside a band_px band on its outer contour (the
    outline itself is the silhouette check's business). gray: PIL L image; sil: bool array of the same size."""
    edges = np.zeros(sil.shape, bool)
    for sc in scales:
        a = np.array(gray.filter(ImageFilter.GaussianBlur(sc)) if sc else gray, float)
        gx = np.zeros_like(a)
        gy = np.zeros_like(a)
        gx[:, 1:-1] = (a[:, 2:] - a[:, :-2]) / 2
        gy[1:-1, :] = (a[2:, :] - a[:-2, :]) / 2
        edges |= np.hypot(gx, gy) > threshold / 2
    band = sil & _shift_or(~sil, band_px)
    return edges & sil & ~band


def _resize_lines(m, size):
    """Resize a thin-line bool mask without losing 1 px lines (area average, then any coverage)."""
    im = Image.fromarray(m.astype(np.uint8) * 255).resize(size, Image.Resampling.BOX)
    return np.array(im) > 40


def line_audit(ours, ref, tol_px, grid=(4, 3), min_ref_frac=0.04, missing_below=0.35, labels=None):
    """ADVISORY line comparison on aligned bool masks of the same size: coverage = share of reference line pixels
    within tol_px of one of ours, precision = share of ours within tol_px of a reference line; grid cells holding at
    least min_ref_frac of the reference lines with coverage below missing_below are listed as missing line groups."""
    near_ours, near_ref = _shift_or(ours, tol_px), _shift_or(ref, tol_px)
    rp, op = int(ref.sum()), int(ours.sum())
    res = dict(ref_px=rp, ours_px=op, coverage=round(float((ref & near_ours).sum() / rp), 3) if rp else None,
               precision=round(float((ours & near_ref).sum() / op), 3) if op else None, missing=[], graded=False)
    h, w = ref.shape
    gx, gy = grid
    cols = (labels or {}).get("cols") or [f"c{i}" for i in range(gx)]
    rows = (labels or {}).get("rows") or [f"r{j}" for j in range(gy)]
    for j in range(gy):
        for i in range(gx):
            sl = (slice(j * h // gy, (j + 1) * h // gy), slice(i * w // gx, (i + 1) * w // gx))
            n = int(ref[sl].sum())
            if rp and n >= min_ref_frac * rp:
                cov = float((ref[sl] & near_ours[sl]).sum() / n)
                if cov < missing_below:
                    res["missing"].append(dict(cell=f"{rows[j]}-{cols[i]}", box=[sl[1].start, sl[0].start, sl[1].stop, sl[0].stop],
                                               ref_px=n, coverage=round(cov, 3)))
    return res


CELL_LABELS = {"side": dict(cols=["front", "front-mid", "rear-mid", "rear"], rows=["upper", "middle", "lower"]),
               "top": dict(cols=["front", "front-mid", "rear-mid", "rear"], rows=["side-a", "center", "side-b"]),
               "front": dict(cols=["outer-a", "inner-a", "inner-b", "outer-b"], rows=["upper", "middle", "lower"]),
               "rear": dict(cols=["outer-a", "inner-a", "inner-b", "outer-b"], rows=["upper", "middle", "lower"])}


def _ours(out, v):
    body, lamp, tire = (_alpha(out / f"mask_{v}_{g}.png") for g in ("body", "lamp", "tire"))
    if v == "top":                              # camera +X right / +Y up -> rotate so the front (-Y) is on the left
        body, lamp, tire = (m.transpose(Image.Transpose.ROTATE_270) for m in (body, lamp, tire))
    return body, lamp, tire


def overlay(out, veh, checks):
    """ADVISORY aid (A2/L2), every vehicle: our column-filled body silhouette from all four angles, one row per
    pinned reference sheet normalised to our length x height. grey = both, cyan = ours only, magenta = reference
    only, yellow = lamp outside the body, orange = tyre beyond the body sides. Never graded."""
    views = [v for v in ("side", "front", "rear", "top") if (out / f"mask_{v}_body.png").is_file()]
    if not views:
        return None
    refs = []
    for rf, pin in zip((veh or {}).get("references", []), checks.get("reference", [])):
        if pin.get("ok"):
            refs.append((rf, Image.open(ROOT / rf["image"])))
    rows = refs or [(None, None)]
    s_, gap = max(1, 8 // checks.get("ortho", {}).get("ppi", 4)), 20
    tiles, iou = {}, {}
    for v in views:
        body, lamp, tire = _ours(out, v)
        both = Image.fromarray(np.maximum.reduce([np.array(m) for m in (body, lamp, tire)]))
        # compared silhouette: blue_fill sheets paint only the body (no glass, no tyres); line_art outlines include tyres
        sil = {"blue_fill": _colfill(Image.fromarray(np.maximum(np.array(body), np.array(lamp)))), "line_art": _colfill(both)}
        full = both.getbbox()                   # frame on everything so overhangs stay visible
        tiles[v] = (full, sil, body, lamp, tire)
    W = sum((t[0][2] - t[0][0]) * s_ + gap for t in tiles.values()) + gap
    th = max((t[0][3] - t[0][1]) * s_ for t in tiles.values())
    H = 40 + len(rows) * (th + 30) + 70
    sheet = Image.new("RGB", (W, H), (24, 24, 28))
    d = ImageDraw.Draw(sheet)
    d.text((12, 8), "ADVISORY overlay - not graded (A2/L2). grey both / cyan ours / magenta reference / yellow lamp "
           "outside body / orange tyre beyond body", font=font(16), fill=(230, 230, 230))
    for ri, (rf, ref) in enumerate(rows):
        y0 = 40 + ri * (th + 30)
        x = gap
        for v, (box, sil, body, lamp, tire) in tiles.items():
            w, h = box[2] - box[0], box[3] - box[1]
            ours = sil[rf["mask"] if rf else "blue_fill"]
            bb = ours.getbbox()
            o = np.array(ours.crop(box)) > 0
            b, la, ti = (np.array(m.crop(box)) > 0 for m in (body, lamp, tire))
            px = np.zeros((h, w, 3), np.uint8)
            px[:] = (20, 20, 24)
            px[o] = (40, 190, 210)
            px[ti & ~o] = (70, 110, 120)
            label = v
            if ref is not None and v in rf["views"]:
                bw, bh = bb[2] - bb[0], bb[3] - bb[1]
                r = np.zeros((h, w), bool)
                rm = np.array(_ref_mask(ref, rf, v).resize((bw, bh), Image.Resampling.NEAREST)) > 0
                r[bb[1] - box[1]:bb[1] - box[1] + bh, bb[0] - box[0]:bb[0] - box[0] + bw] = rm
                px[r & ~o] = (210, 60, 190)
                px[o & r] = (150, 150, 150)
                iou.setdefault(Path(rf["image"]).stem, {})[v] = round(float((o & r).sum() / max(1, (o | r).sum())), 3)
                label += f"  IoU {iou[Path(rf['image']).stem][v]}"
            px[la & ~b] = (250, 220, 40)
            if v != "side":
                cols = np.where(b.any(0))[0]
                if cols.size:
                    beyond = ti.copy()
                    beyond[:, cols[0]:cols[-1] + 1] = False
                    px[beyond] = (255, 140, 30)
            tile = Image.fromarray(px)
            if v == "side" and "bands" in checks:
                td = ImageDraw.Draw(tile)
                meas, bands = checks["bands"]["measured"], checks["bands"]["bands"]
                ox, bw = bb[0] - box[0], bb[2] - bb[0]
                for f in bands["roof_end_frac"]:
                    td.line([(ox + f * bw, 0), (ox + f * bw, h)], fill=(90, 200, 110), width=1)
                if "roof_end_frac" in meas:
                    td.line([(ox + meas["roof_end_frac"] * bw, 0), (ox + meas["roof_end_frac"] * bw, h)], fill=(240, 80, 70), width=2)
            sheet.paste(tile.resize((w * s_, h * s_), Image.Resampling.NEAREST), (x, y0))
            d.text((x, y0 + h * s_ + 4), label, font=font(14), fill=(230, 230, 230))
            x += w * s_ + gap
        d.text((W - 260, y0 + 4), Path(rf["image"]).name if rf else "no pinned reference", font=font(14), fill=(250, 250, 250))
    y = H - 64
    warns = checks.get("overhang", {}).get("warnings", []) + checks.get("band_warnings", [])
    d.text((gap, y), f"{len(warns)} warning(s)" + (f"  bands [{checks['bands']['mode']}]" if "bands" in checks else ""),
           font=font(14), fill=(200, 200, 200))
    for i, wmsg in enumerate(warns[:2]):
        d.text((gap, y + 20 + 20 * i), f"WARN {wmsg}"[:200], font=font(14), fill=(250, 200, 80))
    sheet.save(out / "overlay_ortho.png")
    return dict(overlay="overlay_ortho.png", references=[Path(rf["image"]).name for rf, _ in refs], iou=iou, graded=False)


def overlay_lines(out, veh, checks, spec_lines):
    """ADVISORY (A2/L2): our interior feature lines (mask_<view>_lines.png) vs each pinned reference's multi-scale
    interior edges, aligned like overlay_ortho.png. Writes overlay_lines.png (cyan ours / magenta reference / white
    both within match_tol_in / yellow boxes = missing line groups) and returns line_audit. Never graded."""
    views = [v for v in ("side", "front", "rear", "top") if (out / f"mask_{v}_lines.png").is_file()]
    if not views:
        return None
    ppi = checks.get("ortho", {}).get("ppi", 4)
    tol = max(1.0, spec_lines.get("match_tol_in", 0.5) * ppi)
    refs = [(rf, Image.open(ROOT / rf["image"])) for rf, pin in zip((veh or {}).get("references", []), checks.get("reference", []))
            if pin.get("ok")]
    rows = refs or [(None, None)]
    tiles = {}
    for v in views:
        body, lamp, tire = _ours(out, v)
        ln = _alpha(out / f"mask_{v}_lines.png")
        if v == "top":
            ln = ln.transpose(Image.Transpose.ROTATE_270)
        both = Image.fromarray(np.maximum.reduce([np.array(m) for m in (body, lamp, tire)]))
        sil = {"blue_fill": _colfill(Image.fromarray(np.maximum(np.array(body), np.array(lamp)))), "line_art": _colfill(both)}
        tiles[v] = (both.getbbox(), sil, np.array(both) > 0, np.array(ln) > 0)
    s_, gap = max(1, 8 // ppi), 20
    W = sum((t[0][2] - t[0][0]) * s_ + gap for t in tiles.values()) + gap
    th = max((t[0][3] - t[0][1]) * s_ for t in tiles.values())
    H = 40 + len(rows) * (th + 30) + 30
    sheet = Image.new("RGB", (W, H), (24, 24, 28))
    d = ImageDraw.Draw(sheet)
    d.text((12, 8), "ADVISORY interior lines - not graded (A2/L2). cyan ours / magenta reference / white matched / "
           "yellow box = missing line group", font=font(16), fill=(230, 230, 230))
    audit = {}
    for ri, (rf, ref) in enumerate(rows):
        y0 = 40 + ri * (th + 30)
        x = gap
        for v, (box, sil, full, ln) in tiles.items():
            w, h = box[2] - box[0], box[3] - box[1]
            o = ln[box[1]:box[3], box[0]:box[2]]
            px = np.zeros((h, w, 3), np.uint8)
            px[:] = (20, 20, 24)
            px[full[box[1]:box[3], box[0]:box[2]]] = (44, 44, 52)
            label = v
            r = None
            if ref is not None and v in rf["views"]:
                ours_sil = sil[rf["mask"]]
                bb = ours_sil.getbbox()
                bw, bh = bb[2] - bb[0], bb[3] - bb[1]
                rm, rg = _ref_view(ref, rf, v)
                redge = interior_edges(rg, np.array(rm) > 0, tuple(spec_lines.get("ref_scales", (0, 1, 2))),
                                       spec_lines.get("ref_threshold", 48))
                r = np.zeros((h, w), bool)
                r[bb[1] - box[1]:bb[1] - box[1] + bh, bb[0] - box[0]:bb[0] - box[0] + bw] = _resize_lines(redge, (bw, bh))
                a = line_audit(o, r, tol, tuple(spec_lines.get("grid", (4, 3))), spec_lines.get("min_ref_px_frac", 0.04),
                               spec_lines.get("missing_coverage_below", 0.35), CELL_LABELS[v])
                audit.setdefault(Path(rf["image"]).stem, {})[v] = a
                near_o, near_r = _shift_or(o, tol), _shift_or(r, tol)
                px[r & ~near_o] = (210, 60, 190)
                px[r & near_o] = (235, 235, 235)
                px[o & ~near_r] = (40, 190, 210)
                px[o & near_r] = (235, 235, 235)
                label += f"  cov {a['coverage']}  prec {a['precision']}"
            else:
                px[o] = (40, 190, 210)
            tile = Image.fromarray(px)
            if r is not None:
                td = ImageDraw.Draw(tile)
                for m in audit[Path(rf["image"]).stem][v]["missing"]:
                    td.rectangle(m["box"], outline=(250, 220, 40), width=2)
            sheet.paste(tile.resize((w * s_, h * s_), Image.Resampling.NEAREST), (x, y0))
            d.text((x, y0 + h * s_ + 4), label, font=font(14), fill=(230, 230, 230))
            x += w * s_ + gap
        d.text((W - 260, y0 + 4), Path(rf["image"]).name if rf else "no pinned reference", font=font(14), fill=(250, 250, 250))
    sheet.save(out / "overlay_lines.png")
    return dict(overlay="overlay_lines.png", graded=False, tol_px=tol, per_reference=audit,
                missing_line_groups=consensus_missing(audit))


def consensus_missing(audit):
    """Missing line groups that at least half of the reference sheets showing that view agree on, ranked by the
    reference line pixels they hold (summed over the agreeing sheets)."""
    seen, votes, mass = {}, {}, {}
    for views_ in audit.values():
        for v, a in views_.items():
            seen[v] = seen.get(v, 0) + 1
            for m in a["missing"]:
                g = f"{v}:{m['cell']}"
                votes[g] = votes.get(g, 0) + 1
                mass[g] = mass.get(g, 0) + m["ref_px"]
    keep = [g for g, n in votes.items() if 2 * n >= seen[g.split(":")[0]] and seen[g.split(":")[0]] > 0]
    return sorted(keep, key=lambda g: (-mass[g], g))


VISION_QUESTIONS = {
    "roof": ("In the SIDE silhouette, does the roof end and the rear window slope down to a separate, short, flat trunk deck "
             "(a three-box sedan profile)?", ("roof_end_frac", "rear_glass_run_frac")),
    "lamps": ("Do all yellow regions (lamps outside the body) look absent or negligible, i.e. the lamps sit flush inside the "
              "body outline?", ("lamp_proud_in", "lamp_outside_px")),
    "track": ("In the FRONT and REAR silhouettes, do the tyres reach almost to the outer edge of the body sides?", ("tire_inset_in", "tire_outside_px")),
}


LINES_QUESTION = ("This is a line overlay of a vehicle from four angles: magenta lines are reference interior lines that "
                  "the model is missing, white lines match, cyan lines are the model's own. Are any major interior line "
                  "groups (door seams, window frames, lamp outlines, grille, wheel arches) shown in magenta, i.e. missing "
                  "from the model?")


def _vlm_png(path):
    im = Image.open(path).convert("RGB")
    im.thumbnail((1280, 1280), Image.Resampling.LANCZOS)    # fits a 7B VLM context; deterministic resample
    import io
    buf = io.BytesIO()
    im.save(buf, "PNG")
    return buf.getvalue()


def _ask(data, q, model, cache):
    """One cached yes/no VLM answer (local Ollama only). Raises RuntimeError with the reason when unavailable."""
    ck = hashlib.sha256(data + model.encode() + q.encode()).hexdigest()[:24]
    if ck not in cache:
        host = os.environ.get("OLLAMA_HOST") or "127.0.0.1:11434"
        host = host if "://" in host else "http://" + host
        host = host.replace("0.0.0.0", "127.0.0.1").rstrip("/")
        if ":" not in host.split("://", 1)[1]:
            host += ":11434"
        if host.split("://", 1)[1].split("/")[0].split(":")[0] not in ("127.0.0.1", "localhost"):
            raise RuntimeError("skipped: OLLAMA_HOST is not local (L1: no external services)")
        body = json.dumps(dict(model=model, stream=False, options=dict(temperature=0, seed=0, num_ctx=8192), messages=[dict(
            role="user", content=q + " Answer with exactly one word: yes or no.", images=[base64.b64encode(data).decode()])]))
        try:
            req = urllib.request.Request(host + "/api/chat", data=body.encode(), headers={"Content-Type": "application/json"})
            local = urllib.request.build_opener(urllib.request.ProxyHandler({}))   # never route localhost via a proxy
            with local.open(req, timeout=180) as r:
                txt = json.loads(r.read())["message"]["content"].strip().lower()
        except Exception as e:          # advisory: an unavailable VLM is a note, never a failure
            raise RuntimeError(f"unavailable: {type(e).__name__}") from e
        cache[ck] = "yes" if txt.startswith("yes") else "no" if txt.startswith("no") else f"unclear:{txt[:20]}"
    return cache[ck]


def vision(out, checks, model, advisory=None):
    """Advisory, cached, local-only VLM review (A2: never changes pass/fail).
    overlay_ortho.png: a 'no' is flagged only where the matching numeric band / overhang check also warned.
    overlay_lines.png: 'lines missing' is flagged only where line_audit also lists missing line groups; the result
    and those groups go to vision_note.json for the owner's approval audit."""
    img = out / "overlay_ortho.png"
    if not img.is_file():
        return dict(status="skipped: no overlay_ortho.png")
    cache_p = out / "vision_cache.json"
    cache = json.loads(cache_p.read_text(encoding="utf-8")) if cache_p.is_file() else {}
    warned = {w.split(":")[0] for w in checks.get("band_warnings", []) + checks.get("overhang", {}).get("warnings", [])}
    res, lines = {}, None
    try:
        data = _vlm_png(img)
        for key, (q, band_keys) in VISION_QUESTIONS.items():
            ans = _ask(data, q, model, cache)
            res[key] = dict(answer=ans, flag=ans == "no" and any(b in warned for b in band_keys))
        la = (advisory or {}).get("line_audit")
        if la and (out / "overlay_lines.png").is_file():
            ans = _ask(_vlm_png(out / "overlay_lines.png"), LINES_QUESTION, model, cache)
            lines = dict(answer=ans, missing_line_groups=la["missing_line_groups"],
                         flag=ans == "yes" and bool(la["missing_line_groups"]))
    except RuntimeError as e:
        return dict(status=str(e), model=model)
    finally:
        cache_p.write_text(json.dumps(cache, indent=1, sort_keys=True), encoding="utf-8")
    result = dict(status="ok", model=model, advisory=True, answers=res, lines=lines)
    note = dict(advisory=True, graded=False, model=model, for_owner_approval_audit=True,
                overlays=["overlay_ortho.png"] + (["overlay_lines.png"] if lines else []),
                answers=res, lines=lines,
                note="A2: VLM answers never change pass/fail; a flag needs the numeric check to agree.")
    (out / "vision_note.json").write_text(json.dumps(note, indent=1), encoding="utf-8")
    return result


def approve(vid, note):
    """Owner approval: lock the vehicle's current GLB as GOLDEN (its parts are the perfected reference for that
    vehicle). Only after the owner approves the look sheet; refuses unless the current GLB passed the gate."""
    led = json.loads(LEDGER.read_text(encoding="utf-8"))
    glb = ROOT / f"public/models/phase12_vehicles/{vid}.glb"
    e = led.get(vid)
    if not e or not e["passed"] or e["glb"] != sha(glb):
        raise SystemExit(f"{vid}: no passing gate run on the current GLB - run the gate first")
    # Blueprint Image Approval Gate (AGENT_DIRECTIVES s6): the look sheet must already be owner-approved and locked.
    bp = json.loads(BLUEPRINT_LOCK.read_text(encoding="utf-8")).get("slots", {}) if BLUEPRINT_LOCK.is_file() else {}
    slot = bp.get(f"vehicle.{vid}.look")
    if not slot:
        raise SystemExit(f"{vid}: look sheet not owner-approved - run `python scripts/blueprint_gate.py candidate "
                         f"vehicle.{vid}.look`, then the owner runs `python scripts/blueprint_gate.py approve vehicle.{vid}.look`")
    gold = json.loads(GOLDEN.read_text(encoding="utf-8"))
    std = json.loads((ROOT / "assets/standards/transport_standards.json").read_text(encoding="utf-8"))["vehicles"].get(vid, {})
    gold["vehicles"][vid] = dict(status="golden", name=f"{std.get('make', '')} {std.get('model', '')}".strip(),
                                 ref_class=std.get("ref_class"), glb=e["glb"], factory=e["factory"], dims=e["dims"],
                                 approved=time.strftime("%Y-%m-%d %H:%M"), note=note,
                                 sheet=slot["image"], sheet_sha256=slot["sha256"])
    GOLDEN.write_text(json.dumps(gold, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"{vid}: GOLDEN ({gold['vehicles'][vid]['name']})")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("ids", nargs="+")
    ap.add_argument("--mode", choices=["clay", "look"], default="clay")
    ap.add_argument("--approve", action="store_true", help="owner approved: lock the current GLB as golden")
    ap.add_argument("--note", default="")
    ap.add_argument("--vision", action="store_true", help="advisory local VLM review of overlay_ortho.png (cached)")
    ap.add_argument("--vision-model", default=os.environ.get("GATE_VISION_MODEL", "qwen2.5vl:7b"))
    a = ap.parse_args()
    if a.approve:
        for vid in a.ids:
            approve(vid, a.note)
        return
    bad = 0
    for vid in a.ids:
        r = run(vid, a.mode)
        bad += not r["passed"]
        print(f"{vid}: {'PASS' if r['passed'] else 'FAIL'} ({len(r['fails'])} fails, {r['seconds']} s) "
              f"-> .work/vehicle_gate/{vid}/sheet_{a.mode}.png")
        for f in r["fails"][:12]:
            print("   ", f)
        cc = r["checks"].get("cabin_checklist")
        if cc:
            print(f"    WARN cabin checklist [{cc['mode']}] {cc['present']}/{cc['total']} present; missing: "
                  + ", ".join(k for k, i in cc["items"].items() if not i["ok"]))
        for w in r["checks"]["overhang"]["warnings"]:
            print(f"    WARN overhang [{r['checks']['overhang']['mode']}] {w}")
        if r["band_warnings"]:
            print(f"    WARN bands [{r['checks']['bands']['mode']}] - will hard-fail once flipped to enforce:")
            for w in r["band_warnings"]:
                print("    WARN", w)
        if r["advisory"]:
            print(f"    advisory overlay -> .work/vehicle_gate/{vid}/overlay_ortho.png  IoU {r['advisory']['iou']}")
            la = r["advisory"].get("line_audit")
            if la:
                cov = {ref: {v: x["coverage"] for v, x in vs.items()} for ref, vs in la["per_reference"].items()}
                print(f"    advisory lines -> .work/vehicle_gate/{vid}/overlay_lines.png  coverage {cov}")
                if la["missing_line_groups"]:
                    g = la["missing_line_groups"]
                    print(f"    advisory missing line groups ({len(g)}, largest first): {', '.join(g[:8])}" + (" ..." if len(g) > 8 else ""))
        if a.vision:
            out = ROOT / f".work/vehicle_gate/{vid}"
            vr = vision(out, r["checks"], a.vision_model, r["advisory"])
            r["vision"] = vr
            (out / f"report_{a.mode}.json").write_text(json.dumps(r, indent=1), encoding="utf-8")
            if vr["status"] != "ok":
                print(f"    vision (advisory): {vr['status']}")
            else:
                for k, v in vr["answers"].items():
                    print(f"    vision (advisory) {k}: {v['answer']}" + ("  <- FLAG (numeric band agrees)" if v["flag"] else ""))
                if vr["lines"]:
                    print(f"    vision (advisory) lines missing: {vr['lines']['answer']}"
                          + ("  <- FLAG (line_audit agrees)" if vr["lines"]["flag"] else "") + f" -> {out.name}/vision_note.json")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
