import unittest

from pipeline.audits.vehicle_audit import AuditFinding, REQUIRED_GATE_IDS, evaluate_audit_report
from pipeline.prompts.vehicle_compiler import build_vehicle_prompt, load_anatomy_rules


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

    def test_audit_blocks_missing_gates_and_blockers(self) -> None:
        findings = [
            AuditFinding(gid, passed=True, severity="BLOCKER", reason="ok")
            for gid in REQUIRED_GATE_IDS
        ]
        findings[2] = AuditFinding("suspension_joints", False, "BLOCKER", "floating lower control arm")
        findings[6] = AuditFinding("interior_ergo", False, "WARN", "minor steering wheel softness")

        report = evaluate_audit_report({"view_type": "cutaway"}, findings)
        self.assertFalse(report["approved"])
        self.assertEqual(len(report["blockers"]), 1)
        self.assertEqual(len(report["warnings"]), 1)
