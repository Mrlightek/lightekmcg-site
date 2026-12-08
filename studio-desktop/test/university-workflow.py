"""Exercise the public workflow against a scratch University ledger."""

from copy import deepcopy
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))

from lightek_intelligence.contract import validate_report
from lightek_intelligence.university import University, verify
from lightek_intelligence.university.credentials import verify_transcript
from lightek_intelligence.university.lab_record import validate

HONORS = "pipeline/delivery-honors"
CAPSTONE = "pipeline/delivery-capstone"


class WorkflowTest(unittest.TestCase):
    def setUp(self):
        scratch = TemporaryDirectory(prefix="University workflow ")
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name)
        self.ledger = self.root / "private.sqlite3"
        self.u = University(self.ledger)
        self.u.init()
        self.cli = [sys.executable, "-m", "lightek_intelligence", "university", "--ledger", str(self.ledger)]
        self.recipe = self.root / "recipe.json"

    def call(self, *args, error=None):
        run = subprocess.run([*self.cli, *map(str, args)], text=True, capture_output=True, cwd=STUDIO)
        if error:
            self.assertEqual(run.returncode, 1)
            self.assertIn(error, run.stderr)
            self.assertEqual(run.stdout, "")
            return None
        self.assertEqual(run.returncode, 0, run.stderr)
        return json.loads(run.stdout)

    def attempt(self, target, recipe, *options):
        self.recipe.write_text(json.dumps(recipe), encoding="utf-8")
        return self.call("submit", target, self.recipe, "--workflow", *options)

    def bundle(self, value, role, state, branch_type):
        self.assertEqual(validate(value["lab_record"])["credential_ledger"]["target_branch"], "main")
        report = validate_report(value["sme_report"])
        branch = report["branches"][0]
        self.assertEqual((branch["sme_role"], branch["merge_state"]["status"], branch["branch_type"]),
                         (role, state, branch_type))
        self.assertEqual(branch["score_delta"], value["lab_record"]["mastery"]["delta"])
        return branch

    def test_reports_use_graded_checks_and_the_correct_professional_domain(self):
        for target, role in (("graphics/matte", "graphics_lookdev"), ("cad/anchor", "cad_scene"),
                             ("motion/hold", "motion_timing"), ("pipeline/chunks", "render_pipeline")):
            with self.subTest(target=target):
                item = self.attempt(target, {"steps": [], "outputs": [-100000]})
                branch = self.bundle(item, role, "skipped", "should")
                self.assertIn("Accuracy 0/60 (fail)", branch["sme_note"])
                self.assertTrue(item["credential_verification"]["hash_verified"])
                self.assertEqual(item["credential_verification"]["status"], "pending")
                report = deepcopy(item["sme_report"])
                report["rollback"]["command"] = "./rollback.command " + report["rollback"]["snapshot_id"]
                with self.assertRaisesRegex(ValueError, "Invalid rollback command"):
                    validate_report(report)
                report = deepcopy(item["sme_report"])
                report["branches"][0]["branch_name"] = "could/forged"
                with self.assertRaisesRegex(ValueError, "Branch types"):
                    validate_report(report)
                report = deepcopy(item["sme_report"])
                report["branches"][0]["changes"][0]["path"] = "../private"
                with self.assertRaisesRegex(ValueError, "portable"):
                    validate_report(report)

    def test_rollback_of_improvement_preserves_first_award(self):
        self.attempt("pipeline/chunks", {"steps": [], "outputs": [-100000]})
        remediation = self.call("enroll", "pipeline/chunks")["branch"]
        steps = [{"op": "ceil_div", "a": {"ref": 1}, "b": {"ref": 2}}]
        initial = self.attempt("pipeline/chunks", {"steps": steps + [{"op": "add", "a": 0, "b": 0}] * 3,
                                                   "outputs": [{"ref": 5}]}, "--branch", remediation)
        entry = initial["lab_record"]["credential_ledger"]["entry_id"]
        first = self.call("workflow", entry, "--merge", "manual", "--expect-main", initial["main"])
        improvement = self.attempt("pipeline/chunks", {"steps": steps, "outputs": [{"ref": 5}]})
        newer = improvement["lab_record"]["credential_ledger"]["entry_id"]
        accepted = self.call("workflow", newer, "--merge", "manual", "--expect-main", first["main"])
        self.call("rollback", first["main"], "--expect-main", accepted["main"])
        after = self.call("workflow", newer, "--transcript")
        self.assertEqual(after["credential_verification"]["status"], "revoked")
        self.assertEqual(self.u.verify_credential(first["lab_record"])["status"], "valid")
        self.assertEqual(after["transcript"]["credentials"][0]["credential_ledger"]["status"], "issued")
        self.assertEqual(self.u.status()["mastery"]["pipeline/chunks"], first["lab_record"]["mastery"]["score"])

    @unittest.skipUnless(shutil.which("node"), "Studio artifact grading needs Node")
    def test_artifact_remediation_and_opt_in_honors_with_scoped_rollbacks(self):
        fixture = self.root / "handoff fixture"
        subprocess.run([sys.executable, "schemas/fixtures/university-artifacts/build_fixture.py", str(fixture)],
                       cwd=STUDIO, check=True)
        for target in ("chunks", "budget"):
            item = self.call("submit", f"pipeline/{target}", fixture / "recipes" / f"{target}.json")
            self.call("merge", item["attempt"])
        base = self.u.status()["main"]
        frame = next((fixture / "repeat/frames/final").rglob("*.png"))
        contents = frame.read_bytes()
        frame.unlink()
        failed = self.call("grade-artifacts", fixture, "--preset-mode", "final", "--workflow")
        self.bundle(failed, "render_pipeline", "skipped", "should")
        self.assertEqual(failed["lab_record"]["mastery"]["level"], "proficient")
        frame.write_bytes(contents)
        branch = self.call("enroll", CAPSTONE)["branch"]
        staged = self.call("grade-artifacts", fixture, "--preset-mode", "final", "--branch", branch, "--workflow")
        self.bundle(staged, "render_pipeline", "pending_review", "should")
        attempt = staged["lab_record"]["credential_ledger"]["entry_id"]
        self.call("workflow", attempt, "--merge", "manual", "--expect-main", "0" * 64, error="reviewed")
        merged = self.call("workflow", attempt, "--merge", "manual", "--expect-main", base, "--transcript")
        self.bundle(merged, "render_pipeline", "merged", "should")
        self.assertEqual(merged["sme_report"]["rollback"]["snapshot_id"], base)
        self.assertEqual(merged["credential_verification"]["status"], "valid")
        self.assertTrue(verify_transcript(merged["transcript"], local=self.u.transcript())["anchored"])
        self.assertNotIn(self.u.status()["learner"], json.dumps(merged["transcript"]))
        self.assertNotIn(str(fixture), json.dumps(merged))

        honors = self.call("enroll", HONORS)["branch"]
        self.call("policy", "--auto-enroll", "off", "--auto-merge", "on")
        ref = lambda i: {"ref": i}
        ops = [("ceil_div", ref(1), ref(2)), ("mul", ref(1), ref(3)), ("mul", ref(4), ref(2)),
               ("min", ref(1), ref(7)), ("add", ref(0), ref(8))]
        recipe = {"steps": [{"op": op, "a": a, "b": b} for op, a, b in ops],
                  "outputs": [ref(5), ref(6), ref(9)]}
        optional = self.attempt(HONORS, recipe, "--branch", honors)
        self.bundle(optional, "render_pipeline", "pending_review", "could")
        optional_receipt = optional["lab_record"]["credential_ledger"]["entry_id"]
        self.call("workflow", optional_receipt, "--merge", "auto", "--expect-main", merged["main"], error="Could branch")
        self.call("policy", "--auto-enroll", "off", "--auto-merge", "on", "--allow-could")
        elective = self.call("workflow", optional_receipt, "--merge", "auto", "--expect-main", merged["main"])
        result = self.bundle(elective, "render_pipeline", "merged", "could")
        self.assertEqual(result["merge_state"]["mode"], "auto")
        self.call("rollback", base, "--expect-main", merged["main"], error="current merge")
        self.call("rollback", base, "--expect-main", elective["main"], error="exact preceding snapshot")
        restore = self.call("rollback", merged["main"], "--expect-main", elective["main"])
        after = self.call("workflow", optional_receipt, "--transcript")
        self.bundle(after, "render_pipeline", "rolled_back", "could")
        self.assertEqual(after["rollback_receipt"], restore["main"])
        self.assertEqual(after["credential_verification"]["status"], "revoked")
        self.assertEqual(self.u.verify_credential(merged["lab_record"])["status"], "valid")

        self.call("policy", "--auto-enroll", "off", "--auto-merge", "off")
        next_branch = self.call("enroll", HONORS)["branch"]
        next_attempt = self.attempt(HONORS, recipe, "--branch", next_branch)
        replacement = self.call("workflow", next_attempt["lab_record"]["credential_ledger"]["entry_id"],
                                "--merge", "manual", "--expect-main", restore["main"], "--transcript")
        self.assertTrue(verify_transcript(replacement["transcript"])["valid"])
        historical = [item["credential_ledger"]["status"] for item in replacement["transcript"]["credentials"]
                      if item["award_ref"] == HONORS]
        self.assertCountEqual(historical, ["issued", "revoked"])
        self.assertTrue(verify(self.u.export(), self.u.status()["head"])["anchored"])

    def test_should_rollback_preserves_the_snapshot_and_audited_award(self):
        recipe = {"steps": [{"op": "ceil_div", "a": {"ref": 1}, "b": {"ref": 2}}], "outputs": [{"ref": 5}]}
        self.attempt("pipeline/chunks", {"steps": [], "outputs": [-100000]})
        branch = self.call("enroll", "pipeline/chunks")["branch"]
        staged = self.attempt("pipeline/chunks", recipe, "--branch", branch)
        receipt = staged["lab_record"]["credential_ledger"]["entry_id"]
        merged = self.call("workflow", receipt, "--expect-main", staged["main"], "--merge", "manual")
        self.call("rollback", staged["main"], "--expect-main", merged["main"])
        rolled = self.call("workflow", receipt, "--transcript")
        self.bundle(rolled, "render_pipeline", "rolled_back", "should")
        self.assertEqual(rolled["transcript"]["credentials"][0]["credential_ledger"]["status"], "revoked")
        self.assertEqual(self.u.status()["mastery"], {})
        self.assertNotEqual(self.call("enroll", "pipeline/chunks")["branch"], branch)


if __name__ == "__main__":
    unittest.main()
