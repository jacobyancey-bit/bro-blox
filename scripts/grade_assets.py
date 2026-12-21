#!/usr/bin/env python3
"""
grade_assets.py

Compares built/rendered game assets against reference images and grades
each pair on visual fidelity (SSIM, color histogram, and aspect ratio).
Outputs:
1. grader_report.json - Scores, grades, and pass/fail status
2. grader_sheet.png   - Side-by-side visual comparison (Ref | Built | Score)
"""

import argparse
import json
from pathlib import Path
from typing import Dict, List, Any

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps
from skimage.metrics import structural_similarity as ssim

SUPPORTED_EXT = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tiff"}


def load_rgb(path: Path, size: tuple[int, int] | None = None) -> np.ndarray:
    with Image.open(path) as img:
        img = ImageOps.exif_transpose(img).convert("RGB")
        if size is not None:
            img = img.resize(size, Image.Resampling.LANCZOS)
        return np.asarray(img, dtype=np.uint8)


def color_histogram_score(ref: np.ndarray, built: np.ndarray) -> float:
    scores = []
    for ch in range(3):
        h1, _ = np.histogram(ref[:, :, ch], bins=64, range=(0, 256), density=True)
        h2, _ = np.histogram(built[:, :, ch], bins=64, range=(0, 256), density=True)
        denom = np.linalg.norm(h1) * np.linalg.norm(h2)
        if denom == 0:
            scores.append(0.0)
        else:
            scores.append(float(np.dot(h1, h2) / denom))
    return float(np.mean(scores))


def letter_grade(score: float) -> str:
    if score >= 90:
        return "A"
    if score >= 80:
        return "B"
    if score >= 70:
        return "C"
    if score >= 60:
        return "D"
    return "F"


def grade_pair(ref_path: Path, built_path: Path, pass_score: float) -> Dict[str, Any]:
    with Image.open(ref_path) as r_img, Image.open(built_path) as b_img:
        rw, rh = r_img.size
        bw, bh = b_img.size

    eval_size = (256, 256)
    ref_arr = load_rgb(ref_path, eval_size)
    built_arr = load_rgb(built_path, eval_size)

    ssim_val = float(ssim(ref_arr, built_arr, channel_axis=2, data_range=255))
    ssim_score = max(0.0, min(1.0, ssim_val))
    color_score = max(0.0, min(1.0, color_histogram_score(ref_arr, built_arr)))

    ar_ref = rw / rh if rh else 1.0
    ar_built = bw / bh if bh else 1.0
    ar_diff = abs(ar_ref - ar_built) / max(ar_ref, ar_built)
    ar_score = max(0.0, 1.0 - ar_diff)

    total_score = round((0.50 * ssim_score + 0.30 * color_score + 0.20 * ar_score) * 100, 2)
    status = "PASS" if total_score >= pass_score else "FAIL"

    return {
        "asset": ref_path.stem,
        "reference": str(ref_path),
        "built": str(built_path),
        "ssim": round(ssim_score * 100, 2),
        "color_match": round(color_score * 100, 2),
        "aspect_match": round(ar_score * 100, 2),
        "score": total_score,
        "grade": letter_grade(total_score),
        "status": status,
    }


