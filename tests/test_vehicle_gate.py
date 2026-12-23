"""Vehicle contract stage 5: a car is promoted only with a passing verification-gate run on exactly the GLB that is
checked in (scripts/vehicle_gate.py writes assets/plant/vehicle_gate_ledger.json)."""
import hashlib
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = ROOT / "assets/standards/vehicle_class_specs.json"
LEDGER = ROOT / "assets/plant/vehicle_gate_ledger.json"


def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()[:16]


class VehicleGateTests(unittest.TestCase):
    def test_every_class_vehicle_passed_the_gate_on_its_current_glb(self):
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        led = json.loads(LEDGER.read_text(encoding="utf-8"))
        for cls, c in spec["classes"].items():
            for vid in c["ids"]:
                with self.subTest(vid=vid):
                    self.assertIn(vid, led, f"{vid} ({cls}) never ran the vehicle gate")
                    e = led[vid]
                    self.assertTrue(e["passed"], f"{vid} failed the gate ({e['fails']} fails)")
                    glb = ROOT / f"public/models/phase12_vehicles/{vid}.glb"
                    self.assertEqual(e["glb"], sha(glb), f"{vid}: GLB changed since its gate run - rerun scripts/vehicle_gate.py")
                    self.assertEqual(e["spec"], sha(SPEC), f"{vid}: class spec changed since its gate run")
                    self.assertEqual(e["gate"], sha(ROOT / "blender/scripts/qa/vehicle_gate_bl.py"), f"{vid}: gate changed since its run")

    def test_golden_vehicles_are_locked_to_their_approved_glb(self):
        gold = json.loads((ROOT / "assets/plant/vehicle_golden.json").read_text(encoding="utf-8"))
        for vid, e in gold["vehicles"].items():
            if e["status"] != "golden":
                continue
            with self.subTest(vid=vid):
                glb = ROOT / f"public/models/phase12_vehicles/{vid}.glb"
                self.assertEqual(e["glb"], sha(glb), f"{vid} is GOLDEN (owner-approved) but its GLB changed - get a new approval "
                                                     "(scripts/vehicle_gate.py {vid} --approve) or revert the change")


if __name__ == "__main__":
    unittest.main()
