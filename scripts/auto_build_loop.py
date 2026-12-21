#!/usr/bin/env python3
"""
auto_build_loop.py

Closed-loop QA worker for 3D assets using local Ollama models:
1. Runs Blender build script -> assets/_staging/<asset>/<asset>.glb
2. Runs render_thumbnails.py -> 6 orbit PNGs
3. Runs automated grading (coverage + optional reference match)
4. Runs Ollama Vision audit on the 3x2 contact sheet to catch geometry/shading defects
5. On FAIL: sends failures + code (plus contact sheet if using a vision model) to Ollama
   coder model to rewrite the script, backs up the old script, and retries up to --max-retries.
6. On PASS: promotes .glb + 6 renders + qa_report.json to assets/built/<asset>/
"""

import argparse
import base64
import io
import json
import re
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
from grade_assets import grade_pair, color_histogram_score, load_rgb, SUPPORTED_EXT

ORBIT_ANGLES = ("back", "left", "right", "top", "bottom")
OLLAMA_URL = "http://localhost:11434/api/chat"
OLLAMA_MODEL = "qwen2.5vl:7b"
CODER_MODEL = "qwen2.5-coder:7b"


def find_reference(ref_dir: Path, asset_name: str) -> Path | None:
    for ext in SUPPORTED_EXT:
        candidate = ref_dir / f"{asset_name}{ext}"
        if candidate.is_file():
            return candidate
    return None


