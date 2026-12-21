#!/usr/bin/env python3
"""
render_audit_sheet.py

Recursively scans an image asset directory, optionally optimizes images
(resize / WebP conversion), and generates:
1. audit_sheet.png  - Visual contact sheet with thumbnails and status badges
2. audit_report.json - Structured report consumed by audit_gate.py
"""

import argparse
import json
from pathlib import Path
from typing import Dict, List, Any, Optional
from PIL import Image, ImageDraw, ImageFont, ImageOps

SUPPORTED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tiff"}


def optimize_image(
    file_path: Path,
    max_dim: int,
    quality: int,
    convert_webp: bool,
    output_dir: Optional[Path] = None,
) -> Path:
    with Image.open(file_path) as img:
        img = ImageOps.exif_transpose(img)
        has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)

        if max(img.size) > max_dim:
            img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

        target_dir = output_dir if output_dir else file_path.parent
        target_dir.mkdir(parents=True, exist_ok=True)

        if convert_webp:
            target_path = target_dir / f"{file_path.stem}.webp"
            out_img = img.convert("RGBA" if has_alpha else "RGB")
            out_img.save(target_path, "WEBP", quality=quality, method=6)
        else:
            target_path = target_dir / file_path.name
            ext = file_path.suffix.lower()
            if ext in (".jpg", ".jpeg"):
                img.convert("RGB").save(target_path, "JPEG", quality=quality, optimize=True)
            elif ext == ".png":
                img.save(target_path, "PNG", optimize=True)
            elif ext == ".webp":
                img.convert("RGBA" if has_alpha else "RGB").save(target_path, "WEBP", quality=quality, method=6)
            else:
                img.save(target_path)

    return target_path


def analyze_image(
    file_path: Path,
    root_dir: Path,
    min_width: int,
    min_height: int,
    max_kb: float,
) -> Dict[str, Any]:
    size_kb = round(file_path.stat().st_size / 1024, 2)
    rel_name = file_path.relative_to(root_dir).as_posix()
    issues: List[str] = []

    try:
        with Image.open(file_path) as img:
            width, height = img.size
            img_format = img.format or file_path.suffix.upper().lstrip(".")
            mode = img.mode
            has_alpha = mode in ("RGBA", "LA") or (mode == "P" and "transparency" in img.info)
            aspect_ratio = round(width / height, 3) if height else 0.0

            if width < min_width or height < min_height:
                issues.append(f"LOW_RES ({width}x{height} < {min_width}x{min_height})")
            if size_kb > max_kb:
                issues.append(f"LARGE_FILE ({size_kb}KB > {max_kb}KB)")
            if img_format.upper() not in ("WEBP", "PNG", "JPEG", "JPG"):
                issues.append(f"NON_STANDARD_FORMAT ({img_format})")

            status = "PASS" if not issues else "WARN"
            return {
                "filename": rel_name,
                "path": str(file_path),
                "format": img_format,
                "mode": mode,
                "has_alpha": has_alpha,
                "width": width,
                "height": height,
                "aspect_ratio": aspect_ratio,
                "size_kb": size_kb,
                "status": status,
                "issues": issues,
            }
    except Exception as exc:
        return {
            "filename": rel_name,
            "path": str(file_path),
            "format": "UNKNOWN",
            "mode": "UNKNOWN",
            "has_alpha": False,
            "width": 0,
            "height": 0,
            "aspect_ratio": 0.0,
            "size_kb": size_kb,
            "status": "FAIL",
            "issues": [f"CORRUPT_OR_UNREADABLE: {exc}"],
        }


