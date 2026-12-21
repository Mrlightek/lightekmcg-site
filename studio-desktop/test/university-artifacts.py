import copy
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))

from lightek_intelligence.policy import content_id
from lightek_intelligence.university import University, verify
from lightek_intelligence.university.artifact_grader import inspect
from lightek_intelligence.university.artifacts import TARGET
from lightek_intelligence.university.lab_record import validate

FIXTURE = STUDIO / "schemas/fixtures/university-artifacts/build_fixture.py"
spec = importlib.util.spec_from_file_location("university_fixture", FIXTURE)
fixture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixture)


@unittest.skipUnless(shutil.which("node"), "Studio JS artifact grading requires Node")
class ArtifactLab(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.base = Path(temporary.name)
        self.project = self.base / "shot lab"
        fixture.build(self.project)
        self.path = self.base / "learner.sqlite3"
        self.learner = University(self.path)
        self.learner.init()
        for name in ("chunks", "budget"):
            recipe = json.loads((self.project / f"recipes/{name}.json").read_text(encoding="utf-8"))
            attempt = self.learner.submit("pipeline/" + name, recipe)
            self.learner.merge(attempt["attempt"])
        self.main = self.learner.status()["main"]
        self.cli = [sys.executable, "-m", "lightek_intelligence", "university", "--ledger", str(self.path)]

    def command(self, *args):
        output = subprocess.check_output([*self.cli, *map(str, args)], cwd=STUDIO, text=True)
        return json.loads(output)

    def test_draft_repeatability_final_merge_and_honors(self):
        one = self.command("grade-artifacts", self.project, "--preset-mode", "draft")
        two = self.command("grade-artifacts", self.project, "--preset-mode", "draft")
        for record in (one, two):
            validate(record)
            self.assertTrue(record["lab"]["passed"])
            self.assertEqual(record["mastery"], {"score": 100, "threshold": 95, "previous_score": 0,
                                                "delta": 100, "level": "ivy_distinction"})
            self.assertEqual(record["credential_ledger"]["status"], "pending")
        self.assertEqual(one["lab"], two["lab"])
        self.assertEqual(self.main, self.learner.status()["main"])
        with self.assertRaisesRegex(ValueError, "Final"):
            self.learner.merge(one["credential_ledger"]["entry_id"])
        self.assertNotEqual(inspect(self.project, "draft")["stages"]["png"], inspect(self.project, "final")["stages"]["png"])
        graded = self.command("grade-artifacts", self.project, "--preset-mode", "final")
        receipt = graded["credential_ledger"]["entry_id"]
        self.assertTrue(self.command("verify-artifacts", receipt, self.project)["valid"])
        merge = self.command("merge", receipt)
        final = validate(self.command("record", receipt))
        self.assertEqual((final["track"], final["course_id"], final["module_id"]),
                         ("pipeline_systems", "pipeline", "delivery"))
        self.assertEqual(final["credential_ledger"]["target_branch"], "main")
        self.assertEqual(final["credential_ledger"]["status"], "issued")
        self.assertEqual(final["credential_ledger"]["verified_hash"], merge["main"])
        self.assertTrue(any(branch["branch_type"] == "could" and branch["target_ref"] == "pipeline/delivery-honors"
                            for branch in final["branches"]))
        self.assertTrue(self.learner.verify_record(final)["verified_against_ledger"])
        export = self.learner.export()
        self.assertTrue(verify(export, export["head"])["anchored"])

        # A structurally sound record cannot give itself a higher grade by changing stored totals.
        forged = copy.deepcopy(export)
        row = forged["entries"][-2]
        row["data"]["result"]["mastery"] = 99
        row["digest"] = content_id({key: value for key, value in row.items() if key != "digest"})
        with self.assertRaisesRegex(ValueError, "telemetry"):
            verify(forged)

    def test_corrupt_repeat_triggers_remediation_then_can_merge(self):
        repeat = next((self.project / "repeat/frames/final").rglob("*.png"))
        original = repeat.read_bytes()
        repeat.write_bytes(original[:-8])
        failed = validate(self.command("grade-artifacts", self.project, "--preset-mode", "final"))
        self.assertEqual(failed["mastery"]["score"], 80)
        self.assertEqual([check["name"] for check in failed["lab"]["checks"] if not check["passed"]],
                         ["PNG sequence and repeat parity"])
        self.assertFalse(failed["lab"]["passed"])
        self.assertEqual(failed["credential_ledger"]["status"], "pending")
        self.assertTrue(any(row["status"] == "recommended" and row["branch_type"] == "should" for row in failed["branches"]))
        with self.assertRaisesRegex(ValueError, "Mastery"):
            self.learner.merge(failed["credential_ledger"]["entry_id"])
        branch = self.learner.enroll(TARGET)["branch"]
        repeat.write_bytes(original)
        record = self.learner.submit_artifacts(self.project, "final", branch)["record"]
        receipt = record["credential_ledger"]["entry_id"]
        self.learner.merge(receipt)
        self.assertTrue(any(item["status"] == "merged_to_main" for item in self.learner.record(receipt)["branches"]))
        repeat.write_bytes(fixture.png_bytes(36, 64, 187))
        with self.assertRaisesRegex(ValueError, "differ"):
            self.learner.verify_artifacts(receipt, self.project)

    def test_frame_state_and_gimp_files_checked_independently(self):
        state = next((self.project / "frames/draft").rglob("evaluated-frames.json"))
        content = json.loads(state.read_text())
        content["frames"][0]["transition"]["incoming"] = .5
        state.write_text(json.dumps(content))
        (self.project / "masks/nevaeh-head.png").write_bytes(fixture.png_bytes(18, 64, 34))
        observed = inspect(self.project, "draft")
        self.assertIsNone(observed["stages"]["timing"])
        self.assertIsNone(observed["stages"]["raster"])
        self.assertIsNotNone(observed["stages"]["cad"])
        self.assertIsNotNone(observed["stages"]["png"])

    def test_unsafe_inputs_do_not_leak_into_record(self):
        path = self.project / "shot.json"
        shot = json.loads(path.read_bytes())
        shot["gimp"]["assets"][0]["path"] = "../secret-file"
        path.write_text(json.dumps(shot))
        record = validate(self.command("grade-artifacts", self.project, "--preset-mode", "draft"))
        self.assertEqual(record["mastery"]["score"], 0)
        self.assertNotIn("secret-file", json.dumps(self.learner.export()))


if __name__ == "__main__":
    unittest.main()
