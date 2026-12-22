#!/usr/bin/env python3
"""
run_catalog_batch.py — drive auto_build_loop.py over a catalog manifest.

Per asset:
  1. Static aid check: the builder script must contain the manifest asset_id as a
     string literal (catches LLM renames like mod_chassis_car_sedan).
  2. auto_build_loop.py runs in single-asset sandbox mode, writes a fresh report to
     .work/attempts/<asset_id>/qa_report.json and, only on approval, copies the GLB
     to the manifest output_glb (game path) and the evidence to assets/built/<asset_id>/.
  3. Topology gate (vertices, smooth ratio, materials) reads the geometry audit that the
     loop already recorded in qa_report.json (no extra Blender launch).
  4. The manifest entry is updated and the manifest is saved after EVERY asset.
Grading thresholds live in auto_build_loop.GATES (no per-asset coverage tuning).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import time
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

DEFAULT_BLENDER = r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
BLENDER_DEFAULT_MATERIAL_NAMES = {"Material", "Material.001", "DefaultMaterial"}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


# Shared code every build depends on: a change to any of these invalidates "already verified".
SHARED_DEPS = (
    "blender/scripts/_shared/hb_helpers.py",
    "blender/scripts/_shared/phase12_contract.py",
    "blender/scripts/render_thumbnails.py",
    "blender/scripts/audit/geometry_audit.py",
    "scripts/auto_build_loop.py",
)


def build_hash(repo_root: Path, script_path: Path) -> str:
    """sha256 over the builder script plus every shared dependency (Tier 2 step 6)."""
    h = hashlib.sha256()
    for p in (script_path, *(repo_root / d for d in SHARED_DEPS)):
        h.update(p.as_posix().encode())
        if p.is_file():
            h.update(sha256_file(p).encode())
    return h.hexdigest()


_FACTORY_DECL = re.compile(r"""^FACTORY = ["'](\w+)["']""", re.M)
_CATALOG_DECL = "retail_catalog.geometry_products(FACTORY)"


def script_declares_asset(script_text: str, asset_id: str) -> bool:
    """A builder declares an id literally, or - for a catalog-driven factory (FACTORY = "x" and
    PRODUCTS = retail_catalog.geometry_products(FACTORY)) - when the SSOT catalog expands that factory to the id."""
    if re.search(rf"""["']{re.escape(asset_id)}(\.glb)?["']""", script_text):   # "id" or legacy export_glb("id.glb", dir)
        return True
    m = _FACTORY_DECL.search(script_text)
    if m and _CATALOG_DECL in script_text:
        shared = str(Path(__file__).resolve().parents[1] / "blender/scripts/_shared")
        if shared not in sys.path:
            sys.path.insert(0, shared)
        import retail_catalog
        return asset_id in retail_catalog.geometry_products(m.group(1))
    return False


def materials_ok(mats: list[str]) -> bool:
    return bool(mats) and not any(m in BLENDER_DEFAULT_MATERIAL_NAMES for m in mats)


def rel(repo_root: Path, p: Path) -> str:
    try:
        return p.resolve().relative_to(repo_root).as_posix()
    except ValueError:
        return str(p)


SINGLE_SOLID_MIN_VERTS = 100     # OVR-001 (A2): honest single solids need fewer verts than assemblies


def vertex_floor(geo: dict, qa_approved: bool, min_verts: int, min_smooth: float, max_coarse: float) -> int:
    """Topology vertex floor scaled by complexity (OVR-001): a single-solid part - one render mesh, QA approved,
    smooth ratio >= the gate, no coarse-curvature or degenerate findings - needs SINGLE_SOLID_MIN_VERTS; everything
    else keeps the manifest's min_vertices."""
    single = (int(geo.get("meshes", 0)) == 1 and qa_approved and float(geo.get("smooth_ratio", 0.0)) >= min_smooth
              and float(geo.get("coarse_smooth_edge_ratio", 0.0)) <= max_coarse and int(geo.get("zero_area_faces", 0)) == 0)
    return min(min_verts, SINGLE_SOLID_MIN_VERTS) if single else min_verts


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", default="assets/catalog_manifest.json")
    parser.add_argument("--loop-script", default="scripts/auto_build_loop.py")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--only", nargs="*", default=None)
    parser.add_argument("--vision", choices=("on", "off"), default="on")
    parser.add_argument("--llm-fix", choices=("on", "off"), default="on")
    parser.add_argument("--max-retries", type=int, default=None)
    args = parser.parse_args()

    repo_root = Path.cwd().resolve()
    manifest_path = Path(args.manifest).resolve()
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    blender_bin = manifest.get("blender_bin", DEFAULT_BLENDER)
    defaults = manifest.get("defaults", {})
    vision_model = defaults.get("ollama_model", "qwen2.5vl:7b")
    coder_model = defaults.get("coder_model", "qwen2.5-coder:7b")
    max_retries = args.max_retries or int(defaults.get("max_retries", 3))
    min_verts = int(defaults.get("min_vertices", 1))
    min_smooth = float(defaults.get("min_smooth_ratio", 0.0))

    lock_path = manifest_path.with_suffix(".lock")

    def save_manifest(entry: dict | None = None) -> None:
        """Merge-save under a lock (parallel lines, rule W5): re-read the manifest from disk and replace only this
        entry, so builders running side by side never erase each other's results or entries added meanwhile."""
        t0 = time.time()
        while True:
            try:
                fd = os.open(str(lock_path), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
                break
            except FileExistsError:
                if time.time() - t0 > 60:                  # stale lock from a killed process
                    lock_path.unlink(missing_ok=True)
                time.sleep(0.05)
        try:
            disk = json.loads(manifest_path.read_text(encoding="utf-8"))
            if entry is not None:
                disk["assets"] = [entry if a["asset_id"] == entry["asset_id"] else a for a in disk["assets"]]
            manifest_path.write_text(json.dumps(disk, indent=2) + "\n", encoding="utf-8")
        finally:
            os.close(fd)
            lock_path.unlink(missing_ok=True)

    seen_ids, seen_outputs = set(), set()
    only_set = set(args.only) if args.only else None
    summary: dict[str, list[str]] = {"skipped": [], "promoted": [], "failed": [], "missing_scripts": [], "aid_mismatch": []}

    for asset in manifest.get("assets", []):
        asset_id = asset["asset_id"]
        script_path = (repo_root / asset["script"]).resolve()
        glb_path = (repo_root / asset["output_glb"]).resolve()
        if asset_id in seen_ids or str(glb_path) in seen_outputs:
            print(f"[DEDUPE] Skipping duplicate entry: {asset_id}")
            continue
        seen_ids.add(asset_id)
        seen_outputs.add(str(glb_path))
        if only_set and asset_id not in only_set:
            continue

        if not script_path.is_file():
            asset["status"] = "missing_script"
            summary["missing_scripts"].append(asset_id)
            print(f"[SKIP] {asset_id}: missing script {asset['script']}")
            save_manifest(asset)
            continue
        if not script_declares_asset(script_path.read_text(encoding="utf-8"), asset_id):
            asset["status"] = "aid_mismatch"
            summary["aid_mismatch"].append(asset_id)
            print(f"[AID] {asset_id}: {asset['script']} never declares this asset id; not building")
            save_manifest(asset)
            continue

        current_hash = build_hash(repo_root, script_path)
        if (asset.get("status") == "verified" and asset.get("source_sha256") == current_hash
                and glb_path.is_file() and not args.force):
            summary["skipped"].append(asset_id)
            print(f"[SKIP] {asset_id}: already verified for current script hash")
            continue

        report_out = repo_root / ".work" / "attempts" / asset_id / "qa_report.json"
        report_out.unlink(missing_ok=True)

        print(f"[BUILD] {asset_id}", flush=True)
        loop_proc = subprocess.run(
            [sys.executable, str((repo_root / args.loop_script).resolve()),
             "--asset", asset_id, "--blender-bin", blender_bin, "--build-script", str(script_path),
             "--max-retries", str(max_retries),
             "--ollama-model", vision_model, "--coder-model", coder_model,
             "--vision", args.vision, "--llm-fix", args.llm_fix,
             "--promote-glb", str(glb_path), "--report-out", str(report_out)],
            capture_output=True, text=True,
        )
        for line in (loop_proc.stdout or "").splitlines():
            print(f"    {line}")
        if loop_proc.returncode not in (0, 1):
            print(f"[LOOP_ERR] {asset_id} rc={loop_proc.returncode}\n{(loop_proc.stderr or '')[-1200:]}")

        qa: dict = {}
        if report_out.is_file():
            try:
                qa = json.loads(report_out.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                qa = {}
        qa_approved = bool(qa.get("approved")) and not qa.get("failures")

        geo = qa.get("geometry") or {}
        mats = geo.get("materials", [])
        verts = int(geo.get("verts", 0))
        smooth_ratio = float(geo.get("smooth_ratio", 0.0))
        floor = vertex_floor(geo, qa_approved, min_verts, min_smooth, float((qa.get("thresholds") or {}).get("max_coarse_ratio", 0.25)))
        topo_ok = bool(geo.get("exists")) and verts >= floor and smooth_ratio >= min_smooth and materials_ok(mats)
        passed = loop_proc.returncode == 0 and qa_approved and topo_ok

        asset["source_sha256"] = current_hash
        asset["last_checked_utc"] = datetime.now(timezone.utc).isoformat()
        asset["last_qa_reason"] = qa.get("qa_reason")
        asset["last_qa_report"] = rel(repo_root, report_out) if report_out.is_file() else None
        asset["last_stats"] = {
            "vertices": verts, "tris": geo.get("tris", 0), "smooth_shaded_ratio": smooth_ratio,
            "materials": mats, "bbox_xyz": geo.get("bbox_size"), "qa_approved": qa_approved,
            "warnings": len(qa.get("warnings", [])),
        }
        if passed:
            asset["status"] = "verified"
            asset["qa_report"] = rel(repo_root, repo_root / "assets" / "built" / asset_id / "qa_report.json")
            asset["size_bytes"] = glb_path.stat().st_size
            summary["promoted"].append(asset_id)
            print(f"[PASS] {asset_id}: promoted ({verts} verts, smooth={smooth_ratio}, mats={len(mats)})", flush=True)
        else:
            asset["status"] = "needs_review"
            summary["failed"].append(asset_id)
            why = qa.get("qa_reason") if not qa_approved else "topology/material gate"
            print(f"[FAIL] {asset_id}: rc={loop_proc.returncode} qa={qa_approved} reason={why} "
                  f"verts={verts} smooth={smooth_ratio} mats={mats} report={asset['last_qa_report']}", flush=True)
        save_manifest(asset)

    print(f"\nBatch complete -> {json.dumps(summary)}")


if __name__ == "__main__":
    main()
