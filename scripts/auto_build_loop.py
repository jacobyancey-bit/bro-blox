#!/usr/bin/env python3
"""
auto_build_loop.py — sandboxed build -> render -> grade -> (gated) repair loop for ONE asset.

Every attempt lives in its own scratch directory and never touches tracked files:

    .work/attempts/<asset_id>/attempt_N.py          working copy of the builder
    .work/attempts/<asset_id>/attempt_N/            fresh output dir for that attempt
        <asset_id>.glb  front.png back.png left.png right.png top.png bottom.png
        framing.json  build.log  qa_report.json

Blender runs the scratch copy with __file__ pointed at the tracked script, so the
builder's relative imports (../_shared) and OUT paths still resolve.

Error classes:
  * build_error (rc != 0, traceback, or no GLB): the coder model may patch the
    scratch copy for the next attempt. Its output is rejected unless it compiles,
    still contains the asset id, keeps >= 50% of the original length and uses no
    banned glTF kwargs.
  * qa_failure (rc == 0 but render/framing, geometry-audit or corroborated vision checks fail): no LLM rewrite
    (geometry is deterministic; retrying or "fixing" it blindly corrupts it). The
    loop stops and writes diagnostics (qa_reason, bbox, camera distances, render
    paths) to qa_report.json for human / threshold review.

Promotion happens only when rc == 0 AND qa approved:
  * attempt dir is copied to <built-dir>/<asset_id>/ (with qa_report.json)
  * --promote-glb PATH: the approved GLB is copied to the game path (manifest output_glb)
  * if the scratch builder was LLM-patched, it replaces the tracked script
    (the previous tracked version is kept under .work/attempts/<asset_id>/).
"""
from __future__ import annotations

import argparse
import base64
import io
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
from grade_assets import SUPPORTED_EXT, color_histogram_score, grade_pair, load_rgb  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[1]
ANGLES = ("front", "back", "left", "right", "top", "bottom")
ORBIT_ANGLES = ANGLES[1:]
OLLAMA_URL = "http://localhost:11434/api/chat"
OLLAMA_MODEL = "qwen2.5vl:7b"
CODER_MODEL = "qwen2.5-coder:7b"
QA_SCHEMA_VERSION = 2

BANNED_GLTF_KWARGS = ("export_selected", "export_all", "export_mesh_type")
BANNED_PATTERNS = [re.compile(rf"\b{k}\s*=") for k in BANNED_GLTF_KWARGS] + [
    re.compile(r"bpy\.ops\.object\.shade_smooth\s*\("),
]

BOOTSTRAP = """\
import os, sys
_scratch = os.environ["P12_SCRATCH_SCRIPT"]
_origin = os.environ["P12_ORIGIN_SCRIPT"]
sys.path.insert(0, os.path.dirname(_origin))
_g = {"__name__": "__main__", "__file__": _origin}
with open(_scratch, encoding="utf-8") as _f:
    exec(compile(_f.read(), _scratch, "exec"), _g)
"""

CODER_SYSTEM_PROMPT = (
    "You are a deterministic Blender 5.3.1 headless Python repair tool.\n"
    "Hard rules:\n"
    "- Output ONLY the complete corrected script inside a single ```python``` block.\n"
    "- Make the smallest change that fixes the traceback. Keep every builder function, every asset id "
    "string, every dimension and the main() builder list exactly as they are.\n"
    "- NEVER pass export_selected, export_all or export_mesh_type to bpy.ops.export_scene.gltf "
    "(they raise TypeError in 5.3.1). Do not call bpy.ops.export_scene.gltf directly at all: use export_glb / finish.\n"
    "- NEVER call bpy.ops.object.shade_smooth(); smooth shading is set via "
    "mesh.polygons.foreach_set('use_smooth', ...).\n"
    "- Do not access mat.use_nodes or nodes['Principled BSDF']; use make_mat / ensure_principled_material.\n"
    "- Reuse the shared helpers from phase12_contract / hb_helpers: reset_scene, make_mat, "
    "add_beveled_box, add_pillowy_box, add_cylinder, add_empty, add_collider_box, parent_to, finish, export_glb, "
    "connect_between (rod between two points: never hand-compute rotation angles), add_mount. "
    "Do not redefine them.\n"
    "- Keep the `if __name__ == \"__main__\": main()` guard. CLI args after '--' are handled by the contract.\n"
    "- NEVER invent bpy.ops operators."
)


