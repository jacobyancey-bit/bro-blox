import unittest

from pipeline.audits.vehicle_audit import (
    AuditFinding,
    REQUIRED_GATE_IDS,
    build_retry_plan,
    evaluate_audit_report,
    parse_critic_payload,
)
from pipeline.prompts.vehicle_compiler import build_vehicle_prompt, load_anatomy_rules


def _all_passing_findings() -> list[AuditFinding]:
    return [
        AuditFinding(gid, passed=True, severity="BLOCKER", reason="ok", confidence=0.98)
        for gid in REQUIRED_GATE_IDS
    ]


class VehicleAuditTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.rules = load_anatomy_rules("config/vehicles/anatomy_constraints.json")

    def test_fwd_omits_driveshaft_clause(self) -> None:
        out = build_vehicle_prompt("sedan cutaway", {"architecture": "unibody", "drivetrain": "FWD"}, self.rules)
        self.assertNotIn("driveshaft with U-joints", out["positive"])
        self.assertIn("disconnected driveshaft", out["negative"])

    def test_rwd_includes_driveshaft_clause(self) -> None:
        out = build_vehicle_prompt("coupe cutaway", {"architecture": "unibody", "drivetrain": "RWD"}, self.rules)
        self.assertIn("driveshaft with U-joints", out["positive"])

    def test_body_on_frame_includes_mount_clause(self) -> None:
        out = build_vehicle_prompt(
            "pickup cutaway",
            {"architecture": "body_on_frame", "drivetrain": "4WD"},
            self.rules,
        )
        self.assertIn("body on frame architecture", out["positive"])
        self.assertIn("elastomeric body mounts over ladder frame", out["positive"])
        self.assertIn("driveshaft with U-joints", out["positive"])

    def test_ev_spec_compiles_without_crashing(self) -> None:
        out = build_vehicle_prompt("ev crossover", {"architecture": "unibody", "drivetrain": "EV"}, self.rules)
        self.assertNotIn("driveshaft with U-joints", out["positive"])

    def test_all_nine_gates_approved(self) -> None:
        findings = _all_passing_findings()
        self.assertEqual(len(findings), 9)
        report = evaluate_audit_report({"view_type": "cutaway"}, findings)
        self.assertTrue(report["approved"])
        self.assertEqual(report["missing_gates"], [])
        self.assertEqual(report["blockers"], [])

    def test_audit_blocks_missing_gates_and_blockers(self) -> None:
        findings = _all_passing_findings()
        findings[2] = AuditFinding("suspension_joints", False, "BLOCKER", "floating lower control arm")
        findings[6] = AuditFinding("interior_ergo", False, "WARN", "minor steering wheel softness")

        report = evaluate_audit_report({"view_type": "cutaway"}, findings)
        self.assertFalse(report["approved"])
        self.assertEqual(len(report["blockers"]), 1)
        self.assertEqual(len(report["warnings"]), 1)

    def test_hero_exterior_exempts_interior_ergo_if_omitted(self) -> None:
        findings = [f for f in _all_passing_findings() if f.gate_id != "interior_ergo"]
        report = evaluate_audit_report({"view_type": "hero_exterior"}, findings)
        self.assertTrue(report["approved"])
        self.assertEqual(report["missing_gates"], [])

    def test_low_confidence_blocks_approval(self) -> None:
        findings = _all_passing_findings()
        findings[3] = AuditFinding("brake_routing", True, "BLOCKER", "occluded rotor", confidence=0.35)
        report = evaluate_audit_report({"view_type": "cutaway"}, findings, min_confidence=0.6)
        self.assertFalse(report["approved"])
        self.assertEqual(len(report["low_confidence"]), 1)

    def test_critic_payload_parsing_and_targeted_retry_plan(self) -> None:
        payload = {
            "findings": [
                *(
                    {"gate_id": gid, "passed": True, "severity": "BLOCKER", "reason": "ok", "confidence": 0.95}
                    for gid in REQUIRED_GATE_IDS
                    if gid != "suspension_joints"
                ),
                {
                    "gate_id": "suspension_joints",
                    "passed": False,
                    "severity": "BLOCKER",
                    "reason": "detached ball joint",
                    "confidence": 0.92,
                    "bbox": [0.1, 0.5, 0.4, 0.9],
                },
            ]
        }
        findings = parse_critic_payload(payload)
        report = evaluate_audit_report({"view_type": "cutaway"}, findings)
        plan = build_retry_plan(report)

        self.assertFalse(report["approved"])
        self.assertTrue(plan["should_retry"])
        self.assertEqual(plan["targets"][0]["mode"], "inpaint_region")
        self.assertEqual(plan["targets"][0]["bbox"], (0.1, 0.5, 0.4, 0.9))

    def test_invalid_bbox_raises(self) -> None:
        with self.assertRaises(ValueError):
            parse_critic_payload(
                {
                    "findings": [
                        {
                            "gate_id": "brake_routing",
                            "passed": False,
                            "severity": "BLOCKER",
                            "reason": "bad box",
                            "bbox": [0.8, 0.2, 0.3, 0.9],
                        }
                    ]
                }
            )
