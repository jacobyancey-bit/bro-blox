#!/usr/bin/env python3
from __future__ import annotations

import argparse
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BLENDER_DEFAULT = Path(r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")
VEHICLES_DIR = ROOT / "blender/scripts/phase12_vehicles"
GLB_DIR = ROOT / "public/models/phase12_vehicles"
THUMBS_DIR = ROOT / "eval_artifacts/phase12_thumbs"

FORBIDDEN_PREFIXES = ("Lid_Hinge_Hood", "Fender_Front", "Accent_Grille", "Lamp_")
CHASSIS_IDS = ("base_chassis_car_sedan", "base_chassis_van")

CONTRACT_IMPORT = (
    "import sys as _sys\n"
    "_SHARED_DIR = str(Path(__file__).resolve().parents[1] / '_shared')\n"
    "if _SHARED_DIR not in _sys.path:\n"
    "    _sys.path.insert(0, _SHARED_DIR)\n"
    "from phase12_contract import strip_chassis_shells, resolve_cli_output"
)

def run(cmd: list[str], check: bool = True) -> subprocess.CompletedProcess:
    print("+", " ".join(cmd))
    return subprocess.run(cmd, cwd=ROOT, check=check)

def clean_workspace_junk() -> None:
    for p in ROOT.iterdir():
        if p.is_file() and (
            p.name in {"output.glb", "final_check.json"}
            or p.name.startswith("cripts")
        ):
            p.unlink(missing_ok=True)
            print(f"Removed stray root file: {p.name}")
    for bak in VEHICLES_DIR.rglob("*.attempt*.bak"):
        bak.unlink(missing_ok=True)
        print(f"Removed backup: {bak.relative_to(ROOT)}")

def wire_builders() -> list[str]:
    changed: list[str] = []
    for path in sorted(VEHICLES_DIR.glob("build_*.py")):
        src = path.read_text(encoding="utf-8")
        orig = src

        if "from phase12_contract import" not in src:
            m = re.search(
                r"^(?:from __future__ import[^\n]+\n)?(?:import [^\n]+\n|from [^\n]+ import [^\n]+\n)+",
                src,
                re.M,
            )
            block = "\n" + CONTRACT_IMPORT + "\n"
            src = (src[: m.end()] + block + src[m.end() :]) if m else (CONTRACT_IMPORT + "\n\n" + src)

        def _wrap_export(match: re.Match) -> str:
            pad = match.group(1)
            ctx = src[max(0, match.start() - 260) : match.start()]
            if "strip_chassis_shells" in ctx and "resolve_cli_output" in ctx:
                return match.group(0)
            return (
                f'{pad}_aid = locals().get("aid", Path(__file__).stem)\n'
                f'{pad}_stripped = strip_chassis_shells(_aid)\n'
                f'{pad}if _stripped:\n'
                f'{pad}    print(f"[{{_aid}}] stripped shells: {{_stripped}}")\n'
                f'{pad}_out = str(resolve_cli_output(os.path.join(OUT, f"{{_aid}}.glb")))\n'
                f'{pad}export_glb(_out)'
            )

        src = re.sub(
            r'([ \t]+)export_glb\(os\.path\.join\(OUT,\s*f"\{aid\}\.glb"\)\)',
            _wrap_export,
            src,
        )

        if src != orig:
            path.write_text(src, encoding="utf-8")
            changed.append(str(path.relative_to(ROOT)))
    return changed

def py_compile_all() -> None:
    targets = [
        str(p) for p in [
            ROOT / "blender/scripts/_shared/phase12_contract.py",
            ROOT / "scripts/phase12_gate.py",
            *sorted(VEHICLES_DIR.glob("*.py")),
        ] if p.exists()
    ]
    run([sys.executable, "-m", "py_compile", *targets])

def audit_and_sanitize_glb(blender: Path, glb_path: Path, is_chassis: bool, heal: bool) -> None:
    import tempfile

    script = f"""
import bpy
glb = r"{glb_path}"
is_chassis = {is_chassis!r}
heal = {heal!r}
prefixes = {FORBIDDEN_PREFIXES!r}

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb, disable_bone_shape=True)
names = sorted(o.name for o in bpy.data.objects)
bad = [o for o in bpy.data.objects if is_chassis and o.name.startswith(prefixes)]
print("OBJECTS_BEFORE:", len(names), "BAD:", [o.name for o in bad])

if bad and heal:
    for o in list(bad):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb, disable_bone_shape=True)
    bad = [o for o in bpy.data.objects if is_chassis and o.name.startswith(prefixes)]

assert not bad, f"Forbidden chassis shells remain: {{[o.name for o in bad]}}"
assert any(o.name.startswith("Socket_") for o in bpy.data.objects), "Missing Socket_* empties"
print("OBJECTS_AFTER:", sorted(o.name for o in bpy.data.objects))
"""
    with tempfile.NamedTemporaryFile("w", suffix=".py", delete=False, encoding="utf-8") as tf:
        tf.write(script)
        tmp_path = Path(tf.name)
    try:
        run([
            str(blender), "--background", "--factory-startup", "--python-exit-code", "1",
            "--python", str(tmp_path),
        ])
    finally:
        tmp_path.unlink(missing_ok=True)


def render_thumb(blender: Path, asset: str, glb_path: Path) -> None:
    THUMBS_DIR.mkdir(parents=True, exist_ok=True)
    render_script = ROOT / "eval_artifacts/render_one_check.py"
    if render_script.exists():
        run([
            str(blender), "--background", "--factory-startup", "--python-exit-code", "1",
            "--python", str(render_script), "--", str(glb_path),
        ], check=False)
    leaked = Path("C:/eval_artifacts/phase12_thumbs") / f"{asset}.png"
    target = THUMBS_DIR / f"{asset}.png"
    if leaked.exists():
        shutil.move(str(leaked), str(target))
        print(f"Normalized render -> {target.relative_to(ROOT)}")

from dataclasses import dataclass
from typing import Any, Callable

from pipeline.audits.vehicle_audit import (
    build_retry_plan,
    evaluate_audit_report,
    parse_critic_payload,
)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--blender", default=str(BLENDER_DEFAULT))
    ap.add_argument("--manifest", default="assets/catalog_manifest_phase12.json")
    ap.add_argument("--assets", nargs="*", default=list(CHASSIS_IDS))
    ap.add_argument("--rebuild-all-chassis", action="store_true")
    ap.add_argument("--no-heal-glb", action="store_true")
    ap.add_argument("--skip-ts", action="store_true")
    ap.add_argument("--commit-msg", default=None)
    args = ap.parse_args()

    blender = Path(args.blender)

    clean_workspace_junk()
    changed = wire_builders()
    print(f"Wired {len(changed)} builder script(s).")
    py_compile_all()

    discovered = [p.stem for p in sorted(GLB_DIR.glob("base_chassis_*.glb"))]
    targets = sorted(set(args.assets) | set(discovered))

    for asset in targets:
        glb_path = GLB_DIR / f"{asset}.glb"
        if args.rebuild_all_chassis or not glb_path.exists():
            run([
                sys.executable, "scripts/run_catalog_batch.py",
                "--manifest", args.manifest,
                "--only", asset,
                "--force",
            ], check=False)
        if not glb_path.exists():
            raise SystemExit(f"Missing GLB after build: {glb_path}")
        audit_and_sanitize_glb(
            blender,
            glb_path,
            is_chassis=asset.startswith("base_chassis_"),
            heal=not args.no_heal_glb,
        )
        render_thumb(blender, asset, glb_path)

    if not args.skip_ts:
        npm = "npm.cmd" if sys.platform.startswith("win") else "npm"
        run([npm, "exec", "--", "tsc", "--noEmit"])
        run([npm, "exec", "--", "vitest", "run", "src/engine/__tests__/assetCatalogAudit.test.ts"])

    clean_workspace_junk()

    if args.commit_msg:
        run(["git", "add", "-A"])
        run(["git", "commit", "-m", args.commit_msg])

@dataclass
class AssetAuditResult:
    asset_id: str
    approved: bool
    attempts: int
    report: dict[str, Any]
    retry_plan: dict[str, Any]


def run_asset_with_audit_retries(
    *,
    asset_id: str,
    spec: dict[str, Any],
    render_fn: Callable[[dict[str, Any] | None, int], Any],
    critic_fn: Callable[[Any, int], dict[str, Any]],
    max_retries: int = 2,
    min_confidence: float = 0.6,
) -> AssetAuditResult:
    retry_plan: dict[str, Any] = {"should_retry": False, "targets": [], "missing_gates": []}
    last_report: dict[str, Any] = {}
    attempts = 0

    for attempt in range(max_retries + 1):
        attempts = attempt + 1
        active_plan = retry_plan if attempt > 0 else None
        artifact = render_fn(active_plan, attempt)

        raw_critic = critic_fn(artifact, attempt)
        findings = parse_critic_payload(raw_critic)
        last_report = evaluate_audit_report(spec, findings, min_confidence=min_confidence)
        retry_plan = build_retry_plan(last_report)

        if last_report["approved"]:
            return AssetAuditResult(
                asset_id=asset_id,
                approved=True,
                attempts=attempts,
                report=last_report,
                retry_plan={"should_retry": False, "targets": [], "missing_gates": []},
            )

        if attempt == max_retries:
            break

    return AssetAuditResult(
        asset_id=asset_id,
        approved=False,
        attempts=attempts,
        report=last_report,
        retry_plan=retry_plan,
    )


if __name__ == "__main__":
    main()