# ---------------------------------------------------------------------------
# Pure helpers (unit-tested)
# ---------------------------------------------------------------------------
def find_reference(ref_dir: Path, asset_name: str) -> Path | None:
    for ext in SUPPORTED_EXT:
        candidate = ref_dir / f"{asset_name}{ext}"
        if candidate.is_file():
            return candidate
    return None


def extract_python_code(text: str) -> str:
    match = re.search(r"```(?:python)?\s*(.*?)```", text, re.DOTALL | re.IGNORECASE)
    return (match.group(1) if match else text).strip()


def banned_usages(code: str) -> list[str]:
    return [p.pattern for p in BANNED_PATTERNS if p.search(code)]


def validate_llm_patch(new_code: str, original_code: str, asset_id: str) -> str | None:
    """Return a rejection reason, or None when the patch is acceptable."""
    try:
        compile(new_code, "<llm_patch>", "exec")
    except SyntaxError as exc:
        return f"invalid syntax: {exc}"
    if f'"{asset_id}"' not in new_code and f"'{asset_id}'" not in new_code:
        return f"patch dropped the asset id {asset_id!r}"
    if len(new_code) < 0.5 * len(original_code):
        return f"patch shrank the script from {len(original_code)} to {len(new_code)} chars"
    bad = banned_usages(new_code)
    if bad:
        return f"patch uses banned Blender APIs: {bad}"
    return None


# --- Tier 1 gates (single place for thresholds) -----------------------------------------
GATES = {
    "empty_render_pct": 0.2,      # a view with less silhouette than this is an empty/broken render
    "min_extent_pct": 60.0,       # the object's long axis must span this much of the frame in its best view
    "max_zero_area_ratio": 0.01,  # degenerate faces / tris
    "min_smooth_ratio": 0.8,      # share of surface area smooth-shaded
    "max_coarse_ratio": 0.25,     # share of smooth edges bent > 40 deg (visible faceting)
}
VISION_FACETING = ("facet", "low-poly", "low poly", "flat shad", "polygonal")
VISION_DETACHED = ("detach", "float", "disconnect", "separate")


def geometry_checks(geo: dict | None) -> tuple[list[str], list[str]]:
    """(failures, warnings) from geometry_audit output."""
    if not geo:
        return ["geometry: audit missing"], []
    fails, warns = [], []
    if not geo.get("exists") or not geo.get("tris"):
        fails.append("geometry: GLB has no renderable triangles")
        return fails, warns
    if geo.get("nan_verts"):
        fails.append(f"geometry: {geo['nan_verts']} NaN/inf vertices")
    zr = geo.get("zero_area_faces", 0) / max(geo["tris"], 1)
    if zr > GATES["max_zero_area_ratio"]:
        fails.append(f"geometry: degenerate faces {zr:.1%} > {GATES['max_zero_area_ratio']:.0%}")
    elif geo.get("zero_area_faces"):
        warns.append(f"geometry: {geo['zero_area_faces']} zero-area faces")
    if geo.get("smooth_ratio", 1.0) < GATES["min_smooth_ratio"]:
        fails.append(f"geometry: flat-shaded surface (smooth {geo['smooth_ratio']:.0%} < {GATES['min_smooth_ratio']:.0%})")
    if geo.get("coarse_smooth_edge_ratio", 0.0) > GATES["max_coarse_ratio"]:
        fails.append(f"geometry: coarse curvature ({geo['coarse_smooth_edge_ratio']:.0%} of smooth edges > 40 deg)")
    if not geo.get("materials"):
        fails.append("geometry: no materials")
    for d in geo.get("detached_unpaired", []):
        who = ", ".join(d.get("objects", [])) or f"part at {d['center']}"
        warns.append(f"geometry: detached {who} -> nearest {d.get('nearest', '?')} gap {d['gap']} ft")
    return fails, warns


def vision_checks(vis: dict | None, geo: dict | None) -> tuple[list[str], list[str]]:
    """Vision is advisory: an issue fails only when a measured check corroborates it."""
    if not vis:
        return [], []
    if vis.get("error"):
        return [], [f"vision: unavailable ({vis['error']})"]
    fails, warns = [], []
    geo = geo or {}
    # OVR-002: corroborate faceting with curvature measured on curved surfaces only (honest flat panels excluded)
    curved = geo.get("smooth_ratio_curved", geo.get("smooth_ratio", 1.0))
    faceted = curved < 0.95 or geo.get("coarse_smooth_edge_ratio", 0.0) > 0.10
    detached = bool(geo.get("detached_unpaired"))
    for issue in vis.get("issues", []):
        low = issue.lower()
        if any(k in low for k in VISION_FACETING):
            (fails if faceted else warns).append(
                f"vision: {issue} [{'corroborated' if faceted else 'not corroborated: smooth/curvature metrics OK'}]")
        elif any(k in low for k in VISION_DETACHED):
            (fails if detached else warns).append(
                f"vision: {issue} [{'corroborated by detached_unpaired' if detached else 'not corroborated: no unpaired detached parts'}]")
        else:
            warns.append(f"vision: {issue} [advisory]")
    return fails, warns


