#!/usr/bin/env python3
"""
eval_repair_loop.py

Benchmarks whether auto_build_loop.py genuinely improves broken Blender scripts
across isolated fault mutations and tracks regressions.
"""

import argparse
import difflib
import json
import subprocess
import sys
import tempfile
import time
from pathlib import Path

MUTATION_PROFILES = {
    "ops": {
        "bad_circle_depth": (
            "primitive_cylinder_add(vertices=64",
            "primitive_circle_add(vertices=64, depth=0.042",
        ),
        "editmode_enter_crash": (
            "bpy.ops.object.shade_smooth()",
            "bpy.ops.object.editmode_enter()",
        ),
        "missing_glb_output": (
            "bpy.ops.export_scene.gltf(",
            "# skipped export\n    if False: bpy.ops.export_scene.gltf(",
        ),
        "low_poly_body": (
            "vertices=64",
            "vertices=6",
        ),
    },
    "bmesh": {
        "bad_circle_depth": (
            "outer_bot.append(bm.verts.new((outer_r * c, outer_r * s, 0.0)))",
            "outer_bot.append(bm.verts.new((outer_r * c, outer_r * s, 0.0, 0.042)))",
        ),
        "editmode_enter_crash": (
            "for poly in mesh.polygons:\n        poly.use_smooth = True",
            "bpy.ops.object.editmode_enter()",
        ),
        "missing_glb_output": (
            "bpy.ops.export_scene.gltf(",
            "# skipped export\n    if False: bpy.ops.export_scene.gltf(",
        ),
        "low_poly_body": (
            "segs=64",
            "segs=6",
        ),
    },
}


def select_mutations(profile: str, code: str) -> tuple[str, dict[str, tuple[str, str]]]:
    if profile in MUTATION_PROFILES:
        return profile, MUTATION_PROFILES[profile]
    # auto: prefer bmesh if script uses bmesh.new(), otherwise ops
    chosen = "bmesh" if "bmesh.new()" in code else "ops"
    return chosen, MUTATION_PROFILES[chosen]


