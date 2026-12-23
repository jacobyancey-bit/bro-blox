"""
Phase 12 pipeline guard rails.

    python -m unittest tests.test_phase12_pipeline -v
    $env:P12_SKIP_BLENDER=1; python -m unittest tests.test_phase12_pipeline   # static checks only
"""
from __future__ import annotations

import compileall
import json
import math
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import auto_build_loop as loop  # noqa: E402
import run_catalog_batch as batch  # noqa: E402

BUILDER_DIR = ROOT / "blender/scripts/phase12_vehicles"
CONTRACT = ROOT / "blender/scripts/_shared/phase12_contract.py"
MANIFEST = ROOT / "assets/catalog_manifest_phase12.json"
BLENDER = os.environ.get("BLENDER_BIN", r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")
BUILDERS = sorted(BUILDER_DIR.glob("build_*.py"))
QA_KEYS = {"schema_version", "asset_id", "approved", "qa_reason", "attempt", "build", "glb",
           "thresholds", "framing", "geometry", "renders", "orbit", "vision", "failures", "warnings"}


class StaticChecks(unittest.TestCase):
    def test_builders_present(self):
        # 9 batch builders + any factories scaffolded by `p12 factory new` (build_factory_*.py)
        batch = [b for b in BUILDERS if not b.name.startswith("build_factory_")]
        self.assertEqual(len(batch), 9, [b.name for b in batch])

    def test_compileall(self):
        for d in ("scripts", "blender/scripts/_shared", "blender/scripts/phase12_vehicles"):
            self.assertTrue(compileall.compile_dir(str(ROOT / d), quiet=1, maxlevels=0), d)

    def test_no_banned_blender_apis(self):
        for path in [*BUILDERS, CONTRACT]:
            src = path.read_text(encoding="utf-8")
            self.assertEqual(loop.banned_usages(src), [], path.name)
            if path != CONTRACT:
                self.assertNotRegex(src, r"nodes\[\s*['\"](Principled BSDF|Material Output)['\"]\s*\]", path.name)
                self.assertNotIn("AUTO-MANAGED PHASE 12 CONTRACT SHIM", src, path.name)

    def test_builders_wired_to_contract(self):
        proc = subprocess.run([sys.executable, "scripts/wire_phase12_contracts.py", "--check"],
                              cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        for b in BUILDERS:
            src = b.read_text(encoding="utf-8")
            if re.search(r"^from phase12_contract import .*\bfinish\b", src, re.M):
                self.assertNotRegex(src, r"(?m)^def finish\(", f"local finish() shadows contract finish in {b.name}")
            self.assertEqual(len(re.findall(r"^def reset_scene\(", src, re.M)), 0, f"duplicate reset_scene() in {b.name}")
            self.assertRegex(src, r'if __name__ == "__main__":\n    main\(\)', b.name)

    def test_manifest_ids_declared_by_their_builder(self):
        manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
        ids = [a["asset_id"] for a in manifest["assets"]]
        self.assertEqual(len(ids), len(set(ids)), "duplicate asset_id")
        for a in manifest["assets"]:
            src = (ROOT / a["script"]).read_text(encoding="utf-8")
            self.assertTrue(batch.script_declares_asset(src, a["asset_id"]), f"{a['asset_id']} not in {a['script']}")


class PureLogic(unittest.TestCase):
    ORIGINAL = 'def build():\n    aid = "base_chassis_car_sedan"\n' + "    x = 1\n" * 40

    def test_llm_patch_validation(self):
        self.assertIsNone(loop.validate_llm_patch(self.ORIGINAL, self.ORIGINAL, "base_chassis_car_sedan"))
        renamed = self.ORIGINAL.replace("base_chassis", "mod_chassis")
        self.assertIn("asset id", loop.validate_llm_patch(renamed, self.ORIGINAL, "base_chassis_car_sedan"))
        self.assertIn("shrank", loop.validate_llm_patch('aid = "base_chassis_car_sedan"', self.ORIGINAL, "base_chassis_car_sedan"))
        banned = self.ORIGINAL + "bpy.ops.export_scene.gltf(filepath='x', export_selected=True)\n"
        self.assertIn("banned", loop.validate_llm_patch(banned, self.ORIGINAL, "base_chassis_car_sedan"))
        self.assertIn("syntax", loop.validate_llm_patch(self.ORIGINAL + "def (:\n", self.ORIGINAL, "base_chassis_car_sedan"))

    def test_classify(self):
        self.assertEqual(loop.classify_failures([]), "approved")
        self.assertEqual(loop.classify_failures(["Bad framing: object spans at most 40% of the frame"]), "render")
        self.assertEqual(loop.classify_failures(["geometry: no materials"]), "geometry")
        self.assertEqual(loop.classify_failures(["vision: Parts detached [corroborated]"]), "vision")

    GEO_OK = {"exists": True, "tris": 1000, "nan_verts": 0, "zero_area_faces": 0, "smooth_ratio": 1.0,
              "coarse_smooth_edge_ratio": 0.0, "materials": ["Steel"], "detached_unpaired": []}

    def test_geometry_gate(self):
        self.assertEqual(loop.geometry_checks(self.GEO_OK), ([], []))
        self.assertTrue(loop.geometry_checks(dict(self.GEO_OK, smooth_ratio=0.5))[0])
        self.assertTrue(loop.geometry_checks(dict(self.GEO_OK, coarse_smooth_edge_ratio=0.5))[0])
        self.assertTrue(loop.geometry_checks(dict(self.GEO_OK, materials=[]))[0])
        self.assertTrue(loop.geometry_checks(dict(self.GEO_OK, tris=0))[0])
        det = dict(self.GEO_OK, detached_unpaired=[{"center": [0, 0, 0], "size": [1, 1, 1], "gap": 0.2}])
        fails, warns = loop.geometry_checks(det)
        self.assertEqual(fails, [])
        self.assertEqual(len(warns), 1)

    def test_vision_is_advisory_unless_corroborated(self):
        vis = {"pass": False, "issues": ["Visible low-poly faceting on curved surfaces", "Parts appear detached"], "error": None}
        fails, warns = loop.vision_checks(vis, self.GEO_OK)
        self.assertEqual(fails, [])
        self.assertEqual(len(warns), 2)
        det = dict(self.GEO_OK, detached_unpaired=[{"center": [0, 0, 0], "size": [1, 1, 1], "gap": 0.2}])
        fails, _ = loop.vision_checks(vis, det)
        self.assertEqual(len(fails), 1)
        self.assertIn("detached", fails[0])
        fails, _ = loop.vision_checks(vis, dict(self.GEO_OK, smooth_ratio=0.6))
        self.assertTrue(any("faceting" in f for f in fails))
        self.assertEqual(loop.vision_checks({"error": "down"}, self.GEO_OK)[0], [])

    def test_materials_gate(self):
        self.assertTrue(batch.materials_ok(["Body_Frame_Steel"]))
        self.assertFalse(batch.materials_ok([]))
        self.assertFalse(batch.materials_ok(["Material"]))


# Assets fixed by hand once; they must never regress (detached parts, gaps, stale reports).
REGRESSION_ASSETS = {
    "mod_interior_classic_bench": "build_vehicle_interiors.py",
    "mod_interior_sport_bucket": "build_vehicle_interiors.py",
    "mod_interior_luxury_lounge": "build_vehicle_interiors.py",
    "mod_interior_work_utility": "build_vehicle_interiors.py",
    "mod_pedals_rubber": "build_interior_batch_b.py",
    "mod_acc_mirror_fuzzy_dice": "build_exterior_lights_batch_de.py",
    "mod_truck_cab_regular": "build_vehicles_batch2.py",
    "mod_truck_cab_extended": "build_vehicles_batch2.py",
    "base_chassis_car_sedan": "build_vehicles_batch1.py",
    "base_chassis_van": "build_vehicles_batch1.py",
}
ASSEMBLIES = sorted((ROOT / "assets/assembly").glob("*.json"))
SPECS = ROOT / "assets/test_line/part_specs.json"


class Regressions(unittest.TestCase):
    """Fast: reads the promoted QA reports, no Blender."""

    def test_audit_imports_add_no_bone_shapes(self):
        """Skinned GLBs (avatar parts): Blender's glTF importer invents a bone-shape 'Icosphere' mesh unless
        disable_bone_shape=True, and audits/renders then measured it as product geometry (2026-12-22: all 98
        avatar parts failed framing + smooth). Every audit/render import must disable it."""
        for path in list((ROOT / "scripts").glob("*.py")) + list((ROOT / "blender/scripts").rglob("*.py")):
            for i, line in enumerate(path.read_text(encoding="utf-8", errors="ignore").splitlines(), 1):
                if "import_scene.gltf(" in line and not line.lstrip().startswith("#"):
                    self.assertIn("disable_bone_shape=True", line, f"{path.relative_to(ROOT)}:{i}")

    def test_regression_assets_clean_and_fresh(self):
        for aid, builder in REGRESSION_ASSETS.items():
            with self.subTest(asset=aid):
                rep_path = ROOT / "assets/built" / aid / "qa_report.json"
                self.assertTrue(rep_path.is_file(), f"{aid}: no promoted report; run p12 build {aid}")
                rep = json.loads(rep_path.read_text(encoding="utf-8"))
                self.assertTrue(rep.get("approved"), f"{aid}: {rep.get('qa_reason')}")
                self.assertEqual(rep["geometry"].get("detached_unpaired"), [], f"{aid}: floating parts")
                self.assertEqual(rep["geometry"].get("zero_area_faces", 0), 0, f"{aid}: degenerate faces")
                src = BUILDER_DIR / builder
                self.assertGreaterEqual(rep_path.stat().st_mtime, src.stat().st_mtime - 1,
                                        f"{aid}: report older than {builder}; run p12 build {aid}")

    def test_ts_sockets_match_glbs(self):
        proc = subprocess.run([sys.executable, "scripts/sync_sockets.py", "--check"], cwd=ROOT,
                              capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0, (proc.stdout + proc.stderr)[-2000:])

    def test_assembly_specs_reference_real_parts(self):
        ids = {a["asset_id"] for a in json.loads(MANIFEST.read_text(encoding="utf-8"))["assets"]}
        specs = json.loads(SPECS.read_text(encoding="utf-8"))
        self.assertTrue(ASSEMBLIES, "no assets/assembly/*.json")
        for path in ASSEMBLIES:
            spec = json.loads(path.read_text(encoding="utf-8"))
            with self.subTest(assembly=path.name):
                parts = [spec["root"], *(s["part"] for s in spec["steps"])]
                self.assertEqual([p for p in parts if p not in ids], [], "unknown asset ids")
                placed = {spec["root"]}
                for st in spec["steps"]:
                    parent = st["attach_to"].split(".", 1)[0]
                    self.assertIn(parent, placed, f"{st['part']} attaches to {parent} before it is placed")
                    placed.add(st.get("as", st["part"]))
                self.assertIn(spec["root"], specs["classes"], "no test-line class bands for this chassis")


class Directives(unittest.TestCase):
    """Repo checks behind the [IN FORCE] items of docs/AGENT_DIRECTIVES.md (no Blender needed)."""

    def _run_loop(self, tmp: Path, rc: int, write_glb: bool, failures: list[str]) -> list:
        """Drive auto_build_loop.main() with Blender/render/grading mocked; return the LLM patcher's calls."""
        import contextlib, io  # noqa: E401
        from unittest import mock

        builder = tmp / "build_fake.py"
        builder.write_text("print('fake builder')\n", encoding="utf-8")

        def fake_build(blender, scratch, origin, asset, glb, bootstrap, log):
            log.write_text("fake build log\n", encoding="utf-8")
            if write_glb:
                glb.write_bytes(b"glTF")
            return rc

        fix_calls: list = []

        def fake_fix(*a, **k):
            fix_calls.append(a)
            return {"applied": False, "reason": "mock"}

        argv = ["auto_build_loop.py", "--asset", "fake_asset", "--build-script", str(builder),
                "--work-dir", str(tmp / "attempts"), "--built-dir", str(tmp / "built"),
                "--max-retries", "3", "--vision", "off", "--llm-fix", "on"]
        graded = {"hero": None, "orbit": [], "renders": {}, "failures": failures}
        with mock.patch.object(sys, "argv", argv), \
                mock.patch.object(loop, "run_build", side_effect=fake_build), \
                mock.patch.object(loop, "run_render", return_value=0), \
                mock.patch.object(loop, "grade_views", return_value=graded), \
                mock.patch.object(loop, "geometry_checks", return_value=([], [])), \
                mock.patch.object(loop, "request_build_fix", side_effect=fake_fix), \
                contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaises(SystemExit):
                loop.main()
        self.assertEqual(builder.read_text(encoding="utf-8"), "print('fake builder')\n", "tracked builder was modified")
        return fix_calls

    def test_qa_failure_is_never_llm_patched(self):
        """rc == 0 with a QA failure: no coder-model patch, no retry, diagnostics written (directives s2)."""
        with tempfile.TemporaryDirectory(prefix="p12_dir_") as t:
            tmp = Path(t)
            calls = self._run_loop(tmp, rc=0, write_glb=True, failures=["framing: hero view coverage 12% < 30%"])
            self.assertEqual(calls, [], "request_build_fix was called on a QA failure")
            rep = json.loads((tmp / "attempts/fake_asset/attempt_1/qa_report.json").read_text(encoding="utf-8"))
            self.assertEqual(rep["build"]["rc"], 0)
            self.assertNotEqual(rep["qa_reason"], "build_error")
            self.assertFalse(rep["approved"])
            self.assertFalse((tmp / "attempts/fake_asset/attempt_2").exists(), "QA failure was retried")

    def test_build_error_is_eligible_for_llm_patch(self):
        """Control for the test above: rc != 0 does reach the patcher, so the mock wiring is real."""
        with tempfile.TemporaryDirectory(prefix="p12_dir_") as t:
            tmp = Path(t)
            calls = self._run_loop(tmp, rc=1, write_glb=False, failures=[])
            self.assertEqual(len(calls), 1)
            rep = json.loads((tmp / "attempts/fake_asset/attempt_1/qa_report.json").read_text(encoding="utf-8"))
            self.assertEqual(rep["qa_reason"], "build_error")

    def test_contract_exposes_helpers_and_type_based_shader_lookup(self):
        """phase12_contract re-exports the four hb_helpers primitives; ensure_principled_material finds nodes by type."""
        import ast
        tree = ast.parse(CONTRACT.read_text(encoding="utf-8"))
        imported = {a.name for n in tree.body if isinstance(n, ast.ImportFrom) and n.module == "hb_helpers" for a in n.names}
        helpers = {"reset_scene", "add_empty", "add_beveled_box", "parent_to"}
        self.assertEqual(helpers - imported, set(), "contract no longer re-exports these from hb_helpers")
        hb = ast.parse((CONTRACT.parent / "hb_helpers.py").read_text(encoding="utf-8"))
        defined = {n.name for n in hb.body if isinstance(n, ast.FunctionDef)}
        self.assertEqual(helpers - defined, set(), "hb_helpers no longer defines these")
        fn = next((n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "ensure_principled_material"), None)
        self.assertIsNotNone(fn, "ensure_principled_material missing from the contract")
        body = ast.get_source_segment(CONTRACT.read_text(encoding="utf-8"), fn)
        self.assertIn('n.type == "OUTPUT_MATERIAL"', body)
        self.assertIn('n.type == "BSDF_PRINCIPLED"', body)
        self.assertNotIn('"Principled BSDF"', body, "name-based node lookup is not allowed (localised/renamed nodes)")
        self.assertNotIn('"Material Output"', body, "name-based node lookup is not allowed")


class Plant(unittest.TestCase):
    """SSOT standards, shared part families/reuse rules, factory registry. Fast, no Blender."""

    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
        import standards  # noqa: E402
        cls.std = standards

    def test_tire_codes_and_interfaces(self):
        t = self.std.tire("265/70R17")
        self.assertAlmostEqual(t["diameter_in"], 31.61, places=2)
        self.assertAlmostEqual(self.std.tire("35x12.50R17")["diameter_in"], 35.0)
        with self.assertRaises(ValueError):
            self.std.bolt_pattern("7x150")            # not a real standard -> no fit
        self.assertGreater(self.std.tube("exhaust_2_5in_16ga")["lb_per_ft"], 1.0)

    def test_every_platform_has_conformance_targets(self):
        for pid in self.std.vehicle()["platforms"]:
            with self.subTest(platform=pid):
                tg = self.std.conformance_targets(pid)
                self.assertGreater(tg["wheelbase_ft"], 7)
                self.std.bolt_pattern(self.std.platform(pid)["wheel"]["bolt_pattern"])
                self.std.tire(self.std.platform(pid)["wheel"]["tire"])

    def test_reuse_rules_and_composed_assemblies(self):
        for args in (["check"], ["compose", "--check"]):
            proc = subprocess.run([sys.executable, "scripts/vehicles.py", *args], cwd=ROOT, capture_output=True, text=True)
            self.assertEqual(proc.returncode, 0, proc.stdout[-2500:] + proc.stderr[-1000:])

    def test_platform_layouts_are_consistent(self):
        """Chassis factory input: every chassis build's platform layout passes its self-audit and matches the SSOT."""
        import platform_layout  # noqa: E402
        for cid in self.std.vehicle()["builds"]:
            if cid.startswith("_"):
                continue
            with self.subTest(chassis=cid):
                L = platform_layout.layout(cid)
                self.assertEqual(platform_layout.validate(L), [])
                tg = self.std.conformance_targets(L["platform"])
                self.assertAlmostEqual(L["wb"], tg["wheelbase_ft"], places=6)
                self.assertAlmostEqual(L["rear_face"] - L["front_face"], tg["overall_length_ft"], places=6)
                self.assertAlmostEqual(2 * L["r"], tg["tire_diameter_ft"], places=2)

    def test_supply_hub_and_queues(self):
        """W1-W3 + Q1-Q3: every supplier delivers SKUs, every BOM SKU exists, fixed needs a factory-level --where."""
        import argparse, shutil, tempfile, contextlib, io  # noqa: E401
        sys.path.insert(0, str(ROOT / "scripts"))
        import plant  # noqa: E402
        hub = plant.build_hub()
        sources = {it["source"] for it in hub["items"].values() if it["kind"] in ("supplied", "retail")}
        self.assertEqual(sources, set(json.loads(plant.SUPPLIERS.read_text(encoding="utf-8"))["suppliers"]))
        for aid, it in hub["items"].items():
            for line in it.get("bom") or []:
                self.assertIn(line["sku"], hub["items"], f"{aid} consumes {line['sku']} which no supplier delivers (W3)")
        tmp = Path(tempfile.mkdtemp())
        old = plant.QUEUES
        try:
            plant.QUEUES = tmp / "queues.json"
            q = plant.queues()
            q["failed"]["mod_engine_inline4"] = {"source": "test", "detail": "x", "factory": "engine",
                                                 "first_seen_utc": plant.now(), "last_seen_utc": "2000-01-01T00:00:00+00:00", "attempts": 0}
            plant.save(plant.QUEUES, q)
            ns = lambda **kw: argparse.Namespace(**{"action": "fixed", "ids": ["mod_engine_inline4"], "where": None, "note": "n", **kw})  # noqa: E731
            with contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(plant.cmd_queue(ns(where="public/models/phase12_vehicles/mod_engine_inline4.glb")), 1)  # product, not factory
                self.assertEqual(plant.cmd_queue(ns(where="blender/scripts/phase12_vehicles/build_vehicles_batch1.py")), 0)
            q = plant.queues()
            self.assertIn("mod_engine_inline4", q["fixed"])
            q["fixed"]["mod_engine_inline4"]["rebuilt"] = True
            passed, back = plant.reconcile(q, {"items": {}})          # no failure any more -> passes out of the queue
            self.assertEqual((passed, back), (["mod_engine_inline4"], []))
        finally:
            plant.QUEUES = old
            shutil.rmtree(tmp, ignore_errors=True)

    def test_retail_catalog_and_store(self):
        """RT1-RT5: standards-derived sizes, unique generated SKUs, one geometry per size class, store fill sources."""
        sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
        sys.path.insert(0, str(ROOT / "scripts"))
        import standards, retail_catalog, plant  # noqa: E401,E402
        self.assertEqual(standards.can_code("303x406"), (3.1875, 4.375))
        self.assertEqual(standards.ansi_diameter_in("A19"), 2.375)
        self.assertEqual(standards.ansi_diameter_in("PAR38"), 4.75)
        skus = retail_catalog.skus()
        self.assertGreater(len(skus), 300)
        self.assertEqual(len({r["sku"] for r in skus}), len(skus))
        by = {r["sku"]: r for r in skus}
        self.assertEqual(by["RTL-VOL-AA-ALKA"]["spec"]["iec"], "LR6")
        self.assertEqual(by["RTL-VOL-9V-ALKA"]["spec"]["iec"], "6LR61")
        geo = retail_catalog.geometry_products()
        self.assertEqual({r["product"] for r in skus}, set(geo))          # every SKU maps to a geometry (RT2)
        for pid, g in geo.items():
            self.assertGreaterEqual(len(g["makes"]), 1, pid)
        self.assertEqual(geo["ret_pkg_can_303x406"]["d_in"], 3.1875)
        manifest = {a["asset_id"]: a for a in json.loads(plant.MANIFEST.read_text(encoding="utf-8"))["assets"]}
        for pid, g in geo.items():
            if pid in manifest:                                            # RT5: catalog factories declare their ids
                src = (ROOT / manifest[pid]["script"]).read_text(encoding="utf-8")
                self.assertTrue(batch.script_declares_asset(src, pid), pid)
                self.assertEqual(manifest[pid]["script"].rsplit("build_factory_", 1)[1], f"{g['factory']}.py")
        self.assertFalse(batch.script_declares_asset(src, "ret_pkg_not_a_product"))
        st = plant.stores()[0]
        self.assertEqual({n["via"] for n in plant.store_needs(st)}, {"hub", "product", "retail"})   # no legacy-line needs left
        missing = {f"ret_zz_{k}": {"kind": "product", "source": "unassigned", "status": "missing", "consumers": ["store:t"],
                                   "planned_factory": "zz_goods", "planned_prefix": "ret_zz_"} for k in ("a", "b", "c")}
        orders = plant.work_orders({"items": missing}, {"failed": {}, "fixed": {}})
        nf = [o for o in orders if o["type"] == "new_factory"]
        self.assertEqual(len(nf), 1, "one grouped new_factory order per missing retail factory (RT4)")
        self.assertEqual(sorted(nf[0]["products"]), sorted(missing))
        self.assertIn("--prefix ret_zz_", nf[0]["do"])
        for pid, g in geo.items():                                         # every retail family now has a factory
            self.assertIn(pid, manifest, f"{pid} ({g['factory']}) not in the manifest")

    def test_tableware_onboarded(self):
        """X2 onboarding: legacy one-script-per-product builders retired, ids + game URLs kept, saucer fits the mug."""
        sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
        import retail_catalog  # noqa: E402
        self.assertEqual(sorted(ROOT.glob("blender/scripts/hearth_*.py")), [], "legacy tableware scripts must stay retired")
        geo = retail_catalog.geometry_products("tableware")
        mug, saucer = geo["hearth_mug"], geo["hearth_saucer"]
        self.assertAlmostEqual(saucer["well_d_in"], mug["od_in"] * mug["foot_frac"], places=3)
        manifest = {a["asset_id"]: a for a in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        ts = (ROOT / "src/data/assets/phase14_hearth.ts").read_text(encoding="utf-8")
        for pid in geo:
            self.assertEqual(manifest[pid]["output_glb"], f"public/models/hearth/{pid}.glb")
            self.assertIn(f'"/models/hearth/{pid}.glb"', ts)

    def test_every_phase_has_a_factory(self):
        """X2: every model the game catalogs ship (all phase image sets) belongs to a plant factory and a manifest entry,
        onboarded legacy factories own exactly their ids, and held factories are excluded from the long run."""
        sys.path.insert(0, str(ROOT / "scripts"))
        import factory, plant  # noqa: E401,E402
        cat = plant.ts_catalog()
        self.assertGreater(len(cat), 400)
        manifest = {a["asset_id"]: a for a in json.loads(plant.MANIFEST.read_text(encoding="utf-8"))["assets"]}
        self.assertEqual(sorted(set(cat) - set(manifest)), [], "game model with no factory: python scripts/p12.py onboard --all")
        reg = json.loads(factory.REGISTRY.read_text(encoding="utf-8"))
        self.assertEqual([a for a in manifest if factory.factory_of(a, reg) == "unassigned"], [])
        for aid, url in cat.items():
            self.assertEqual(manifest[aid]["output_glb"], "public" + url, aid)
        sec = json.loads(plant.SECTORS.read_text(encoding="utf-8"))
        self.assertEqual([f"{s}.{k}" for s, v in sec["sectors"].items() for k, ln in v["lines"].items() if not ln.get("plant_wired")], [])
        exact = {f: v for f, v in reg["factories"].items() if v.get("exact")}
        self.assertIn("characters", exact)
        self.assertTrue(exact["characters"].get("hold"))
        self.assertEqual(factory.factory_of("base_chassis_truck", reg), "machinery_workshop")
        self.assertNotEqual(factory.factory_of("base_chassis_truck_zz", reg), "machinery_workshop", "exact ids never claim longer ids")
        for f in exact.values():                                          # legacy builders declare their ids (run_catalog_batch)
            for aid in f["prefixes"]:
                src = (ROOT / manifest[aid]["script"]).read_text(encoding="utf-8", errors="ignore")
                self.assertTrue(batch.script_declares_asset(src, aid), aid)
        kit = (ROOT / "blender/scripts/_shared/hb_helpers.py").read_text(encoding="utf-8")
        exp = kit[kit.index("def export_glb("):]
        self.assertLess(exp.index("finish_smooth(only_flat=True)"), exp.index("export_scene.gltf"),
                        "legacy exports must finish flat raw primitives + collapsed bevels before writing (run 2026-12-21)")
        st = plant.product_status("x", {"status": "needs_review", "last_qa_reason": "approved", "last_stats": {"vertices": 99}})
        self.assertEqual(st["status"], "failed", "topology-gate rejects must reach the failed queue")
        for py in ROOT.glob("blender/scripts/phase[1-6]_*/*.py"):        # standalone builders route through the plant export
            src = py.read_text(encoding="utf-8")
            if "ASSET_ID" in src and "export_scene.gltf" not in src:
                self.assertIn("_plant_finish()", src, py.name)

    def test_linen_line(self):
        """Night backlog 'linen': sizes from the US classes, bedding fits the mattress it serves, mass = GSM x area."""
        sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
        import retail_catalog  # noqa: E402
        geo = retail_catalog.geometry_products("linen")
        self.assertEqual(len(geo), 26)
        q = geo["ret_lin_sheets_queen"]
        self.assertEqual(q["fits_mattress_in"], [60, 80])
        self.assertEqual(q["flat_in"], [90, 102], "US queen flat sheet")
        for pid, g in geo.items():
            if g["category"] == "sheet_set":                 # fitted corners wrap the mattress depth with room to spare
                w, l = g["fits_mattress_in"]
                self.assertGreaterEqual(g["fitted_in"][0] - w, 2 * 12, pid)
                self.assertGreaterEqual(g["fitted_in"][1] - l, 2 * 12, pid)
            if g["category"] == "duvet":                     # drops over both sides
                self.assertGreater(g["cover_in"][0], g["fits_mattress_in"][0] + 18, pid)
            self.assertGreater(g["mass_lb"], 0, pid)
        self.assertTrue(1.0 < geo["ret_lin_towel_bath"]["mass_lb"] / 3 < 1.8, "plush bath towel ~1-1.8 lb")
        self.assertTrue(4 < geo["ret_lin_duvet_king"]["mass_lb"] < 10, "king duvet 4-10 lb")
        self.assertTrue(20 < geo["ret_lin_rug_8x10"]["mass_lb"] < 50, "8x10 rug 20-50 lb")
        makes = {r["make"] for r in retail_catalog.skus() if r["type"] == "linen"}
        self.assertEqual(makes, {"willowmere", "cloudnest", "hearthway_basics"})

    def test_marine_line(self):
        """Night backlog 'marine': hulls float with freeboard (Archimedes on the same lines the factory lofts), USCG
        persons capacity, every motor's shaft = its hull's transom class, factories declare their ids."""
        sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
        import marine  # noqa: E402
        S = marine.spec()
        self.assertEqual(marine.persons_capacity(marine.hull("fishing_16")), round(16 * 6.0 / 15))   # 33 CFR 183.35
        for hid, h in S["hulls"].items():
            r = marine.report(hid)
            self.assertGreaterEqual(r["freeboard_ft"], r["min_freeboard_ft"], f"{hid} rides too low loaded")
            vol = marine.displaced_ft3(marine.hull(hid), r["draft_ft"]) * S["water_lb_ft3"]["fresh"]
            self.assertAlmostEqual(vol, r["loaded_lb"]["total"], delta=r["loaded_lb"]["total"] * 0.01)   # Archimedes
            if h.get("motor"):
                self.assertIn(h["motor"], S["outboards"])
                self.assertIn(h["transom_shaft"], S["shaft_in"])
        self.assertTrue(80 <= marine.hull_mass_lb(marine.hull("jon_12")) <= 140, "12 ft aluminum jon ~ 100-120 lb")
        self.assertTrue(55 <= marine.hull_mass_lb(marine.hull("canoe_16")) <= 90, "16 ft aluminum canoe ~ 70 lb")
        man = {a["asset_id"]: a for a in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        for script in ("build_factory_marine_hull.py", "build_factory_outboard.py", "build_factory_marine_hardware.py"):
            src = (ROOT / "blender/scripts/phase12_vehicles" / script).read_text(encoding="utf-8")
            ids = re.findall(r'"(mar_[a-z0-9_]+)":', src)
            self.assertGreater(len(ids), 3, script)
            for aid in ids:
                self.assertIn(aid, man, f"{aid} missing from the manifest")
                self.assertTrue(batch.script_declares_asset(src, aid), aid)

    def test_aero_line(self):
        """Night backlog 'aerospace': every class flies inside its band (wing loading, stall <= 14 CFR 23/103 max,
        CG 15-35% MAC with the pilot alone and fully loaded), Part 103 limits, tail areas = tail volume, MTOW never
        exceeded, every engine/tire a plane uses exists, factories declare their ids."""
        sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
        import aero  # noqa: E402
        S = aero.spec()
        B = S["bands"]
        for aid, ac in S["aircraft"].items():
            r = aero.report(aid)
            lo, hi = r["wing_loading_band"]
            self.assertTrue(lo <= r["wing_loading"] <= hi, f"{aid} wing loading {r['wing_loading']}")
            self.assertLessEqual(r["stall_kt"], r["stall_kt_max"], f"{aid} stalls too fast")
            for case in ("pilot", "full"):            # empty is not a flyable case on pilot-ballasted classes
                c = r["cg_mac"][case]
                self.assertTrue(B["cg_mac"][0] <= c <= B["cg_mac"][1], f"{aid} CG {case} {c}")
            self.assertLessEqual(r["loaded_lb"], ac["mtow_lb"] + 1e-6, f"{aid} over MTOW loaded")
            pf, tl = aero.planform(ac), aero.tail(ac)
            self.assertAlmostEqual((pf["cr"] + pf["ct"]) / 2 * ac["span_ft"], ac["area_ft2"], delta=0.5)   # planform = class area
            self.assertAlmostEqual(tl["sh"] * tl["arm"] / (ac["area_ft2"] * pf["mac"]), ac["vh"], places=3)
            self.assertAlmostEqual(tl["sv"] * tl["arm"] / (ac["area_ft2"] * ac["span_ft"]), ac["vv"], places=3)
            self.assertIn(ac["tire"], S["tires"])
            if ac["engine"]:
                self.assertIn(ac["engine"], S["engines"])
        ul = S["aircraft"]["ultralight"]
        self.assertLessEqual(ul["empty_lb"], B["part103"]["empty_lb_max"])
        self.assertLessEqual(ul["fuel_gal"], B["part103"]["fuel_gal_max"])
        man = {a["asset_id"]: a for a in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        for script in ("build_factory_airframe.py", "build_factory_aero_engine.py", "build_factory_landing_gear.py"):
            src = (ROOT / "blender/scripts/phase12_vehicles" / script).read_text(encoding="utf-8")
            ids = re.findall(r'"(aero_[a-z0-9_]+)":', src)
            self.assertGreaterEqual(len(ids), 3, script)
            for aid in ids:
                self.assertIn(aid, man, f"{aid} missing from the manifest")
                self.assertTrue(batch.script_declares_asset(src, aid), aid)

    def test_bicycle_line(self):
        """Night backlog 'bicycles': ISO 5775 wheel OD, both axles level (derived head tube), standover below the
        rider's inseam by the class margin, pedal + rear tire clearance, seatpost above its minimum insertion, gear
        inches in the class band; the factory declares its ids and the store's bike aisle carries them."""
        sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
        import bicycle  # noqa: E402
        S = bicycle.spec()
        B = S["bands"]
        self.assertEqual(bicycle.wheel_od(622, 28), 678)                      # 700x28C
        for bid, bk in S["bikes"].items():
            r = bicycle.report(bid)
            self.assertAlmostEqual(r["front_axle_z_mm"], bk["bb_drop"], places=6, msg=f"{bid} axles not level")
            self.assertGreaterEqual(r["standover_clear_mm"], r["standover_min_mm"], f"{bid} standover")
            self.assertGreaterEqual(r["pedal_clear_mm"], B["pedal_clear_mm_min"], f"{bid} pedal strike")
            self.assertGreaterEqual(r["tire_clear_mm"], B["tire_clear_mm_min"], f"{bid} rear tire hits the seat tube")
            lo, hi = B["head_tube_mm"]
            self.assertTrue(lo <= r["head_tube_mm"] <= hi, f"{bid} head tube {r['head_tube_mm']}")
            self.assertLessEqual(r["post_exposed_mm"], r["post_max_exposed_mm"], f"{bid} seatpost past min insertion")
            g, band = r["gear_inches"], B["gear_inches"][bk["class"]]
            self.assertTrue(band["top"][0] <= g["top"] <= band["top"][1], f"{bid} top gear {g['top']}")
            self.assertLessEqual(g["low"], band["low_max"], f"{bid} low gear {g['low']}")
        man = {a["asset_id"] for a in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_bicycle.py").read_text(encoding="utf-8")
        ids = re.findall(r'"(bike_[a-z0-9_]+)":', src)
        self.assertEqual(len(ids), 7)
        store = json.loads((ROOT / "assets/plant/stores/hearthway_supercenter.json").read_text(encoding="utf-8"))
        for aid in ids:
            self.assertIn(aid, man)
            self.assertTrue(batch.script_declares_asset(src, aid), aid)
            self.assertIn(aid, store["departments"]["sporting_bikes"]["products"])

    def test_trailer_line(self):
        """Night backlog 'trailers': tongue weight 10-15% of GTW with the axle where the factory puts it, GTW/tongue
        within the receiver class and ball rating (SAE J684), axle load within axle + ST tire ratings, deck height
        band, boat trailers sized to the marine hull they carry, clearance lamps at >= 80 in; ids declared."""
        sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
        import trailer  # noqa: E402
        S = trailer.spec()
        B = S["bands"]
        for tid, t in S["trailers"].items():
            r = trailer.report(tid)
            lo, hi = B["tongue_frac"]
            self.assertTrue(lo <= r["tongue_frac"] <= hi, f"{tid} tongue {r['tongue_frac']}")
            self.assertLessEqual(r["gtw_lb"], min(r["receiver_gtw_lb"], r["ball_rating_lb"]), f"{tid} GTW over hitch rating")
            self.assertLessEqual(r["tongue_lb"], r["receiver_tw_lb"], f"{tid} tongue over receiver rating")
            self.assertLessEqual(r["axle_load_lb"], min(r["axle_rating_lb"], r["tire_rating_lb"]), f"{tid} axle overloaded")
            self.assertLess(r["x_axle_ft"], r["deck_end_ft"], f"{tid} axle behind the deck")
            self.assertTrue(B["deck_height_in"][0] <= r["deck_h_in"] <= B["deck_height_in"][1], f"{tid} deck height")
            self.assertEqual(r["needs_clearance_lamps"], r["width_in"] >= B["clearance_lamp_width_in"])
            if t["kind"] == "boat":
                self.assertLess(r["bunk_span_ft"], r["hull_bottom_ft"], f"{tid} bunks wider than the hull bottom")
                self.assertGreaterEqual(r["deck_end_ft"] - t["tongue_ft"] + 0.8, r["hull_length_ft"] - 0.01)
            else:
                self.assertLessEqual(r["gtw_lb"], r["gvwr_lb"])
        man = {a["asset_id"] for a in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_trailer.py").read_text(encoding="utf-8")
        ids = re.findall(r'"(trl_[a-z0-9_]+)":', src)
        self.assertEqual(len(ids), 8)
        for aid in ids:
            self.assertIn(aid, man)
            self.assertTrue(batch.script_declares_asset(src, aid), aid)

    def test_landscaping_line(self):
        """Night backlog 'landscaping': trees follow their species' height-DBH curve inside the slenderness band and
        the crown-ratio band of their form, saplings carry the ANSI Z60.1 root ball for their caliper, container shrubs
        sit in their class height range, rocks' b-axis is inside their Wentworth class, masses = volume x density;
        all five factories declare their ids and the manifest carries them."""
        sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
        import landscape  # noqa: E402
        S = landscape.spec()
        B = S["bands"]
        self.assertEqual(landscape.rootball_in(1.0), 16)                      # Z60.1: 1 in caliper -> 16 in ball
        self.assertEqual(landscape.rootball_in(2.0), 24)
        for sp, st in landscape.TREES:
            t = landscape.tree(sp, st)
            spec = S["species"][sp]
            self.assertAlmostEqual(t["height_ft"], landscape.height_ft(spec, t["dbh_in"]), places=9)
            lo, hi = B["slenderness"]
            self.assertTrue(lo <= t["slenderness"] <= hi, f"{sp} {st} slenderness {t['slenderness']:.1f}")
            if st != "sapling":                                                # nursery stock is pruned narrow
                lo, hi = B["crown_ratio"][t["form"]]
                self.assertTrue(lo <= t["crown_ratio"] <= hi, f"{sp} {st} crown ratio {t['crown_ratio']:.2f}")
            else:
                self.assertEqual(t["rootball_dia_in"], landscape.rootball_in(t["dbh_in"]))
                self.assertAlmostEqual(t["rootball_depth_in"], t["rootball_dia_in"] * S["z60_ball_depth_frac"])
        for sid, sh in S["shrubs"].items():
            s = landscape.shrub(sid)
            if "container" in sh:
                lo, hi = S["containers"][sh["container"]]["plant_h_in"]
                self.assertTrue(lo <= s["height_in"] <= hi, sid)
        for rid in S["rocks"]:
            r = landscape.rock(rid)
            lo, hi = r["class_mm"]
            self.assertTrue(lo <= r["b_mm"] < hi, f"{rid} outside its Wentworth class")
            a, b, c = r["axes_ft"]
            self.assertTrue(a >= b >= c, rid)
            self.assertGreater(r["mass_lb"], 0)
        g = landscape.ground("dirt_4x4")
        self.assertAlmostEqual(g["mass_lb"], 4 * 4 * 3 / 12 * 80)               # area x depth x topsoil density
        P = S["palms"]                                                         # palms: Z60.1 clear trunk grading
        for sp, st in landscape.PALMS:
            t = landscape.palm(sp, st)
            self.assertEqual(t["ct_ft"], P["stages"][st]["ct_ft"])
            self.assertAlmostEqual(t["oa_ft"], t["ct_ft"] + t["crown_rise_ft"], places=9)
            mature = landscape.palm(sp, "mature")["trunk_dia_in"]             # monocot: no thickening with height
            if st != "sapling":
                self.assertGreaterEqual(t["trunk_dia_in"], B["palm_dia_constancy"] * mature, f"{sp} {st}")
                lo, hi = B["palm_crown_ratio"]
                self.assertTrue(lo <= t["crown_ratio"] <= hi, f"{sp} {st} crown ratio {t['crown_ratio']:.2f}")
            else:
                lo, hi = S["containers"][t["container"]]["plant_h_in"]
                self.assertTrue(lo <= t["plant_h_in"] <= hi, f"{sp} sapling {t['plant_h_in']:.1f} in")
            lo, hi = B["palm_slenderness"]
            self.assertTrue(lo <= t["slenderness"] <= hi, f"{sp} {st} slenderness {t['slenderness']:.1f}")
            self.assertGreater(t["mass_lb"], 0)
        man = {a["asset_id"] for a in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        total = 0
        for fac in ("trees", "shrubs", "woody_debris", "rocks", "ground_cover"):
            src = (ROOT / f"blender/scripts/phase12_vehicles/build_factory_{fac}.py").read_text(encoding="utf-8")
            ids = set(re.findall(r'"(land_(?:tree|leaf|shrub|debris|rock|ground)_[a-z0-9_]+)"', src))
            self.assertGreaterEqual(len(ids), 5, fac)
            total += len(ids)
            for aid in ids:
                self.assertIn(aid, man)
                self.assertTrue(batch.script_declares_asset(src, aid), aid)
        self.assertEqual(total, 70)                                              # 59 + 8 palms + 3 palm leaves

    def test_furniture_line(self):
        """Home furniture (Starter Home, 2026-12-22): every product the house places from the furniture families is
        declared by the factory, has a real size, a finish and sane ergonomics (seat 15-19 in except stools/beanbags,
        nightstand within 2 in of its bed's mattress top, bunk guard >= 5 in over the mattress)."""
        H = json.loads((ROOT / "assets/standards/home_standards.json").read_text(encoding="utf-8"))
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_furniture.py").read_text(encoding="utf-8")
        fam = json.loads(re.search(r'"furniture": (\[[^\]]*\])', (ROOT / "scripts/factory.py").read_text(encoding="utf-8")).group(1))
        ids = re.findall(r'"(home_[a-z0-9_]+)"', src.split('"""')[1])
        self.assertEqual(len(ids), 38)
        for aid in ids:
            it = H["items"][aid]
            self.assertTrue(any(aid.startswith(p) for p in fam), aid)
            self.assertTrue(it.get("wood") or it.get("fabric"), aid)
            if "seat_h" in it and aid not in ("home_stool_counter",):
                self.assertTrue(15 <= it["seat_h"] <= 19, aid)
        self.assertLessEqual(abs(H["items"]["home_nightstand"]["h"] - H["items"]["home_bed_queen"]["top_h"]), 2)
        b = H["items"]["home_bed_bunk_twin"]
        self.assertGreaterEqual(b["h"] - b["upper_top_h"], H["construction"]["bunk"]["rail_h_in"] - 0.01)
        self.assertLess(H["construction"]["bunk"]["guard_gap_max_in"], 3.51)

    def test_brand_guard(self):
        """L2 (locked): no real make or product name in asset ids, factory scripts, standards or the TS catalog -
        era items (decades work, 2026-12-22) are generic class archetypes under fictional makes."""
        terms = [ln.strip() for ln in (ROOT / "tests/data/brand_denylist.txt").read_text(encoding="utf-8").splitlines()
                 if ln.strip() and not ln.startswith("#")]
        files = [ROOT / "assets/catalog_manifest_phase12.json", ROOT / "src/data/assets/phase12_vehicles.ts"]
        files += sorted((ROOT / "assets/standards").glob("*.json"))
        files += sorted((ROOT / "blender/scripts/phase12_vehicles").glob("build_factory_*.py"))
        hits = []
        for f in files:
            toks = re.findall(r"[a-z]+", f.read_text(encoding="utf-8").lower())
            text = " " + " ".join(toks) + " "
            hits += [f"{f.name}: {t}" for t in terms if f" {t} " in text]
        self.assertEqual(hits, [])

    def test_era_layer(self):
        """Houses through the decades (2026-12-22): an as-built house checks only the code of its year, swaps devices
        for their era equivalents and flags anything newer than its decade (ERA1); every era finish has a pattern."""
        sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
        import copy
        import house  # noqa: E402
        base = json.loads((ROOT / "assets/houses/starter_home.json").read_text(encoding="utf-8"))
        E = json.loads((ROOT / "assets/standards/era_standards.json").read_text(encoding="utf-8"))
        d = copy.deepcopy(base); d["era"] = {"decade": 1950}
        H = house.House(d)
        self.assertEqual(H.issues(), [])
        prods = {x["product"] for x in H.electrical()["devices"]}
        self.assertIn("elec_receptacle_2prong_e1950", prods)
        self.assertFalse({"elec_receptacle_gfci", "elec_smoke_alarm", "elec_receptacle_duplex_15"} & prods)
        d["era"] = {"decade": 1920}
        keys = {(i[0], i[1]) for i in house.House(d).issues()}
        self.assertIn(("ERA1", "home_dishwasher_24"), keys)                  # dishwashers postdate the 1920s
        d["era"] = {"decade": 1950, "code_mode": "renovated"}
        self.assertIn("elec_receptacle_gfci", {x["product"] for x in house.House(d).electrical()["devices"]})
        for dec in E["decades"].values():
            for n in dec["wall_patterns"] + dec["floor_patterns"] + [dec["bath_tile"]]:
                self.assertIn(n, E["pattern_map"], n)
        src = (ROOT / "blender/scripts/_shared/patterns.py").read_text(encoding="utf-8")
        for n, spec in E["pattern_map"].items():
            if not n.startswith("_"):
                self.assertIn(f"def {spec['fn']}(", src, n)

    def test_tire_line(self):
        """Tires with real treads (user 2026-12-22): every tread class's reference print sits inside its void band, every
        wheel's rim fits its tire (bead diameter, 70-92 % rim width) on a standard bolt pattern, and the tread image gate
        fails a bald tire."""
        sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
        sys.path.insert(0, str(ROOT / "scripts"))
        import tread_layout as TL  # noqa: E402
        import tire_refs  # noqa: E402
        S = json.loads((ROOT / "assets/standards/tire_standards.json").read_text(encoding="utf-8"))
        V = json.loads((ROOT / "assets/standards/vehicle_standards.json").read_text(encoding="utf-8"))
        refs = tire_refs.refs(write=False)["classes"]
        for name, cls in S["tread_classes"].items():
            self.assertTrue(refs[name]["in_band"], f"{name} reference void {refs[name]['void']} outside {cls['void']}")
            self.assertTrue((ROOT / "assets/standards/tire_treads" / f"{name}.png").exists(), name)
            self.assertGreater(refs[name]["edge_density"], 0.05, f"{name} tread is plain")
        lo, hi = S["fitment"]["rim_width_of_section"]
        for wid, w in S["wheels"].items():
            r, t = S["rims"][w["rim"]], S["tires"][w["tire"]]
            dia, width = tire_refs.tire_size(t["code"])
            self.assertEqual(r["dia"], int(t["code"][-2:]), wid)
            self.assertTrue(lo * width <= r["width"] <= hi * width, f"{wid}: rim {r['width']} vs section {width:.2f}")
            self.assertIn(r["bolts"], V["interfaces"]["wheel_bolt_patterns"], wid)
        for tid, t in S["tires"].items():
            self.assertIn(t["tread"], S["tread_classes"], tid)
            self.assertIn(t["valve"], S["valves"], tid)
        bald = TL.metrics(TL.raster_triangles([], 64, 16))
        self.assertEqual(bald["edge_density"], 0.0)                       # a bald band has no tread edges to match

    def test_lights_and_carry(self):
        """Lights + carry (user 2026-12-22): every light and carry product has a factory id, sane real ratings (FL1 beam
        distance, pointers class 2 / 3R at most 5 mW), every container a volume + load + interior, the game module is
        generated from the JSON (not hand-edited) and the game rules cover pockets of every garment listed."""
        L = json.loads((ROOT / "assets/standards/light_standards.json").read_text(encoding="utf-8"))
        C = json.loads((ROOT / "assets/standards/carry_standards.json").read_text(encoding="utf-8"))
        for fac, std in (("build_factory_lights.py", L), ("build_factory_carry.py", C)):
            src = (ROOT / "blender/scripts/phase12_vehicles" / fac).read_text(encoding="utf-8")
            for aid in std["products"]:
                self.assertIn(f'"{aid}"', src, f"{aid} missing from {fac} ID TABLE")
        for aid, s in L["products"].items():
            self.assertIn(s["source"], ("flame", "incandescent", "led", "laser"), aid)
            self.assertTrue(set(s["mounts"]) <= set(L["mounts"]), aid)
            if s["source"] == "laser":
                self.assertIn(s["laser_class"], ("2", "3R"), aid)
                self.assertLessEqual(s["mw"], 5, aid)
            elif s["source"] != "flame" and not s.get("omni"):
                self.assertGreater(s["candela"], 0, aid)
            if s.get("cells", {}).get("n"):
                self.assertIn(s["cells"]["size"], L["cells"], aid)
        for aid, s in C["products"].items():
            self.assertGreater(s["load_kg"], 0, aid)
            if s["kind"] in ("bag", "box", "pouch"):
                self.assertTrue(s.get("interior_in") and s.get("volume_l"), aid)
            if s.get("slot"):
                self.assertIn(s["slot"], C["rules"]["slots"], aid)
        for g, pk in C["garment_pockets"].items():
            for p in pk:
                self.assertIn(p, C["pockets"], g)
        r = subprocess.run([sys.executable, str(ROOT / "scripts/gen_light_carry_ts.py"), "--check"], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_utility_line(self):
        """Utility services (user 2026-12-22): every util_ product is in the factory ID TABLE, the manifest and a depth
        card; the UTILITY CODE self-test passes (ampacity, voltage drop, clearances, cover, separation, slope, APWA); the
        conductor tables are complete and monotonic; the game module is generated from the JSON."""
        U = json.loads((ROOT / "assets/standards/utility_standards.json").read_text(encoding="utf-8"))
        ids = [*U["poles"], *U["transformers"], *U["reels"], *U["pipes"], *U["structures"]]
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_utility.py").read_text(encoding="utf-8")
        man = {e["asset_id"] for e in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        cards = json.loads((ROOT / "assets/standards/depth_cards.json").read_text(encoding="utf-8"))["cards"]
        for aid in ids:
            self.assertIn(f'"{aid}"', src, f"{aid} missing from the utility ID TABLE")
            self.assertIn(aid, man, aid)
            self.assertTrue(any(re.match(m, aid) for c in cards for m in c["match"]), f"{aid} has no depth card")
        C = U["conductors"]
        for metal in ("cu", "al"):
            col = [C["ampacity"][metal][s][1] for s in C["sizes"] if s in C["ampacity"][metal]]
            self.assertEqual(col, sorted(col), f"{metal} 75 C ampacity must rise with size")
            self.assertTrue(all(s in C["ohm_per_kft"][metal] for s in C["ampacity"][metal]), metal)
        for r in U["reels"].values():
            self.assertIn(r["type"], C["types"])
        r = subprocess.run([sys.executable, str(ROOT / "scripts/utility_code.py"), "--selftest"], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        r = subprocess.run([sys.executable, str(ROOT / "scripts/gen_standards_ts.py"), "--check"], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_security_line(self):
        """Security line (demo wave 2, owner 2026-12-22): every sec_ product is in the factory ID TABLE, the manifest and a
        depth card and cites a listed source; door hardware uses the BHMA bore/backset; a double-cylinder deadbolt is
        never egress-ok (IRC R311.2) and its builder writes the code note the house inspector reads."""
        S = json.loads((ROOT / "assets/standards/security_standards.json").read_text(encoding="utf-8"))
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_security.py").read_text(encoding="utf-8")
        man = {e["asset_id"] for e in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        cards = json.loads((ROOT / "assets/standards/depth_cards.json").read_text(encoding="utf-8"))["cards"]
        for aid, it in S["items"].items():
            self.assertTrue(aid.startswith("sec_"), aid)
            self.assertIn(f'"{aid}"', src, f"{aid} missing from the security ID TABLE")
            self.assertIn(aid, man, aid)
            self.assertTrue(any(re.match(m, aid) for c in cards for m in c["match"]), f"{aid} has no depth card")
            self.assertIn(it["source"], S["_sources"], aid)
            self.assertIn(it["finish"], S["colors"], aid)
        D = S["door"]
        self.assertIn(D["backset_in"], (2.375, 2.75))
        self.assertEqual(D["bore_in"], 2.125)
        for aid, it in S["items"].items():
            if it["family"] == "deadbolt":
                self.assertEqual(it["egress_ok"], it["cylinders"] == 1, f"{aid}: IRC R311.2 egress")
                self.assertGreaterEqual(it["bolt_throw_in"], 1.0, f"{aid}: BHMA A156.40 throw")
        self.assertIn("IRC R311.2", src)

    def test_hand_tools_line(self):
        """Hand tools + pocket items (demo wave 2): every tool_standards item is in the factory ID TABLE, the manifest and a
        depth card, cites a listed source and carries a mass (carry limits)."""
        T = json.loads((ROOT / "assets/standards/tool_standards.json").read_text(encoding="utf-8"))
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_hand_tools.py").read_text(encoding="utf-8")
        man = {e["asset_id"] for e in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        cards = json.loads((ROOT / "assets/standards/depth_cards.json").read_text(encoding="utf-8"))["cards"]
        for aid, it in T["items"].items():
            self.assertIn(f'"{aid}"', src, aid)
            self.assertIn(aid, man, aid)
            self.assertTrue(any(re.match(m, aid) for c in cards for m in c["match"]), f"{aid} has no depth card")
            self.assertIn(it["source"], T["_sources"], aid)
            self.assertGreater(it["mass_lb"], 0, aid)

    def test_household_line(self):
        """Household goods (demo wave 2 starter home): every household_standards item is in the factory ID TABLE, the
        manifest and a depth card and cites a listed source; ADA 604.7 / 603.3 and NFPA 10 mount limits hold."""
        H = json.loads((ROOT / "assets/standards/household_standards.json").read_text(encoding="utf-8"))
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_household.py").read_text(encoding="utf-8")
        man = {e["asset_id"] for e in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        cards = json.loads((ROOT / "assets/standards/depth_cards.json").read_text(encoding="utf-8"))["cards"]
        for aid, it in H["items"].items():
            self.assertIn(f'"{aid}"', src, aid)
            self.assertIn(aid, man, aid)
            self.assertTrue(any(re.match(m, aid) for c in cards for m in c["match"]), f"{aid} has no depth card")
            self.assertIn(it["source"], H["_sources"], aid)
        tp = H["items"]["bath_tp_holder"]
        self.assertTrue(15 <= tp["mount_aff_in"] <= 48 and 7 <= tp["front_of_wc_in"] <= 9, "ADA 604.7")
        ext = H["items"]["home_fire_extinguisher"]
        self.assertLessEqual(ext["top_max_aff_in"], 60, "NFPA 10: top <= 5 ft for < 40 lb")
        self.assertLess(ext["mass_lb"], 40)

    def test_appliances_line(self):
        """Appliances + HVAC (demo wave 2 starter home): every appliance_standards item is in the factory ID TABLE, the
        manifest and a depth card, cites a listed source, and floor units match the home_standards footprint house.py
        plans with; every corded unit's plug has a receptacle mapping."""
        A = json.loads((ROOT / "assets/standards/appliance_standards.json").read_text(encoding="utf-8"))
        home = json.loads((ROOT / "assets/standards/home_standards.json").read_text(encoding="utf-8"))["items"]
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_appliances.py").read_text(encoding="utf-8")
        man = {e["asset_id"] for e in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        dc = json.loads((ROOT / "assets/standards/depth_cards.json").read_text(encoding="utf-8"))
        for aid, it in A["items"].items():
            self.assertIn(f'"{aid}"', src, aid)
            self.assertIn(aid, man, aid)
            self.assertTrue(any(re.match(m, aid) for c in dc["cards"] for m in c["match"]), f"{aid} has no depth card")
            self.assertIn(it["source"], A["_sources"], aid)
            self.assertTrue(aid in home or "size_in" in it, f"{aid}: no footprint")
            if "plug" in it:
                self.assertIn(it["plug"], dc["plug_receptacles"], aid)
        self.assertEqual(A["items"]["home_dryer"]["plug"], "nema_14_30p", "NEC 250.140 4-wire dryer cord")

    def test_home_lighting_line(self):
        """Home light fixtures (demo wave 2): every fixture_standards item is in the factory ID TABLE, the manifest and a
        depth card, routes to home_lighting ahead of the portable-lights `light_` prefix, and fans keep 84 in blade height."""
        F = json.loads((ROOT / "assets/standards/fixture_standards.json").read_text(encoding="utf-8"))
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_home_lighting.py").read_text(encoding="utf-8")
        man = {e["asset_id"] for e in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        cards = json.loads((ROOT / "assets/standards/depth_cards.json").read_text(encoding="utf-8"))["cards"]
        fac = json.loads((ROOT / "assets/factory/factories.json").read_text(encoding="utf-8"))["factories"]["home_lighting"]
        for aid, it in F["items"].items():
            self.assertIn(f'"{aid}"', src, aid)
            self.assertIn(aid, man, aid)
            self.assertIn(aid, fac["prefixes"], aid)
            self.assertTrue(any(re.match(m, aid) for c in cards for m in c["match"]), f"{aid} has no depth card")
            self.assertIn(it["source"], F["_sources"], aid)
            if it["family"] == "ceiling_fan":
                self.assertGreaterEqual(it["blade_aff_min_in"], 84, "UL 507")

    def test_yard_line(self):
        """Yard line (demo, starter home lot): every yard_standards item is in the factory ID TABLE, the manifest, the yard
        registry and a depth card, with a listed source; the deck meets IRC R311.7.5 risers (7.75 in max) and R507 joist
        spacing (24 in o.c. max), and needs no R312 guard below 30 in."""
        Y = json.loads((ROOT / "assets/standards/yard_standards.json").read_text(encoding="utf-8"))
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_yard.py").read_text(encoding="utf-8")
        man = {e["asset_id"] for e in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        cards = json.loads((ROOT / "assets/standards/depth_cards.json").read_text(encoding="utf-8"))["cards"]
        fac = json.loads((ROOT / "assets/factory/factories.json").read_text(encoding="utf-8"))["factories"]["yard"]
        for aid, it in Y["items"].items():
            self.assertIn(f'"{aid}"', src, aid)
            self.assertIn(aid, man, aid)
            self.assertIn(aid, fac["prefixes"], aid)
            self.assertTrue(any(re.match(m, aid) for c in cards for m in c["match"]), f"{aid} has no depth card")
            self.assertIn(it["source"], Y["_sources"], aid)
            if it["family"] == "deck":
                self.assertLessEqual(it["height_in"] / it["risers"], 7.75, "IRC R311.7.5.1")
                self.assertLessEqual(it["joist_oc_in"], 24, "IRC R507.6")
                self.assertLessEqual(it["height_in"], 30, "a deck over 30 in needs an R312 guard")

    def test_npc_line(self):
        """NPC line (demo town people): every npc_standards item is in the factory ID TABLE, the manifest, the npc registry
        and a depth card; it dresses a real avatar class; the flagger meets MUTCD Part 6 (18 in paddle, 6 in letters,
        sign bottom 6 ft up) and ANSI/ISEA 107 (bands >= 1.38 in wide, at least two)."""
        N = json.loads((ROOT / "assets/standards/npc_standards.json").read_text(encoding="utf-8"))
        A = json.loads((ROOT / "assets/standards/avatar_standards.json").read_text(encoding="utf-8"))
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_npc.py").read_text(encoding="utf-8")
        man = {e["asset_id"] for e in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        cards = json.loads((ROOT / "assets/standards/depth_cards.json").read_text(encoding="utf-8"))["cards"]
        fac = json.loads((ROOT / "assets/factory/factories.json").read_text(encoding="utf-8"))["factories"]["npc"]
        self.assertIn("import build_factory_avatar_body as AVB", src, "R1: NPC bodies come from the avatar line")
        for aid, it in N["items"].items():
            self.assertIn(f'"{aid}"', src, aid)
            self.assertIn(aid, man, aid)
            self.assertIn(aid, fac["products"], aid)
            self.assertTrue(any(re.match(m, aid) for c in cards for m in c["match"]), f"{aid} has no depth card")
            self.assertIn(it["source"], N["_sources"], aid)
            self.assertIn(it["class"], A["classes"], aid)
            if it["family"] == "flagger":
                self.assertGreaterEqual(it["paddle_in"], 18, "MUTCD STOP/SLOW paddle width")
                self.assertGreaterEqual(it["letters_in"], 6, "MUTCD paddle letter height")
                self.assertGreaterEqual(it["sign_bottom_ft"], 6.0, "MUTCD staff height to the sign bottom")
                self.assertGreaterEqual(it["band_w_in"], 1.38, "ANSI/ISEA 107 band width")
                self.assertGreaterEqual(len(it["band_t"]), 2, "ANSI/ISEA 107 Class 2 bands")

    def test_passenger_cars(self):
        """Demo passenger line: every civilian car (unit car, not the police cruiser) has a body style the parametric
        passenger() builder knows, a belt line below its roof, and is unbadged (L2)."""
        Tr = json.loads((ROOT / "assets/standards/transport_standards.json").read_text(encoding="utf-8"))
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_transport.py").read_text(encoding="utf-8")
        cars = {a: v for a, v in Tr["vehicles"].items() if v["unit"] == "car" and a != "fleet_truck_police_cruiser"}
        self.assertGreaterEqual(len(cars), 5)
        for aid, v in cars.items():
            self.assertIn(f'    "{v["body"]}": {{', src, f"{aid}: body style {v['body']} missing from PASSENGER")
            self.assertLess(v["belt_in"], v["height_ft"] * 12 - 12, aid)
            self.assertIn("fictional", v["label"], aid)

    def test_transport_line(self):
        """Transport line (user 2026-12-22): every fleet_ vehicle is in the factory ID TABLE, the manifest and a depth card;
        every axle tire is a standard size; the TRANSPORTATION CODE self-test passes (bridge formula, axle/gross limits,
        393.110/393.130 tiedowns, lift-gate derate, CDL class, legal payload per straight truck); TS module generated."""
        Tr = json.loads((ROOT / "assets/standards/transport_standards.json").read_text(encoding="utf-8"))
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_transport.py").read_text(encoding="utf-8")
        man = {e["asset_id"] for e in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        cards = json.loads((ROOT / "assets/standards/depth_cards.json").read_text(encoding="utf-8"))["cards"]
        for aid, v in Tr["vehicles"].items():
            self.assertIn(f'"{aid}"', src, f"{aid} missing from the transport ID TABLE")
            self.assertIn(aid, man, aid)
            self.assertTrue(any(re.match(m, aid) for c in cards for m in c["match"]), f"{aid} has no depth card")
            for a in v.get("axles", []):
                self.assertIn(a["tire"], Tr["tires"], f"{aid}: {a['tire']}")
            if v["unit"] != "equipment":
                self.assertLessEqual(v["width_in"], Tr["limits"]["width_in"], f"{aid} wider than 102 in")
        for script in ("transport_code.py",):
            r = subprocess.run([sys.executable, str(ROOT / "scripts" / script), "--selftest"], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        r = subprocess.run([sys.executable, str(ROOT / "scripts/gen_standards_ts.py"), "--check"], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout)
        # build detail (user 2026-12-22): cab style per truck, one tread family on all tires, fuel port on every powered
        # unit, storage on every truck, the shared truck-body kit owns fronts / doors / steps (K1)
        self.assertIn("import truck_body as TB", src)
        for aid, v in Tr["vehicles"].items():
            self.assertIn(v.get("tread", "highway_rib"), Tr["tread_families"], aid)
            if v["unit"] in ("straight", "tractor"):
                self.assertIn(v["cab_style"], Tr["cab_styles"], aid)
                self.assertTrue(v["storage"], f"{aid}: no storage compartment")
                self.assertNotEqual(v["fuel"]["type"], "none", aid)
        kit = (ROOT / "blender/scripts/_shared/truck_body.py").read_text(encoding="utf-8")
        for fn in ("def doors(", "def cab_steps(", "def bumper(", "def fuel_tank(", "def compartments(", "def tread("):
            self.assertIn(fn, kit)

    def test_dock_line(self):
        """Forklift + dock line (user 2026-12-22): every forklift / dock product is in the ID TABLE, the manifest and a depth
        card; forklifts expose the operational parts (mast, carriage, forks) the game animates; every procedure step's
        requirements are set by an earlier step; the DOCK CODE self-test passes; the TS module is generated."""
        Dk = json.loads((ROOT / "assets/standards/dock_standards.json").read_text(encoding="utf-8"))
        ids = [*Dk["forklifts"], *[v["id"] for v in Dk["dock"].values() if isinstance(v, dict) and "id" in v]]
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_dock.py").read_text(encoding="utf-8")
        man = {e["asset_id"] for e in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        cards = json.loads((ROOT / "assets/standards/depth_cards.json").read_text(encoding="utf-8"))["cards"]
        for aid in ids:
            self.assertIn(f'"{aid}"', src, f"{aid} missing from the dock ID TABLE")
            self.assertIn(aid, man, aid)
            self.assertTrue(any(re.match(m, aid) for c in cards for m in c["match"]), f"{aid} has no depth card")
        for part in ("Mount_Carriage", "Mount_Mast_Pivot", "Mast_Outer", "Carriage_Plate", "Fork_"):
            self.assertIn(part, src, f"operational forklift part {part}")
        for f in Dk["forklifts"].values():
            self.assertIn(f["power"], Dk["grade_pct"])
            self.assertLessEqual(f["cap_at_max_lift_lb"], f["capacity_lb"])
        r = subprocess.run([sys.executable, str(ROOT / "scripts/dock_code.py"), "--selftest"], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_warehouse_line(self):
        """Warehouse line (user 2026-12-22): every wh_ product is in the ID TABLE, the manifest and a depth card; the
        WAREHOUSE rules self-test passes (classes, beam plaque rating, lift-off, NFPA 13 clearance, aisles, heavy-low);
        EVERY verified catalog product gets a stock location with no rule issue (the rules the game inventory uses)."""
        Wh = json.loads((ROOT / "assets/standards/warehouse_standards.json").read_text(encoding="utf-8"))
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_warehouse.py").read_text(encoding="utf-8")
        man = {e["asset_id"] for e in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        cards = json.loads((ROOT / "assets/standards/depth_cards.json").read_text(encoding="utf-8"))["cards"]
        for aid in Wh["products"]:
            self.assertIn(f'"{aid}"', src, f"{aid} missing from the warehouse ID TABLE")
            self.assertIn(aid, man, aid)
            self.assertTrue(any(re.match(m, aid) for c in cards for m in c["match"]), f"{aid} has no depth card")
        r = subprocess.run([sys.executable, str(ROOT / "scripts/warehouse_code.py"), "--selftest"], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        sys.path.insert(0, str(ROOT / "scripts"))
        import warehouse_code  # noqa: E402
        prods = warehouse_code.catalog_products()
        res = warehouse_code.slot_catalog(prods)
        self.assertEqual(res["issues"], [])
        self.assertEqual(len(res["locations"]), len(prods), "every verified product needs a stock location")

    def test_parallel_lines(self):
        """Rule W5 / OVR-004 (user 2026-12-22): a QA-approved factory gets 3 more lines on the SAME script and gates; held
        factories never get lines; builders save the manifest by lock + merge so side-by-side lines never erase entries."""
        sys.path.insert(0, str(ROOT / "scripts"))
        import plant  # noqa: E402
        fac = plant.staffed_factories()
        reg = json.loads((ROOT / "assets/factory/factories.json").read_text(encoding="utf-8"))["factories"]
        for name, f in reg.items():
            if f.get("hold"):
                self.assertNotIn(name, fac, f"held factory {name} must not be staffed")
        self.assertEqual([r for _, r in plant.LINE_ROLES], ["build", "build", "qa", "improve"])
        src = (ROOT / "scripts/run_catalog_batch.py").read_text(encoding="utf-8")
        self.assertIn("O_EXCL", src)                                       # the manifest lock
        self.assertIn('disk["assets"] = [entry if a["asset_id"] == entry["asset_id"] else a', src)   # merge, not overwrite

    def test_ranch_1950(self):
        """Demo lot N3: the 1950s ranch is a house.py plan (not the old wall-slice file) and passes house.issues() as built in
        1955 - slab on grade, panel in the garage, no smart devices, era-swapped devices, nothing newer than the decade (ERA1)."""
        sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
        import house  # noqa: E402
        R = house.load("ranch_1950")
        self.assertEqual(R.issues(), [])
        self.assertEqual((R.decade, R.code_mode, list(R.levels)), (1950, "as_built", ["L1"]))
        self.assertEqual(R.base_level(), "L1")
        devs = {d["product"] for d in R.electrical()["devices"]}
        self.assertIn("elec_receptacle_2prong_e1950", devs)
        self.assertFalse({"elec_receptacle_duplex_15", "elec_smoke_alarm"} & devs)
        self.assertTrue(R.garage_fit("compact_sedan")["fits"])
        town = json.loads((ROOT / "assets/demo/demo_town.json").read_text(encoding="utf-8"))
        self.assertIn('"lot": "N3", "house": "ranch_1950"', json.dumps(town))

    def test_starter_home(self):
        """Starter Home (user 2026-12-22): the house file passes every rule the plant and game share - uniform rooms (U1-U4),
        building code (egress, garage separation, alarms, stairs, exterior equipment), NKBA kitchen, placement clearances,
        NEC switching (3-way pairs at stairs and hall ends), every MEP terminal traced end to end, vehicles fit the garage,
        and the smart home reacts to claps, motion, leaks, sunset and scenes."""
        sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
        import house  # noqa: E402
        H = house.load("starter_home")
        self.assertEqual(H.issues(), [])
        st = {s["id"]: s for s in H.stairs()}
        self.assertEqual((st["st_main"]["risers"], st["st_main"]["treads"]), (16, 15))
        for s in st.values():
            self.assertLessEqual(s["riser_in"], 7.75)
            self.assertTrue(24 <= s["two_r_t"] <= 25.5)
        tri = H.kitchen()["triangle"]
        self.assertTrue(all(4 <= tri[k] <= 9 for k in ("sink_range", "sink_fridge", "range_fridge")))
        T = H.trace()
        self.assertTrue(T and all(t["ok"] for t in T))
        for sysname in ("electrical", "plumbing", "gas", "hvac", "irrigation"):
            self.assertTrue(any(t["system"] == sysname for t in T), sysname)
        E = H.electrical()
        kinds = {d.get("sw_type") for d in E["devices"] if d["kind"] == "switch"}
        self.assertTrue({"single_pole", "three_way", "four_way", "dimmer", "motion", "clap"} <= kinds)
        self.assertTrue(all(d.get("neutral") for d in E["devices"] if d["kind"] == "switch"))
        self.assertEqual([house.switch_network(["three_way", "three_way"], [a, b]) for a in (0, 1) for b in (0, 1)], [True, False, False, True])
        self.assertEqual(house.switch_network(["three_way", "four_way", "three_way"], [1, 1, 0]), True)
        for plat in ("compact_sedan", "midsize_bof_suv", "golf_car_fleet_2p"):
            self.assertTrue(H.garage_fit(plat)["fits"], plat)
        self.assertEqual(H.install_method("wiring", "finished"), "nm_cable_concealed")
        H.occupancy = "industrial"
        self.assertTrue(H.install_method("wiring", "finished").endswith("exposed"))
        H.occupancy = "residential"
        sh = house.SmartHome(H)
        self.assertTrue(sh.clap("l2_kid_a", [0.0, 0.5]))
        self.assertTrue(sh.state["lamp_kid_a"]["on"])
        self.assertFalse(sh.clap("l2_kid_a", [0.0, 1.6]))
        sh.event("motion_pantry", "motion")
        sh.advance(6)
        self.assertEqual(sh.log[-1][2], "turn_off")
        sh.event("leak_washer", "wet")
        self.assertFalse(sh.state["water_shutoff"]["open"])
        sh.advance(17 * 60 - sh.now)
        self.assertTrue(sh.state["sw_porch"]["on"])
        sh.voice("good night")
        self.assertEqual((sh.mode, sh.state["lock_front"]["locked"], sh.state["garage_door"]["open"]), ("night", True, False))
        tk = H.takeoff()
        # takeoff splits every product into catalog (built) + to_build; the to_build count shrinks as the plant builds
        self.assertEqual(set(tk["all"]), set(tk["catalog"]) | set(tk["to_build"]))
        self.assertFalse(set(tk["catalog"]) & set(tk["to_build"]))
        self.assertGreater(len(tk["all"]), 150)
        # the game's room map is exported from this exact house (python -c "import house; ...cells()")
        import json as _json
        cells = _json.loads((ROOT / "public/houses/starter_home.cells.json").read_text(encoding="utf-8"))
        self.assertEqual(cells, _json.loads(_json.dumps(house.load("starter_home").cells())))
        # fit_loop: squeeze two rooms until they break rules; the loop finds the wall moves that make the house clean
        F = house.load("starter_home")
        F.move_edge("l2_bath", "front", -1.5)
        F.move_edge("l2_primary", "back", -2.0)
        self.assertTrue(F.issues())
        res = F.fit()
        self.assertTrue(res["ok"], res["remaining"])
        self.assertEqual(F.issues(), [])

    def test_golf_car_line(self):
        """Golf cart (user 2026-12-22): every vehicle sits in its speed class (Z130.1 <= 15, Z135.1 < 20, FMVSS 500 20-25 mph),
        its battery string matches the 48 V system, range and tip angle are inside their bands, four tires carry the GVWR,
        the seat height and wheel-well clearance hold, an LSV carries every FMVSS 500 item; the factory declares its ids."""
        sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
        import golf_car  # noqa: E402
        S = golf_car.spec()
        B = S["bands"]
        self.assertAlmostEqual(golf_car.tire("205/50-10")["od_in"], 10 + 2 * 205 * 0.5 / 25.4)
        self.assertEqual(golf_car.tire("18x8.50-8")["rim_in"], 8)
        for vid in golf_car.VEHICLES:
            r = golf_car.report(vid)
            self.assertTrue(r["speed_ok"], vid)
            self.assertTrue(r["voltage_ok"], f"{vid} bank {r['bank_v']} V")
            lo, hi = B["range_mi"]
            self.assertTrue(lo <= r["range_mi"] <= hi, f"{vid} range {r['range_mi']:.1f}")
            self.assertGreaterEqual(r["tip_deg"], B["tip_angle_min_deg"], vid)
            self.assertGreaterEqual(r["tire_reserve"], B["tire_reserve_min"], vid)
            self.assertLessEqual(r["load_lb"], r["gvwr_lb"], vid)
            lo, hi = B["seat_h_in"]
            self.assertTrue(lo <= r["seat_h_in"] <= hi, vid)
            self.assertGreaterEqual(r["wheel_well_clear_in"], B["wheel_well_clearance_in"], vid)
            if r["class"] == "lsv":
                self.assertEqual(r["lsv_missing"], [], vid)
                self.assertLess(r["gvwr_lb"], 3000)                           # FMVSS 500 LSV ceiling
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_golf_car.py").read_text(encoding="utf-8")
        man = {a["asset_id"] for a in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        ids = set(re.findall(r'"(golf_(?:car|battery|wheel)_[a-z0-9_]+)"', src))
        self.assertEqual(len(ids), 10)
        for aid in ids:
            self.assertIn(aid, man)
            self.assertTrue(batch.script_declares_asset(src, aid), aid)

    def test_avatar_body_line(self):
        """Night backlog 'avatar_body' (kids game): proportions in head-heights per class, arm span band, seam rings that
        match on both parts (same centre/radii/vertex count AND skin weights, so bends never open a gap), every weight on a
        UAL1 bone the retargeter knows, one skin material, smooth no-bulge / no-fold envelope (non-anatomical mannequin),
        fit-cage layers that clear each other, cover masks naming real parts; ids declared + in the manifest."""
        sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
        import avatar_body as AB  # noqa: E402
        S = AB.spec()
        B = S["bands"]
        ual = set(re.findall(r"^\s+(\w+): '", (ROOT / "src/engine/animationRetargeter.ts").read_text(encoding="utf-8"), re.M))
        bones = {b for b in S["bones"] if not b.startswith("_")}
        self.assertTrue(ual <= bones, f"skeleton misses UAL bones {ual - bones}")
        self.assertEqual(set(AB.classes()), {"classic_a", "classic_b", "petite", "kid"})
        for c in AB.classes():
            r = AB.report(c)
            self.assertAlmostEqual(r["heads"], S["classes"][c]["heads"], delta=S["classes"][c]["heads"] * B["head_height_ratio_tol"], msg=c)
            lo, hi = B["arm_span_over_height"]
            self.assertTrue(lo <= r["arm_span_ratio"] <= hi, f"{c} arm span {r['arm_span_ratio']:.3f}")
            self.assertTrue(r["fold_free"], c)
            self.assertLessEqual(r["max_bulge"], S["safety"]["max_section_bulge"], c)
            F = AB.frame(c)
            for pid in AB.part_ids():
                p = AB.part(c, pid)
                for t in (0.0, 0.5, 1.0):
                    w = AB.weight_at(p, t)
                    self.assertAlmostEqual(sum(w.values()), 1.0, places=6, msg=f"{c} {pid}")
                    self.assertTrue(set(w) <= bones, f"{c} {pid} weights off-skeleton {set(w) - bones}")
            for seam, (a, b) in AB.PAIRED.items():
                sides = ("",) if seam in ("head_base", "neck", "waist") else ("_l", "_r")
                for sd in sides:
                    name = seam + sd
                    pa = AB.part(c, a + sd)
                    pb = AB.part(c, f"hand_four{sd}" if b == "hand" else b + sd)
                    ea, eb = pa["seams"].get(name), pb["seams"].get(name)
                    self.assertTrue(ea and eb, f"{c} {name} not on both parts")
                    sa = pa["sections"][0 if ea == "start" else -1]
                    sb = pb["sections"][0 if eb == "start" else -1]
                    ring_a = AB.ring_points(sa["c"], sa["axis"], sa["rx"], sa["ry"], sa["n"], F["ring"])
                    ring_b = AB.ring_points(sb["c"], sb["axis"], sb["rx"], sb["ry"], sb["n"], F["ring"])
                    key = lambda pts: sorted(tuple(round(x, 4) for x in q) for q in pts)  # noqa: E731
                    self.assertEqual(key(ring_a), key(ring_b), f"{c} {name} ring mismatch")
                    wa, wb = AB.weight_at(pa, 0.0 if ea == "start" else 1.0), AB.weight_at(pb, 0.0 if eb == "start" else 1.0)
                    self.assertEqual({k: round(v, 6) for k, v in wa.items()}, {k: round(v, 6) for k, v in wb.items()}, f"{c} {name} weights")
                    for style in AB.HAND_STYLES if b == "hand" else ():
                        hs = AB.part(c, f"hand_{style}{sd}")["sections"][0]
                        self.assertEqual(key(AB.ring_points(hs["c"], hs["axis"], hs["rx"], hs["ry"], hs["n"], F["ring"])), key(ring_a))
        layers = [AB.cage(k) for k in ("base", "mid", "outer")]
        self.assertGreater(layers[0]["offset_ft"], 0)
        for lo_, hi_ in zip(layers, layers[1:]):
            self.assertGreaterEqual(hi_["offset_ft"] - lo_["offset_ft"], lo_["thickness_ft"], f"{hi_['layer']} does not clear {lo_['layer']}")
        names = set(AB.part_ids()) | {f"hand_{s}" for s in ("l", "r")}
        for slot, parts in S["cover_masks"].items():
            if slot.startswith("_"):
                continue
            for pid in parts:
                self.assertTrue(pid in names or any(n.startswith(pid.rsplit("_", 1)[0]) for n in names), f"{slot}: {pid}")
        self.assertEqual(S["skin_material"], "Mat_Avatar_Skin")                # the existing recolor slot
        man = {a["asset_id"] for a in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_avatar_body.py").read_text(encoding="utf-8")
        ids = [f"ava_{c}_{p}" for c in AB.classes() for p in AB.part_ids()]
        ids += [f"ava_cage_{c}_{k}" for c in AB.classes() for k in ("base", "mid", "outer")]
        ids += [f"ava_body_{c}" for c in AB.classes()] + ["ava_ear_round", "ava_ear_pointed"]
        self.assertEqual(len(ids), 98)
        for aid in ids:
            self.assertIn(aid, man)
            self.assertTrue(batch.script_declares_asset(src, aid), aid)

    def test_sporting_goods_line(self):
        """Night backlog 'sporting_goods': every ball's built diameter gives a circumference (football: long-axis and
        short circumference) inside its regulation band and its mass inside the regulation mass band, plausible density;
        hoops: rim at 10 ft (NFHS) 6 in off the board, board bottom below the rim; goals keep the regulation inside
        opening; bench seat height band; ids declared + in the manifest + balls stocked."""
        sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
        import sport  # noqa: E402
        S = sport.spec()
        B = S["bands"]
        for bid, b in S["balls"].items():
            r = sport.ball(bid)
            lo, hi = b["mass_oz"]
            self.assertTrue(lo <= r["mass_lb"] * 16 <= hi, f"{bid} mass")
            if b["kind"] == "football":
                self.assertTrue(b["long_in"][0] <= r["long_in"] <= b["long_in"][1], bid)
                self.assertTrue(b["long_circ_in"][0] <= r["long_circ_in"] <= b["long_circ_in"][1], f"{bid} long circ {r['long_circ_in']:.2f}")
                self.assertTrue(b["short_circ_in"][0] <= math.pi * r["dia_in"] <= b["short_circ_in"][1], bid)
            else:
                lo, hi = b["circ_in"]
                self.assertTrue(lo - 1e-9 <= r["circ_in_built"] <= hi + 1e-9, f"{bid} circumference {r['circ_in_built']:.2f}")
            self.assertLess(r["density_lb_ft3"], B["ball_density_max_lb_ft3"], bid)
        for hid in S["hoops"]:
            h = sport.hoop(hid)
            self.assertAlmostEqual(h["rim_height_in"], 120, delta=B["rim_height_tol_in"])
            self.assertEqual(h["rim_id_in"], 18)
            self.assertEqual(h["rim_center_out_in"], h["rim_to_board_in"] + 9)
            self.assertLess(h["board_bottom_in"], h["rim_height_in"])
            self.assertGreater(h["board_top_in"], h["rim_height_in"] + 18)
        for gid in S["goals"]:
            g = sport.goal(gid)
            w, hgt = g["inside_in"]
            self.assertGreater(g["outer_in"][0], w)
            self.assertGreater(g["outer_in"][2], hgt)
        self.assertEqual(S["goals"]["soccer_full"]["inside_in"], [288, 96])          # IFAB Law 1: 8 yd x 8 ft
        for bid in S["benches"]:
            lo, hi = B["bench_seat_h_in"]
            self.assertTrue(lo <= sport.bench(bid)["seat_h_in"] <= hi, bid)
        man = {a["asset_id"] for a in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        src = (ROOT / "blender/scripts/phase12_vehicles/build_factory_sporting_goods.py").read_text(encoding="utf-8")
        ids = sport.product_ids()
        self.assertEqual(len(ids), 20)
        for aid in ids:
            self.assertIn(aid, man)
            self.assertTrue(batch.script_declares_asset(src, aid), aid)
        store = json.loads((ROOT / "assets/plant/stores/hearthway_supercenter.json").read_text(encoding="utf-8"))
        self.assertTrue({a for a in ids if a.startswith("sport_ball_")} <= set(store["departments"]["sporting_goods"]["products"]))

    def test_street_town_line(self):
        """Night backlog 'street_town': MUTCD sign sizes (STOP flat-to-flat 30/36, YIELD side 36, W11-2 diamond side 30)
        mounted with the bottom >= 7 ft (2A.18 urban) and the post cut at the sign top; hydrant outlets >= 18 in above
        grade and the NFPA 291 class follows flow; bollards 36-48 in; streetlight mounting heights in the IES bands;
        ids declared + in the manifest."""
        sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
        import street  # noqa: E402
        S = street.spec()
        B = S["bands"]
        self.assertAlmostEqual(street.sign("stop_30")["flat_to_flat_in"], 30, places=6)
        self.assertAlmostEqual(street.sign("stop_36")["flat_to_flat_in"], 36, places=6)
        self.assertAlmostEqual(street.extent("yield_36")[0], 36, places=6)
        self.assertAlmostEqual(street.extent("ped_crossing_30")[0], 30 * math.sqrt(2), places=6)
        for sid in S["signs"]:
            s = street.sign(sid)
            self.assertGreaterEqual(s["bottom_in"], S["mounting"]["urban_min_ft"] * 12, sid)
            self.assertLess(s["post_above_in"], s["top_in"], sid)
            self.assertIn(s["bg"], S["colors"])
        for hid in S["hydrants"]:
            h = street.hydrant(hid)
            self.assertGreaterEqual(min(h["hose_outlet_height_in"], h["pumper_outlet_height_in"]), B["hydrant_outlet_min_in"], hid)
            self.assertLess(h["hose_outlet_height_in"] + h["hose_nozzle_in"], h["height_in"] - 7.5, hid)   # below the bonnet
        self.assertEqual(street.hydrant_class(1600), "class_aa")
        self.assertEqual(street.hydrant_class(1200), "class_a")
        self.assertEqual(street.hydrant_class(700), "class_b")
        self.assertEqual(street.hydrant_class(300), "class_c")
        for bid in S["bollards"]:
            lo, hi = B["bollard_h_in"]
            self.assertTrue(lo <= street.bollard(bid)["h_in"] <= hi, bid)
        for lid in S["streetlights"]:
            l = street.streetlight(lid)
            lo, hi = B["roadway_mount_ft"] if l["kind"] == "cobra" else B["pedestrian_mount_ft"]
            self.assertTrue(lo <= l["mount_ft"] <= hi, lid)
        man = {a["asset_id"] for a in json.loads((ROOT / "assets/catalog_manifest_phase12.json").read_text(encoding="utf-8"))["assets"]}
        for fac, ids in (("signage", street.signage_ids()), ("street_furniture", street.furniture_ids())):
            src = (ROOT / f"blender/scripts/phase12_vehicles/build_factory_{fac}.py").read_text(encoding="utf-8")
            for aid in ids:
                self.assertIn(aid, man)
                self.assertTrue(batch.script_declares_asset(src, aid), aid)
        wave2 = sum(len(S.get(sec, {})) for sec in street.WAVE2_SECTIONS)   # demo wave 2 street / town line (2026-12-22)
        self.assertEqual(len(street.signage_ids()) + len(street.furniture_ids()), 21 + wave2)
        self.assertGreaterEqual(wave2, 14)
        C = street.item("cone_28in")                               # MUTCD 6K.02 cone height + bands
        self.assertGreaterEqual(C["h_in"], 28)
        self.assertGreaterEqual(street.item("barricade_type3")["h_in"], 60)
        R = street.item("curb_ramp")["ref_data"]                   # ADA 406: ramp + flare slopes come from the SSOT
        self.assertLessEqual(R["running_slope_max"], 1 / 12 + 1e-4)
        self.assertLessEqual(R["flare_slope_max"], 0.1)
        self.assertEqual(street.item("signal_ped_head")["button_h_in"], 42)   # MUTCD 4K / ADA 308 reach

    def test_props_decor_onboarded(self):
        """props_decor line: home props + wall decor builders live with the plant factories and stock the store."""
        sys.path.insert(0, str(ROOT / "scripts"))
        import plant  # noqa: E402
        for name in ("build_factory_home_props.py", "build_factory_decor.py"):
            src = (ROOT / "blender/scripts/phase12_vehicles" / name).read_text(encoding="utf-8")
            self.assertIn("run_builders", src)
        self.assertFalse((ROOT / "blender/scripts/phase7_props").exists())
        self.assertFalse((ROOT / "blender/scripts/phase13_wall_decor").exists())
        tot = plant.store_report("hearthway_supercenter")["totals"]
        self.assertEqual((tot["onboard"], tot["unfilled"]), (0, 0), "store shelves with no source")

    def test_rulebook_and_override_protocol(self):
        """docs/FACTORY_RULES.md catalogue == rules.json; a rule is replaced only after 3 approved, improving proofs."""
        import argparse, contextlib, io, shutil, tempfile  # noqa: E401
        sys.path.insert(0, str(ROOT / "scripts"))
        import factory  # noqa: E402
        book = json.loads(factory.RULES.read_text(encoding="utf-8"))
        self.assertEqual(book["proofs_required"], 3)
        self.assertIn(factory.render_rules_doc(book), factory.RULES_DOC.read_text(encoding="utf-8"),
                      "rule catalogue out of date: python scripts/p12.py rules doc")
        for oid, o in book["overrides"].items():
            if o["status"] == "adopted":
                self.assertGreaterEqual(len({p["asset"] for p in o["proofs"]}), 3, oid)
        tmp = Path(tempfile.mkdtemp())
        old = factory.RULES, factory.RULES_DOC
        try:
            factory.RULES, factory.RULES_DOC = tmp / "rules.json", tmp / "doc.md"
            shutil.copy(old[0], factory.RULES)
            shutil.copy(old[1], factory.RULES_DOC)
            ns = dict(action=None, id=None, rule=None, text=None, metric=None, better=None, why=None, enforced_by=None,
                      asset=None, note=None, area=None, before=None, after=None)
            run = lambda **kw: factory.cmd_rules(argparse.Namespace(**{**ns, **kw}))  # noqa: E731
            with contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(run(action="propose", rule="L3", text="x", metric="m", better="lower"), 1)   # locked
                self.assertEqual(run(action="propose", rule="E3", text="NEW", metric="s", better="lower"), 0)
                oid = max(json.loads(factory.RULES.read_text())["overrides"])
                self.assertEqual(run(action="prove", id=oid, asset="mod_engine_inline4", before=10, after=12), 1)  # worse
                self.assertEqual(run(action="prove", id=oid, asset="mod_engine_inline4", before=10, after=5), 0)
                self.assertEqual(run(action="prove", id=oid, asset="mod_engine_inline4", before=10, after=5), 1)   # repeat
                self.assertEqual(run(action="disprove", id=oid, asset="mod_trans_manual_6spd"), 0)              # reset
                for a in ("mod_engine_inline4", "mod_trans_manual_6spd", "mod_wheel_steelie_work"):
                    self.assertEqual(run(action="prove", id=oid, asset=a, before=10, after=5), 0)
            b = json.loads(factory.RULES.read_text())
            self.assertEqual(b["overrides"][oid]["status"], "adopted")
            self.assertEqual(b["rules"]["E3"]["text"], "NEW")
            self.assertEqual(b["rules"]["E3"]["history"][0]["text"], book["rules"]["E3"]["text"])
            # gap in ids (partial checkout): a new proposal takes max id + 1, never count + 1 (would reuse an id)
            top = max(int(k[4:]) for k in b["overrides"])
            b["overrides"].pop("OVR-001")
            factory.RULES.write_text(json.dumps(b, indent=2) + "\n", encoding="utf-8")
            with contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(run(action="propose", rule="E3", text="GAP", metric="s", better="lower"), 0)
            ids = json.loads(factory.RULES.read_text())["overrides"]
            self.assertEqual(ids[f"OVR-{top + 1:03d}"]["text"], "GAP")
        finally:
            factory.RULES, factory.RULES_DOC = old
            shutil.rmtree(tmp, ignore_errors=True)

    def test_every_asset_has_a_factory(self):
        sys.path.insert(0, str(ROOT / "scripts"))
        import factory  # noqa: E402
        reg = json.loads((ROOT / "assets/factory/factories.json").read_text(encoding="utf-8"))
        ids = [a["asset_id"] for a in json.loads(MANIFEST.read_text(encoding="utf-8"))["assets"]]
        orphans = [a for a in ids if factory.factory_of(a, reg) == "unassigned"]
        self.assertEqual(orphans, [], "new part family -> python scripts/factory.py new <id> --prefix <prefix>")
        for fid, f in reg["factories"].items():
            self.assertTrue(f["audits"], f"factory {fid} has no audits")


@unittest.skipIf(os.environ.get("P12_SKIP_BLENDER") or not Path(BLENDER).is_file(), "Blender 5.3.1 not available")
class BlenderSmoke(unittest.TestCase):
    def test_single_asset_export_and_qa_report(self):
        asset = "base_chassis_car_sedan"
        public_glb = ROOT / "public/models/phase12_vehicles" / f"{asset}.glb"
        before = public_glb.stat().st_mtime_ns if public_glb.exists() else None
        with tempfile.TemporaryDirectory(prefix="p12_smoke_") as tmp:
            tmp = Path(tmp)
            proc = subprocess.run(
                [sys.executable, "scripts/auto_build_loop.py", "--asset", asset,
                 "--blender-bin", BLENDER, "--build-script", str(BUILDER_DIR / "build_vehicles_batch1.py"),
                 "--work-dir", str(tmp / "attempts"), "--built-dir", str(tmp / "built"),
                 "--max-retries", "1", "--vision", "off", "--llm-fix", "off",
                 "--report-out", str(tmp / "qa_report.json")],
                cwd=ROOT, capture_output=True, text=True, timeout=900,
            )
            self.assertEqual(proc.returncode, 0, proc.stdout[-3000:] + proc.stderr[-2000:])
            report = json.loads((tmp / "qa_report.json").read_text(encoding="utf-8"))
            self.assertTrue(QA_KEYS <= report.keys(), QA_KEYS - report.keys())
            self.assertTrue(report["approved"])
            self.assertEqual(report["build"]["rc"], 0)
            self.assertEqual(set(report["renders"]), set(loop.ANGLES))
            for p in report["renders"].values():
                self.assertTrue(Path(p).is_file(), p)
            self.assertEqual(report["framing"]["hidden_colliders"], ["Collider_Box_01"])
            glb = Path(report["glb"]["path"])
            self.assertGreater(glb.stat().st_size, 10_000)

            build_log = (tmp / "attempts" / asset / "attempt_1" / "build.log").read_text(encoding="utf-8")
            self.assertNotIn("DeprecationWarning", build_log)
            self.assertNotIn("Traceback", build_log)
            self.assertEqual(build_log.count("Exported "), 1, "single-asset mode must export exactly one GLB")

            geo = report["geometry"]
            self.assertTrue(geo["exists"])
            self.assertGreaterEqual(geo["verts"], 200)
            self.assertGreaterEqual(geo["smooth_ratio"], 0.8)
            self.assertTrue(batch.materials_ok(geo["materials"]), geo["materials"])
            self.assertEqual(geo["detached_unpaired"], [])
        after = public_glb.stat().st_mtime_ns if public_glb.exists() else None
        self.assertEqual(before, after, "smoke test must not touch the game GLB")


@unittest.skipIf(os.environ.get("P12_SKIP_BLENDER") or not Path(BLENDER).is_file(), "Blender 5.3.1 not available")
class AssemblyLine(unittest.TestCase):
    """Every reference assembly must fit (no gaps/clips at any joint) and pass the factory test line."""

    def _blender(self, script, spec, out):
        return subprocess.run([BLENDER, "--background", "--factory-startup", "--python-exit-code", "1",
                               "--python", str(ROOT / "blender/scripts/audit" / script), "--", str(spec), "--out", str(out)],
                              cwd=ROOT, capture_output=True, text=True, timeout=900)

    def test_assemblies_fit_and_pass_test_line(self):
        with tempfile.TemporaryDirectory(prefix="p12_asm_") as tmp:
            for spec in ASSEMBLIES:
                with self.subTest(assembly=spec.stem):
                    out = Path(tmp) / f"{spec.stem}_fit.json"
                    proc = self._blender("assemble.py", spec, out)
                    rep = json.loads(out.read_text(encoding="utf-8")) if out.is_file() else {}
                    bad = [(s["part"], j["with"], j["status"], j["penetration_ft"], j["gap_ft"])
                           for s in rep.get("steps", []) for j in s.get("joints", []) if j["status"] != "ok"]
                    self.assertTrue(rep.get("ok"), bad or proc.stdout[-2000:] + proc.stderr[-1500:])
                    out2 = Path(tmp) / f"{spec.stem}_line.json"
                    proc = self._blender("test_line.py", spec, out2)
                    rep2 = json.loads(out2.read_text(encoding="utf-8")) if out2.is_file() else {}
                    fails = {k: v.get("reason", "see report") for k, v in rep2.get("stations", {}).items() if not v.get("ok", True)}
                    fails.update({f"{cn}:{k}": v.get("reason", "see report") for cn, c in rep2.get("configs", {}).items()
                                  for k, v in c.items() if isinstance(v, dict) and k != "vehicle" and not v.get("ok", True)})
                    self.assertTrue(rep2.get("complete"), "reference vehicles must be complete so every band gates")
                    self.assertTrue(rep2.get("ok"), fails or proc.stdout[-2000:] + proc.stderr[-1500:])


if __name__ == "__main__":
    unittest.main()
