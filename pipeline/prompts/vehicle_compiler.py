from __future__ import annotations

import json
from pathlib import Path
from typing import Any


def load_anatomy_rules(path: str | Path) -> dict[str, Any]:
    with Path(path).open("r", encoding="utf-8") as handle:
        return json.load(handle)


def build_vehicle_prompt(base_prompt: str, spec: dict[str, Any], rules: dict[str, Any]) -> dict[str, str]:
    c = rules["vehicle_anatomy_constraints"]
    arch = spec.get("architecture", "unibody")
    drive = spec.get("drivetrain", "FWD")

    clauses = [f"{arch.replace('_', ' ')} architecture"]
    if arch == "body_on_frame":
        clauses.append("cab isolated on elastomeric body mounts over ladder frame")
    if drive in c["drivetrain"]["driveshaft_required_for"]:
        clauses.append("driveshaft with U-joints/CV joints linking gearbox to differential")
    clauses.append(
        "ball-jointed control arms, coilover/strut assembly, flexible brake hoses across knuckle travel, exhaust on rubber hangers"
    )

    return {
        "positive": f"{base_prompt}, " + ", ".join(clauses),
        "negative": ", ".join(rules["negative_prompt_anchors"]),
    }