def run_case(
    case_name: str,
    mutation: tuple[str, str] | None,
    seed_script: Path,
    loop_script: Path,
    blender_bin: str,
    vision_model: str,
    coder_model: str,
    max_retries: int,
    work_root: Path,
) -> dict:
    case_dir = work_root / case_name
    scripts_dir = case_dir / "scripts"
    staging_dir = case_dir / "staging"
    built_dir = case_dir / "built"
    scripts_dir.mkdir(parents=True, exist_ok=True)

    target_script = scripts_dir / f"{case_name}.py"
    original_code = seed_script.read_text(encoding="utf-8")

    mutation_applied = False
    mutated_code = original_code
    if mutation is not None:
        old, new = mutation
        if old in mutated_code:
            mutated_code = mutated_code.replace(old, new, 1)
            mutation_applied = True

    target_script.write_text(mutated_code, encoding="utf-8")

    # Baseline (Attempt 0) check: does the mutated script crash or produce a GLB?
    base_glb = case_dir / "baseline.glb"
    t0 = time.perf_counter()
    base_proc = subprocess.run(
        [blender_bin, "--background", "--python", str(target_script), "--", "--output", str(base_glb)],
        capture_output=True,
        text=True,
    )
    baseline_ok = base_proc.returncode == 0 and base_glb.is_file()

    # Run the actual repair loop
    loop_proc = subprocess.run(
        [
            sys.executable,
            str(loop_script),
            "--asset", case_name,
            "--blender-bin", blender_bin,
            "--build-script", str(target_script),
            "--staging-dir", str(staging_dir),
            "--built-dir", str(built_dir),
            "--max-retries", str(max_retries),
            "--ollama-model", vision_model,
            "--coder-model", coder_model,
        ],
        capture_output=True,
        text=True,
    )
    elapsed_s = round(time.perf_counter() - t0, 2)

    final_code = target_script.read_text(encoding="utf-8")
    final_glb = built_dir / case_name / f"{case_name}.glb"
    final_ok = loop_proc.returncode == 0 and final_glb.is_file()

    diff_lines = list(
        difflib.unified_diff(
            mutated_code.splitlines(),
            final_code.splitlines(),
            fromfile="mutated",
            tofile="final",
            lineterm="",
        )
    )
    (case_dir / "repair.diff").write_text("\n".join(diff_lines), encoding="utf-8")

    bak_files = sorted(scripts_dir.glob(f"{case_name}.attempt*.bak"))
    is_control = case_name == "control_healthy"
    valid_broken = (not is_control) and mutation_applied

    return {
        "case": case_name,
        "mutation_applied": mutation_applied,
        "valid_broken_case": valid_broken,
        "baseline_build_ok": baseline_ok,
        "final_pass": final_ok,
        "improved": (valid_broken and not baseline_ok and final_ok) or (is_control and final_ok),
        "regressed": (is_control and not final_ok) or (valid_broken and baseline_ok and not final_ok),
        "backups_written": len(bak_files),
        "diff_line_count": len(diff_lines),
        "elapsed_s": elapsed_s,
        "final_glb_bytes": final_glb.stat().st_size if final_glb.is_file() else 0,
        "baseline_stderr_tail": base_proc.stderr[-500:],
        "loop_tail": (loop_proc.stdout + "\n" + loop_proc.stderr)[-1600:],
        "case_dir": str(case_dir),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed-script", required=True, help="Known-good or reference Blender script")
    parser.add_argument("--loop-script", default="scripts/auto_build_loop.py")
    parser.add_argument("--blender-bin", default=r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")
    parser.add_argument("--ollama-model", default="qwen2.5vl:7b")
    parser.add_argument("--coder-model", default="qwen2.5-coder:7b")
    parser.add_argument("--mutation-profile", choices=["auto", "ops", "bmesh"], default="auto")
    parser.add_argument("--max-retries", type=int, default=3)
    parser.add_argument("--keep-dir", default=None, help="Optional directory to keep artifacts/diffs after run")
    parser.add_argument("--out", default="repair_eval_report.json")
    args = parser.parse_args()

    seed_script = Path(args.seed_script).resolve()
    loop_script = Path(args.loop_script).resolve()
    seed_code = seed_script.read_text(encoding="utf-8")
    resolved_profile, mutations = select_mutations(args.mutation_profile, seed_code)

    cases = ["control_healthy"] + list(mutations.keys())
    results = []

    if args.keep_dir:
        work_root = Path(args.keep_dir).resolve()
        work_root.mkdir(parents=True, exist_ok=True)
        ctx = None
    else:
        ctx = tempfile.TemporaryDirectory(prefix="repair_eval_")
        work_root = Path(ctx.name)

    try:
        for case in cases:
            print(f"[EVAL:{resolved_profile}] Running {case}...")
            res = run_case(
                case_name=case,
                mutation=mutations.get(case),
                seed_script=seed_script,
                loop_script=loop_script,
                blender_bin=args.blender_bin,
                vision_model=args.ollama_model,
                coder_model=args.coder_model,
                max_retries=args.max_retries,
                work_root=work_root,
            )
            results.append(res)
            print(
                f"  mutated={res['mutation_applied']} baseline_ok={res['baseline_build_ok']} -> "
                f"final_pass={res['final_pass']} (backups={res['backups_written']}, "
                f"diff_lines={res['diff_line_count']}, {res['elapsed_s']}s)"
            )
    finally:
        if ctx is not None:
            ctx.cleanup()

    valid_broken_results = [r for r in results if r["valid_broken_case"]]
    summary = {
        "mutation_profile": resolved_profile,
        "total_cases": len(results),
        "broken_cases_recovered": sum(1 for r in valid_broken_results if r["final_pass"]),
        "broken_cases_total": len(valid_broken_results),
        "unapplied_mutations": [r["case"] for r in results if r["case"] != "control_healthy" and not r["mutation_applied"]],
        "control_regressed": sum(1 for r in results if r["case"] == "control_healthy" and r["regressed"]),
        "repair_regressions": sum(1 for r in valid_broken_results if r["regressed"]),
        "results": results,
    }
    Path(args.out).write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(
        f"\nSaved {args.out} [{resolved_profile}]: "
        f"{summary['broken_cases_recovered']}/{summary['broken_cases_total']} valid broken cases recovered, "
        f"unapplied={summary['unapplied_mutations']}, control_regressions={summary['control_regressed']}"
    )


if __name__ == "__main__":
    main()