def classify_failures(failures: list[str]) -> str:
    """qa_reason bucket for a failed graded attempt."""
    if not failures:
        return "approved"
    if any(f.startswith("geometry:") for f in failures):
        return "geometry"
    if any(f.startswith("vision:") for f in failures):
        return "vision"
    if any(("render" in f) or ("framing" in f) or f.startswith("Missing render") for f in failures):
        return "render"
    return "qa"


def silhouette_stats(png: Path) -> dict:
    with Image.open(png) as img:
        alpha = np.asarray(img.convert("RGBA").split()[-1], dtype=np.uint8)
    mask = alpha > 10
    cov = round(float(mask.sum()) / mask.size * 100, 2)
    ys, xs = np.nonzero(mask)
    if len(xs):
        bbox = [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]
        extent = round(max((bbox[2] - bbox[0] + 1) / mask.shape[1], (bbox[3] - bbox[1] + 1) / mask.shape[0]) * 100, 2)
    else:
        bbox, extent = None, 0.0
    return {"coverage_pct": cov, "alpha_bbox_px": bbox, "extent_pct": extent}


def grade_views(
    out_dir: Path,
    ref_path: Path | None,
    min_score: float,
    min_color: float,
) -> dict:
    failures: list[str] = []
    report: dict = {"failures": failures, "hero": None, "orbit": [], "renders": {}}
    ref_arr = load_rgb(ref_path, (256, 256)) if ref_path else None

    if ref_path and (out_dir / "front.png").is_file():
        hero = grade_pair(ref_path, out_dir / "front.png", min_score)
        report["hero"] = hero
        if hero["status"] != "PASS":
            failures.append(
                f"Hero front failed ({hero['score']}% < {min_score}%): "
                f"SSIM={hero['ssim']}%, Color={hero['color_match']}%, Aspect={hero['aspect_match']}%"
            )

    for angle in ANGLES:
        view_path = out_dir / f"{angle}.png"
        if not view_path.is_file():
            failures.append(f"Missing render angle: {angle}.png")
            continue
        report["renders"][angle] = str(view_path)
        row = {"angle": angle, **silhouette_stats(view_path)}
        if row["coverage_pct"] < GATES["empty_render_pct"]:
            failures.append(f"Empty render: {angle}.png silhouette {row['coverage_pct']}% < {GATES['empty_render_pct']}%")
        if ref_arr is not None and angle in ORBIT_ANGLES:
            with Image.open(view_path) as img:
                rgb = np.asarray(img.convert("RGB").resize((256, 256), Image.Resampling.LANCZOS), dtype=np.uint8)
            row["color_match"] = round(color_histogram_score(ref_arr, rgb) * 100, 2)
            if row["color_match"] < min_color:
                failures.append(f"{angle}.png color drifted from reference ({row['color_match']}% < {min_color}%)")
        report["orbit"].append(row)
    if report["orbit"]:
        best = max(r["extent_pct"] for r in report["orbit"])
        if best < GATES["min_extent_pct"]:
            failures.append(f"Bad framing: object spans at most {best}% of the frame (< {GATES['min_extent_pct']}%)")
    return report


