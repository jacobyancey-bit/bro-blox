#!/usr/bin/env python3
"""
Idempotently wire every blender/scripts/phase12_vehicles/build_*.py to the shared
phase12_contract (blender/scripts/_shared/phase12_contract.py).

For each builder it:
  1. Inserts a managed import block right after the `from hb_helpers import (...)`
     block, rebinding export_glb / make_mat (and finish, when the builder used the
     standard one) to the contract versions.
  2. Deletes the builder's local standard `finish(root, aid, size, center)` so only
     the contract copy exists.

It refuses to touch files that still carry the legacy auto-patch artefacts
(AUTO-MANAGED shim, per-export strip/resolve wrappers): restore those from git first.

    python scripts/wire_phase12_contracts.py           # apply
    python scripts/wire_phase12_contracts.py --check   # exit 1 if anything is unwired
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS_DIR = ROOT / "blender/scripts/phase12_vehicles"

BEGIN = "# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---"
END = "# --- END PHASE12 CONTRACT ---"

LEGACY_MARKERS = (
    "AUTO-MANAGED PHASE 12 CONTRACT SHIM",
    "_stripped = strip_chassis_shells(",
    "resolve_cli_output(",
)

STD_FINISH = re.compile(
    r"^def finish\(root, aid, size, center\):\n"
    r"    parent_to\(add_collider_box\(\"Collider_Box_01\", size, center\), root\)\n"
    r"    export_glb\(os\.path\.join\(OUT, f\"\{aid\}\.glb\"\)\)\n\n*",
    re.M,
)
CONTRACT_IMPORTS = ["export_glb", "make_mat", "connect_between", "add_mount", "run_builders"]  # + finish when the builder used the standard one
MANAGED = re.compile(re.escape(BEGIN) + r"\n(.*?)\n" + re.escape(END), re.S)
HB_BLOCK = re.compile(r"^from hb_helpers import \((?:.|\n)*?^\)[^\n]*\n", re.M)


def wire(src: str) -> tuple[str, str]:
    """Return (new_src, status)."""
    src = src.replace("\r\n", "\n")
    if BEGIN in src:
        body = MANAGED.search(src).group(1)
        names = list(CONTRACT_IMPORTS)
        if re.search(r"\bfinish\b", body):
            names.insert(1, "finish")
        want = f"from phase12_contract import {', '.join(names)}  # noqa: E402,F811"
        if body.strip() == want:
            return src, "already wired"
        return MANAGED.sub(lambda _m: f"{BEGIN}\n{want}\n{END}", src), f"updated ({', '.join(names)})"
    for marker in LEGACY_MARKERS:
        if marker in src:
            return src, f"REFUSED: legacy artefact {marker!r} present (git restore the file first)"
    m = HB_BLOCK.search(src)
    if not m:
        return src, "REFUSED: no `from hb_helpers import (...)` block found"

    names = list(CONTRACT_IMPORTS)
    src_wo_finish, n_finish = STD_FINISH.subn("", src)
    if n_finish:
        names.insert(1, "finish")
        src = src_wo_finish
        m = HB_BLOCK.search(src)

    block = f"{BEGIN}\nfrom phase12_contract import {', '.join(names)}  # noqa: E402,F811\n{END}\n"
    return src[: m.end()] + block + src[m.end() :], f"wired ({', '.join(names)})"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="report only; exit 1 if any builder is not wired")
    args = ap.parse_args()

    bad = False
    for path in sorted(SCRIPTS_DIR.glob("build_*.py")):
        original = path.read_text(encoding="utf-8")
        new, status = wire(original)
        rel = path.relative_to(ROOT)
        if status.startswith("REFUSED"):
            bad = True
        elif status != "already wired":
            if args.check:
                bad = True
                status = "NOT WIRED"
            else:
                path.write_text(new, encoding="utf-8", newline="\n")
        print(f"{status:<40} {rel}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