def render_contact_sheet(
    records: List[Dict[str, Any]],
    output_sheet: Path,
    cols: int = 4,
    thumb_size: int = 280,
    padding: int = 24,
) -> None:
    if not records:
        return

    rows = (len(records) + cols - 1) // cols
    cell_w = thumb_size + padding
    cell_h = thumb_size + 110
    sheet_w = cols * cell_w + padding
    sheet_h = rows * cell_h + padding + 60

    sheet = Image.new("RGB", (sheet_w, sheet_h), (245, 246, 248))
    draw = ImageDraw.Draw(sheet)

    try:
        font_title = ImageFont.truetype("DejaVuSans-Bold.ttf", 22)
        font_bold = ImageFont.truetype("DejaVuSans-Bold.ttf", 13)
        font_reg = ImageFont.truetype("DejaVuSans.ttf", 12)
    except Exception:
        font_title = ImageFont.load_default()
        font_bold = ImageFont.load_default()
        font_reg = ImageFont.load_default()

    draw.text((padding, 18), f"Asset Render Audit Sheet ({len(records)} files)", fill=(25, 28, 32), font=font_title)

    badge_colors = {
        "PASS": (22, 163, 74),
        "WARN": (217, 119, 6),
        "FAIL": (220, 38, 38),
    }

    for idx, rec in enumerate(records):
        r = idx // cols
        c = idx % cols
        x0 = padding + c * cell_w
        y0 = 60 + padding + r * cell_h

        draw.rectangle([x0, y0, x0 + thumb_size, y0 + cell_h - 14], fill=(255, 255, 255), outline=(220, 224, 230), width=1)

        try:
            with Image.open(rec["path"]) as img:
                img = ImageOps.exif_transpose(img).convert("RGBA")
                checker = Image.new("RGBA", img.size, (238, 240, 244, 255))
                composed = Image.alpha_composite(checker, img).convert("RGB")
                composed.thumbnail((thumb_size - 16, thumb_size - 16), Image.Resampling.LANCZOS)
                tw, th = composed.size
                sheet.paste(composed, (x0 + (thumb_size - tw) // 2, y0 + (thumb_size - th) // 2))
        except Exception:
            draw.text((x0 + 20, y0 + thumb_size // 2), "UNREADABLE IMAGE", fill=(220, 38, 38), font=font_bold)

        ty = y0 + thumb_size + 4
        name_display = rec["filename"] if len(rec["filename"]) <= 30 else "..." + rec["filename"][-27:]
        draw.text((x0 + 8, ty), name_display, fill=(20, 20, 20), font=font_bold)
        draw.text((x0 + 8, ty + 18), f"{rec['width']}x{rec['height']} | {rec['format']} | {rec['mode']}", fill=(75, 85, 99), font=font_reg)
        draw.text((x0 + 8, ty + 35), f"{rec['size_kb']} KB | AR {rec['aspect_ratio']}", fill=(75, 85, 99), font=font_reg)

        status = rec["status"]
        color = badge_colors.get(status, (100, 100, 100))
        draw.rectangle([x0 + 8, ty + 56, x0 + 68, ty + 76], fill=color)
        draw.text((x0 + 18, ty + 59), status, fill=(255, 255, 255), font=font_bold)

        if rec["issues"]:
            issue_txt = rec["issues"][0]
            if len(issue_txt) > 28:
                issue_txt = issue_txt[:25] + "..."
            draw.text((x0 + 74, ty + 59), issue_txt, fill=color, font=font_reg)

    sheet.save(output_sheet)


def main():
    parser = argparse.ArgumentParser(description="Recursively audit (and optionally optimize) image assets.")
    parser.add_argument("--input-dir", type=str, default="./assets", help="Root directory containing image assets.")
    parser.add_argument("--output-sheet", type=str, default="audit_sheet.png", help="Output contact sheet PNG path.")
    parser.add_argument("--output-json", type=str, default="audit_report.json", help="Output JSON report path.")
    parser.add_argument("--min-width", type=int, default=500, help="Minimum recommended width in px.")
    parser.add_argument("--min-height", type=int, default=480, help="Minimum recommended height in px.")
    parser.add_argument("--max-kb", type=float, default=1500.0, help="Maximum recommended file size in KB.")
    parser.add_argument("--cols", type=int, default=4, help="Number of columns in the contact sheet.")
    parser.add_argument("--optimize", action="store_true", help="Resize/compress images in-place (or to --optimized-dir).")
    parser.add_argument("--convert-webp", action="store_true", help="Convert images to WebP when --optimize is set.")
    parser.add_argument("--max-dim", type=int, default=1920, help="Max width/height when --optimize is set.")
    parser.add_argument("--quality", type=int, default=82, help="Compression quality (1-100) for --optimize.")
    parser.add_argument("--optimized-dir", type=str, default="", help="Optional output root for optimized copies.")
    args = parser.parse_args()

    input_dir = Path(args.input_dir).resolve()
    sheet_path = Path(args.output_sheet).resolve()
    opt_root = Path(args.optimized_dir).resolve() if args.optimized_dir else None

    files = sorted(
        p for p in input_dir.rglob("*")
        if p.is_file() and p.suffix.lower() in SUPPORTED_EXTENSIONS and p.resolve() != sheet_path
    )

    if args.optimize:
        processed: List[Path] = []
        for p in files:
            rel_parent = p.relative_to(input_dir).parent
            out_dir = (opt_root / rel_parent) if opt_root else None
            processed.append(optimize_image(p, args.max_dim, args.quality, args.convert_webp, out_dir))
        audit_root = opt_root if opt_root else input_dir
        files = processed
    else:
        audit_root = input_dir

    records = [analyze_image(p, audit_root, args.min_width, args.min_height, args.max_kb) for p in files]
    summary = {
        "total": len(records),
        "pass": sum(1 for r in records if r["status"] == "PASS"),
        "warn": sum(1 for r in records if r["status"] == "WARN"),
        "fail": sum(1 for r in records if r["status"] == "FAIL"),
    }

    report = {"summary": summary, "assets": records}
    Path(args.output_json).write_text(json.dumps(report, indent=2), encoding="utf-8")
    render_contact_sheet(records, Path(args.output_sheet), cols=args.cols)
    print(f"Audit complete: {summary} -> {args.output_sheet}, {args.output_json}")


if __name__ == "__main__":
    main()
