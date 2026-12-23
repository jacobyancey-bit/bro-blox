"""Blueprint Image Approval Gate (docs/AGENT_DIRECTIVES.md section 6, scripts/blueprint_gate.py).

The repo check (ledger, locked slot, final-spec references) plus a sandboxed run of the approval flow: wrong
acknowledgement, first approval, replacement approval, tamper / stray / unapproved-reference detection, and the
refusal when no terminal is attached (agents can never approve).
"""
import json
import os
import stat
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import blueprint_gate as bg  # noqa: E402

PNG_A = b"\x89PNG\r\n\x1a\n" + b"candidate-A" * 50
PNG_B = b"\x89PNG\r\n\x1a\n" + b"candidate-B" * 50


class RepoState(unittest.TestCase):
    def test_repo_blueprint_gate_is_clean(self):
        errs = bg.audit()
        self.assertEqual(errs, [], "\n".join(errs))

    def test_ledger_file_exists_with_schema(self):
        led = json.loads(bg.LEDGER.read_text(encoding="utf-8"))
        self.assertEqual(led["schema_version"], bg.SCHEMA_VERSION)
        self.assertIsInstance(led["slots"], dict)

    def test_approve_refuses_without_a_terminal(self):
        """Agents run with no stdin: approval must refuse before touching anything."""
        before = bg.LEDGER.read_bytes()
        r = subprocess.run([sys.executable, str(ROOT / "scripts/blueprint_gate.py"), "approve", "vehicle.car_wagon.look",
                            "--note", "agent attempt"], cwd=ROOT, stdin=subprocess.DEVNULL, capture_output=True, text=True)
        self.assertEqual(r.returncode, 3, r.stdout + r.stderr)
        self.assertIn("REFUSED", r.stderr)
        self.assertEqual(bg.LEDGER.read_bytes(), before, "ledger changed on a refused approval")

    def test_tier2_variants_need_a_locked_tier1_parent(self):
        """AGENT_DIRECTIVES s7: a variant names its Tier-1 parent and waits while the parent has no locked slot."""
        spec = {"classes": {"sedan": {"ids": ["car_a", "car_b"], "tier1": "car_a"}, "solo": {"ids": ["car_c"]}}}
        self.assertEqual(bg.variant_parent_errors({"vehicle.car_a.look": {}}, spec), [])
        errs = bg.variant_parent_errors({}, spec)
        self.assertEqual(len(errs), 1)
        self.assertIn("vehicle.car_a.look has no owner-locked slot", errs[0])
        self.assertIn("no classes.sedan.tier1", bg.variant_parent_errors({}, {"classes": {"sedan": {"ids": ["a", "b"]}}})[0])
        self.assertIn("is not one of its ids",
                      bg.variant_parent_errors({}, {"classes": {"s": {"ids": ["a", "b"], "tier1": "z"}}})[0])
        self.assertEqual(bg.variant_parent_errors(bg.load_ledger()["slots"]), [], "repo: a variant's parent is not locked")

    def test_vehicle_golden_approval_requires_locked_look_sheet(self):
        src = (ROOT / "scripts/vehicle_gate.py").read_text(encoding="utf-8")
        self.assertIn('bp.get(f"vehicle.{vid}.look")', src)
        self.assertIn('sheet=slot["image"]', src)
        self.assertNotIn('sheet=f".work/', src, "golden vehicles must reference the locked sheet, never a .work/ temp file")


