import copy
from datetime import datetime, timezone
import json
from http.client import HTTPConnection
from pathlib import Path
import subprocess
import sys
import tempfile
from threading import Thread
import unittest
from unittest.mock import patch
from uuid import UUID

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))

from lightek_intelligence.contract import safe_path
from lightek_intelligence.policy import content_id
from lightek_intelligence.store import WorkflowStore
from lightek_intelligence.university import Curriculum, University, verify
from lightek_intelligence.university.lab_record import tier, validate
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


def starter_records(university):
    # Fix demo metadata so the published receipt hashes are reproducible.
    with patch("lightek_intelligence.university.ledger.datetime", wraps=datetime) as clock, patch(
            "lightek_intelligence.university.ledger.uuid4", return_value=UUID(int=0x4C54554E)):
        clock.now.return_value = datetime(2026, 12, 8, 12, tzinfo=timezone.utc)
        university.init()
        build = builds()
        failed = university.submit("graphics/matte", {"steps": [], "outputs": [0]}, preset_mode="draft")
        recovery = university.enroll("graphics/matte")["branch"]
        records = {"should-recommended": failed["record"]}
        for course, assessments in university.catalog.courses.items():
            if course == "production":
                break
            for target in assessments:
                branch = recovery if target == "graphics/matte" else None
                final = university.submit(target, build[target], branch)
                university.merge(final["attempt"])
                if target == assessments[0]:
                    records[course + "-issued"] = university.record(final["attempt"])
                if target == "pipeline/delivery-capstone":
                    records["could-recommended"] = university.record(final["attempt"])
        honors = "pipeline/delivery-honors"
        optional = university.enroll(honors)["branch"]
        final = university.submit(honors, build[honors], optional)
        university.merge(final["attempt"])
        records["could-issued"] = university.record(final["attempt"])
        return records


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
        tracks = set()
        for target, build in builds().items():
            branch = self.university.enroll(target)["branch"] if target.endswith("honors") else None
            result = self.university.submit(target, build, branch)
            self.assertTrue(result["result"]["passed"], (target, result))
            self.assertIsNotNone(result["merged"])
            record = result["record"]
            tracks.add(validate(record)["track"])
            self.assertEqual(record["credential_ledger"]["verified_hash"], result["merged"]["main"])
            if branch:
                self.assertIn("merged_to_main", [row["status"] for row in record["branches"]])
        self.assertEqual(tracks, {"graphics_lookdev", "cad_spatial", "motion_timing", "pipeline_systems",
                                  "production_craft"})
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
        self.assertEqual(self.university.record(staged["attempt"])["branches"][0]["status"], "deferred")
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

    def test_lab_records_manual_and_automatic_progression(self):
        lab = "graphics/matte"
        self.university.policy(True, True)
        failed = self.university.submit(lab, {"steps": [], "outputs": [0]}, preset_mode="draft")
        branch = failed["remediation_branch"]
        self.assertEqual(failed["record"]["branches"][0]["status"], "active")
        practice = self.university.submit(lab, builds()[lab], branch, preset_mode="draft")
        self.assertEqual(practice["record"]["mastery"]["score"], 100)
        self.assertEqual(practice["record"]["credential_ledger"]["status"], "pending")
        with self.assertRaisesRegex(ValueError, "Final attempt"):
            self.university.merge(practice["attempt"])
        self.assertEqual(self.university.status()["main"], self.initial["main"])
        self.university.policy(True, False)
        final = self.university.submit(lab, builds()[lab], branch)
        self.assertEqual(final["record"]["credential_ledger"]["status"], "pending")
        self.university.merge(final["attempt"])
        updated = self.university.record(final["attempt"])
        self.assertEqual(updated["credential_ledger"]["status"], "issued")
        self.assertEqual(updated["branches"][0]["status"], "merged_to_main")
        self.assertTrue(self.university.verify_record(updated)["verified_against_ledger"])
        with self.assertRaisesRegex(ValueError, "differs"):
            self.university.verify_record(final["record"])
        later = self.university.submit(lab, {"steps": [], "outputs": [0]}, preset_mode="draft")["record"]
        self.assertEqual(later["mastery"]["previous_score"], 100)
        self.assertLess(later["mastery"]["delta"], 0)

    def test_record_recommends_remediation_and_honors_before_enrollment(self):
        failed = self.university.submit("graphics/matte", {"steps": [], "outputs": [0]})
        remediation = failed["record"]["branches"][0]
        self.assertEqual((remediation["branch_type"], remediation["status"]), ("should", "recommended"))
        for target, build in builds().items():
            if target.endswith("honors"):
                break
            submission = self.university.submit(target, build)
            self.university.merge(submission["attempt"])
        record = self.university.record(submission["attempt"])
        honors = next(branch for branch in record["branches"] if branch["branch_type"] == "could")
        self.assertEqual(honors["status"], "recommended")
        self.assertEqual(honors["target_ref"], "pipeline/delivery-honors")

    def test_record_validation_tampering_and_tiers(self):
        final = self.university.submit("graphics/matte", builds()["graphics/matte"])
        self.university.merge(final["attempt"])
        valid = self.university.record(final["attempt"])
        for key, field, value in [
            ("mastery", "delta", -10), ("mastery", "level", "novice"),
            ("lab", "preset_mode", "draft"), ("lab", "passed", False),
            ("credential_ledger", "target_branch", "could/example"),
            ("lab", "checks", [{"name": "Accuracy", "score": 2, "max_score": 1, "passed": True}]),
            ("lab", "checks", [{"name": "Accuracy", "score": 0, "max_score": 0, "passed": False}]),
        ]:
            altered = copy.deepcopy(valid)
            altered[key][field] = value
            with self.subTest(key=key, field=field, value=value), self.assertRaises(ValueError):
                validate(altered)
        for key, value in [("branch_name", "main/example"), ("branch_type", "could"),
                           ("status", "merged"), ("target_ref", "../matte")]:
            branch = {"branch_name": "should/matte", "branch_type": "should", "focus": "Practice.",
                      "target_ref": "graphics/matte", "status": "recommended"}
            altered = {**valid, "branches": [{**branch, key: value}]}
            with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                validate(altered)
        for key, value in [("learner_ref", "learner@example.com"), ("track", "production")]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                validate({**valid, key: value})
        altered = copy.deepcopy(valid)
        altered["credential_ledger"]["verified_hash"] = "0" * 64
        validate(altered)
        with self.assertRaisesRegex(ValueError, "differs"):
            self.university.verify_record(altered)
        self.assertEqual([tier(score) for score in (59, 60, 79, 80, 94, 95)],
                         ["novice", "practitioner", "practitioner", "proficient", "proficient", "ivy_distinction"])

    def test_legacy_attempt_replays_as_final(self):
        self.university.submit("graphics/matte", builds()["graphics/matte"])
        export = self.university.export()
        entry = export["entries"][-1]
        del entry["data"]["preset_mode"]
        entry["digest"] = export["head"] = content_id({key: value for key, value in entry.items() if key != "digest"})
        self.assertTrue(verify(export, export["head"])["anchored"])

    def test_lab_record_cli(self):
        command = [sys.executable, "-m", "lightek_intelligence", "university"]
        ledger = [*command, "--ledger", str(self.path)]
        submission = json.loads(subprocess.check_output([
            *ledger, "submit", "graphics/matte", "schemas/fixtures/university-matte-recipe.json",
            "--preset-mode", "draft"], cwd=STUDIO))
        record_path = self.root / "record.json"
        record_path.write_bytes(subprocess.check_output([*ledger, "record", submission["attempt"]], cwd=STUDIO))
        self.assertEqual(json.loads(record_path.read_bytes()), submission["record"])
        for cli, action, verified in [(command, "validate-record", False), (ledger, "verify-record", True)]:
            result = json.loads(subprocess.check_output([*cli, action, str(record_path)], cwd=STUDIO))
            self.assertTrue(result["valid"])
            self.assertEqual(result["verified_against_ledger"], verified)

    def test_starter_catalog_reads_live_curriculum(self):
        cmd = [sys.executable, "-m", "lightek_intelligence", "university", "catalog", "--starter"]
        catalog = json.loads(subprocess.check_output(cmd, cwd=STUDIO))
        self.assertEqual(catalog["curriculum_sha256"], self.catalog.digest)
        self.assertEqual([track["track"] for track in catalog["tracks"]],
                         ["graphics_lookdev", "cad_spatial", "motion_timing", "pipeline_systems"])
        for track in catalog["tracks"]:
            self.assertEqual([lesson["assessment"] for lesson in track["assessments"]],
                             self.catalog.courses[track["course_id"]])
            for lesson in track["assessments"]:
                assessment = self.catalog.get(lesson["assessment"])
                self.assertEqual(track["module_id"], assessment["module"])
                self.assertEqual(lesson["prerequisites"], list(assessment["assessments_required"]))
                self.assertEqual(lesson["evaluation"]["rubric"], assessment["rubric"])
                self.assertTrue(all(safe_path(path) for path in lesson["practice_artifacts"]))
        honors = catalog["shared_honors"]
        self.assertEqual(honors["prerequisites"], self.catalog.missing(honors["assessment"], {}))
        production = catalog["production_bridge"]
        capstone = production["assessments"][-1]
        self.assertEqual(production["requires_courses"], self.catalog.get(capstone)["courses_required"])
        self.assertEqual(production["assessments"], self.catalog.courses["production"])
        for row in catalog["tiers"]:
            for score in range(row["min_score"], row["max_score"] + 1):
                self.assertEqual(tier(score), row["name"])

    def test_starter_records_reproduce_exact_receipts(self):
        demo = University(self.root / "starter.sqlite3")
        records = starter_records(demo)
        fixture = STUDIO / "schemas" / "fixtures" / "university-starter"
        self.assertEqual(set(records), {path.stem for path in fixture.glob("*.json")})
        for name, record in records.items():
            with self.subTest(name=name):
                self.assertEqual(record, json.loads((fixture / (name + ".json")).read_text(encoding="utf-8")))
                validate(record)
                if name.endswith("-issued"):
                    self.assertTrue(demo.verify_record(record)["verified_against_ledger"])
        self.assertEqual(records["should-recommended"]["branches"][0]["status"], "recommended")
        self.assertEqual(records["graphics-issued"]["branches"][0]["status"], "merged_to_main")
        self.assertEqual(records["could-recommended"]["branches"][0]["status"], "recommended")
        self.assertEqual(records["could-issued"]["branches"][0]["status"], "merged_to_main")
        self.assertTrue(verify(demo.export(), demo.status()["head"])["anchored"])

    def test_studio_api_captures_grades_and_merges_actual_shot(self):
        import studio
        from lightek_intelligence.university.studio import action

        target = "motion/hold"
        with patch.object(studio, "university_action", lambda name, data: action(name, data, self.university)), studio.ThreadingHTTPServer(
                ("127.0.0.1", 0), studio.StudioHandler) as server:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            connection = HTTPConnection("127.0.0.1", server.server_port, timeout=5)
            try:
                origin = f"http://127.0.0.1:{server.server_port}"
                headers = {"Origin": origin, "X-Studio-Token": studio.TOKEN}

                def request(endpoint, payload, authenticated=True):
                    connection.request("POST", "/api/university/" + endpoint, body=json.dumps(payload),
                                       headers=headers if authenticated else {})
                    response = connection.getresponse()
                    return response.status, json.loads(response.read())

                self.assertEqual(request("catalog", {}, False)[0], 403)
                self.assertEqual(request("catalog", {})[0], 200)
                case = [145, 196, 132, 12, 4]
                passing = builds()[target]
                payload = {"assessment": target, "branch": None, "preset": "draft", "recipe": passing,
                           "shot_case": case}
                self.assertEqual(request("submit", {**payload, "shot_case": None})[0], 400)
                self.assertEqual(request("submit", {**payload, "shot_case": [*case[:3], 0, 4]})[0], 400)
                self.assertEqual(request("submit", {**payload, "shot_case": case, "project_path": "/local"})[0], 400)

                status, draft = request("submit", payload)
                self.assertEqual(status, 200)
                self.assertEqual(request("merge", {"receipt": draft["receipt"]})[0], 400)
                _, review = request("lesson", {"assessment": target, "receipt": draft["receipt"]})
                self.assertEqual(review["review"]["shot"]["actual"], [145])
                self.assertEqual(review["review"]["shot"]["expected"], [145])

                # A recipe that passes the pinned cases can still fail on the captured shot.
                misleading = copy.deepcopy(passing)
                misleading["steps"] += [{"op": "min", "a": ref(6), "b": 100}]
                misleading["outputs"] = [ref(7)]
                self.assertTrue(mastery(self.catalog.get(target), misleading)["passed"])
                _, bad = request("submit", {**payload, "preset": "final", "recipe": misleading})
                _, review = request("lesson", {"assessment": target, "receipt": bad["receipt"]})
                self.assertFalse(review["review"]["record"]["lab"]["passed"])
                self.assertFalse(review["review"]["result"]["shot_passed"])
                self.assertEqual(request("merge", {"receipt": bad["receipt"]})[0], 400)
                self.assertEqual(self.university.status()["main"], self.initial["main"])

                _, final = request("submit", {**payload, "preset": "final"})
                status, merged = request("merge", {"receipt": final["receipt"]})
                self.assertEqual(status, 200)
                _, report = request("export-record", {"receipt": final["receipt"]})
                self.assertEqual(report["credential_ledger"]["status"], "issued")
                self.assertEqual(report["credential_ledger"]["verified_hash"], merged["main"])
                exported = self.university.export()
                self.assertTrue(verify(exported, exported["head"])["anchored"])
            finally:
                connection.close()
                server.shutdown()
                thread.join()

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
