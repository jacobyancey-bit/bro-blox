import json
def _mc(aid):
 d = json.loads(Path('assets/catalog_manifest.json').read_text(encoding='utf-8'))
 return str(next((x.get('min_coverage', 8.0) for x in d.get('assets', []) if x.get('asset_id') == aid), 8.0))
#!/usr/bin/env python3
import argparse, hashlib, json, subprocess, sys, tempfile
from datetime import datetime, timezone
from pathlib import Path

def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()

def inspect_glb(blender_bin: str, inspect_script: Path, glb_path: Path, work_dir: Path) -> dict:
    out_json = work_dir / "inspect_out.json"
    proc = subprocess.run([blender_bin, "--background", "--python", str(inspect_script), "--", str(glb_path), "--out", str(out_json)], capture_output=True, text=True)
    if proc.returncode != 0:
        return {"ok": False, "error": (proc.stderr or proc.stdout)[-600:]}
    target = out_json if out_json.is_file() else Path("final_check.json")
    if not target.is_file():
        return {"ok": False, "error": "inspect_glb.py produced no JSON report"}
    rows = json.loads(target.read_text(encoding="utf-8"))
    if not rows:
        return {"ok": False, "error": "Empty inspection output"}
    row = rows[0]
    row["ok"] = bool(row.get("exists"))
    return row

def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", default="assets/catalog_manifest.json")
    parser.add_argument("--loop-script", default="scripts/auto_build_loop.py")
    parser.add_argument("--inspect-script", default="scripts/inspect_glb.py")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--only", nargs="*", default=None)
    args = parser.parse_args()
    manifest_path = Path(args.manifest).resolve()
    repo_root = Path.cwd()
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    blender_bin = manifest.get("blender_bin", r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")
    defaults = manifest.get("defaults", {})
    vision_model = defaults.get("ollama_model", "qwen2.5vl:7b")
    coder_model = defaults.get("coder_model", "qwen2.5-coder:7b")
    max_retries = int(defaults.get("max_retries", 3))
    required_mat = defaults.get("material")
    min_verts = int(defaults.get("min_vertices", 1))
    min_smooth = float(defaults.get("min_smooth_ratio", 0.0))
    seen_ids, seen_outputs = set(), set()
    only_set = set(args.only) if args.only else None
    summary = {"skipped": [], "promoted": [], "failed": [], "missing_scripts": []}
    for asset in manifest.get("assets", []):
        asset_id = asset["asset_id"]
        script_path = (repo_root / asset["script"]).resolve()
        glb_path = (repo_root / asset["output_glb"]).resolve()
        qa_path = (repo_root / asset.get("qa_report", "")).resolve() if asset.get("qa_report") else None
        if asset_id in seen_ids or str(glb_path) in seen_outputs:
            print(f"[DEDUPE] Skipping duplicate entry: {asset_id}")
            continue
        seen_ids.add(asset_id); seen_outputs.add(str(glb_path))
        if only_set and asset_id not in only_set:
            continue
        if not script_path.is_file():
            asset["status"] = "missing_script"
            summary["missing_scripts"].append(asset_id)
            print(f"[SKIP] {asset_id}: missing script {asset["script"]}")
            continue
        current_hash = sha256_file(script_path)
        if asset.get("status") == "verified" and asset.get("source_sha256") == current_hash and glb_path.is_file() and not args.force:
            summary["skipped"].append(asset_id)
            print(f"[SKIP] {asset_id}: already verified for current script hash")
            continue
        print(f"[BUILD] Running auto_build_loop for {asset_id}...")
        loop_proc = subprocess.run([sys.executable, str((repo_root / args.loop_script).resolve()), "--asset", asset_id, "--blender-bin", blender_bin, "--build-script", str(script_path), "--min-coverage", _mc(asset_id), "--max-retries", str(max_retries), "--ollama-model", vision_model, "--coder-model", coder_model], capture_output=True, text=True)
        qa_approved = False
        if qa_path and qa_path.is_file():
            try:
                qa_data = json.loads(qa_path.read_text(encoding="utf-8"))
                qa_approved = bool(qa_data.get("approved")) and not qa_data.get("failures")
            except json.JSONDecodeError:
                qa_approved = False
        with tempfile.TemporaryDirectory(prefix=f"inspect_{asset_id}_") as tmp:
            stats = inspect_glb(blender_bin, (repo_root / args.inspect_script).resolve(), glb_path, Path(tmp))
        mats = stats.get("materials", [])
        verts = int(stats.get("vertices", 0))
        smooth_ratio = float(stats.get("smooth_shaded_ratio", 0.0))
        mat_ok = (not required_mat) or (required_mat in mats)
        topo_ok = stats.get("ok", False) and verts >= min_verts and smooth_ratio >= min_smooth and mat_ok
        passed = (loop_proc.returncode == 0) and glb_path.is_file() and qa_approved and topo_ok
        asset["source_sha256"] = current_hash
        asset["last_checked_utc"] = datetime.now(timezone.utc).isoformat()
        asset["last_stats"] = {"vertices": verts, "polygons": stats.get("polygons", 0), "smooth_shaded_ratio": smooth_ratio, "materials": mats, "qa_approved": qa_approved}
        if passed:
            asset["status"] = "verified"
            summary["promoted"].append(asset_id)
            print(f"[PASS] {asset_id}: promoted ({verts} verts, smooth={smooth_ratio}, mats={mats})")
        else:
            asset["status"] = "needs_review"
            summary["failed"].append(asset_id)
            print(f"[FAIL] {asset_id}: rc={loop_proc.returncode} qa={qa_approved} verts={verts} smooth={smooth_ratio} mats={mats}")
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"\nBatch complete -> {summary}")

if __name__ == "__main__":
    main()