class ApprovalFlowSandbox(unittest.TestCase):
    """Runs the real approve()/audit() against a temp ROOT so the repo is never touched."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory(prefix="bp_gate_", ignore_cleanup_errors=True)
        self.root = Path(self._tmp.name)
        self._saved = {k: getattr(bg, k) for k in ("ROOT", "LEDGER", "LOCKED", "WORK", "CLASS_SPEC")}
        bg.ROOT = self.root
        bg.LEDGER = self.root / "assets/plant/blueprint_lock.json"
        bg.LOCKED = self.root / "assets/blueprints/locked"
        bg.WORK = self.root / ".work/blueprints"
        bg.CLASS_SPEC = self.root / "assets/standards/vehicle_class_specs.json"   # absent: no classes in the sandbox
        bg.LEDGER.parent.mkdir(parents=True)
        bg.save_ledger({"_about": bg.LEDGER_ABOUT, "schema_version": bg.SCHEMA_VERSION, "slots": {}})

    def tearDown(self):
        for k, v in self._saved.items():
            setattr(bg, k, v)
        for f in self.root.rglob("*"):
            if f.is_file():
                os.chmod(f, stat.S_IWRITE | stat.S_IREAD)
        self._tmp.cleanup()

    def _cand(self, slot, n, data):
        d = bg.WORK / slot
        d.mkdir(parents=True, exist_ok=True)
        p = d / f"cand_{n}.png"
        p.write_bytes(data)
        (d / f"cand_{n}.json").write_text(json.dumps({"generator": "test", "inputs": {"glb": "x"}}), encoding="utf-8")
        return p

    def test_full_flow(self):
        slot = "vehicle.car_wagon.look"
        c1 = self._cand(slot, 1, PNG_A)
        self._cand(slot, 2, PNG_B)  # superseded rework that must be cleaned up after approval
        h1 = bg.sha256(c1)

        # wrong acknowledgement: nothing locked, ledger untouched, candidates kept
        with self.assertRaises(SystemExit):
            bg.approve(slot, c1, "look ok", "00000000")
        self.assertFalse(bg.locked_path(slot).exists())
        self.assertEqual(bg.load_ledger()["slots"], {})
        self.assertTrue(c1.exists())

        # first approval
        e1 = bg.approve(slot, c1, "look ok", h1[:8])
        locked = bg.locked_path(slot)
        self.assertEqual(bg.sha256(locked), h1)
        self.assertEqual((e1["version"], e1["approved_by"], e1["approval_ack"], e1["history"]), (1, "owner", h1[:8], []))
        self.assertFalse(os.access(locked, os.W_OK), "locked image must be read-only")
        self.assertFalse((bg.WORK / slot).exists(), "superseded candidates must be deleted after approval")
        self.assertEqual(bg.audit(), [])

        # replacement needs a new explicit approval: v2, old hash kept in history
        c3 = self._cand(slot, 3, PNG_B)
        h3 = bg.sha256(c3)
        e2 = bg.approve(slot, c3, "rework approved", h3[:8])
        self.assertEqual((e2["version"], e2["history"][0]["sha256"]), (2, h1))
        self.assertEqual(bg.sha256(locked), h3)
        self.assertEqual(bg.audit(), [])

        # silent mutation of the locked image is caught
        os.chmod(locked, stat.S_IWRITE | stat.S_IREAD)
        locked.write_bytes(PNG_A)
        self.assertTrue(any("changed since approval" in e for e in bg.audit()))

    def test_candidate_must_come_from_its_slot_work_dir(self):
        stray = self.root / "hub_full.png"
        stray.write_bytes(PNG_A)
        with self.assertRaises(SystemExit):
            bg.approve("demo.hub.blueprint", stray, "x", bg.sha256(stray)[:8])
        self.assertFalse(bg.locked_path("demo.hub.blueprint").exists())

    def test_stray_locked_file_and_unapproved_spec_refs_fail(self):
        bg.LOCKED.mkdir(parents=True)
        (bg.LOCKED / "house.starter_home.sheets.png").write_bytes(PNG_A)
        spec = self.root / "assets/vehicles/sedan.json"
        spec.parent.mkdir(parents=True)
        spec.write_text(json.dumps({"sheet": ".work/vehicle_gate/car_sedan_4door/sheet_look.png"}), encoding="utf-8")
        gold = self.root / "assets/plant/vehicle_golden.json"
        gold.write_text(json.dumps({"vehicles": {"car_sedan_4door": {"status": "golden"}}}), encoding="utf-8")
        errs = bg.audit()
        self.assertTrue(any("without an owner approval" in e for e in errs), errs)
        self.assertTrue(any("unapproved blueprint image" in e for e in errs), errs)
        self.assertTrue(any("is golden but" in e for e in errs), errs)

    def test_bad_slot_ids_rejected(self):
        for bad in ("vehicle.car_wagon.sheets", "house..sheets", "misc.x.look", "vehicle.Car.look"):
            with self.assertRaises(SystemExit, msg=bad):
                bg.parse_slot(bad)


if __name__ == "__main__":
    unittest.main()
