#!/usr/bin/env python3
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS_DIR = ROOT / "blender/scripts/phase12_vehicles"

IMPORT_BLOCK = """
import sys as _sys
_SHARED_DIR = str(Path(__file__).resolve().parents[1] / "_shared")
if _SHARED_DIR not in _sys.path:
    _sys.path.insert(0, _SHARED_DIR)
from phase12_contract import strip_chassis_shells, resolve_cli_output
""".strip()

def patch_file(path: Path) -> bool:
    src = path.read_text(encoding="utf-8")
    orig = src

    if "from phase12_contract import" not in src:
        # Insert after existing blender/pathlib imports if present, else top
        m = re.search(r"^(?:from __future__ import[^\n]+\n)?(?:import [^\n]+\n|from [^\n]+ import [^\n]+\n)+", src, re.M)
        if m:
            src = src[: m.end()] + "\n" + IMPORT_BLOCK + "\n" + src[m.end() :]
        else:
            src = IMPORT_BLOCK + "\n\n" + src

    # Ensure every export_glb(os.path.join(OUT, f"{aid}.glb")) goes through strip + resolve_cli_output
    pattern = re.compile(
        r'([ \t]+)export_glb\(os\.path\.join\(OUT,\s*f"\{aid\}\.glb"\)\)'
    )
    def repl(match: re.Match) -> str:
        pad = match.group(1)
        snippet = (
            f'{pad}_stripped = strip_chassis_shells(aid)\n'
            f'{pad}if _stripped:\n'
            f'{pad}    print(f"[{aid}] stripped shells: {{_stripped}}")\n'
            f'{pad}_out = str(resolve_cli_output(os.path.join(OUT, f"{{aid}}.glb")))\n'
            f'{pad}export_glb(_out)'
        )
        # Avoid double-wrapping if already preceded by _stripped
        start = max(0, match.start() - 220)
        if "_stripped = strip_chassis_shells(aid)" in src[start:match.start()]:
            return match.group(0)
        return snippet

    src = pattern.sub(repl, src)

    if src != orig:
        path.write_text(src, encoding="utf-8")
        return True
    return False

def main() -> None:
    changed = []
    for p in sorted(SCRIPTS_DIR.glob("build_*.py")):
        if patch_file(p):
            changed.append(p.relative_to(ROOT))
    print(f"Patched {len(changed)} script(s):")
    for c in changed:
        print(" -", c)

if __name__ == "__main__":
    main()
