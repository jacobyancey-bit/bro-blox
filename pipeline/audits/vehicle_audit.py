from __future__ import annotations

from dataclasses import dataclass
from typing import Any


REQUIRED_GATE_IDS = (
    "arch_framing",
    "drivetrain_match",
    "suspension_joints",
    "brake_routing",
    "exhaust_thermal",
    "closures_trim",
    "interior_ergo",
    "multiview_lock",
    "artifact_negative_gate",
)


@dataclass(frozen=True)
class AuditFinding:
    gate_id: str
    passed: bool
    severity: str  # "BLOCKER" | "WARN"
    reason: str


def evaluate_audit_report(spec: dict[str, Any], findings: list[AuditFinding]) -> dict[str, Any]:
    by_gate = {f.gate_id: f for f in findings}
    missing = [gid for gid in REQUIRED_GATE_IDS if gid not in by_gate]

    blockers = [f for f in findings if not f.passed and f.severity == "BLOCKER"]
    warnings = [f for f in findings if not f.passed and f.severity == "WARN"]

    if spec.get("view_type") == "hero_exterior":
        # Allow deferred interior/suspension checks only if explicitly marked N/A in findings
        pass

    approved = (len(missing) == 0) and (len(blockers) == 0)
    return {
        "approved": approved,
        "missing_gates": missing,
        "blockers": [f.__dict__ for f in blockers],
        "warnings": [f.__dict__ for f in warnings],
    }
