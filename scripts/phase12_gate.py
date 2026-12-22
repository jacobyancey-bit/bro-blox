#!/usr/bin/env python3
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FORBIDDEN_CHASSIS_PREFIXES = ("Lid_Hinge_Hood", "Fender_Front", "Accent_Grille", "Lamp_")
BLENDER_BIN = Path(r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")

def run(cmd: list[str], check: bool = True) -> subprocess.CompletedProcess:
    print("+", " ".join(cmd))
    return subprocess.run(cmd, cwd=ROOT, check=check)

def check_glb_contract(glb_path: Path, is_chassis: bool) -> None:
    code = (
        "import bpy; "
        "bpy.ops.wm.read_factory_settings(use_empty=True); "
        f"bpy.ops.import_scene.gltf(filepath=r'{glb_path}', disable_bone_shape=True); "
        "names = sorted(o.name for o in bpy.data.objects); "
        "print('OBJECTS:', names); "
        f"is_chassis = {is_chassis!r}; "
        f"bad = [n for n in names if n.startswith({FORBIDDEN_CHASSIS_PREFIXES!r})] if is_chassis else []; "
        "assert not bad, f'Forbidden chassis shells found: {bad}'; "
        "assert any(n.startswith('Socket_') for n in names), 'Missing Socket_* empties'"
    )
    run([
        str(BLENDER_BIN), "--background", "--factory-startup", "--python-exit-code", "1",
        "--python-expr", code,
    ])

def main() -> None:
    global BLENDER_BIN
    ap = argparse.ArgumentParser()
    ap.add_argument("--asset", default="base_chassis_car_sedan")
    ap.add_argument("--blender", default=str(BLENDER_BIN))
    ap.add_argument("--build-script", default="blender/scripts/phase12_vehicles/build_vehicles_batch1.py")
    ap.add_argument("--glb", default=None)
    ap.add_argument("--skip-loop", action="store_true")
    ap.add_argument("--with-ts-gates", action="store_true")
    args = ap.parse_args()

    BLENDER_BIN = Path(args.blender)
    glb_path = Path(args.glb) if args.glb else ROOT / "public/models/phase12_vehicles" / f"{args.asset}.glb"
    thumbs_dir = ROOT / "eval_artifacts/phase12_thumbs"
    thumbs_dir.mkdir(parents=True, exist_ok=True)

    if not args.skip_loop:
        run([
            sys.executable, "scripts/auto_build_loop.py",
            "--asset", args.asset,
            "--blender-bin", str(BLENDER_BIN),
            "--build-script", args.build_script,
            "--min-coverage", "1.0",
            "--max-retries", "1",
        ], check=False)

    if not glb_path.exists():
        raise SystemExit(f"Expected GLB not found: {glb_path}")

    check_glb_contract(glb_path, is_chassis=args.asset.startswith("base_chassis_"))

    run([
        str(BLENDER_BIN), "--background", "--factory-startup", "--python-exit-code", "1",
        "--python", "eval_artifacts/render_one_check.py", "--", str(glb_path),
    ])

    root_leak = Path("C:/eval_artifacts/phase12_thumbs") / f"{args.asset}.png"
    repo_thumb = thumbs_dir / f"{args.asset}.png"
    if root_leak.exists():
        shutil.move(str(root_leak), str(repo_thumb))
        print(f"Moved leaked render -> {repo_thumb}")

    if args.with_ts_gates:
        npm = "npm.cmd" if sys.platform.startswith("win") else "npm"
        run([npm, "exec", "--", "tsc", "--noEmit"])
        run([npm, "exec", "--", "vitest", "run", "src/engine/__tests__/assetCatalogAudit.test.ts"])

if __name__ == "__main__":
    main()
