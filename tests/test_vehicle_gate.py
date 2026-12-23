"""Vehicle contract stage 5: a car is promoted only with a passing verification-gate run on exactly the GLB that is
checked in (scripts/vehicle_gate.py writes assets/plant/vehicle_gate_ledger.json)."""
import hashlib
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = ROOT / "assets/standards/vehicle_class_specs.json"
LEDGER = ROOT / "assets/plant/vehicle_gate_ledger.json"


# Text files are hashed with CRLF -> LF so a Windows checkout (core.autocrlf) hashes like the committed LF blob;
# binary files (.glb, .png, ...) are hashed as raw bytes.
TEXT_SUFFIXES = frozenset({".json", ".py", ".md", ".txt", ".yml", ".yaml", ".ts", ".tsx", ".csv"})


def sha(p):
    data = Path(p).read_bytes()
    if Path(p).suffix.lower() in TEXT_SUFFIXES:
        data = data.replace(b"\r\n", b"\n")
    return hashlib.sha256(data).hexdigest()[:16]


class VehicleGateTests(unittest.TestCase):
    def test_text_hash_ignores_line_endings_binary_does_not(self):
        """CRLF and LF copies of a text file hash the same (Windows checkout vs committed blob); .glb stays raw."""
        import tempfile
        lf = b'{\n  "a": 1,\n  "b": [2, 3]\n}\n'
        crlf = lf.replace(b"\n", b"\r\n")
        with tempfile.TemporaryDirectory(prefix="gate_sha_") as t:
            d = Path(t)
            for ext in (".json", ".py"):
                (d / f"lf{ext}").write_bytes(lf)
                (d / f"crlf{ext}").write_bytes(crlf)
                self.assertEqual(sha(d / f"lf{ext}"), sha(d / f"crlf{ext}"), ext)
                self.assertEqual(sha(d / f"lf{ext}"), hashlib.sha256(lf).hexdigest()[:16], "LF hash must equal the raw blob hash")
            (d / "lf.glb").write_bytes(lf)
            (d / "crlf.glb").write_bytes(crlf)
            self.assertNotEqual(sha(d / "lf.glb"), sha(d / "crlf.glb"), "binary files must be hashed as raw bytes")

    def test_gate_script_uses_the_same_hash(self):
        """scripts/vehicle_gate.py (writes the ledger) and this test (reads it) hash every file type identically."""
        import importlib.util
        import tempfile
        spec = importlib.util.spec_from_file_location("vehicle_gate_under_test", ROOT / "scripts/vehicle_gate.py")
        gate = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(gate)
        with tempfile.TemporaryDirectory(prefix="gate_sha_") as t:
            d = Path(t)
            for name, data in (("a.json", b"x\r\ny\r\n"), ("b.py", b"x\ny\n"), ("c.glb", b"glTF\r\n\x00")):
                (d / name).write_bytes(data)
                self.assertEqual(gate.sha(d / name), sha(d / name), name)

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

    def test_blueprint_anchor_schema(self):
        """Master template (every vehicle) + vehicles.<id>: pinned reference sheets (advisory overlay only) and bands."""
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        ids = {v for c in spec["classes"].values() for v in c["ids"]}
        g = spec["gate"]
        self.assertGreater(g["ortho_ppi"], 0)
        self.assertTrue({"lamp", "tire", "not_body"} <= set(g["ortho_groups"]))
        mt = g["master_template"]
        self.assertEqual(sorted(mt["ortho_views"]), ["front", "rear", "side", "top"], "inspect all four blueprint angles")
        self.assertIn(mt["overhang"]["mode"], ("warn", "enforce"))
        self.assertGreaterEqual(mt["overhang"]["lamp_outside_px_max"], 0)
        self.assertGreaterEqual(mt["overhang"]["tire_outside_px_max"], 0)
        for vid, v in spec.get("vehicles", {}).items():
            if vid.startswith("_"):
                continue
            with self.subTest(vid=vid):
                self.assertIn(vid, ids, f"{vid} anchors a vehicle that is in no class")
                self.assertTrue(v["references"], "at least one pinned reference sheet")
                for rf in v["references"]:
                    self.assertRegex(rf["sha256"], r"^[0-9a-f]{64}$")
                    self.assertTrue(rf["image"].startswith("reference/"), "reference sheets live in git-ignored reference/")
                    self.assertIn(rf["mask"], ("blue_fill", "line_art"))
                    self.assertIn(rf["side_faces"], ("left", "right"))
                    self.assertIn(rf["top_faces"], ("left", "right", "up", "down"))
                    for view, (x0, y0, x1, y1) in rf["views"].items():
                        self.assertIn(view, mt["ortho_views"])
                        self.assertTrue(all(isinstance(n, int) for n in (x0, y0, x1, y1)) and x0 < x1 and y0 < y1, view)
                self.assertIn(v["bands_mode"], ("warn", "enforce"))
                b = v["bands"]
                for key in ("roof_end_frac", "rear_glass_run_frac", "tire_inset_in"):
                    lo, hi = b[key]
                    self.assertLessEqual(lo, hi, key)
                self.assertTrue(0 < b["roof_end_frac"][0] and b["roof_end_frac"][1] < 1)
                self.assertGreaterEqual(b["lamp_proud_in_max"], 0)

    def test_reference_sheets_match_their_pins(self):
        """Every git-ignored reference sheet that is present is byte-identical to its pin."""
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        refs = [rf for k, v in spec.get("vehicles", {}).items() if not k.startswith("_")
                for rf in v["references"] + v.get("cabin_references", [])]
        present = [rf for rf in refs if (ROOT / rf["image"]).is_file()]
        if not present:
            self.skipTest("no reference sheet on disk (reference/ is git-ignored)")
        for rf in present:
            with self.subTest(image=rf["image"]):
                self.assertEqual(hashlib.sha256((ROOT / rf["image"]).read_bytes()).hexdigest(), rf["sha256"],
                                 f"{rf['image']} is not the pinned sheet")

    def test_warn_modes_are_recorded_in_the_ledger(self):
        """Overhang (every vehicle) and band misses (anchored vehicles) are recorded so they can be flipped to enforce;
        in enforce mode a passing ledger entry carries none."""
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        led = json.loads(LEDGER.read_text(encoding="utf-8"))
        gate = self._gate()
        for cls, c in spec["classes"].items():
            for vid in c["ids"]:
                oh_mode = gate.effective_mode(spec, vid, "overhang")
                with self.subTest(vid=vid, check="overhang"):
                    e = led[vid]
                    self.assertEqual(e.get("overhang_mode"), oh_mode, f"{vid}: ledger predates the overhang checks - re-gate")
                    self.assertIsInstance(e.get("overhang_warnings"), list)
                    if oh_mode == "enforce":
                        self.assertEqual(e["overhang_warnings"], [])
        for vid, v in spec.get("vehicles", {}).items():
            if vid.startswith("_") or vid not in led:
                continue
            with self.subTest(vid=vid, check="bands"):
                e = led[vid]
                self.assertEqual(e.get("bands_mode"), v["bands_mode"], f"{vid}: ledger predates the band checks - re-gate")
                self.assertIsInstance(e.get("band_warnings"), list)
                if v["bands_mode"] == "enforce":
                    self.assertEqual(e["band_warnings"], [], f"{vid}: enforce mode but band warnings recorded")

    def _gate(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location("vehicle_gate_under_test", ROOT / "scripts/vehicle_gate.py")
        gate = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(gate)
        return gate

    def test_overhang_tolerance_matches_the_lens_rule(self):
        """8 px/in masks; a lamp pixel counts only beyond 0.12 in of the body (centre-to-edge: 0.12*8 + 0.5 = 1.46 px),
        so 1 px and diagonal neighbours of the body are tolerated and 2 px out is counted."""
        import numpy as np
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        g = spec["gate"]
        self.assertEqual(g["ortho_ppi"], 8)
        self.assertEqual(g["master_template"]["overhang"]["tolerance_in"], 0.12)
        self.assertEqual(g["master_template"]["overhang"]["mode"], "enforce")
        tol_px = g["master_template"]["overhang"]["tolerance_in"] * g["ortho_ppi"] + 0.5
        body = np.zeros((9, 9), bool)
        body[4, 4] = True
        near = self._gate()._shift_or(body, tol_px)       # same disc dilation as the Blender gate's dilate()
        self.assertTrue(near[4, 5] and near[5, 5], "1 px and diagonal neighbours are within 0.12 in")
        self.assertFalse(near[4, 6], "2 px (0.25 in) out is beyond the tolerance")
        self.assertFalse(self._gate()._shift_or(body, 0.5)[4, 5], "0-tolerance (raw) count keeps every neighbour")

    def test_reference_interior_edges_skip_the_outline(self):
        """Multi-scale interior edges find an inner line and drop the outer contour band."""
        import numpy as np
        from PIL import Image
        a = np.full((60, 100), 255, np.uint8)
        a[10, 10:90] = a[50, 10:90] = 0
        a[10:51, 10] = a[10:51, 89] = 0                  # outline
        a[10:51, 50] = 0                                 # interior line (a door seam)
        sil = np.zeros_like(a, bool)
        sil[10:51, 10:90] = True
        e = self._gate().interior_edges(Image.fromarray(a), sil, (0, 1, 2), 48, 2)
        self.assertTrue(e[20:40, 48:53].any(), "interior line found")
        self.assertFalse(e[20:40, 10:12].any() or e[20:40, 88:90].any(), "outline band excluded")

    def test_line_audit_is_advisory_and_finds_missing_groups(self):
        import numpy as np
        gate = self._gate()
        ref = np.zeros((30, 40), bool)
        ref[5:25, 8] = ref[5:25, 32] = True
        same = gate.line_audit(ref.copy(), ref, 2.0, (4, 3), 0.04, 0.35)
        self.assertEqual((same["coverage"], same["precision"], same["missing"], same["graded"]), (1.0, 1.0, [], False))
        half = ref.copy()
        half[:, 20:] = False                             # the right-hand line group is missing in ours
        h = gate.line_audit(half, ref, 2.0, (4, 3), 0.04, 0.35, {"cols": ["a", "b", "c", "d"], "rows": ["u", "m", "l"]})
        self.assertAlmostEqual(h["coverage"], 0.5, places=2)
        self.assertTrue(h["missing"] and all(m["cell"].endswith("-d") for m in h["missing"]))
        empty = gate.line_audit(np.zeros_like(ref), ref, 2.0)
        self.assertEqual(empty["coverage"], 0.0)
        self.assertIsNone(empty["precision"])
        audit = {"r1": {"side": {"missing": [dict(cell="u-a", ref_px=5)]}}, "r2": {"side": {"missing": []}},
                 "r3": {"side": {"missing": [dict(cell="u-a", ref_px=7), dict(cell="m-b", ref_px=9)]}}}
        self.assertEqual(gate.consensus_missing(audit), ["side:u-a"], "listed only when >= half the sheets agree")

    def test_pass_fail_never_reads_reference_similarity(self):
        """A2/L2: pass/fail is the Blender checks' fails list only; IoU, line_audit and vision are advisory."""
        import inspect
        src = inspect.getsource(self._gate().run)
        self.assertIn('passed=not checks["fails"]', src)
        for adv in ("iou", "line_audit", "coverage", "vision"):
            self.assertNotIn(f'fails.append', src.split(adv)[0][-200:] if adv in src else "")

    def test_cabin_checklist_schema(self):
        """Class cabin checklists: anchors, warn/enforce mode, and per item prefixes, a minimum count and a zone in the
        cabin frame (t fore-aft dash->driver seat, w or w_abs lateral, dz inches about the dash)."""
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        self.assertIn("driver", spec["gate"]["views"])
        lists = {c: v["cabin_checklist"] for c, v in spec["classes"].items() if "cabin_checklist" in v}
        self.assertIn("sedan", lists)
        for cls, cl in lists.items():
            with self.subTest(cls=cls):
                self.assertIn(cl["mode"], ("warn", "enforce"))
                self.assertEqual(set(cl["anchors"]), {"dash", "driver_seat"})
                for key, it in cl["items"].items():
                    self.assertTrue(it["prefixes"] and all(isinstance(p, str) and p for p in it["prefixes"]), key)
                    self.assertGreaterEqual(it["min"], 1, key)
                    self.assertTrue(("w" in it) != ("w_abs" in it), f"{key}: exactly one of w / w_abs")
                    for axis in ("t", "dz", "w" if "w" in it else "w_abs"):
                        lo, hi = it[axis]
                        self.assertLess(lo, hi, f"{key}.{axis}")
        for vid, v in spec.get("vehicles", {}).items():
            for rf in ([] if vid.startswith("_") else v.get("cabin_references", [])):
                self.assertRegex(rf["sha256"], r"^[0-9a-f]{64}$")
                self.assertTrue(rf["image"].startswith("reference/"))
                self.assertEqual(rf["kind"], "perspective", "cabin sheets are advisory eye references, never overlaid")

    def test_cabin_checklist_mode_is_recorded_in_the_ledger(self):
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        led = json.loads(LEDGER.read_text(encoding="utf-8"))
        gate = self._gate()
        for cls, c in spec["classes"].items():
            cl = c.get("cabin_checklist")
            for vid in (c["ids"] if cl else []):
                mode = gate.effective_mode(spec, vid, "cabin_checklist")
                with self.subTest(vid=vid):
                    self.assertEqual(led[vid].get("cabin_checklist_mode"), mode, f"{vid}: re-gate (checklist missing)")
                    self.assertIsInstance(led[vid].get("cabin_warnings"), list)
                    if mode == "enforce":
                        self.assertEqual(led[vid]["cabin_warnings"], [])

    def test_mode_waivers_never_cover_a_tier1_master(self):
        """gate.mode_waivers keep a vehicle's old warn mode after a flip to enforce; a locked Tier-1 class master
        always runs the spec's mode, and effective_mode refuses a waiver that names one."""
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        gate = self._gate()
        masters = {c["tier1"] for c in spec["classes"].values() if c.get("tier1")}
        for check, w in spec["gate"].get("mode_waivers", {}).items():
            if check.startswith("_"):
                continue
            self.assertIn(check, ("overhang", "cabin_checklist"))
            for vid, why in w.items():
                with self.subTest(check=check, vid=vid):
                    self.assertNotIn(vid, masters)
                    self.assertTrue(why.strip(), "a waiver needs its reason")
                    self.assertEqual(gate.effective_mode(spec, vid, check), "warn")
        for vid in masters:
            self.assertEqual(gate.effective_mode(spec, vid, "overhang"), spec["gate"]["master_template"]["overhang"]["mode"])
        bad = json.loads(json.dumps(spec))
        m = sorted(masters)[0]
        bad["gate"].setdefault("mode_waivers", {}).setdefault("overhang", {})[m] = "attempt"
        with self.assertRaises(SystemExit):
            gate.effective_mode(bad, m, "overhang")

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
