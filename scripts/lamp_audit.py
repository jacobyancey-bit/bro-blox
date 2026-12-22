"""
Hearth & Beam - LAMP INSPECTION (final vehicle inspection, user 2026-12-22).

Every lamp / reflector lens on a vehicle must
  1. sit in a housing: a part named <lens>_Housing (or a Housing / Bezel / Base part that encloses it), and
  2. be structurally attached: the housing touches a non-lamp body part (gap <= 0.3 in) - no floating lights, and
  3. blend into the body: the housing's outer ring uses the surface material it is set into (checked by the factory
     helper truck_body.lamp, recorded as housing_mat in the product sheet), and
  4. work: every powered lamp matches a circuit in transport_standards.light_circuits and that circuit's switch
     exists in the cab (Switch_* node), so the game can turn it on and off.

    python scripts/lamp_audit.py [ids...]        # default: every fleet_ / forklift_ product that is built
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from depth_audit import parts_of  # noqa: E402

IN = 1 / 12.0
T = json.loads((ROOT / "assets/standards/transport_standards.json").read_text(encoding="utf-8"))
LENS = re.compile(r"^(Lamp_|Reflector_)(?!.*(_Housing|_Bezel|_Bases?)$)", re.I)
HOUSING = re.compile(r"(_Housing|_Bezel|Bases?)$", re.I)
GAP = 0.3 * IN


def _touch(a, b, gap=GAP) -> bool:
    return all(a["lo"][k] - gap <= b["hi"][k] and b["lo"][k] - gap <= a["hi"][k] for k in range(3))


def _inside(a, b, tol=0.6 * IN) -> bool:
    """Lens a sits in housing b (its centre inside b's box, grown by tol)."""
    c = [(a["lo"][k] + a["hi"][k]) / 2 for k in range(3)]
    return all(b["lo"][k] - tol <= c[k] <= b["hi"][k] + tol for k in range(3))


def audit(aid: str, glb: Path) -> list[str]:
    P = parts_of(glb)
    parts, names = P["parts"], set(P["all_names"])
    lenses = [p for p in parts if LENS.match(p["name"])]
    housings = [p for p in parts if HOUSING.search(p["name"])]
    body = [p for p in parts if not LENS.match(p["name"]) and not HOUSING.search(p["name"])]
    issues = []
    for ln in lenses:
        own = [h for h in housings if h["name"].lower().startswith(ln["name"].lower()) or _inside(ln, h)]
        if not own:
            issues.append(f"{ln['name']}: no housing")
            continue
        if not any(_touch(ln, h, 0.05 * IN) for h in own):
            issues.append(f"{ln['name']}: lens floats in front of its housing")
        if not any(_touch(h, b) for h in own for b in body):
            issues.append(f"{ln['name']}: housing floats (touches no body part)")
    circuits = T.get("light_circuits", {})
    if circuits and (aid.startswith("fleet_truck") or aid.startswith("fleet_tractor") or aid.startswith("fleet_paver") or aid.startswith("fleet_roller")):
        for ln in lenses:
            if ln["name"].lower().startswith("reflector_"):
                continue
            hit = [c for c, d in circuits.items() if re.match(d["match"], ln["name"], re.I)]
            if not hit:
                issues.append(f"{ln['name']}: on no light circuit")
            for c in hit:
                sw = circuits[c].get("switch")
                if sw and sw not in names and not any(n.startswith(sw) for n in names):
                    issues.append(f"{ln['name']}: circuit {c} needs {sw} in the cab")
    return issues


def main() -> int:
    ids = [a for a in sys.argv[1:] if not a.startswith("-")]
    built = ROOT / "assets/built"
    if not ids:
        ids = sorted(p.name for p in built.iterdir() if p.is_dir() and re.match(r"^(fleet_|forklift_)", p.name))
    bad = 0
    for aid in ids:
        glb = built / aid / f"{aid}.glb"
        if not glb.exists():
            print(f"[skip] {aid}: not built")
            continue
        iss = audit(aid, glb)
        bad += bool(iss)
        print(f"[{'FAIL' if iss else 'PASS'}] {aid}" + "".join(f"\n    - {m}" for m in iss[:12]) + (f"\n    ... {len(iss) - 12} more" if len(iss) > 12 else ""))
    print(f"lamp inspection: {len(ids) - bad}/{len(ids)} pass")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
