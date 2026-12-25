#!/usr/bin/env python3
"""
sync_sockets.py — make the game catalog's socket positions match the GLBs (single source of truth = GLB).

The game snaps to `localPos` in src/data/assets/phase12_vehicles.ts but attaches parts to the GLB's
Socket_* node, so the two must agree. Positions come from the geometry audit recorded in
assets/built/<asset_id>/qa_report.json (geometry.socket_transforms, Blender Z-up world coords) and are
converted to the game's Y-up frame: (x, y, z)_blender -> (x, z, -y).

    python scripts/sync_sockets.py            # rewrite drifted localPos values, add missing sockets
    python scripts/sync_sockets.py --check    # exit 1 if anything drifts > TOL (used by p12 check)
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TS = ROOT / "src/data/assets/phase12_vehicles.ts"
BUILT = ROOT / "assets/built"
TOL = 0.02
SOCKET_RE = re.compile(r"\{ nodeName: '(Socket_[A-Za-z0-9_]+)', kind: '([a-z_]+)', localPos: \[([^\]]*)\] \}")


def fmt(v: float) -> str:
    s = f"{round(v, 2):.2f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def kind_for(name: str) -> str:
    if name.startswith("Socket_StandUse"):
        return "stand_use"
    if name.startswith("Socket_Seat"):
        return "seat"
    return "item_place"


def glb_sockets(asset_id: str) -> dict[str, list[float]] | None:
    rep = BUILT / asset_id / "qa_report.json"
    if not rep.is_file():
        return None
    st = (json.loads(rep.read_text(encoding="utf-8")).get("geometry") or {}).get("socket_transforms")
    if st is None:
        return None
    out = {}
    for name, t in st.items():
        if name.startswith("Socket_"):
            x, y, z = t["loc"]
            out[name] = [x, z, -y]
    return out


def asset_blocks(src: str) -> dict[str, tuple[int, int]]:
    starts = [(m.group(1), m.start()) for m in re.finditer(r"(?:mkPart\(|id: )'([a-z0-9_]+)'", src)]
    blocks = {}
    for i, (aid, st) in enumerate(starts):
        end = starts[i + 1][1] if i + 1 < len(starts) else len(src)
        blocks[aid] = (st, end)
    return blocks


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    src = TS.read_text(encoding="utf-8")
    blocks = asset_blocks(src)
    edits: list[tuple[int, int, str]] = []
    problems: list[str] = []
    notes: list[str] = []

    for aid, (st, end) in blocks.items():
        glb = glb_sockets(aid)
        block = src[st:end]
        ts_entries = list(SOCKET_RE.finditer(block))
        if glb is None:
            if ts_entries:
                notes.append(f"{aid}: no audited GLB sockets yet (rebuild to record socket_transforms)")
            continue
        seen = set()
        for m in ts_entries:
            name, kind, pos = m.group(1), m.group(2), m.group(3)
            seen.add(name)
            if name not in glb:
                problems.append(f"{aid}: {name} is in the TS catalog but not in the GLB")
                continue
            cur = [float(v) for v in pos.split(",")]
            want = glb[name]
            if max(abs(a - b) for a, b in zip(cur, want)) > TOL:
                problems.append(f"{aid}: {name} drift TS {cur} vs GLB {[round(v, 3) for v in want]}")
                new = f"{{ nodeName: '{name}', kind: '{kind}', localPos: [{', '.join(fmt(v) for v in want)}] }}"
                edits.append((st + m.start(), st + m.end(), new))
        missing = [n for n in sorted(glb) if n not in seen]
        if missing and ts_entries:
            last = ts_entries[-1]
            indent = re.search(r"([ \t]*)$", block[: last.start()]).group(1)
            ins = "".join(
                f",\n{indent}{{ nodeName: '{n}', kind: '{kind_for(n)}', localPos: [{', '.join(fmt(v) for v in glb[n])}] }}"
                for n in missing
            )
            problems.append(f"{aid}: GLB sockets missing from TS: {missing}")
            edits.append((st + last.end(), st + last.end(), ins))
        elif missing:
            notes.append(f"{aid}: GLB has sockets {missing} but its TS entry has no socket list; add one by hand")

    for p in problems:
        print(("DRIFT  " if args.check else "FIX    ") + p)
    for n in notes:
        print("NOTE   " + n)
    if args.check:
        print(f"{len(problems)} socket problem(s)")
        return 1 if problems else 0
    for a, b, new in sorted(edits, reverse=True):
        src = src[:a] + new + src[b:]
    if edits:
        TS.write_text(src, encoding="utf-8")
    print(f"applied {len(edits)} edit(s) to {TS.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
