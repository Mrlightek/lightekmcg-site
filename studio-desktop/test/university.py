import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))

from lightek_intelligence.policy import content_id
from lightek_intelligence.store import WorkflowStore
from lightek_intelligence.university import Curriculum, University, verify
from lightek_intelligence.university.scoring import mastery


def ref(index):
    return {"ref": index}


def recipe(ops, outputs):
    return {"steps": [{"op": op, "a": a, "b": b} for op, a, b in ops], "outputs": [ref(i) for i in outputs]}


def builds():
    r = ref
    graphics = [
        ("sub", 255, r(2)), ("mul", r(1), r(5)), ("mul", r(0), r(2)), ("add", r(6), r(7)), ("div", r(8), 255),
        ("mul", r(3), r(4)), ("mul", r(10), 4),  # Catalog capstone uses even dimensions.
    ]
    cad = [("add", r(0), r(1)), ("mul", r(4), 2), ("sub", r(2), r(3)), ("sub", r(7), r(6)),
           ("sub", 0, r(8)), ("max", 0, r(9))]
    motion = [("max", r(0), r(2)), ("min", r(1), r(5)), ("mul", r(6), 2), ("add", r(7), r(3)),
              ("mul", r(3), 2), ("div", r(8), r(9)), ("mul", r(10), r(3)),
              ("sub", r(1), r(4)), ("max", r(0), r(12))]
    pipeline = [("ceil_div", r(1), r(2)), ("mul", r(1), r(3)), ("mul", r(4), r(2)),
                ("min", r(1), r(7)), ("add", r(0), r(8))]
    production = [("sub", r(1), r(0)), ("sub", r(0), r(2)), ("max", 0, r(6)),
                  ("add", r(1), r(2)), ("min", r(3), r(8)), ("mul", r(5), 1000), ("div", r(10), r(4))]
    return {
        "graphics/matte": recipe(graphics[:5], [9]),
        "graphics/coverage": recipe(graphics, [9, 11]),
        "graphics/look-capstone": recipe(graphics + [("div", r(11), 4)], [9, 11, 12]),
        "cad/anchor": recipe(cad[:1], [5]),
        "cad/fit": recipe(cad[:4], [5, 8]),
        "cad/layout-capstone": recipe(cad, [5, 8, 10]),
        "motion/hold": recipe(motion[:2], [6]),
        "motion/snap": recipe(motion[:7], [6, 11]),
        "motion/timing-capstone": recipe(motion, [6, 11, 13]),
        "pipeline/chunks": recipe(pipeline[:1], [5]),
        "pipeline/budget": recipe(pipeline[:2], [5, 6]),
        "pipeline/delivery-capstone": recipe(pipeline, [5, 6, 9]),
        "pipeline/delivery-honors": recipe(pipeline, [5, 6, 9]),
        "production/picture": recipe(production[:1], [5]),
        "production/handles": recipe(production[:5], [5, 7, 9]),
        "production/editorial-capstone": recipe(production, [5, 7, 9, 11]),
    }


class UniversityTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.path = self.root / "university.sqlite3"
        self.catalog = Curriculum()
        self.university = University(self.path, self.catalog)
        self.initial = self.university.init()

    def test_all_rubrics_and_capstones(self):
        self.university.policy(True, True)
        for target, build in builds().items():
            branch = self.university.enroll(target)["branch"] if target.endswith("honors") else None
            result = self.university.submit(target, build, branch)
            self.assertTrue(result["result"]["passed"], (target, result))
            self.assertIsNotNone(result["merged"])
        export = self.university.export()
        self.assertTrue(verify(export, export["head"])["anchored"])
        self.assertFalse(verify(export)["anchored"])
        self.assertEqual(len([item for item in export["credentials"] if item["kind"] == "course"]), 5)
        self.assertEqual(len([item for item in export["credentials"] if item["kind"] == "module"]), 5)
        self.assertEqual(len([item for item in export["credentials"] if item["kind"] == "capstone"]), 5)
        self.assertTrue(any(item["kind"] == "honors" for item in export["credentials"]))

    def test_remediation_reset_and_manual_merge(self):
        first = self.university.enroll("production/picture")
        self.assertEqual(first["target"], "graphics/matte")
        prefix = first["branch"]
        self.assertTrue(prefix.startswith("should/"))
        self.assertEqual(self.university.status()["main"], self.initial["main"])
        with self.assertRaisesRegex(ValueError, "prerequisites"):
            self.university.submit("production/picture", builds()["production/picture"])
        self.university.policy(True, False)
        bad = self.university.submit("graphics/matte", {"steps": [], "outputs": [0]}, prefix)
        self.assertFalse(bad["result"]["passed"])
        self.assertEqual(bad["remediation_branch"], prefix)
        staged = self.university.submit("graphics/matte", builds()["graphics/matte"], prefix)
        self.university.reset(prefix, self.initial["main"])
        with self.assertRaisesRegex(ValueError, "closed"):
            self.university.merge(staged["attempt"])
        self.assertEqual(self.university.status()["main"], self.initial["main"])
        new = self.university.enroll("graphics/matte")
        self.assertIsNone(new["branch"])  # The latest build passed and can be staged afresh.
        winner = self.university.submit("graphics/matte", builds()["graphics/matte"])
        merged = self.university.merge(winner["attempt"])
        self.assertEqual(merged["snapshot"], self.initial["main"])
        with self.assertRaisesRegex(ValueError, "improve"):
            self.university.merge(winner["attempt"])
        self.assertEqual(len(self.university.status()["credentials"]), 1)

    def test_reset_old_practice_preserves_later_main_and_credentials(self):
        practice = self.university.enroll("production/picture")["branch"]
        attempt = self.university.submit("graphics/matte", builds()["graphics/matte"])
        self.university.merge(attempt["attempt"])
        before = self.university.status()
        with self.assertRaisesRegex(ValueError, "recorded base snapshot"):
            self.university.reset(practice, before["main"])
        self.university.reset(practice, self.initial["main"])
        after = self.university.status()
        self.assertEqual(after["main"], before["main"])
        self.assertEqual(after["credentials"], before["credentials"])
        self.assertEqual(after["branches"][0]["status"], "reset")
        export = self.university.export()
        self.assertTrue(verify(export, after["head"])["anchored"])

    def test_integrity_recomputes_scores_even_after_rehashing(self):
        result = self.university.submit("graphics/matte", builds()["graphics/matte"])
        self.university.merge(result["attempt"])
        export = self.university.export()
        damaged = copy.deepcopy(export)
        damaged["entries"][1]["data"]["result"]["mastery"] = 99
        with self.assertRaisesRegex(ValueError, "digest mismatch"):
            verify(damaged)
        entry = damaged["entries"][1]
        entry["digest"] = content_id({key: value for key, value in entry.items() if key != "digest"})
        with self.assertRaisesRegex(ValueError, "telemetry"):
            verify(damaged)
        with self.assertRaisesRegex(ValueError, "trusted head"):
            verify(export, "0" * 64)
        with self.assertRaisesRegex(ValueError, "Unknown recipe"):
            mastery(self.catalog.get("graphics/matte"),
                    {"steps": [{"op": "shell", "a": 0, "b": 0}], "outputs": [0]})

    def test_efficiency_and_build_failure(self):
        lab = self.catalog.get("cad/anchor")
        exact = builds()["cad/anchor"]
        bloated = {**exact, "steps": exact["steps"] + [{"op": "add", "a": 0, "b": 0}] * 31}
        result = mastery(lab, bloated)
        self.assertEqual((result["accuracy"], result["reliability"], result["efficiency"], result["mastery"]),
                         (100, 100, 3, 85))
        result = mastery(lab, {"steps": [{"op": "div", "a": 5, "b": 0}], "outputs": [ref(5)]})
        self.assertEqual(result["failed_builds"], 4)
        self.assertFalse(result["passed"])

    def test_workflow_database_isolated_and_cli_export(self):
        workflow = self.root / "workflow.sqlite3"
        with WorkflowStore(workflow) as store:
            initial = store.main()["commit"]
        with self.assertRaisesRegex(ValueError, "dedicated University"):
            University(workflow).init()
        with WorkflowStore(workflow) as store:
            self.assertEqual(store.main()["commit"], initial)
        cmd = [sys.executable, "-m", "lightek_intelligence", "university"]
        ledger = [*cmd, "--ledger", str(self.path)]
        envelope = self.root / "ledger.json"
        envelope.write_bytes(subprocess.check_output([*ledger, "export"], cwd=STUDIO))
        result = json.loads(subprocess.check_output(
            [*cmd, "verify", str(envelope), "--expected-head", self.initial["head"]], cwd=STUDIO))
        self.assertTrue(result["anchored"])


if __name__ == "__main__":
    unittest.main()
