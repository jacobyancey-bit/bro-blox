from __future__ import annotations

from dataclasses import dataclass, field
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

VALID_SEVERITIES = ("BLOCKER", "WARN")
BBOX_GATES = {"suspension_joints", "brake_routing", "multiview_lock", "closures_trim", "exhaust_thermal"}


@dataclass(frozen=True)
class AuditFinding:
    gate_id: str
    passed: bool
    severity: str  # "BLOCKER" | "WARN"
    reason: str
    confidence: float = 1.0
    bbox: tuple[float, float, float, float] | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


def _normalize_bbox(raw_bbox: Any) -> tuple[float, float, float, float] | None:
    if raw_bbox is None:
        return None
    if not isinstance(raw_bbox, (list, tuple)) or len(raw_bbox) != 4:
        raise ValueError(f"bbox must be a 4-element sequence, got {raw_bbox!r}")
    x1, y1, x2, y2 = (float(v) for v in raw_bbox)
    for coord in (x1, y1, x2, y2):
        if not (0.0 <= coord <= 1.0):
            raise ValueError(f"bbox coordinates must be normalized in [0.0, 1.0], got {raw_bbox!r}")
    if x2 < x1 or y2 < y1:
        raise ValueError(f"bbox must satisfy x1<=x2 and y1<=y2, got {raw_bbox!r}")
    return (x1, y1, x2, y2)


def parse_critic_payload(payload: dict[str, Any]) -> list[AuditFinding]:
    raw_findings = payload.get("findings")
    if not isinstance(raw_findings, list):
        raise ValueError("critic payload must contain a 'findings' list")

    findings: list[AuditFinding] = []
    for item in raw_findings:
        gate_id = str(item["gate_id"])
        if gate_id not in REQUIRED_GATE_IDS:
            raise ValueError(f"unknown gate_id: {gate_id}")

        severity = str(item.get("severity", "BLOCKER")).upper()
        if severity not in VALID_SEVERITIES:
            raise ValueError(f"invalid severity: {severity}")

        confidence = float(item.get("confidence", 1.0))
        if not (0.0 <= confidence <= 1.0):
            raise ValueError(f"confidence must be in [0.0, 1.0], got {confidence}")

        bbox = _normalize_bbox(item.get("bbox"))
        meta = {k: v for k, v in item.items() if k not in {"gate_id", "passed", "severity", "reason", "confidence", "bbox"}}
        findings.append(
            AuditFinding(
                gate_id=gate_id,
                passed=bool(item["passed"]),
                severity=severity,
                reason=str(item.get("reason", "")),
                confidence=confidence,
                bbox=bbox,
                metadata=meta,
            )
        )
    return findings


def evaluate_audit_report(
    spec: dict[str, Any],
    findings: list[AuditFinding],
    *,
    min_confidence: float = 0.6,
    exempt_gates: set[str] | None = None,
) -> dict[str, Any]:
    exempt = set(exempt_gates or ())
    if spec.get("view_type") == "hero_exterior":
        exempt.update({"interior_ergo"})

    by_gate = {f.gate_id: f for f in findings}
    missing = [gid for gid in REQUIRED_GATE_IDS if gid not in by_gate and gid not in exempt]

    blockers: list[AuditFinding] = []
    warnings: list[AuditFinding] = []
    low_confidence: list[AuditFinding] = []

    for f in findings:
        if f.confidence < min_confidence:
            low_confidence.append(f)
        if not f.passed:
            if f.severity == "BLOCKER":
                blockers.append(f)
            else:
                warnings.append(f)

    approved = (len(missing) == 0) and (len(blockers) == 0) and (len(low_confidence) == 0)
    return {
        "approved": approved,
        "missing_gates": missing,
        "blockers": [f.__dict__ for f in blockers],
        "warnings": [f.__dict__ for f in warnings],
        "low_confidence": [f.__dict__ for f in low_confidence],
    }


def build_retry_plan(report: dict[str, Any]) -> dict[str, Any]:
    targets = []
    for blocker in report.get("blockers", []):
        gate_id = blocker["gate_id"]
        targets.append(
            {
                "gate_id": gate_id,
                "mode": "inpaint_region" if blocker.get("bbox") and gate_id in BBOX_GATES else "full_regenerate",
                "bbox": blocker.get("bbox"),
                "reason": blocker.get("reason", ""),
            }
        )
    return {
        "should_retry": not report.get("approved", False),
        "targets": targets,
        "missing_gates": report.get("missing_gates", []),
    }
