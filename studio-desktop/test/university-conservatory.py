"""Conservatory authoring controls and guarded candidate progression."""

import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))

from lightek_intelligence.university.catalog import Curriculum
from lightek_intelligence.university.credentials import verify_transcript
from lightek_intelligence.university.ledger import University
from lightek_intelligence.university.scoring import mastery
from lightek_intelligence.university.studio import action


class ConservatoryTest(unittest.TestCase):
    def setUp(self):
        root = TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.university = University(Path(root.name) / "university.sqlite3")

    def request(self, name, candidate="creator", **data):
        return action(name, {**data, "candidate": candidate}, self.university)

    def test_studio_controls_compile_to_existing_vm_and_budget(self):
        catalog = Curriculum()
        payload = [(lab["course"], lab["outputs"]) for lab in catalog.assessments.values()]
        program = """
import {studioRecipe} from './web/university-method.mjs';
const payload=JSON.parse(process.argv[1]);
console.log(JSON.stringify(payload.map(([domain, outputs])=>studioRecipe(domain,outputs))));
"""
        encoded = subprocess.check_output(
            ["node", "--input-type=module", "-e", program, json.dumps(payload)], cwd=STUDIO)
        for (key, lab), recipe in zip(catalog.assessments.items(), json.loads(encoded)):
            with self.subTest(lab=key):
                led = mastery(lab, recipe, lab["cases"][0])
                self.assertTrue(led["passed"], led)
                self.assertGreaterEqual(led["mastery"], 95, led)
                budget = lab["rubric"]["operation_budget"]
                self.assertEqual(led["efficiency"], min(100, 100 * budget // max(1, led["operations"])))

    def test_creator_fix_reviewed_main_transcript_and_rollback(self):
        listing = self.request("catalog")
        self.assertIn("graphics/coverage", listing["progress"]["locked"])
        target = "graphics/matte"
        failed = self.request("submit", assessment=target, branch=None, preset="draft",
                              shot_case=[200, 40, 128, 16, 10],
                              recipe={"steps": [], "outputs": [0]})
        self.assertFalse(failed["merged"])
        branch = self.request("enroll", assessment=target)["branch"]
        self.assertTrue(branch.startswith("should/"))
        recipe = {"steps": [
            {"op": "mul", "a": {"ref": 0}, "b": {"ref": 2}},
            {"op": "sub", "a": 255, "b": {"ref": 2}},
            {"op": "mul", "a": {"ref": 1}, "b": {"ref": 6}},
            {"op": "add", "a": {"ref": 5}, "b": {"ref": 7}},
            {"op": "div", "a": {"ref": 8}, "b": 255}],
            "outputs": [{"ref": 9}]}
        submitted = self.request("submit", assessment=target, branch=branch, preset="final",
                                 shot_case=[200, 40, 128, 16, 10], recipe=recipe)
        receipt = submitted["receipt"]
        lesson = self.request("lesson", assessment=target, receipt=receipt)
        with self.assertRaises(ValueError):
            self.request("promote", receipt=receipt, main="0" * 64)
        self.request("promote", receipt=receipt, main=lesson["main"])
        lesson = self.request("lesson", assessment=target, receipt=receipt)
        claim = lesson["review"]["record"]["credential_ledger"]
        self.assertEqual(claim["status"], "issued")
        self.assertTrue(self.university.verify_credential(claim)["valid"])
        self.assertNotIn("graphics/coverage", self.request("progress")["locked"])
        self.assertTrue(verify_transcript(self.request("transcript"))["valid"])
        self.request("rollback", **lesson["rollback"])
        self.assertEqual(self.request("export-record", receipt=receipt)["credential_ledger"]["status"], "revoked")
        self.assertIn("graphics/coverage", self.request("progress")["locked"])
        self.assertEqual(self.request("lesson", assessment=target, receipt=receipt)["rollback"], None)

    def test_engine_switch_uses_guarded_degree_and_separate_transcript(self):
        engine = "engine_li_001"
        catalog = self.request("catalog", engine)
        first = catalog["degree_courses"][0]
        target = first["id"] + "/" + first["lab"]
        graded = self.request("train", engine, assessment=target)
        receipt = graded["lab_record"]["credential_ledger"]["entry_id"]
        lesson = self.request("lesson", engine, assessment=target, receipt=receipt)
        with self.assertRaises(ValueError):
            self.request("merge", engine, receipt=receipt)
        result = self.request("promote", engine, receipt=receipt, main=lesson["main"])
        self.assertEqual(result["post_validation"], "passed")
        self.assertEqual(result["lab_record"]["credential_ledger"]["status"], "issued")
        self.assertTrue(self.request("transcript", engine)["credentials"])
        self.assertEqual(self.request("catalog")["progress"]["mastery"], {})
        self.assertFalse(self.request("transcript")["credentials"])
        promoted = self.request("lesson", engine, assessment=target, receipt=receipt)
        self.request("rollback", engine, **promoted["rollback"])
        self.assertEqual(self.request("export-record", engine, receipt=receipt)["credential_ledger"]["status"], "revoked")


if __name__ == "__main__":
    unittest.main()
