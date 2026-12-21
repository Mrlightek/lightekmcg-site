import copy
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))

from lightek_intelligence.university import University, verify
from lightek_intelligence.university.credentials import verify_transcript
from lightek_intelligence.university.degree import observations, placement, promote, train
from lightek_intelligence.university.degree_rules import CAPSTONE, DegreeCurriculum, diagnostic, guarded, score
from lightek_intelligence.university.lab_record import validate
from lightek_intelligence.university.workflow import review

TARGETS = ("telemetry/calibration", "routing/branch-gates", "consensus/sme-consensus",
           "integrity/snapshot-safety", CAPSTONE)


class DegreeTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory(prefix="University degree ")
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.catalog = DegreeCurriculum()
        self.ledger = University(self.root / "engine.sqlite3", self.catalog)
        self.initial = self.ledger.init()

    def run_stage(self, index):
        target = TARGETS[index]
        pending = train(self.ledger, target, [])
        receipt = pending["lab_record"]["credential_ledger"]["entry_id"]
        return pending, promote(self.ledger, receipt, pending["main"])

    def test_degree_runs_in_order_and_graduates_with_verified_receipts(self):
        before = placement(self.ledger, [])
        self.assertGreater(before["false_positive"], 0)
        self.assertGreater(before["false_negative"], 0)
        self.assertRegex(self.initial["learner"], r"^engine-[0-9a-f]{32}$")
        with self.assertRaisesRegex(ValueError, "prerequisites"):
            train(self.ledger, CAPSTONE, [])
        for index, target in enumerate(TARGETS):
            pending, delivered = self.run_stage(index)
            first, final = validate(pending["lab_record"]), validate(delivered["lab_record"])
            self.assertEqual((first["track"], first["credential_ledger"]["status"]), ("intelligence_systems", "pending"))
            self.assertEqual(final["credential_ledger"]["status"], "issued")
            self.assertEqual(final["credential_ledger"]["verified_hash"], delivered["main"])
            self.assertEqual(delivered["credential_verification"]["status"], "valid")
            prefix = "could/" if index == 1 or target == CAPSTONE else "should/"
            self.assertTrue(any(branch["branch_name"].startswith(prefix) for branch in first["branches"]))
            numbers = pending["benchmark"]
            if target != CAPSTONE:
                self.assertGreater(numbers["after"], numbers["before"])
            self.assertTrue(self.ledger.verify_credential(final)["valid"])
        after = placement(self.ledger, [])
        self.assertEqual((after["false_positive"], after["false_negative"]), (0, 0))
        self.assertTrue(all(row["passed"] == row["cases"] for row in after["placement"].values()))
        self.assertTrue(verify(self.ledger.export(), self.ledger.status()["head"])["anchored"])
        transcript = self.ledger.transcript()
        self.assertTrue(verify_transcript(transcript, local=self.ledger.transcript())["valid"])
        self.assertTrue(any(row["kind"] == "course" and row["award_ref"] == "intelligence" for row in transcript["credentials"]))
        self.assertNotIn(self.initial["learner"], json.dumps(transcript))
        self.assertNotIn(str(self.root), json.dumps(transcript))

    def test_regression_and_unauthorized_course_changes_are_rejected(self):
        base = self.catalog.initial_rules()
        regression = {**base, "final_gap": 2, "draft_gap": 7}
        self.assertGreater(sum(diagnostic(self.catalog.cases, regression).values()),
                           sum(diagnostic(self.catalog.cases, base).values()))
        self.assertFalse(guarded(self.catalog.cases, base, regression, "telemetry"))
        pending = train(self.ledger, TARGETS[0], [])
        receipt = pending["lab_record"]["credential_ledger"]["entry_id"]
        with self.assertRaisesRegex(ValueError, "degree-promote"):
            self.ledger.merge(receipt)
        with self.assertRaisesRegex(ValueError, "reviewed"):
            promote(self.ledger, receipt, "0" * 64)
        report = review(self.ledger, receipt)["sme_report"]
        self.assertEqual(report["branches"][0]["merge_state"]["status"], "pending_review")
        event = self.ledger.export()["entries"][-1]
        candidate = copy.deepcopy(event["data"]["degree_evidence"])
        candidate["candidate"]["render_vote"] = 3
        with self.assertRaisesRegex(ValueError, "outside"):
            score(self.catalog, TARGETS[0], base, candidate)
        candidate["candidate"] = regression
        with self.assertRaisesRegex(ValueError, "deterministic training"):
            score(self.catalog, TARGETS[0], base, candidate)
        self.assertEqual(self.ledger.status()["main"], self.initial["main"])

    def test_snapshot_rollback_restores_rules_and_revokes_only_new_awards(self):
        _, first = self.run_stage(0)
        _, second = self.run_stage(1)
        with self.assertRaisesRegex(ValueError, "current merge"):
            self.ledger.rollback(self.initial["main"], first["main"])
        restored = self.ledger.rollback(second["snapshot"], second["main"])
        self.assertEqual(restored["main"], self.ledger.status()["main"])
        self.assertEqual(placement(self.ledger, [])["rules"], first["rules"])
        self.assertTrue(self.ledger.verify_credential(first["lab_record"])["valid"])
        self.assertEqual(self.ledger.verify_credential(second["lab_record"])["status"], "revoked")
        self.assertTrue(verify(self.ledger.export(), self.ledger.status()["head"])["anchored"])

    @unittest.skipUnless(shutil.which("node"), "Studio artifact grading requires Node")
    def test_real_fixture_regression_triggers_immediate_restore_in_cli(self):
        handoff = self.root / "sample handoff"
        subprocess.run([sys.executable, "schemas/fixtures/university-artifacts/build_fixture.py", str(handoff)],
                       cwd=STUDIO, check=True)
        human = University(self.root / "person.sqlite3")
        human.init()
        for name in ("chunks", "budget"):
            recipe = json.loads((handoff / "recipes" / f"{name}.json").read_text(encoding="utf-8"))
            human.merge(human.submit("pipeline/" + name, recipe)["attempt"])
        lab = human.submit_artifacts(handoff, "draft")["record"]
        history = observations([lab], human)
        invalid = copy.deepcopy(lab)
        invalid["learner_ref"] = "0" * 32
        with self.assertRaises(ValueError):
            observations([invalid], human)
        pending = train(self.ledger, TARGETS[0], history)
        self.assertEqual(placement(self.ledger, history)["history_cases"], 1)
        self.assertNotIn(lab["learner_ref"], json.dumps(self.ledger.export()))
        png = next((handoff / "repeat/frames/final").rglob("*.png"))
        png.unlink()
        command = [sys.executable, "-m", "lightek_intelligence", "university", "--engine", "--ledger", str(self.ledger.path)]
        receipt = pending["lab_record"]["credential_ledger"]["entry_id"]
        result = subprocess.run([*command, "degree-promote", receipt, "--expect-main", pending["main"],
                                 "--post-handoff", str(handoff)], cwd=STUDIO, text=True, capture_output=True)
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertEqual(result.stderr, "")
        after = json.loads(result.stdout)
        self.assertEqual(after["post_validation"], "handoff_regression")
        self.assertEqual(after["main"], after["rollback"])
        self.assertEqual(after["rules"], self.catalog.initial_rules())
        self.assertEqual(after["credential_verification"]["status"], "revoked")

    def test_main_rules_are_consumed_by_cli(self):
        command = [sys.executable, "-m", "lightek_intelligence", "university", "--engine", "--ledger", str(self.ledger.path)]
        path = self.root / "signals.json"
        path.write_text('["final",3,true]', encoding="utf-8")
        def evaluate():
            return json.loads(subprocess.check_output([*command, "degree-evaluate", "telemetry", str(path)], cwd=STUDIO))
        self.assertEqual(evaluate()["recommendation"], "clear")
        self.run_stage(0)
        self.assertEqual(evaluate()["recommendation"], "should")


if __name__ == "__main__":
    unittest.main()
