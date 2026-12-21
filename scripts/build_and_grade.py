#!/usr/bin/env python3
"""
build_and_grade.py

Orchestrates:
  1. Headless Blender build (.glb) + EEVEE thumbnail render (.png) -> assets/_staging/
  2. Visual grading against reference image in assets/ using grade_assets.py
  3. On FAIL -> delete staged artifacts and exit non-zero
  4. On PASS -> promote .glb and .png to assets/built/ and clean up _staging/
"""

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

# Reuse your existing grader logic directly
sys.path.insert(0, str(Path(__file__).resolve().parent))
from grade_assets import grade_pair, SUPPORTED_EXT


def find_reference(ref_dir: Path, asset_name: str) -> Path:
    for ext in SUPPORTED_EXT:
        candidate = ref_dir / f"{asset_name}{ext}"
        if candidate.is_file():
            return candidate
    raise FileNotFoundError(f"No reference image found for '{asset_name}' in {ref_dir}")


def cleanup_staging(*paths: Path) -> None:
    for p in paths:
        if p.exists():
            p.unlink()


def main():
    parser = argparse.ArgumentParser(description="Build in Blender, render to _staging/, grade, and promote/delete.")
    parser.add_argument("--asset", required=True, help="Asset stem name (matches reference filename without extension).")
    parser.add_argument("--blender-bin", default="blender", help="Path to Blender 5.3 executable.")
    parser.add_argument("--build-script", required=True, help="Path to Blender Python build script (outputs .glb).")
    parser.add_argument("--render-script", default="blender/scripts/render_thumbnails.py", help="Path to EEVEE thumbnail script.")
    parser.add_argument("--ref-dir", default="./assets", help="Directory containing reference images.")
    parser.add_argument("--staging-dir", default="./assets/_staging", help="Temporary scratch directory (gitignored).")
    parser.add_argument("--built-dir", default="./assets/built", help="Approved output directory.")
    parser.add_argument("--min-score", type=float, default=75.0, help="Minimum grader score (0-100) to approve.")
    args = parser.parse_args()

    ref_dir = Path(args.ref_dir).resolve()
    staging_dir = Path(args.staging_dir).resolve()
    built_dir = Path(args.built_dir).resolve()
    staging_dir.mkdir(parents=True, exist_ok=True)
    built_dir.mkdir(parents=True, exist_ok=True)

    ref_path = find_reference(ref_dir, args.asset)
    staged_glb = staging_dir / f"{args.asset}.glb"
    staged_png = staging_dir / f"{args.asset}.png"

    # 1. Headless Blender build -> .glb
    print(f"[1/4] Building {args.asset}.glb in headless Blender...")
    subprocess.run(
        [args.blender_bin, "--background", "--python", args.build_script, "--", "--output", str(staged_glb)],
        check=True,
    )

    # 2. EEVEE thumbnail render -> .png
    print(f"[2/4] Rendering EEVEE thumbnail to {staged_png}...")
    subprocess.run(
        [args.blender_bin, "--background", "--python", args.render_script, "--", "--input", str(staged_glb), "--output", str(staged_png)],
        check=True,
    )

    # 3. Grade staged render against reference
    print(f"[3/4] Grading {args.asset} against {ref_path.name} (threshold: {args.min_score}%)...")
    result = grade_pair(ref_path, staged_png, args.min_score)
    print(
        f"  [{result['status']}] {result['asset']}: {result['score']}% ({result['grade']}) | "
        f"SSIM {result['ssim']}% | Color {result['color_match']}% | Aspect {result['aspect_match']}%"
    )

    # 4. Promote or destroy
    if result["status"] == "PASS":
        final_glb = built_dir / staged_glb.name
        final_png = built_dir / staged_png.name
        shutil.move(str(staged_glb), str(final_glb))
        shutil.move(str(staged_png), str(final_png))
        print(f"[4/4] APPROVED -> promoted to {final_glb} and {final_png}")
    else:
        cleanup_staging(staged_glb, staged_png)
        print(f"[4/4] REJECTED -> deleted staged files from {staging_dir}")
        raise SystemExit(1)


if __name__ == "__main__":
    main()
