#!/usr/bin/env python3
"""Blueprint Image Approval Gate (owner directive 2026-12-23, docs/AGENT_DIRECTIVES.md section 6).

A blueprint image is cleared for final build specs ONLY when the owner approves it interactively. The approval is
recorded with the image's SHA-256 in the lock ledger, and the image is copied into its locked slot. Everything else
(candidate renders, contact sheets, rework) is disposable and lives in .work/blueprints/.

    python scripts/blueprint_gate.py candidate <slot> [--from PATH] [--regen]   new candidate in .work/blueprints/<slot>/
    python scripts/blueprint_gate.py approve <slot> [--candidate N] --note "..." OWNER ONLY, needs a keyboard
    python scripts/blueprint_gate.py status                                     slots, versions, pending candidates
    python scripts/blueprint_gate.py prune [--days 14] [--yes]                  delete stale candidate folders (dry run by default)
    python scripts/blueprint_gate.py check                                      exit 1 on any ledger/slot/spec violation

Slots (first scope: vehicle look sheets, house and demo blueprint sheets):
    vehicle.<id>.look      <- .work/vehicle_gate/<id>/sheet_look.png   (python scripts/vehicle_gate.py <id> --mode look)
    house.<id>.sheets      <- .work/demo/house_<id>.html rendered       (python scripts/house_blueprint.py <id>)
    demo.<name>.blueprint  <- .work/demo/blueprint.html rendered        (python scripts/demo_blueprint.py)

Rules this file enforces:
  * approve refuses without an interactive terminal: the owner types the first 8 hex of the candidate's SHA-256.
    Agents (no stdin) cannot approve. Agents must never bypass this (AGENT_DIRECTIVES s6).
  * Only approve writes assets/blueprints/locked/. The locked copy is re-hashed before the ledger is written, and it
    is marked read-only. A new approval replaces the slot, bumps its version and keeps the old hash in history.
  * Superseded candidates are deleted only AFTER the locked copy is verified. Nothing in locked/ or the ledger is
    ever deleted by this tool.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LEDGER = ROOT / "assets/plant/blueprint_lock.json"
LOCKED = ROOT / "assets/blueprints/locked"
CLASS_SPEC = ROOT / "assets/standards/vehicle_class_specs.json"
WORK = ROOT / ".work/blueprints"
SCHEMA_VERSION = 1
SLOT_RE = re.compile(r"^(vehicle|house|demo)\.([a-z0-9_]+)\.(look|sheets|blueprint)$")
KIND_SUFFIX = {"vehicle": "look", "house": "sheets", "demo": "blueprint"}
IMAGE_RE = re.compile(r"[A-Za-z0-9_./\\-]+\.(?:png|jpe?g|webp)", re.I)
LEDGER_ABOUT = ("Owner-approved blueprint images. Written only by `python scripts/blueprint_gate.py approve` after an "
                "interactive owner confirmation (first 8 hex of the image SHA-256). Do not hand-edit.")


def final_spec_files() -> list[Path]:
    """Final build specs: may reference a blueprint image only through its locked slot."""
    files = [*sorted((ROOT / "assets/vehicles").glob("*.json")), *sorted((ROOT / "assets/houses").rglob("*.json")),
             *sorted((ROOT / "assets/demo").rglob("*.json")), ROOT / "assets/standards/vehicle_class_specs.json",
             ROOT / "assets/plant/vehicle_golden.json", ROOT / "docs/DEMO_CHECKLIST.md"]
    return [f for f in files if f.is_file()]


def sha256(p: Path) -> str:
    """Full SHA-256 of the raw bytes (images are binary: no line-ending normalisation)."""
    h = hashlib.sha256()
    with open(p, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def rel(p: Path) -> str:
    return p.resolve().relative_to(ROOT).as_posix()


def locked_path(slot: str) -> Path:
    return LOCKED / f"{slot}.png"


def load_ledger() -> dict:
    if not LEDGER.is_file():
        return {"_about": LEDGER_ABOUT, "schema_version": SCHEMA_VERSION, "slots": {}}
    return json.loads(LEDGER.read_text(encoding="utf-8"))


def save_ledger(led: dict) -> None:
    tmp = LEDGER.with_suffix(".json.tmp")
    with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(json.dumps(led, indent=1, sort_keys=True) + "\n")
    os.replace(tmp, LEDGER)


def parse_slot(slot: str) -> tuple[str, str]:
    m = SLOT_RE.match(slot)
    if not m or KIND_SUFFIX[m.group(1)] != m.group(3):
        raise SystemExit(f"bad slot '{slot}': use vehicle.<id>.look, house.<id>.sheets or demo.<name>.blueprint")
    return m.group(1), m.group(2)


def _inside(p: Path, parent: Path) -> bool:
    try:
        p.resolve().relative_to(parent.resolve())
        return True
    except ValueError:
        return False


# ------------------------------------------------------------------------------------------------ candidates
def _candidates(slot: str) -> list[tuple[int, Path]]:
    d = WORK / slot
    out = []
    for f in d.glob("cand_*.png") if d.is_dir() else []:
        m = re.match(r"cand_(\d+)\.png$", f.name)
        if m:
            out.append((int(m.group(1)), f))
    return sorted(out)


HOUSE_NAV = "#nav button[data-s]"   # house_blueprint.py viewer: one button per sheet
HOUSE_SHOT = ".sheet"               # drawing + title block of the current sheet


def _stitch(frames_dir: Path, out: Path, cols: int = 3, cell_w: int = 800) -> int:
    """Contact sheet of every rendered sheet (labelled), so the owner approves the whole set in one image."""
    from PIL import Image, ImageDraw
    index = json.loads((frames_dir / "index.json").read_text(encoding="utf-8"))
    cells = []
    for it in index:
        im = Image.open(frames_dir / it["file"]).convert("RGB")
        im = im.resize((cell_w, max(1, round(im.height * cell_w / im.width))))
        cells.append((it["label"], im))
    if not cells:
        raise SystemExit(f"no sheets rendered in {frames_dir}")
    bar, pad = 30, 10
    rows = [cells[i:i + cols] for i in range(0, len(cells), cols)]
    heights = [bar + max(c[1].height for c in r) for r in rows]
    sheet = Image.new("RGB", (pad + cols * (cell_w + pad), pad + sum(h + pad for h in heights)), (12, 38, 77))
    d = ImageDraw.Draw(sheet)
    y = pad
    for r, h in zip(rows, heights):
        for i, (label, im) in enumerate(r):
            x = pad + i * (cell_w + pad)
            d.text((x + 6, y + 8), label, fill=(255, 214, 64))
            sheet.paste(im, (x, y + bar))
        y += h + pad
    sheet.save(out, optimize=True)
    return len(cells)


def _render_html(html: Path, png: Path, extra: list[str] | None = None) -> None:
    # Git Bash often lacks node on PATH on Windows (nvm4w): fall back to NODE_BIN and the standard install folders.
    node = os.environ.get("NODE_BIN") or shutil.which("node") or next(
        (p for p in (r"C:\nvm4w\nodejs\node.exe", r"C:\Program Files\nodejs\node.exe") if Path(p).is_file()), None)
    if not node:
        raise SystemExit("node not found (set NODE_BIN): needed to render HTML sheets (scripts/render_sheet_png.mjs)")
    r = subprocess.run([node, str(ROOT / "scripts/render_sheet_png.mjs"), str(html), str(png), *(extra or [])], cwd=ROOT,
                       capture_output=True, text=True)
    if r.returncode != 0 or not png.exists():
        raise SystemExit(f"render failed for {rel(html)}:\n{(r.stdout + r.stderr)[-1500:]}")


def cmd_candidate(a) -> int:
    kind, name = parse_slot(a.slot)
    d = WORK / a.slot
    d.mkdir(parents=True, exist_ok=True)
    n = (_candidates(a.slot)[-1][0] + 1) if _candidates(a.slot) else 1
    out = d / f"cand_{n}.png"
    meta: dict = {"slot": a.slot, "created_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"), "inputs": {}}
    if a.from_path:
        src = Path(a.from_path).resolve()
        if not src.is_file():
            raise SystemExit(f"missing {a.from_path}")
        shutil.copy2(src, out)
        meta.update(generator="manual (--from)", source=str(src))
    elif kind == "vehicle":
        sheet = ROOT / f".work/vehicle_gate/{name}/sheet_look.png"
        if a.regen or not sheet.is_file():
            r = subprocess.run([sys.executable, str(ROOT / "scripts/vehicle_gate.py"), name, "--mode", "look"], cwd=ROOT)
            if r.returncode != 0 and not sheet.is_file():
                raise SystemExit(f"vehicle_gate.py {name} --mode look produced no sheet")
        shutil.copy2(sheet, out)
        rep = sheet.parent / "report_look.json"
        meta.update(generator=f"python scripts/vehicle_gate.py {name} --mode look", source=rel(sheet))
        if rep.is_file():
            r = json.loads(rep.read_text(encoding="utf-8"))
            meta["inputs"] = r.get("inputs", {})
            meta["gate_passed"] = r.get("passed")
    else:
        gen = ["scripts/house_blueprint.py", name] if kind == "house" else ["scripts/demo_blueprint.py"]
        html = ROOT / (f".work/demo/house_{name}.html" if kind == "house" else ".work/demo/blueprint.html")
        if a.regen or not html.is_file():
            subprocess.run([sys.executable, *[str(ROOT / gen[0]), *gen[1:]]], cwd=ROOT, check=False)
        if not html.is_file():
            raise SystemExit(f"missing {rel(html)}: run python {' '.join(gen)}")
        if kind == "house":
            frames = d / f"frames_{n}"
            _render_html(html, frames, ["--each", HOUSE_NAV, "--shot", HOUSE_SHOT])
            meta["sheets"] = _stitch(frames, out)
            shutil.rmtree(frames)  # per-sheet frames are rework: only the stitched candidate is kept
        else:
            _render_html(html, out)
        meta.update(generator=f"python {' '.join(gen)} + node scripts/render_sheet_png.mjs", source=rel(html))
    meta.update(sha256=sha256(out), bytes=out.stat().st_size, candidate=rel(out))
    (d / f"cand_{n}.json").write_text(json.dumps(meta, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"{a.slot}: candidate {n} -> {rel(out)}\n  sha256 {meta['sha256']}\n"
          f"  owner approves with: python scripts/blueprint_gate.py approve {a.slot} --candidate {n} --note \"...\"")
    return 0


# ------------------------------------------------------------------------------------------------ approve
def _is_interactive() -> bool:
    return sys.stdin is not None and sys.stdin.isatty() and sys.stdout.isatty() and not os.environ.get("CI")


def approve(slot: str, cand: Path, note: str, ack: str) -> dict:
    """Lock `cand` into the slot. `ack` must equal the first 8 hex of its SHA-256 (typed by the owner)."""
    parse_slot(slot)
    if not _inside(cand, WORK / slot):
        raise SystemExit(f"candidate must come from {rel(WORK / slot)}/ (got {cand})")
    digest = sha256(cand)
    if ack.strip().lower() != digest[:8]:
        raise SystemExit("acknowledgement does not match the candidate's hash: NOT approved")
    LOCKED.mkdir(parents=True, exist_ok=True)
    dest = locked_path(slot)
    tmp = dest.with_suffix(".png.tmp")
    shutil.copyfile(cand, tmp)
    if sha256(tmp) != digest:
        tmp.unlink(missing_ok=True)
        raise SystemExit("copy verification failed: NOT approved")
    if dest.exists():
        os.chmod(dest, stat.S_IWRITE | stat.S_IREAD)
    os.replace(tmp, dest)
    if sha256(dest) != digest:
        raise SystemExit(f"locked copy hash mismatch at {rel(dest)}: ledger NOT written, investigate before retrying")
    os.chmod(dest, stat.S_IREAD)

    led = load_ledger()
    led.setdefault("_about", LEDGER_ABOUT)
    led["schema_version"] = SCHEMA_VERSION
    prev = led.setdefault("slots", {}).get(slot)
    meta_f = cand.with_suffix(".json")
    meta = json.loads(meta_f.read_text(encoding="utf-8")) if meta_f.is_file() else {}
    history = list(prev.get("history", [])) if prev else []
    if prev:
        history.append({k: prev[k] for k in ("version", "sha256", "approved_utc", "note") if k in prev})
    kind, name = parse_slot(slot)
    entry = {
        "subject": f"{kind}:{name}",
        "image": rel(dest),
        "sha256": digest,
        "bytes": dest.stat().st_size,
        "version": (prev["version"] + 1) if prev else 1,
        "approved_by": "owner",
        "approved_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "approval_ack": digest[:8],
        "note": note,
        "source": {"generator": meta.get("generator", ""), "candidate": rel(cand), "inputs": meta.get("inputs", {})},
        "history": history,
    }
    led["slots"][slot] = entry
    save_ledger(led)

    # Superseded rework is disposable: delete it only now that the locked copy and ledger are verified.
    slot_work = WORK / slot
    if _inside(slot_work, WORK) and slot_work.is_dir():
        shutil.rmtree(slot_work)
    return entry


def cmd_approve(a) -> int:
    parse_slot(a.slot)
    if not _is_interactive():
        print("REFUSED: blueprint approval is owner-only and interactive (no terminal attached). "
              "Agents never approve blueprint images.", file=sys.stderr)
        return 3
    cands = dict(_candidates(a.slot))
    if not cands:
        print(f"no candidates for {a.slot}: run `blueprint_gate.py candidate {a.slot}` first", file=sys.stderr)
        return 1
    n = a.candidate if a.candidate is not None else max(cands)
    if n not in cands:
        print(f"candidate {n} not found (have {sorted(cands)})", file=sys.stderr)
        return 1
    cand = cands[n]
    digest = sha256(cand)
    prev = load_ledger().get("slots", {}).get(a.slot)
    print(f"Slot      {a.slot}" + (f"  (replaces v{prev['version']} {prev['sha256'][:8]})" if prev else "  (first approval)"))
    print(f"Candidate {rel(cand)}\nSHA-256   {digest}\nNote      {a.note}")
    print("Open the image and check it. To APPROVE, type the first 8 characters of the SHA-256 above.")
    ack = input("approve> ")
    entry = approve(a.slot, cand, a.note, ack)
    print(f"APPROVED {a.slot} v{entry['version']} -> {entry['image']} (superseded candidates deleted)")
    return 0


# ------------------------------------------------------------------------------------------------ audit
def audit() -> list[str]:
    """Every violation of the gate, as messages. Empty list = clean."""
    errs: list[str] = []
    led = load_ledger()
    if led.get("schema_version") != SCHEMA_VERSION:
        errs.append(f"ledger schema_version {led.get('schema_version')} != {SCHEMA_VERSION}")
    slots = led.get("slots", {})
    for slot, e in slots.items():
        if not SLOT_RE.match(slot):
            errs.append(f"{slot}: invalid slot id")
            continue
        img = ROOT / e.get("image", "")
        if e.get("image") != rel(locked_path(slot)):
            errs.append(f"{slot}: image must be {rel(locked_path(slot))} (got {e.get('image')})")
        if not img.is_file():
            errs.append(f"{slot}: locked image missing ({e.get('image')})")
        else:
            if sha256(img) != e.get("sha256"):
                errs.append(f"{slot}: locked image changed since approval (sha256 mismatch) - needs a new owner approval")
            if img.stat().st_size != e.get("bytes"):
                errs.append(f"{slot}: locked image size != ledger bytes")
        if e.get("approved_by") != "owner":
            errs.append(f"{slot}: approved_by must be 'owner'")
        if e.get("approval_ack") != str(e.get("sha256", ""))[:8] or len(str(e.get("sha256", ""))) != 64:
            errs.append(f"{slot}: approval_ack / sha256 invalid")
        if e.get("version", 0) < 1 or len(e.get("history", [])) != e.get("version", 0) - 1:
            errs.append(f"{slot}: version/history mismatch")
    if LOCKED.is_dir():
        for f in sorted(LOCKED.iterdir()):
            if f.name == ".gitkeep":
                continue
            slot = f.name[:-4] if f.name.endswith(".png") else f.name
            if slot not in slots:
                errs.append(f"{rel(f)}: in the locked slot without an owner approval in the ledger")
    locked_ok = {e["image"]: slot for slot, e in slots.items()}
    for spec in final_spec_files():
        text = spec.read_text(encoding="utf-8", errors="replace")
        for m in IMAGE_RE.finditer(text):
            ref = m.group(0).replace("\\", "/")
            low = ref.lower()
            if not ("blueprint" in low or "sheet" in low or ".work/" in low):
                continue
            if ref not in locked_ok:
                errs.append(f"{rel(spec)}: references unapproved blueprint image '{ref}' "
                            "(final specs may only reference assets/blueprints/locked/<slot>.png with a ledger entry)")
    gold = ROOT / "assets/plant/vehicle_golden.json"
    if gold.is_file():
        for vid, e in json.loads(gold.read_text(encoding="utf-8")).get("vehicles", {}).items():
            if e.get("status") == "golden" and f"vehicle.{vid}.look" not in slots:
                errs.append(f"vehicle_golden.json: {vid} is golden but vehicle.{vid}.look has no owner-approved locked sheet")
    errs += variant_parent_errors(slots)
    return errs


def variant_parent_errors(slots: dict, spec: dict | None = None) -> list[str]:
    """AGENT_DIRECTIVES s7 Tier 2: every class id other than classes.<cls>.tier1 is a variant; it needs a named Tier-1
    parent in the same class whose vehicle.<parent>.look slot is owner-locked."""
    if spec is None:
        if not CLASS_SPEC.is_file():
            return []
        spec = json.loads(CLASS_SPEC.read_text(encoding="utf-8"))
    errs = []
    for cls, c in spec.get("classes", {}).items():
        ids, parent = c.get("ids", []), c.get("tier1")
        variants = [v for v in ids if v != parent]
        if parent is None:
            if len(ids) > 1:
                errs.append(f"class {cls}: variants {ids} but no classes.{cls}.tier1 parent named")
            continue
        if parent not in ids:
            errs.append(f"class {cls}: tier1 '{parent}' is not one of its ids {ids}")
            continue
        if variants and f"vehicle.{parent}.look" not in slots:
            errs.append(f"class {cls}: variants {variants} wait - Tier-1 parent vehicle.{parent}.look has no owner-locked slot")
    return errs


def cmd_check(_a) -> int:
    errs = audit()
    for e in errs:
        print("FAIL", e)
    print(f"blueprint gate: {len(load_ledger().get('slots', {}))} locked slot(s), {len(errs)} violation(s)")
    return 1 if errs else 0


def cmd_status(_a) -> int:
    led = load_ledger()
    for slot, e in sorted(led.get("slots", {}).items()):
        ok = (ROOT / e["image"]).is_file() and sha256(ROOT / e["image"]) == e["sha256"]
        print(f"LOCKED  {slot:40s} v{e['version']} {e['sha256'][:8]} {'ok' if ok else 'MISMATCH'}  {e['approved_utc']}")
    for d in sorted(WORK.iterdir()) if WORK.is_dir() else []:
        c = _candidates(d.name)
        if c:
            print(f"PENDING {d.name:40s} {len(c)} candidate(s), latest {rel(c[-1][1])}")
    return 0


def cmd_prune(a) -> int:
    if not WORK.is_dir():
        print("nothing to prune")
        return 0
    cutoff = time.time() - a.days * 86400
    stale = [d for d in sorted(WORK.iterdir()) if d.is_dir() and max((f.stat().st_mtime for f in d.rglob("*")),
                                                                      default=d.stat().st_mtime) < cutoff]
    for d in stale:
        size = sum(f.stat().st_size for f in d.rglob("*") if f.is_file())
        print(f"{'DELETE' if a.yes else 'would delete'} {rel(d)} ({size / 1e6:.1f} MB)")
        if a.yes and _inside(d, WORK):
            shutil.rmtree(d)
    if not a.yes and stale:
        print("dry run: add --yes to delete")
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Blueprint Image Approval Gate")
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("candidate")
    c.add_argument("slot")
    c.add_argument("--from", dest="from_path")
    c.add_argument("--regen", action="store_true", help="re-run the generator first")
    p = sub.add_parser("approve")
    p.add_argument("slot")
    p.add_argument("--candidate", type=int)
    p.add_argument("--note", required=True)
    sub.add_parser("status")
    sub.add_parser("check")
    r = sub.add_parser("prune")
    r.add_argument("--days", type=float, default=14)
    r.add_argument("--yes", action="store_true")
    a = ap.parse_args(argv)
    return {"candidate": cmd_candidate, "approve": cmd_approve, "status": cmd_status, "check": cmd_check,
            "prune": cmd_prune}[a.cmd](a)


if __name__ == "__main__":
    sys.exit(main())
