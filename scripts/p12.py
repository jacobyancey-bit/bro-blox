#!/usr/bin/env python3
"""
p12.py — the few commands needed to verify or investigate the Phase 12 pipeline.

    python scripts\\p12.py check [--full]          static tests (+ Blender smoke test with --full)
    python scripts\\p12.py status [--failed] [-f TEXT]
    python scripts\\p12.py why <asset_id> [--open]  failures, metrics, renders, log tail, next step
    python scripts\\p12.py build <asset_id ...> | --failed | --all  [--no-vision]
    python scripts\\p12.py assemble [name ...]       fit parts where they mount; every joint: touch / gap / clip
    python scripts\\p12.py testline [name ...]       factory end-of-line: weight, load path, suspension, tilt, wind, track
    python scripts\\p12.py vehicle [id ...] [--new ID --from ID]   compose vehicles from shared families + reuse rules
    python scripts\\p12.py conform                   chassis builds vs real-class platform standards (SSOT)
    python scripts\\p12.py findings [--asset X] [--factory F]      every audit's findings, one schema
    python scripts\\p12.py kaizen                    recurring findings -> factory / contract improvements
    python scripts\\p12.py factory new <id> --prefix mod_x_       scaffold a new factory wired to the audits
    python scripts\\p12.py rules [list|doc|propose|prove|disprove]   factory rulebook; a rule is replaced after 3 proofs
    python scripts\\p12.py hub | workers [--run] | queue [fixed <id> --where F --note N] | sectors | takeoff <house> | store [<id>] | onboard | run [--all] | report
    python scripts\\p12.py line [name ...]           whole plant: compose -> assemble -> testline -> conform -> findings -> kaizen
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "assets" / "catalog_manifest_phase12.json"
ATTEMPTS = ROOT / ".work" / "attempts"

NEXT_STEP = {
    "build_error": "Builder crashed before exporting. Read the traceback above; the tracked script was not changed.",
    "render": "Renderer could not frame/see the asset. Check the GLB is not empty and the renders listed above.",
    "geometry": "Measured geometry defect (see failures). Fix the named part in the builder function for this asset.",
    "vision": "Vision issue corroborated by a measurement (e.g. detached part at the listed center). Fix that part in the builder.",
    "qa": "Reference/colour check failed; compare the renders with the reference image.",
}


def load_manifest() -> dict:
    return json.loads(MANIFEST.read_text(encoding="utf-8"))


def latest_report(asset_id: str) -> dict | None:
    p = ATTEMPTS / asset_id / "qa_report.json"
    if not p.is_file():
        attempts = sorted((ATTEMPTS / asset_id).glob("attempt_*/qa_report.json"))
        p = attempts[-1] if attempts else p
    return json.loads(p.read_text(encoding="utf-8")) if p.is_file() else None


# --------------------------------------------------------------------------- check
def cmd_check(args) -> int:
    env = dict(os.environ)
    if not args.full:
        env["P12_SKIP_BLENDER"] = "1"
    steps = [
        ("wiring", [sys.executable, "scripts/wire_phase12_contracts.py", "--check"]),
        ("tests", [sys.executable, "-m", "unittest", "tests.test_phase12_pipeline", "tests.test_vehicle_audit"]),
    ]
    rc_all = 0
    for name, cmd in steps:
        proc = subprocess.run(cmd, cwd=ROOT, env=env, capture_output=True, text=True)
        ok = proc.returncode == 0
        rc_all |= proc.returncode
        tail = (proc.stdout + proc.stderr).strip().splitlines()
        print(f"[{'PASS' if ok else 'FAIL'}] {name}: {tail[-1] if tail else ''}")
        if not ok:
            print("\n".join(tail[-25:]))
    print("ALL PASS" if rc_all == 0 else "FAILURES ABOVE")
    return 1 if rc_all else 0


# --------------------------------------------------------------------------- status
def first_failure(rep: dict | None) -> str:
    if not rep:
        return ""
    f = rep.get("failures") or []
    return (f[0].splitlines()[0] if f else "")[:90]


VISION_CACHE = ROOT / ".work" / "vision_cache.json"


def vision_cell(rep: dict | None) -> str:
    """pass / warn (issues not corroborated) / FAIL (corroborated) / off / err; '*' = served from cache."""
    vis = (rep or {}).get("vision")
    if not vis:
        return "-"
    if vis.get("error"):
        return "err"
    if vis.get("pass"):
        cell = "pass"
    elif any(f.startswith("vision:") for f in rep.get("failures", [])):
        cell = "FAIL"
    else:
        cell = "warn"
    return cell + ("*" if vis.get("cached") else "")


def cmd_status(args) -> int:
    assets = load_manifest()["assets"]
    counts: dict[str, int] = {}
    rows = []
    for a in assets:
        st = a.get("status", "?")
        counts[st] = counts.get(st, 0) + 1
        if args.failed and st == "verified":
            continue
        if args.filter and args.filter not in a["asset_id"]:
            continue
        rep = latest_report(a["asset_id"])
        warns = len(rep.get("warnings", [])) if rep else 0
        rows.append((a["asset_id"], st, a.get("last_qa_reason") or "-", warns, vision_cell(rep),
                     first_failure(rep) if st != "verified" else ""))
    w = max([len(r[0]) for r in rows] + [8])
    print(f"{'asset':<{w}}  {'status':<12} {'reason':<11} warn  {'vision':<7} first failure")
    for r in rows:
        print(f"{r[0]:<{w}}  {r[1]:<12} {r[2]:<11} {r[3]:>4}  {r[4]:<7} {r[5]}")
    print("\n" + "  ".join(f"{k}={v}" for k, v in sorted(counts.items())) + f"  total={len(assets)}")
    cells = [r[4] for r in rows]
    entries = len(json.loads(VISION_CACHE.read_text(encoding="utf-8"))) if VISION_CACHE.is_file() else 0
    print(f"vision: cache_entries={entries}  served_from_cache={sum(c.endswith('*') for c in cells)}  "
          f"pass={sum(c.startswith('pass') for c in cells)}  warn={sum(c.startswith('warn') for c in cells)}  "
          f"fail={sum(c.startswith('FAIL') for c in cells)}  not_run={cells.count('-')}  (* = cached verdict)")
    return 0


# --------------------------------------------------------------------------- why
def contact_sheet(rep: dict) -> Path | None:
    renders = rep.get("renders") or {}
    if not renders:
        return None
    from PIL import Image

    out = Path(next(iter(renders.values()))).parent / "contact_sheet.png"
    tile = 384
    sheet = Image.new("RGBA", (tile * 3, tile * 2), (245, 245, 245, 255))
    for i, a in enumerate(("front", "back", "left", "right", "top", "bottom")):
        if a in renders and Path(renders[a]).is_file():
            im = Image.open(renders[a]).convert("RGBA").resize((tile, tile))
            sheet.alpha_composite(im, ((i % 3) * tile, (i // 3) * tile))
    sheet.convert("RGB").save(out)
    return out


def cmd_why(args) -> int:
    rep = latest_report(args.asset)
    entry = next((a for a in load_manifest()["assets"] if a["asset_id"] == args.asset), None)
    if entry is None:
        print(f"{args.asset}: not in manifest")
        return 1
    print(f"{args.asset}  status={entry.get('status')}  script={entry['script']}")
    if not rep:
        print("No QA report yet. Run: python scripts\\p12.py build " + args.asset)
        return 1
    reason = rep.get("qa_reason")
    print(f"qa_reason={reason}  approved={rep.get('approved')}  attempt={rep.get('attempt')}  at={rep.get('timestamp_utc')}")
    for title, items in (("FAILURES", rep.get("failures") or []), ("WARNINGS", rep.get("warnings") or [])):
        if items:
            print(f"\n{title}:")
            for it in items:
                print("  - " + it.strip().replace("\n", "\n    ")[:1500])
    geo = rep.get("geometry") or {}
    if geo:
        print(f"\nGEOMETRY: tris={geo.get('tris')} smooth={geo.get('smooth_ratio')} coarse={geo.get('coarse_smooth_edge_ratio')} "
              f"islands={geo.get('islands')} unpaired={len(geo.get('detached_unpaired', []))} "
              f"bbox_ft={geo.get('bbox_size')} materials={len(geo.get('materials', []))} sockets={len(geo.get('sockets', []))}")
    if rep.get("orbit"):
        print("VIEWS: " + "  ".join(f"{o['angle']}={o['extent_pct']}%ext/{o['coverage_pct']}%px" for o in rep["orbit"]))
    vis = rep.get("vision")
    if vis:
        print(f"VISION: pass={vis.get('pass')} cached={vis.get('cached')} model={vis.get('model')}")
    sheet = contact_sheet(rep)
    if sheet:
        print(f"\nCONTACT SHEET: {sheet}")
    print(f"BUILD LOG:     {rep.get('build', {}).get('log')}")
    if reason in NEXT_STEP:
        print(f"\nNEXT STEP: {NEXT_STEP[reason]}")
    if args.open and sheet:
        os.startfile(sheet)  # type: ignore[attr-defined]
    return 0


# --------------------------------------------------------------------------- assembly line
BLENDER = os.environ.get("BLENDER_BIN", r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")
ASSEMBLY_DIR = ROOT / "assets" / "assembly"


def _assemblies(names):
    specs = sorted(ASSEMBLY_DIR.glob("*.json"))
    if names:
        specs = [p for p in specs if p.stem in names or p.stem.replace("_reference", "") in names]
    if not specs:
        print(f"No assembly matches {names}; have: {[p.stem for p in ASSEMBLY_DIR.glob('*.json')]}")
    return specs


def _run_blender(script, spec, out, extra=()):
    out.parent.mkdir(parents=True, exist_ok=True)
    proc = subprocess.run([BLENDER, "--background", "--factory-startup", "--python-exit-code", "1",
                           "--python", str(ROOT / "blender/scripts/audit" / script), "--", str(spec), "--out", str(out), *extra],
                          cwd=ROOT, capture_output=True, text=True)
    if not out.is_file():
        print((proc.stdout + proc.stderr)[-2500:])
        return None
    return json.loads(out.read_text(encoding="utf-8"))


def cmd_assemble(args) -> int:
    rc = 0
    for spec in _assemblies(args.names):
        d = ROOT / ".work" / "assemblies" / spec.stem
        rep = _run_blender("assemble.py", spec, d / "report.json", ("--glb", str(d / "assembled.glb")))
        if rep is None:
            rc = 1
            continue
        print(f"== {spec.stem}: {'PASS' if rep['ok'] else 'FAIL'}   ({d / 'report.json'})")
        for s in rep["steps"]:
            for j in s.get("joints", []):
                if j["status"] != "ok" or args.verbose:
                    worst = j["offenders"][0] if j.get("offenders") else {}
                    print(f"  [{j['status']:4s}] {s['part']} vs {j['with']}: gap {j['gap_ft']} ft, clip {j['penetration_ft']} ft"
                          + (f"  <- {worst.get('a')} / {worst.get('b')}" if worst else ""))
            if s.get("reason"):
                print(f"  [fail] {s['part']}: {s['reason']}")
        rc |= 0 if rep["ok"] else 1
    return rc


def cmd_testline(args) -> int:
    rc = 0
    for spec in _assemblies(args.names):
        out = ROOT / ".work" / "test_line" / spec.stem / "report.json"
        rep = _run_blender("test_line.py", spec, out)
        if rep is None:
            rc = 1
            continue
        st = rep["stations"]
        print(f"== {spec.stem}: {'PASS' if rep['ok'] else 'FAIL'}{'' if rep['complete'] else ' (partial assembly)'}   ({out})")
        lp, wt = st["load_path"], st["wind_tunnel"]
        if lp.get("weakest"):
            w = lp["weakest"]
            print(f"  structure @ {lp.get('config_mass_lb')} lb: weakest joint {w['part']} on {w['on']}, safety {w['min_safety']}x")
        print(f"  wind tunnel: Cd {wt.get('cd_estimate')}  A {wt.get('frontal_area_ft2')} ft2  drag@60 {wt.get('drag', {}).get('60mph_lbf')} lbf")
        for k in ("mass_cg", "load_path", "wind_tunnel"):
            if not st[k].get("ok", True):
                print(f"  [FAIL] {k}: {st[k].get('reason', 'see report')}")
        for cname, c in rep.get("configs", {}).items():
            v, tt, tr = c["vehicle"], c["tilt_table"], c["test_track"]
            sus = c["suspension"].get("corners", {})
            sag = max((x["sag_frac_of_travel"] for x in sus.values()), default=None)
            hz = [x["ride_hz"] for x in sus.values()]
            print(f"  [{'PASS' if c['ok'] else 'FAIL'}] {cname:5s} {v['mass_lb']} lb (payload {v.get('payload_lb', 0)})  front {v.get('front_weight_pct')}%"
                  f"  CG h {v.get('cg_height_ft')}  SSF {tt.get('ssf')}  sag max {sag}  ride {min(hz, default=0)}-{max(hz, default=0)} Hz"
                  f"  0-60 {tr.get('zero_60_s')} s  60-0 {tr.get('brake_60_0_ft')} ft  top {wt.get('top_speed_mph')} mph")
            for k, x in c.items():
                if isinstance(x, dict) and k != "vehicle" and not x.get("ok", True):
                    bad = [f"{cn} {d.get('sag_frac_of_travel')} sag / {d.get('ride_hz')} Hz" for cn, d in x.get("corners", {}).items() if d.get("status") != "ok"]
                    print(f"        [FAIL] {k}: {x.get('reason') or '; '.join(bad) or 'see report'}")
        for w in rep.get("warnings", []):
            print(f"  [warn] {w}")
        rc |= 0 if rep["ok"] else 1
    return rc


# --------------------------------------------------------------------------- plant (factories, vehicles, findings)
def _py(script, *args) -> int:
    return subprocess.run([sys.executable, str(ROOT / "scripts" / script), *args], cwd=ROOT).returncode


def cmd_vehicle(args) -> int:
    if args.new:
        return _py("vehicles.py", "new", args.new, "--from", args.src or "van_reference")
    rc = _py("vehicles.py", "check")
    return rc | _py("vehicles.py", "compose", *args.ids)


def cmd_conform(_args) -> int:
    return _py("factory.py", "conform")


def cmd_findings(args) -> int:
    extra = (["--asset", args.asset] if args.asset else []) + (["--factory", args.factory] if args.factory else [])
    return _py("factory.py", "findings", *extra)


def cmd_kaizen(_args) -> int:
    return _py("factory.py", "kaizen")


def cmd_factory(args) -> int:
    if args.action == "new":
        extra = ["--consumes-stock", args.stock] if args.stock else []
        return _py("factory.py", "new", args.id, "--prefix", args.prefix, *extra)
    return _py("factory.py", "init")


def cmd_line(args) -> int:
    """The whole plant in order. Stops being quiet only where something needs attention."""
    rc = 0
    for name, fn in (("compose", lambda: cmd_vehicle(argparse.Namespace(new=None, src=None, ids=args.names))),
                     ("assemble", lambda: cmd_assemble(argparse.Namespace(names=args.names, verbose=False))),
                     ("testline", lambda: cmd_testline(argparse.Namespace(names=args.names))),
                     ("conform", lambda: cmd_conform(args)),
                     ("depth", lambda: _py("depth_audit.py", "--limit", "15")),
                     ("findings", lambda: _py("factory.py", "findings", "--limit", "15")),
                     ("kaizen", lambda: cmd_kaizen(args)),
                     ("workers", lambda: _py("plant.py", "workers", "--limit", "10"))):   # failures -> FAILED queue
        print(f"\n######## {name}")
        r = fn()
        rc |= r if name in ("compose", "assemble", "testline") else 0
    print("\nLINE PASS" if rc == 0 else "\nLINE FAIL (see above)")
    return rc


# --------------------------------------------------------------------------- build
def cmd_build(args) -> int:
    assets = load_manifest()["assets"]
    if args.all:
        ids = []
    elif args.failed:
        ids = [a["asset_id"] for a in assets if a.get("status") != "verified"]
        if not ids:
            print("Nothing failed.")
            return 0
    else:
        ids = args.assets
        if not ids:
            print("Give asset ids, --failed or --all")
            return 2
    (ROOT / "logs").mkdir(exist_ok=True)
    log = ROOT / "logs" / f"batch_{'all' if args.all else 'p12'}_{datetime.now():%Y%m%d_%H%M%S}.log"
    cmd = [sys.executable, "-u", "scripts/run_catalog_batch.py", "--manifest", str(MANIFEST.relative_to(ROOT)), "--force"]
    if ids:
        cmd += ["--only", *ids]
    if args.no_vision:
        cmd += ["--vision", "off"]
    print(f"Building {len(ids) if ids else 'ALL'} asset(s); log: {log}")
    with log.open("w", encoding="utf-8") as fh:
        proc = subprocess.Popen(cmd, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        for line in proc.stdout:  # type: ignore[union-attr]
            fh.write(line)
            if line.startswith(("[PASS]", "[FAIL]", "[AID]", "[LOOP_ERR]", "Batch complete")):
                print(line.rstrip()[:200])
        proc.wait()
    print(f"\nlog: {log}\nNext: python scripts\\p12.py status --failed")
    return proc.returncode


def main() -> int:
    ap = argparse.ArgumentParser(description="Phase 12 pipeline: verify & investigate")
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("check"); c.add_argument("--full", action="store_true")
    s = sub.add_parser("status"); s.add_argument("--failed", action="store_true"); s.add_argument("-f", "--filter")
    w = sub.add_parser("why"); w.add_argument("asset"); w.add_argument("--open", action="store_true")
    b = sub.add_parser("build"); b.add_argument("assets", nargs="*"); b.add_argument("--failed", action="store_true")
    b.add_argument("--all", action="store_true"); b.add_argument("--no-vision", action="store_true")
    a = sub.add_parser("assemble"); a.add_argument("names", nargs="*"); a.add_argument("-v", "--verbose", action="store_true")
    t = sub.add_parser("testline"); t.add_argument("names", nargs="*")
    v = sub.add_parser("vehicle"); v.add_argument("ids", nargs="*"); v.add_argument("--new"); v.add_argument("--from", dest="src")
    sub.add_parser("conform")
    fi = sub.add_parser("findings"); fi.add_argument("--asset"); fi.add_argument("--factory")
    sub.add_parser("kaizen")
    fa = sub.add_parser("factory"); fa.add_argument("action", choices=["new", "init"]); fa.add_argument("id", nargs="?")
    fa.add_argument("--prefix"); fa.add_argument("--stock")
    ln = sub.add_parser("line"); ln.add_argument("names", nargs="*")
    ru = sub.add_parser("rules", help="factory rulebook + 3-proof override protocol (docs/FACTORY_RULES.md)")
    ru.add_argument("rest", nargs=argparse.REMAINDER)
    for name in ("hub", "workers", "queue", "sectors", "takeoff", "store", "onboard", "run", "report", "lines"):
        sp = sub.add_parser(name, help=f"plant: {name} (scripts/plant.py)")
        sp.add_argument("rest", nargs=argparse.REMAINDER)
    sub.add_parser("depth", help="depth audit D1-D5 (scripts/depth_audit.py)").add_argument("rest", nargs=argparse.REMAINDER)
    sub.add_parser("inspect", help="Master Inspector L0-L6 + liveliness advisor (scripts/master_inspector.py)").add_argument("rest", nargs=argparse.REMAINDER)
    passthrough = {"depth": "depth_audit.py", "inspect": "master_inspector.py", "rules": "factory.py", "hub": "plant.py", "workers": "plant.py", "queue": "plant.py",
                   "sectors": "plant.py", "takeoff": "plant.py", "store": "plant.py", "onboard": "plant.py", "run": "plant.py", "report": "plant.py", "lines": "plant.py"}
    if len(sys.argv) > 1 and sys.argv[1] in passthrough:      # forward every option untouched (argparse REMAINDER drops --x)
        return _py(passthrough[sys.argv[1]], *([] if sys.argv[1] in ("depth", "inspect") else [sys.argv[1]]), *sys.argv[2:])
    args = ap.parse_args()
    return {"check": cmd_check, "status": cmd_status, "why": cmd_why, "build": cmd_build,
            "assemble": cmd_assemble, "testline": cmd_testline, "vehicle": cmd_vehicle, "conform": cmd_conform,
            "findings": cmd_findings, "kaizen": cmd_kaizen, "factory": cmd_factory, "line": cmd_line,
            "rules": lambda a: _py("factory.py", "rules", *a.rest),
            **{n: (lambda a, n=n: _py("plant.py", n, *a.rest)) for n in ("hub", "workers", "queue", "sectors", "takeoff", "store", "onboard", "run", "report", "lines")}}[args.cmd](args)


if __name__ == "__main__":
    sys.exit(main())
