#!/usr/bin/env python3
"""Vehicle verification gate (contract stage 5).

    python scripts/vehicle_gate.py car_sedan_4door [more ids] [--mode clay|look]

For each id: renders the deterministic contact sheet (front 3/4, rear 3/4, side,
low wheel-arch close-up, cabin cutaway with the avatar envelope) and runs the
auto-fail checks (material slots, inside-out shells, floating parts, tyre/panel
clipping and arch clearance, door overlaps, cabin envelope, class dimensions).
Writes .work/vehicle_gate/<id>/sheet_<mode>.png and report_<mode>.json (with
parameters, input hashes and seed) and exits 1 if any vehicle fails.
"""
import argparse, hashlib, json, subprocess, sys, time
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
BLENDER = "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe"
BL_SCRIPT = ROOT / "blender/scripts/qa/vehicle_gate_bl.py"
SPEC = ROOT / "assets/standards/vehicle_class_specs.json"
FIT = ROOT / "assets/standards/avatar_fit.json"
FACTORY = ROOT / "blender/scripts/phase12_vehicles/build_factory_transport.py"
LEDGER = ROOT / "assets/plant/vehicle_gate_ledger.json"
GOLDEN = ROOT / "assets/plant/vehicle_golden.json"
LEDGER_ABOUT = "Vehicle verification gate results (scripts/vehicle_gate.py, clay mode). Written by the gate; do not hand-edit."
SEED = 0  # the gate uses no randomness; logged so a future sampled check stays reproducible


def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()[:16]


def class_of(spec, vid):
    for name, c in spec["classes"].items():
        if vid in c["ids"]:
            return name
    return None


def font(size):
    for f in ("C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf"):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            pass
    return ImageFont.load_default()


