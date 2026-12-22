"""FORKLIFT + DOCK audit (every number and every procedure step from assets/standards/dock_standards.json; game mirror:
src/engine/dockOps.ts, same names).

  forklift_capacity(fid, lc_in=24, lift_in=0)   B56.1 moment derate past 24 in + plate height derate (lb)
  check_lift(fid, load_lb, lc_in, lift_in, load_h_in=0)  -> [issues] (1910.178(m)(5); load top under the guard)
  leveler_grade_pct(bed_h_in, dock_h_in=48)     rise over the leveler length (%)
  check_grade(fid, bed_h_in, dock_h_in=48, edge=False)  -> [issues] (service range + grade limit for the truck's power)
  run_procedure(name, done_steps, ctx) -> {"ok", "issues", "flags"}  walks the step list: every step's `requires` flags
                                         must be set by earlier steps; `check` steps run the matching rule with ctx

  python scripts/dock_code.py --selftest
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
D = json.load(open(ROOT / "assets/standards/dock_standards.json", encoding="utf-8"))
F, DOCK, PROC = D["forklifts"], D["dock"], D["procedures"]
sys.path.insert(0, str(ROOT / "scripts"))
import transport_code as TC  # noqa: E402


def forklift_capacity(fid: str, lc_in: float = 24, lift_in: float = 0) -> float:
    f = F[fid]
    cap = f["capacity_lb"]
    if lc_in > f["lc_in"]:                                           # moment about the load wheels (B56.1)
        cap *= (f["axle_to_fork_in"] + f["lc_in"]) / (f["axle_to_fork_in"] + lc_in)
    if lift_in > f["full_cap_lift_in"]:                              # plate height derate, linear to max lift
        t = min(1.0, (lift_in - f["full_cap_lift_in"]) / max(1e-6, f["lift_in"] - f["full_cap_lift_in"]))
        cap *= 1 - t * (1 - f["cap_at_max_lift_lb"] / f["capacity_lb"])
    return cap


def check_lift(fid: str, load_lb: float, lc_in: float = 24, lift_in: float = 0, load_h_in: float = 0) -> list[str]:
    f, issues = F[fid], []
    if lift_in > f["lift_in"]:
        issues.append(f"{fid}: lift {lift_in} in above its {f['lift_in']} in maximum")
    cap = forklift_capacity(fid, lc_in, lift_in)
    if load_lb > cap + 0.5:
        issues.append(f"{fid}: {load_lb:,.0f} lb over its {cap:,.0f} lb capacity at {lc_in} in load centre / {lift_in} in lift (1910.178(m)(5))")
    if lc_in > f["fork_len_in"]:
        issues.append(f"{fid}: load centre {lc_in} in is past the {f['fork_len_in']} in forks")
    if load_h_in > D["pallet"]["max_stack_in"] + 12:
        issues.append(f"load {load_h_in} in tall blocks the operator's view: travel in reverse with a spotter")
    return issues


def leveler_grade_pct(bed_h_in: float, dock_h_in: float | None = None, length_in: float | None = None) -> float:
    dock_h_in = DOCK["dock_height_in"] if dock_h_in is None else dock_h_in
    length_in = DOCK["leveler"]["l_in"] if length_in is None else length_in
    return abs(bed_h_in - dock_h_in) / length_in * 100


def check_grade(fid: str, bed_h_in: float, dock_h_in: float | None = None, edge: bool = False) -> list[str]:
    dock_h_in = DOCK["dock_height_in"] if dock_h_in is None else dock_h_in
    lev = DOCK["edge_of_dock" if edge else "leveler"]
    issues = []
    diff = bed_h_in - dock_h_in
    if diff > lev["service_above_in"] or -diff > lev["service_below_in"]:
        issues.append(f"bed {bed_h_in} in is outside the {lev['id']} service range "
                      f"(+{lev['service_above_in']} / -{lev['service_below_in']} in from {dock_h_in} in)")
    if not edge:
        g, lim = leveler_grade_pct(bed_h_in, dock_h_in), D["grade_pct"][F[fid]["power"]]
        if g > lim + 1e-9:
            issues.append(f"leveler grade {g:.1f}% > {lim}% for a {F[fid]['power']} truck ({fid})")
    return issues


def _check(kind: str, ctx: dict) -> list[str]:
    if kind == "grade":
        return check_grade(ctx["forklift"], ctx["bed_h_in"], ctx.get("dock_h_in"), ctx.get("edge", False))
    if kind == "capacity":
        out = []
        for ld in ctx.get("loads", []):
            out += check_lift(ctx["forklift"], ld["lb"], ld.get("lc_in", 24), ld.get("lift_in", 0), ld.get("h_in", 0))
        return out
    if kind == "lift_gate":
        out = []
        for ld in ctx.get("loads", []):
            out += TC.check_lift_gate(ctx["gate"], ld["lb"] + ctx.get("jack_lb", 0), ld.get("gate_cg_in", 24))
        return out
    if kind == "securement":
        out = []
        for art in ctx.get("securement", []):
            out += TC.check_securement(art, art.get("devices", []))
        return out
    if kind == "trip":
        return TC.check_trip(ctx["trip"])["issues"] if "trip" in ctx else []
    return [f"unknown check {kind}"]


def run_procedure(name: str, done: list[str], ctx: dict | None = None) -> dict:
    """Execute `done` (step ids, in the order the player did them) against the procedure. A step whose `requires` are
    not yet set is an out-of-order issue; a skipped mandatory step shows up when a later step needs its flag."""
    ctx = ctx or {}
    steps = {s["id"]: s for s in PROC[name]["steps"]}
    flags: set[str] = set(ctx.get("flags", []))
    issues = []
    for sid in done:
        s = steps.get(sid)
        if s is None:
            issues.append(f"{sid}: not a step of {name}")
            continue
        if s.get("when") and not ctx.get(s["when"]):
            continue
        miss = [r for r in s["requires"] if r not in flags]
        if miss:
            issues.append(f"{sid}: out of order - needs {', '.join(miss)} first")
            continue
        if s.get("check"):
            errs = _check(s["check"], ctx)
            if errs:
                issues += [f"{sid}: {e}" for e in errs]
                continue
        flags.update(s["sets"])
    need = [s["id"] for s in PROC[name]["steps"] if not (s.get("when") and not ctx.get(s["when"])) and not set(s["sets"]) <= flags]
    return {"ok": not issues and not need, "issues": issues, "flags": sorted(flags), "remaining": need}


def selftest() -> int:
    fail = []

    def eq(a, b, what):
        if a != b:
            fail.append(f"{what}: {a!r} != {b!r}")

    eq(round(forklift_capacity("forklift_lpg_5000", 24)), 5000, "rated at 24 in")
    eq(round(forklift_capacity("forklift_lpg_5000", 30)), round(5000 * 42.5 / 48.5), "B56.1 moment derate at 30 in")
    eq(round(forklift_capacity("forklift_reach_4500", 24, 366)), 2800, "plate value at max lift")
    if not check_lift("forklift_electric_3w_4000", 4000, 36, 0):
        fail.append("long load at 36 in not derated")
    eq(check_lift("forklift_lpg_5000", 2000, 24, 120), [], "normal pallet")
    eq(round(leveler_grade_pct(56), 2), 8.33, "8 in over 96 in leveler")
    if not check_grade("forklift_pallet_jack_electric_4500", 56):
        fail.append("electric pallet jack at 8.3% grade not caught")
    eq(check_grade("forklift_lpg_5000", 56), [], "LPG truck at 8.3%")
    if not check_grade("forklift_lpg_5000", 64):
        fail.append("bed 16 in above dock: out of service range")
    # every procedure is complete when run in order, and each step's requires are set earlier in the list
    for name, p in PROC.items():
        seen: set[str] = set()
        for s in p["steps"]:
            for r in s["requires"]:
                if r not in seen:
                    fail.append(f"{name}.{s['id']} requires {r} which no earlier step sets")
            seen.update(s["sets"])
    ctx = {"forklift": "forklift_lpg_5000", "bed_h_in": 50, "loads": [{"lb": 2200, "lc_in": 24, "lift_in": 6}],
           "securement": [{"lb": 2200, "len_ft": 4, "devices": ["web_2in", "web_2in"]}]}
    order = [s["id"] for s in PROC["dock_load"]["steps"]]
    r = run_procedure("dock_load", order, ctx)
    if not r["ok"]:
        fail.append(f"dock_load in order: {r['issues']} {r['remaining']}")
    bad = run_procedure("dock_load", ["spot", "open", "leveler"], ctx)
    if not any("out of order" in m for m in bad["issues"]):
        fail.append(f"opening before the restraint not caught: {bad['issues']}")
    lg = {"gate": "rail_3000", "jack_lb": 160, "forklift": "forklift_pallet_jack_manual_5500",
          "loads": [{"lb": 2400, "gate_cg_in": 24}]}
    r = run_procedure("lift_gate", [s["id"] for s in PROC["lift_gate"]["steps"]], lg)
    if not r["ok"]:
        fail.append(f"lift gate delivery: {r['issues']}")
    lg["loads"] = [{"lb": 2900, "gate_cg_in": 30}]
    if run_procedure("lift_gate", [s["id"] for s in PROC["lift_gate"]["steps"]], lg)["ok"]:
        fail.append("overweight lift-gate load at 30 in not caught")
    print("dock code selftest:", "OK" if not fail else "FAIL")
    for f in fail:
        print("  -", f)
    return 1 if fail else 0


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        sys.exit(selftest())
    print(__doc__)