def make_contact_sheet_b64(out_dir: Path) -> str:
    tile = 320
    sheet = Image.new("RGB", (tile * 3, tile * 2), (240, 240, 240))
    draw = ImageDraw.Draw(sheet)
    for idx, angle in enumerate(ANGLES):
        p = out_dir / f"{angle}.png"
        if not p.is_file():
            continue
        with Image.open(p) as img:
            rgba = img.convert("RGBA")
            bg = Image.new("RGBA", rgba.size, (240, 240, 240, 255))
            bg.alpha_composite(rgba)
            rgb = bg.convert("RGB")
            rgb.thumbnail((tile - 8, tile - 24), Image.Resampling.LANCZOS)
            x, y = (idx % 3) * tile + 4, (idx // 3) * tile + 20
            sheet.paste(rgb, (x, y))
            draw.text((x + 4, (idx // 3) * tile + 4), angle.upper(), fill=(20, 20, 20))
    buf = io.BytesIO()
    sheet.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode("utf-8")


# ---------------------------------------------------------------------------
# Ollama
# ---------------------------------------------------------------------------
def _ollama_chat(payload: dict, timeout: int) -> str:
    req = urllib.request.Request(
        OLLAMA_URL, data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"}, method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))["message"]["content"]


def ollama_visual_audit(out_dir: Path, asset_name: str, model: str) -> dict:
    """Returns {"model", "pass", "issues", "error"}; never raises."""
    prompt = (
        f"Inspect this 3x2 render sheet (FRONT, BACK, LEFT, RIGHT, TOP, BOTTOM) of a modular 3D game "
        f"asset named '{asset_name}'. It may intentionally be a partial module (e.g. a bare chassis "
        "frame without body panels, a single wheel, an interior part).\n"
        "Fail it ONLY for real defects:\n"
        "1. Visible low-poly faceting or flat shading on surfaces that should be curved.\n"
        "2. Parts clearly floating/detached from the rest of the model.\n"
        "3. Broken geometry: inverted/missing faces, spikes, or an empty/garbled render.\n\n"
        'Reply with STRICT JSON only: {"pass": true/false, "issues": ["short issue", ...]}'
    )
    result = {"model": model, "pass": False, "issues": [], "error": None}
    try:
        raw = _ollama_chat({
            "model": model, "stream": False, "format": "json", "options": {"temperature": 0, "seed": 0},
            "messages": [{"role": "user", "content": prompt, "images": [make_contact_sheet_b64(out_dir)]}],
        }, timeout=180)
        data = json.loads(raw)
        result["pass"] = bool(data.get("pass", False))
        result["issues"] = [str(i) for i in (data.get("issues") or [])]
        if not result["pass"] and not result["issues"]:
            result["issues"] = ["rejected without listing specific issues"]
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError, KeyError) as exc:
        result["error"] = f"{type(exc).__name__}: {exc}"
    return result


VISION_CACHE = REPO_ROOT / ".work" / "vision_cache.json"


def cached_visual_audit(out_dir: Path, glb: Path, asset_name: str, model: str) -> dict:
    """Vision verdict cached by (GLB sha256, model): unchanged geometry never costs a second call."""
    import hashlib

    key = f"{hashlib.sha256(glb.read_bytes()).hexdigest()}:{model}"
    cache = json.loads(VISION_CACHE.read_text(encoding="utf-8")) if VISION_CACHE.is_file() else {}
    if key in cache:
        return dict(cache[key], cached=True)
    vis = ollama_visual_audit(out_dir, asset_name, model)
    if not vis.get("error"):
        cache[key] = vis
        VISION_CACHE.parent.mkdir(parents=True, exist_ok=True)
        VISION_CACHE.write_text(json.dumps(cache, indent=1), encoding="utf-8")
    return dict(vis, cached=False)


def request_build_fix(scratch: Path, original_code: str, asset_id: str, err_tail: str, model: str) -> dict:
    """Ask the coder model to patch the scratch copy. Returns {"applied", "reason"}."""
    current = scratch.read_text(encoding="utf-8")
    user_prompt = (
        f"The Blender 5.3.1 builder below crashed while building asset `{asset_id}`.\n\n"
        f"Traceback / log tail:\n```\n{err_tail}\n```\n\n"
        f"Current script:\n```python\n{current}\n```"
    )
    try:
        raw = _ollama_chat({
            "model": model, "stream": False, "options": {"temperature": 0.1},
            "messages": [
                {"role": "system", "content": CODER_SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
        }, timeout=300)
    except (urllib.error.URLError, TimeoutError, OSError, KeyError, json.JSONDecodeError) as exc:
        return {"applied": False, "reason": f"ollama unavailable: {exc}"}
    new_code = extract_python_code(raw)
    reason = validate_llm_patch(new_code, original_code, asset_id)
    if reason:
        return {"applied": False, "reason": f"rejected LLM patch: {reason}"}
    scratch.write_text(new_code, encoding="utf-8")
    return {"applied": True, "reason": "patched scratch copy"}


# ---------------------------------------------------------------------------
# Blender runs
# ---------------------------------------------------------------------------
def run_build(blender: str, scratch: Path, origin: Path, asset: str, glb: Path, bootstrap: Path, log: Path) -> int:
    env = dict(os.environ, P12_SCRATCH_SCRIPT=str(scratch), P12_ORIGIN_SCRIPT=str(origin))
    proc = subprocess.run(
        [blender, "--background", "--factory-startup", "--python-exit-code", "1",
         "--python", str(bootstrap), "--", "--asset", asset, "--output", str(glb)],
        capture_output=True, text=True, env=env, cwd=str(REPO_ROOT),
    )
    log.write_text(f"$ rc={proc.returncode}\n--- stdout ---\n{proc.stdout}\n--- stderr ---\n{proc.stderr}", encoding="utf-8")
    return proc.returncode


def run_render(blender: str, render_script: Path, glb: Path, out_dir: Path, log: Path) -> int:
    proc = subprocess.run(
        [blender, "--background", "--factory-startup", "--python-exit-code", "1",
         "--python", str(render_script), "--", "--input", str(glb), "--output-dir", str(out_dir)],
        capture_output=True, text=True, cwd=str(REPO_ROOT),
    )
    with log.open("a", encoding="utf-8") as fh:
        fh.write(f"\n\n=== render rc={proc.returncode} ===\n{proc.stdout}\n{proc.stderr}")
    return proc.returncode


def _tail(log: Path, n: int = 1500) -> str:
    text = log.read_text(encoding="utf-8", errors="replace") if log.is_file() else ""
    m = text.rfind("Traceback (most recent call last)")
    return (text[m:] if m >= 0 else text)[-n:]


def _write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")


# ---------------------------------------------------------------------------
# Main loop
# ---------------------------------------------------------------------------
def main() -> None:
    ap = argparse.ArgumentParser(description="Sandboxed build -> render -> grade -> gated repair loop.")
    ap.add_argument("--asset", required=True)
    ap.add_argument("--blender-bin", default=r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")
    ap.add_argument("--build-script", required=True)
    ap.add_argument("--render-script", default="blender/scripts/render_thumbnails.py")
    ap.add_argument("--ref-dir", default="./assets")
    ap.add_argument("--work-dir", default="./.work/attempts")
    ap.add_argument("--built-dir", default="./assets/built")
    ap.add_argument("--staging-dir", default=None, help="deprecated, ignored (attempts live in --work-dir)")
    ap.add_argument("--promote-glb", default=None, help="copy the approved GLB here (manifest output_glb)")
    ap.add_argument("--report-out", default=None, help="also write the final qa_report.json here")
    ap.add_argument("--max-retries", type=int, default=3)
    ap.add_argument("--min-score", type=float, default=75.0)
    ap.add_argument("--min-coverage", type=float, default=None, help="deprecated, ignored (Tier 1 framing/geometry gates)")
    ap.add_argument("--min-color", type=float, default=45.0)
    ap.add_argument("--ollama-model", default=OLLAMA_MODEL)
    ap.add_argument("--coder-model", default=CODER_MODEL)
    ap.add_argument("--vision", choices=("on", "off"), default="on")
    ap.add_argument("--llm-fix", choices=("on", "off"), default="on", help="allow coder-model patches for build errors")
    args = ap.parse_args()

    asset = args.asset
    origin = Path(args.build_script).resolve()
    work = (REPO_ROOT / args.work_dir).resolve() if not Path(args.work_dir).is_absolute() else Path(args.work_dir)
    asset_work = work / asset
    asset_work.mkdir(parents=True, exist_ok=True)
    built_dir = ((REPO_ROOT / args.built_dir).resolve() if not Path(args.built_dir).is_absolute() else Path(args.built_dir)) / asset
    ref_path = find_reference((REPO_ROOT / args.ref_dir).resolve(), asset)
    render_script = (REPO_ROOT / args.render_script).resolve()
    bootstrap = asset_work / "_bootstrap.py"
    bootstrap.write_text(BOOTSTRAP, encoding="utf-8")

    original_code = origin.read_text(encoding="utf-8")
    scratch_src = original_code
    llm_patched = False
    report: dict = {}

    for attempt in range(1, args.max_retries + 1):
        print(f"\n=== [{asset}] Attempt {attempt}/{args.max_retries} ===", flush=True)
        scratch = asset_work / f"attempt_{attempt}.py"
        scratch.write_text(scratch_src, encoding="utf-8")
        out_dir = asset_work / f"attempt_{attempt}"
        if out_dir.exists():
            shutil.rmtree(out_dir)
        out_dir.mkdir(parents=True)
        glb = out_dir / f"{asset}.glb"
        log = out_dir / "build.log"

        report = {
            "schema_version": QA_SCHEMA_VERSION,
            "asset_id": asset,
            "approved": False,
            "qa_reason": None,
            "attempt": attempt,
            "timestamp_utc": datetime.now(timezone.utc).isoformat(),
            "build": {"script": str(origin), "scratch_script": str(scratch), "llm_patched": llm_patched,
                      "rc": None, "log": str(log)},
            "glb": {"path": str(glb), "bytes": 0},
            "thresholds": dict(GATES, min_score=args.min_score, min_color=args.min_color),
            "framing": None, "geometry": None, "renders": {}, "orbit": [], "hero": None, "vision": None,
            "failures": [], "warnings": [],
        }
        report_path = out_dir / "qa_report.json"

        rc = run_build(args.blender_bin, scratch, origin, asset, glb, bootstrap, log)
        report["build"]["rc"] = rc
        if rc != 0 or not glb.is_file():
            err = _tail(log)
            report["qa_reason"] = "build_error"
            report["failures"] = [f"Blender build failed (rc={rc}, glb={'yes' if glb.is_file() else 'missing'})", err]
            _write_json(report_path, report)
            print(f"[FAIL] build_error rc={rc}; log: {log}\n{err[-600:]}", flush=True)
            if attempt < args.max_retries and args.llm_fix == "on":
                fix = request_build_fix(scratch, original_code, asset, err, args.coder_model)
                report["build"]["llm_fix"] = fix
                _write_json(report_path, report)
                print(f"  [OLLAMA] {fix['reason']}", flush=True)
                if fix["applied"]:
                    scratch_src = scratch.read_text(encoding="utf-8")
                    llm_patched = True
                    continue
            break  # identical code would fail identically

        report["glb"]["bytes"] = glb.stat().st_size
        rrc = run_render(args.blender_bin, render_script, glb, out_dir, log)
        for key, fname in (("framing", "framing.json"), ("geometry", "geometry.json")):
            f = out_dir / fname
            if f.is_file():
                report[key] = json.loads(f.read_text(encoding="utf-8"))
        graded = grade_views(out_dir, ref_path, args.min_score, args.min_color)
        report.update({k: graded[k] for k in ("hero", "orbit", "renders")})
        failures = list(graded["failures"])
        if rrc != 0:
            failures.insert(0, f"render_thumbnails failed (rc={rrc}); see {log}")
        g_fail, g_warn = geometry_checks(report["geometry"])
        failures += g_fail
        warnings = list(g_warn)

        if args.vision == "on" and not failures:
            vis = cached_visual_audit(out_dir, glb, asset, args.ollama_model)
            report["vision"] = vis
            v_fail, v_warn = vision_checks(vis, report["geometry"])
            failures += v_fail
            warnings += v_warn

        report["failures"] = failures
        report["warnings"] = warnings
        report["approved"] = not failures
        report["qa_reason"] = classify_failures(failures)
        _write_json(report_path, report)

        if report["approved"]:
            if built_dir.exists():
                shutil.rmtree(built_dir)
            shutil.copytree(out_dir, built_dir)
            final = dict(report, renders={a: str(built_dir / f"{a}.png") for a in report["renders"]},
                         glb=dict(report["glb"], path=str(built_dir / f"{asset}.glb")))
            if args.promote_glb:
                dest = Path(args.promote_glb)
                dest = dest if dest.is_absolute() else (REPO_ROOT / dest)
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(glb, dest)
                final["promoted_glb"] = str(dest)
            if llm_patched and scratch_src != original_code:
                shutil.copy2(origin, asset_work / f"tracked_before_promotion_{datetime.now():%Y%m%d_%H%M%S}.py")
                origin.write_text(scratch_src, encoding="utf-8")
                final["build"]["promoted_script"] = True
            _write_json(built_dir / "qa_report.json", final)
            if args.report_out:
                _write_json(Path(args.report_out), final)
            print(f"[PASS] {asset} approved on attempt {attempt} -> {built_dir}", flush=True)
            return

        print(f"[FAIL] {report['qa_reason']} on attempt {attempt}; report: {report_path}", flush=True)
        for f in failures:
            print(f"   - {f}", flush=True)
        # QA failures on a successful build are deterministic: no LLM geometry rewrites, no blind retries.
        break

    if args.report_out and report:
        _write_json(Path(args.report_out), report)
    print(f"\n[ABORT] {asset} not approved (qa_reason={report.get('qa_reason')}). "
          f"Tracked script untouched: {origin}", flush=True)
    raise SystemExit(1)


if __name__ == "__main__":
    main()
