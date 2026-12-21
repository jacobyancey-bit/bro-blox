#!/usr/bin/env python3
"""
audit_gate.py

CI/CD / pre-build gate that validates audit_report.json produced by render_audit_sheet.py.
Exits with code 0 if all checks pass, or non-zero (1) if any blocking rule fails.
"""

import argparse
import json
import sys
from pathlib import Path
from typing import List


def evaluate_gate(
    report_path: Path,
    strict: bool = False,
    min_width: int = 500,
    min_height: int = 500,
    max_kb: float = 1500.0,
    allowed_formats: List[str] = None,
) -> int:
    if not report_path.exists():
        print(f"[GATE ERROR] Report not found: {report_path}", file=sys.stderr)
        return 1

    data = json.loads(report_path.read_text(encoding="utf-8"))
    assets = data.get("assets", [])
    if not assets:
        print("[GATE ERROR] No assets found in report.", file=sys.stderr)
        return 1

    allowed = {f.upper() for f in (allowed_formats or ["WEBP", "PNG", "JPEG", "JPG"])}
    hard_failures: List[str] = []
    warnings: List[str] = []

    for asset in assets:
        name = asset.get("filename", "UNKNOWN")
        status = asset.get("status", "FAIL")
        w = asset.get("width", 0)
        h = asset.get("height", 0)
        size_kb = asset.get("size_kb", 0.0)
        fmt = str(asset.get("format", "")).upper()

        if status == "FAIL" or w == 0 or h == 0:
            hard_failures.append(f"{name}: unreadable/corrupt image ({asset.get('issues')})")
            continue

        if fmt not in allowed:
            warnings.append(f"{name}: disallowed format '{fmt}' (allowed: {sorted(allowed)})")
        if w < min_width or h < min_height:
            warnings.append(f"{name}: resolution {w}x{h} below minimum {min_width}x{min_height}")
        if size_kb > max_kb:
            warnings.append(f"{name}: size {size_kb} KB exceeds max {max_kb} KB")

    print("=== ASSET AUDIT GATE ===")
    print(f"Assets checked : {len(assets)}")
    print(f"Hard failures  : {len(hard_failures)}")
    print(f"Warnings       : {len(warnings)}")

    if warnings:
        print("\nWarnings:")
        for msg in warnings:
            print(f"  [WARN] {msg}")

    if hard_failures:
        print("\nFailures:")
        for msg in hard_failures:
            print(f"  [FAIL] {msg}")
        print("\nRESULT: BLOCKED (hard failures detected)")
        return 1

    if strict and warnings:
        print("\nRESULT: BLOCKED (--strict mode treats warnings as failures)")
        return 1

    print("\nRESULT: PASSED")
    return 0


def main():
    parser = argparse.ArgumentParser(description="Gate asset builds using audit_report.json.")
    parser.add_argument("--report", type=str, default="audit_report.json", help="Path to audit_report.json")
    parser.add_argument("--strict", action="store_true", help="Fail gate on warnings as well as hard failures.")
    parser.add_argument("--min-width", type=int, default=500, help="Minimum width in px.")
    parser.add_argument("--min-height", type=int, default=500, help="Minimum height in px.")
    parser.add_argument("--max-kb", type=float, default=1500.0, help="Maximum file size in KB.")
    parser.add_argument(
        "--allowed-formats",
        nargs="+",
        default=["WEBP", "PNG", "JPEG", "JPG"],
        help="Allowed image formats.",
    )
    args = parser.parse_args()

    exit_code = evaluate_gate(
        report_path=Path(args.report),
        strict=args.strict,
        min_width=args.min_width,
        min_height=args.min_height,
        max_kb=args.max_kb,
        allowed_formats=args.allowed_formats,
    )
    sys.exit(exit_code)


if __name__ == "__main__":
    main()