def compose(out, vid, checks, mode, tile):
    tw, th = tile
    sheet = Image.new("RGB", (tw * 3, th * 2 + 40), (24, 24, 28))
    d = ImageDraw.Draw(sheet)
    ok = not checks["fails"]
    d.text((12, 8), f"{vid}  [{mode}]  {'PASS' if ok else 'FAIL'}", font=font(22),
           fill=(120, 220, 140) if ok else (240, 110, 100))
    for i, v in enumerate(checks["views"][:5]):
        im = Image.open(out / f"view_{v}.png").convert("RGB")
        x, y = (i % 3) * tw, 40 + (i // 3) * th
        sheet.paste(im, (x, y))
        d.text((x + 8, y + 6), v, font=font(18), fill=(255, 255, 255))
    # sixth tile: the check summary
    x, y = 2 * tw + 14, 40 + th + 10
    lines = [f"dims {checks['dims']['length_in']} x {checks['dims']['width_in']} x {checks['dims']['height_in']} in"]
    arch = [a["clearance_in"] for a in checks["arch_clearance"]["tires"] if a["clearance_in"] is not None]
    if arch:
        lines.append(f"arch clearance min {min(arch)} in")
    for k, c in checks["cabin"].items():
        if k != "seat":
            lines.append(f"{k}: {c['have_in']} / {c['need_in']} in {'ok' if c['ok'] else 'FAIL'}")
    lines.append(f"floating {len(checks['floating']['floating'])}, inverted {len(checks['normals']['inverted'])}, "
                 f"no material {len(checks['material_slots']['missing'])}")
    lines += ["", f"{len(checks['fails'])} fail(s)"] + [f"- {m}" for m in checks["fails"][:8]]
    for ln in lines:
        d.text((x, y), ln[:70], font=font(15), fill=(230, 230, 230))
        y += 20
    sheet.save(out / f"sheet_{mode}.png")


def run(vid, mode):
    glb = ROOT / f"public/models/phase12_vehicles/{vid}.glb"
    out = ROOT / f".work/vehicle_gate/{vid}"
    out.mkdir(parents=True, exist_ok=True)
    spec = json.loads(SPEC.read_text(encoding="utf-8"))
    fit = json.loads(FIT.read_text(encoding="utf-8"))
    spec["avatar_fit"] = {k[:-3] if k.endswith("_ft") else k: v for k, v in fit.items() if not k.startswith("_")}
    spec["_class"] = class_of(spec, vid)
    merged = out / "spec_merged.json"
    merged.write_text(json.dumps(spec, indent=1), encoding="utf-8")
    t0 = time.time()
    p = subprocess.run([BLENDER, "-b", "--factory-startup", "-P", str(BL_SCRIPT), "--", str(glb), str(out), str(merged), mode],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    if "GATE_DONE" not in p.stdout:
        print(p.stdout[-3000:], p.stderr[-2000:])
        raise SystemExit(f"{vid}: blender gate crashed")
    checks = json.loads((out / "checks.json").read_text(encoding="utf-8"))
    compose(out, vid, checks, mode, spec["gate"]["tile_px"])
    report = dict(id=vid, mode=mode, cls=spec["_class"], passed=not checks["fails"], fails=checks["fails"],
                  checks=checks, seconds=round(time.time() - t0, 1),
                  params=dict(seed=SEED, tile_px=spec["gate"]["tile_px"], contact_tol_ft=spec["gate"]["contact_tol_ft"],
                              min_arch_clearance_in=spec["gate"]["min_arch_clearance_in"], blender=checks["blender"]),
                  inputs=dict(glb=sha(glb), factory=sha(FACTORY), spec=sha(SPEC), avatar_fit=sha(FIT), gate=sha(BL_SCRIPT)))
    (out / f"report_{mode}.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    if mode == "clay":                       # committed ledger: what tests/test_vehicle_gate.py holds promotion to
        led = json.loads(LEDGER.read_text(encoding="utf-8")) if LEDGER.exists() else {"_about": LEDGER_ABOUT}
        led[vid] = dict(passed=report["passed"], fails=len(report["fails"]), glb=report["inputs"]["glb"],
                        spec=report["inputs"]["spec"], gate=report["inputs"]["gate"], factory=report["inputs"]["factory"],
                        avatar_fit=report["inputs"]["avatar_fit"], seed=SEED, dims=checks["dims"],
                        date=time.strftime("%Y-%m-%d %H:%M"))
        LEDGER.write_text(json.dumps(led, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    return report


def approve(vid, note):
    """Owner approval: lock the vehicle's current GLB as GOLDEN (its parts are the perfected reference for that
    vehicle). Only after the owner approves the look sheet; refuses unless the current GLB passed the gate."""
    led = json.loads(LEDGER.read_text(encoding="utf-8"))
    glb = ROOT / f"public/models/phase12_vehicles/{vid}.glb"
    e = led.get(vid)
    if not e or not e["passed"] or e["glb"] != sha(glb):
        raise SystemExit(f"{vid}: no passing gate run on the current GLB - run the gate first")
    gold = json.loads(GOLDEN.read_text(encoding="utf-8"))
    std = json.loads((ROOT / "assets/standards/transport_standards.json").read_text(encoding="utf-8"))["vehicles"].get(vid, {})
    gold["vehicles"][vid] = dict(status="golden", name=f"{std.get('make', '')} {std.get('model', '')}".strip(),
                                 ref_class=std.get("ref_class"), glb=e["glb"], factory=e["factory"], dims=e["dims"],
                                 approved=time.strftime("%Y-%m-%d %H:%M"), note=note,
                                 sheet=f".work/vehicle_gate/{vid}/sheet_look.png")
    GOLDEN.write_text(json.dumps(gold, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"{vid}: GOLDEN ({gold['vehicles'][vid]['name']})")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("ids", nargs="+")
    ap.add_argument("--mode", choices=["clay", "look"], default="clay")
    ap.add_argument("--approve", action="store_true", help="owner approved: lock the current GLB as golden")
    ap.add_argument("--note", default="")
    a = ap.parse_args()
    if a.approve:
        for vid in a.ids:
            approve(vid, a.note)
        return
    bad = 0
    for vid in a.ids:
        r = run(vid, a.mode)
        bad += not r["passed"]
        print(f"{vid}: {'PASS' if r['passed'] else 'FAIL'} ({len(r['fails'])} fails, {r['seconds']} s) "
              f"-> .work/vehicle_gate/{vid}/sheet_{a.mode}.png")
        for f in r["fails"][:12]:
            print("   ", f)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