def render_grader_sheet(records: List[Dict[str, Any]], output_path: Path, thumb: int = 220) -> None:
    if not records:
        return

    pad = 16
    row_h = thumb + 56
    sheet_w = pad * 4 + thumb * 2 + 240
    sheet_h = 60 + len(records) * row_h + pad

    sheet = Image.new("RGB", (sheet_w, sheet_h), (245, 246, 248))
    draw = ImageDraw.Draw(sheet)

    try:
        font_title = ImageFont.truetype("DejaVuSans-Bold.ttf", 20)
        font_bold = ImageFont.truetype("DejaVuSans-Bold.ttf", 14)
        font_reg = ImageFont.truetype("DejaVuSans.ttf", 12)
    except Exception:
        font_title = font_bold = font_reg = ImageFont.load_default()

    draw.text((pad, 18), f"Game Asset Visual Grader ({len(records)} pairs)", fill=(25, 28, 32), font=font_title)

    for i, rec in enumerate(records):
        y = 60 + i * row_h
        draw.rectangle([pad, y, sheet_w - pad, y + row_h - 10], fill=(255, 255, 255), outline=(220, 224, 230))

        for col_idx, key in enumerate(("reference", "built")):
            with Image.open(rec[key]) as img:
                img = ImageOps.exif_transpose(img).convert("RGB")
                img.thumbnail((thumb - 12, thumb - 12), Image.Resampling.LANCZOS)
                x_box = pad + col_idx * (thumb + pad) + 8
                sheet.paste(img, (x_box, y + 28))
                label = "REF" if col_idx == 0 else "BUILT"
                draw.text((x_box, y + 8), label, fill=(75, 85, 99), font=font_bold)

        tx = pad * 3 + thumb * 2
        color = (22, 163, 74) if rec["status"] == "PASS" else (220, 38, 38)
        draw.text((tx, y + 28), rec["asset"][:28], fill=(20, 20, 20), font=font_bold)
        draw.text((tx, y + 54), f"Score: {rec['score']}% ({rec['grade']})", fill=color, font=font_bold)
        draw.text((tx, y + 80), f"SSIM:   {rec['ssim']}%", fill=(55, 65, 81), font=font_reg)
        draw.text((tx, y + 100), f"Color:  {rec['color_match']}%", fill=(55, 65, 81), font=font_reg)
        draw.text((tx, y + 120), f"Aspect: {rec['aspect_match']}%", fill=(55, 65, 81), font=font_reg)

        draw.rectangle([tx, y + 150, tx + 76, y + 174], fill=color)
        draw.text((tx + 18, y + 154), rec["status"], fill=(255, 255, 255), font=font_bold)

    sheet.save(output_path)


def main():
    parser = argparse.ArgumentParser(description="Grade built game assets against reference images.")
    parser.add_argument("--ref-dir", type=str, default="./assets", help="Folder with reference images.")
    parser.add_argument("--built-dir", type=str, default="./assets/optimized", help="Folder with built/rendered assets.")
    parser.add_argument("--output-json", type=str, default="grader_report.json", help="Output JSON report.")
    parser.add_argument("--output-sheet", type=str, default="grader_sheet.png", help="Output side-by-side sheet.")
    parser.add_argument("--min-score", type=float, default=75.0, help="Minimum score (0-100) to pass.")
    args = parser.parse_args()

    ref_dir = Path(args.ref_dir).resolve()
    built_dir = Path(args.built_dir).resolve()

    ref_map = {
        p.stem: p for p in ref_dir.iterdir()
        if p.is_file() and p.suffix.lower() in SUPPORTED_EXT
    }
    built_map = {
        p.stem: p for p in built_dir.rglob("*")
        if p.is_file() and p.suffix.lower() in SUPPORTED_EXT
    }

    records = []
    for stem in sorted(ref_map.keys()):
        if stem in built_map:
            records.append(grade_pair(ref_map[stem], built_map[stem], args.min_score))

    if not records:
        print("[GRADER ERROR] No matching reference/built image pairs found.")
        raise SystemExit(1)

    passed = sum(1 for r in records if r["status"] == "PASS")
    failed = len(records) - passed
    avg_score = round(sum(r["score"] for r in records) / len(records), 2)

    summary = {"total": len(records), "pass": passed, "fail": failed, "avg_score": avg_score}
    Path(args.output_json).write_text(json.dumps({"summary": summary, "results": records}, indent=2), encoding="utf-8")
    render_grader_sheet(records, Path(args.output_sheet))

    print(f"Grader complete: {summary} -> {args.output_sheet}, {args.output_json}")
    for r in records:
        print(f"  [{r['status']}] {r['asset']}: {r['score']}% ({r['grade']}) | SSIM {r['ssim']}% | Color {r['color_match']}%")

    if failed > 0:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