def make_contact_sheet_b64(stage_dir: Path) -> str:
    """Combines front/back/left/right/top/bottom into one 3x2 grid PNG as base64."""
    angles = ("front", "back", "left", "right", "top", "bottom")
    tile = 320
    sheet = Image.new("RGB", (tile * 3, tile * 2), (240, 240, 240))
    draw = ImageDraw.Draw(sheet)

    for idx, angle in enumerate(angles):
        p = stage_dir / f"{angle}.png"
        if not p.is_file():
            continue
        with Image.open(p) as img:
            rgb = img.convert("RGB")
            rgb.thumbnail((tile - 8, tile - 24), Image.Resampling.LANCZOS)
            x = (idx % 3) * tile + 4
            y = (idx // 3) * tile + 20
            sheet.paste(rgb, (x, y))
            draw.text((x + 4, (idx // 3) * tile + 4), angle.upper(), fill=(20, 20, 20))

    buf = io.BytesIO()
    sheet.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode("utf-8")


def extract_python_code(text: str) -> str:
    match = re.search(r"```(?:python)?\s*(.*?)```", text, re.DOTALL | re.IGNORECASE)
    return (match.group(1) if match else text).strip()


def grade_staging(
    stage_dir: Path,
    ref_path: Path | None,
    min_score: float,
    min_coverage: float,
    min_color: float,
) -> dict:
    failures = []
    report = {"approved": False, "failures": failures, "hero": None, "orbit": []}

    ref_arr = load_rgb(ref_path, (256, 256)) if ref_path else None

    if ref_path:
        hero = grade_pair(ref_path, stage_dir / "front.png", min_score)
        report["hero"] = hero
        if hero["status"] != "PASS":
            failures.append(
                f"Hero front failed ({hero['score']}% < {min_score}%): "
                f"SSIM={hero['ssim']}%, Color={hero['color_match']}%, Aspect={hero['aspect_match']}%"
            )

    for angle in ("front",) + ORBIT_ANGLES:
        view_path = stage_dir / f"{angle}.png"
        if not view_path.is_file():
            failures.append(f"Missing render angle: {angle}.png")
            continue

        with Image.open(view_path) as img:
            rgba = img.convert("RGBA")
            alpha = np.asarray(rgba.split()[-1], dtype=np.uint8)
            rgb = np.asarray(rgba.convert("RGB").resize((256, 256), Image.Resampling.LANCZOS), dtype=np.uint8)

        coverage = round(float(np.count_nonzero(alpha > 10) / alpha.size) * 100, 2)
        if coverage < min_coverage:
            failures.append(f"{angle}.png silhouette coverage too low ({coverage}% < {min_coverage}%)")

        if ref_arr is not None and angle in ORBIT_ANGLES:
            color_match = round(color_histogram_score(ref_arr, rgb) * 100, 2)
            if color_match < min_color:
                failures.append(f"{angle}.png color drifted from reference ({color_match}% < {min_color}%)")
            report["orbit"].append({"angle": angle, "coverage_pct": coverage, "color_match": color_match})
        else:
            report["orbit"].append({"angle": angle, "coverage_pct": coverage})

    report["approved"] = len(failures) == 0
    return report


def ollama_visual_audit(stage_dir: Path, asset_name: str, model: str) -> list[str]:
    """Asks Ollama Vision to judge the 3x2 contact sheet for geometry/shading defects."""
    sheet_b64 = make_contact_sheet_b64(stage_dir)
    prompt = (
        f"Inspect this 3x2 render sheet (FRONT, BACK, LEFT, RIGHT, TOP, BOTTOM) "
        f"of a 3D game asset named '{asset_name}'.\n"
        "Check strictly for defects:\n"
        "1. Low-poly faceting or flat shading on curved surfaces.\n"
        "2. Solid/unhollowed openings (e.g., a mug or cup without an open hollow cavity visible from TOP).\n"
        "3. Blocky, detached, or misshapen handles/secondary parts (e.g., a cube instead of a curved D-loop).\n\n"
        "Reply with STRICT JSON only:\n"
        '{"pass": true/false, "issues": ["short issue 1", "short issue 2"]}'
    )

    payload = json.dumps({
        "model": model,
        "stream": False,
        "format": "json",
        "messages": [{"role": "user", "content": prompt, "images": [sheet_b64]}],
    }).encode("utf-8")

    req = urllib.request.Request(
        OLLAMA_URL,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    print(f"  [AUDIT] Running Ollama Vision critique on {asset_name} ({model})...")
    with urllib.request.urlopen(req, timeout=120) as resp:
        raw = json.loads(resp.read().decode("utf-8"))["message"]["content"]

    result = json.loads(raw)
    if result.get("pass", False):
        return []
    return result.get("issues") or ["Ollama Vision rejected the asset without listing specific issues."]


def send_to_generator(
    build_script: Path,
    failures: list[str],
    stage_dir: Path,
    attempt: int,
    model: str,
) -> None:
    current_code = build_script.read_text(encoding="utf-8")
    is_vision = any(tag in model.lower() for tag in ("vl", "vision", "llava"))
    sheet_b64 = make_contact_sheet_b64(stage_dir) if (is_vision and (stage_dir / "front.png").is_file()) else None

    system_prompt = (
        "You are a deterministic Blender 5.3 headless Python repair tool.\n"
        "Hard rules:\n"
        "- Output ONLY valid Python inside a single ```python``` block.\n"
        "- NEVER invent bpy.ops operators (FORBIDDEN: bpy.ops.mesh.lorem_ipsum, "
        "bpy.ops.object.editmode_enter, bpy.ops.object.editmode_toggle).\n"
        "- Prefer bmesh or Object-mode modifiers (SOLIDIFY, SUBSURF, BEVEL) over edit-mode operators.\n"
        "- Use primitive_cylinder_add(vertices=64, radius=..., depth=...) rather than depth= on primitive_circle_add.\n"
        "- Use bpy.ops.object.shade_smooth() for smooth shading.\n"
        "- Preserve CLI argument parsing for --output and export GLB via bpy.ops.export_scene.gltf."
    )

    image_note = (
        f"Attempt {attempt} produced the attached 3x2 multi-angle render sheet (FRONT, BACK, LEFT, RIGHT, TOP, BOTTOM).\n\n"
        if sheet_b64
        else f"Attempt {attempt} failed automated QA checks or crashed during Blender execution.\n\n"
    )

    user_prompt = (
        f"Fix `{build_script.name}`.\n"
        + image_note
        + "Failures:\n"
        + "\n".join(f"- {f}" for f in failures)
        + "\n\nVisual standards:\n"
        "- Smooth-shaded, high-resolution curved geometry (64 segments, no low-poly faceting).\n"
        "- Realistic wall thickness and hollowed openings where appropriate.\n"
        "- Properly shaped, attached secondary parts (e.g., hollow curved D-loop handles).\n\n"
        "Current script:\n"
        f"```python\n{current_code}\n```"
    )

    user_msg = {"role": "user", "content": user_prompt}
    if sheet_b64:
        user_msg["images"] = [sheet_b64]

    payload = json.dumps({
        "model": model,
        "stream": False,
        "options": {"temperature": 0.2},
        "messages": [
            {"role": "system", "content": system_prompt},
            user_msg,
        ],
    }).encode("utf-8")

    req = urllib.request.Request(
        OLLAMA_URL,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    print(f"  [OLLAMA] Asking {model} to fix {build_script.name} (attempt {attempt})...")
    with urllib.request.urlopen(req, timeout=180) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    raw_reply = data["message"]["content"]
    new_code = extract_python_code(raw_reply)

    try:
        compile(new_code, str(build_script), "exec")
    except SyntaxError as exc:
        print(f"  [OLLAMA] Returned invalid Python syntax ({exc}); keeping previous script.")
        return

    backup = build_script.with_suffix(f".attempt{attempt}.bak")
    backup.write_text(current_code, encoding="utf-8")
    build_script.write_text(new_code, encoding="utf-8")
    print(f"  [OLLAMA] Updated {build_script.name} (backup saved to {backup.name})")


def main() -> None:
    parser = argparse.ArgumentParser(description="Auto build -> render -> grade -> Ollama retry loop.")
    parser.add_argument("--asset", required=True)
    parser.add_argument("--blender-bin", default=r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")
    parser.add_argument("--build-script", required=True)
    parser.add_argument("--render-script", default="blender/scripts/render_thumbnails.py")
    parser.add_argument("--ref-dir", default="./assets")
    parser.add_argument("--staging-dir", default="./assets/_staging")
    parser.add_argument("--built-dir", default="./assets/built")
    parser.add_argument("--max-retries", type=int, default=3)
    parser.add_argument("--min-score", type=float, default=75.0)
    parser.add_argument("--min-coverage", type=float, default=8.0)
    parser.add_argument("--min-color", type=float, default=45.0)
    parser.add_argument("--ollama-model", default=OLLAMA_MODEL)
    parser.add_argument("--coder-model", default=CODER_MODEL)
    args = parser.parse_args()

    build_script = Path(args.build_script).resolve()
    stage_dir = Path(args.staging_dir).resolve() / args.asset
    built_dir = Path(args.built_dir).resolve() / args.asset
    ref_path = find_reference(Path(args.ref_dir).resolve(), args.asset)

    for attempt in range(1, args.max_retries + 1):
        print(f"\n=== [{args.asset}] Attempt {attempt}/{args.max_retries} ===")
        if stage_dir.exists():
            shutil.rmtree(stage_dir)
        stage_dir.mkdir(parents=True, exist_ok=True)
        staged_glb = stage_dir / f"{args.asset}.glb"

        build_proc = subprocess.run(
            [args.blender_bin, "--background", "--python", str(build_script), "--", "--output", str(staged_glb)],
            capture_output=True,
            text=True,
        )
        if build_proc.returncode != 0 or not staged_glb.is_file():
            err_tail = (build_proc.stderr or build_proc.stdout)[-1200:]
            print(f"[FAIL] Attempt {attempt} Blender build crashed:\n{err_tail}")
            if attempt < args.max_retries:
                send_to_generator(build_script, [f"Blender build error:\n{err_tail}"], stage_dir, attempt, args.coder_model)
            shutil.rmtree(stage_dir, ignore_errors=True)
            continue

        subprocess.run(
            [args.blender_bin, "--background", "--python", args.render_script, "--", "--input", str(staged_glb), "--output-dir", str(stage_dir)],
            check=True,
        )

        report = grade_staging(stage_dir, ref_path, args.min_score, args.min_coverage, args.min_color)

        vision_issues = ollama_visual_audit(stage_dir, args.asset, args.ollama_model)
        if vision_issues:
            report["failures"].extend(vision_issues)
            report["approved"] = False

        if report["approved"]:
            if built_dir.exists():
                shutil.rmtree(built_dir)
            shutil.move(str(stage_dir), str(built_dir))
            (built_dir / "qa_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
            print(f"[PASS] {args.asset} approved on attempt {attempt} -> {built_dir}")
            return

        print(f"[FAIL] Attempt {attempt} rejected:")
        for f in report["failures"]:
            print(f"   - {f}")

        if attempt < args.max_retries:
            send_to_generator(build_script, report["failures"], stage_dir, attempt, args.coder_model)
        shutil.rmtree(stage_dir, ignore_errors=True)

    print(f"\n[ABORT] {args.asset} failed after {args.max_retries} attempts.")
    raise SystemExit(1)


if __name__ == "__main__":
    main()