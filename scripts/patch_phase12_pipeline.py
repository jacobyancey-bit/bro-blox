"""DISABLED: superseded by scripts/wire_phase12_contracts.py + blender/scripts/_shared/phase12_contract.py.
This script injected inconsistent shims and a broken `"Output" in "{0}"` node predicate. Kept for reference only."""
import sys
sys.exit("patch_phase12_pipeline.py is disabled; use: python scripts/wire_phase12_contracts.py")

from pathlib import Path
import json
import re
import shutil

ROOT = Path(__file__).resolve().parents[1]

SHARED_SHIM = """# --- AUTO-MANAGED PHASE 12 CONTRACT SHIM ---
import os as _os, sys as _sys
from pathlib import Path as _Path
_SHARED_DIR = str(_Path(__file__).resolve().parents[1] / "_shared")
if _SHARED_DIR not in _sys.path:
    _sys.path.insert(0, _SHARED_DIR)
try:
    from phase12_contract import (
        add_beveled_box,
        add_empty,
        finish,
        parent_to,
        reset_scene,
    )
except ImportError:
    pass

def ensure_principled_material(mat):
    if not mat.use_nodes:
        mat.use_nodes = True
    nt = mat.node_tree
    nodes = nt.nodes
    out = next((n for n in nodes if n.type == "OUTPUT_MATERIAL" and getattr(n, "is_active_output", False)), None) or next(
        (n for n in nodes if n.type == "OUTPUT_MATERIAL"), None
    )
    if out is None:
        out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    surface_in = out.inputs.get("Surface") or out.inputs[0]
    bsdf_out = next((s for s in bsdf.outputs if getattr(s, "type", "") == "SHADER"), None) or bsdf.outputs[0]
    if not any(l.from_node == bsdf and l.to_node == out and l.to_socket == surface_in for l in nt.links):
        nt.links.new(bsdf_out, surface_in)
    return nt, bsdf, out
# --- END AUTO-MANAGED PHASE 12 CONTRACT SHIM ---
"""

def backup(path: Path):
    bak = path.with_suffix(path.suffix + ".pipeline_bak")
    if not bak.exists() and path.exists():
        shutil.copy2(path, bak)

def patch_vehicle_builders():
    builder_dir = ROOT / "blender" / "scripts" / "phase12_vehicles"
    for py_file in sorted(builder_dir.glob("build_*.py")):
        src = py_file.read_text(encoding="utf-8")
        backup(py_file)
        if "# --- AUTO-MANAGED PHASE 12 CONTRACT SHIM ---" not in src:
            if "import bpy" in src:
                src = src.replace("import bpy", "import bpy\n\n" + SHARED_SHIM, 1)
            else:
                src = "import bpy\n\n" + SHARED_SHIM + "\n" + src
        src = re.sub(
            r"""nodes\[['"](?:Material Output|Principled BSDF)['"]\]""",
            'next((n for n in nt.nodes if n.type == ("OUTPUT_MATERIAL" if "Output" in "{0}" else "BSDF_PRINCIPLED")), None)'.format("Output"),
            src,
        )
        py_file.write_text(src, encoding="utf-8")
        print(f"[PATCHED] {py_file.relative_to(ROOT)}")

def patch_batch_runner():
    runner = ROOT / "scripts" / "run_catalog_batch.py"
    if not runner.exists():
        return
    src = runner.read_text(encoding="utf-8")
    backup(runner)
    marker = "# --- AUTO-QA-FALLBACK ---"
    if marker not in src and "qa_path = " in src:
        fallback = (
            "qa_path = (repo_root / asset.get(\"qa_report\", \"\")).resolve() if asset.get(\"qa_report\") else None\n"
            f"        {marker}\n"
            "        if not (qa_path and qa_path.is_file()):\n"
            "            cand = (repo_root / \"assets\" / \"built\" / asset_id / \"qa_report.json\").resolve()\n"
            "            if cand.is_file():\n"
            "                qa_path = cand\n"
        )
        src = re.sub(r'qa_path\s*=\s*\(repo_root\s*/\s*asset\.get\("qa_report",\s*""\)\)\.resolve\(\)\s*if\s*asset\.get\("qa_report"\)\s*else\s*None', fallback.strip(), src, count=1)
    if "if loop_proc.returncode != 0:" not in src and "loop_proc = subprocess.run(" in src:
        src = src.replace(
            "qa_approved = False",
            "if loop_proc.returncode != 0:\n"
            "            print(f\"[LOOP_ERR] {asset_id} rc={loop_proc.returncode}\\n{(loop_proc.stderr or loop_proc.stdout)[-1200:]}\")\n"
            "        qa_approved = False",
            1,
        )
    runner.write_text(src, encoding="utf-8")
    print(f"[PATCHED] {runner.relative_to(ROOT)}")

if __name__ == "__main__":
    patch_vehicle_builders()
    patch_batch_runner()
