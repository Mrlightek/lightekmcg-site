from contextlib import closing
import copy
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))

from lightek_intelligence.policy import content_id
from lightek_intelligence.university import University, verify
from lightek_intelligence.university.credentials import verify_transcript

CHUNKS = {"steps": [{"op": "ceil_div", "a": {"ref": 1}, "b": {"ref": 2}}], "outputs": [{"ref": 5}]}
BUDGET = {"steps": CHUNKS["steps"] + [{"op": "mul", "a": {"ref": 1}, "b": {"ref": 3}}],
          "outputs": [{"ref": 5}, {"ref": 6}]}
CAPSTONE = {"steps": BUDGET["steps"] + [{"op": "mul", "a": {"ref": 4}, "b": {"ref": 2}},
                                      {"op": "min", "a": {"ref": 1}, "b": {"ref": 7}},
                                      {"op": "add", "a": {"ref": 0}, "b": {"ref": 8}}],
            "outputs": [{"ref": 5}, {"ref": 6}, {"ref": 9}]}


class Credentials(unittest.TestCase):
    def setUp(self):
        scratch = TemporaryDirectory(prefix="University credential test ")
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name)
        self.ledger = self.root / "learner.sqlite3"
        self.u = University(self.ledger)
        self.u.init()
        self.command = [sys.executable, "-m", "lightek_intelligence", "university"]

    def completed_course(self):
        for target, recipe in (("chunks", CHUNKS), ("budget", BUDGET), ("delivery-capstone", CAPSTONE)):
            entry = self.u.submit("pipeline/" + target, recipe)["attempt"]
            self.u.merge(entry)
        return entry

    def cli(self, *args, rc=0, with_ledger=True):
        options = ["--ledger", str(self.ledger)] if with_ledger else []
        p = subprocess.run([*self.command, *options, *map(str, args)], cwd=STUDIO, capture_output=True, text=True)
        self.assertEqual(p.returncode, rc, p.stderr)
        self.assertEqual(p.stderr, "")
        return json.loads(p.stdout)

    def save(self, document):
        source = self.root / "shared receipt.json"
        source.write_text(json.dumps(document), encoding="utf-8")
        return source

    def test_pending_valid_unknown_and_tampered_reports(self):
        pending = self.u.submit("pipeline/chunks", CHUNKS)
        entry = pending["attempt"]
        result = self.cli("verify-credential", self.save(pending["record"]), rc=1)
        self.assertEqual(result["status"], "pending")
        self.assertTrue(result["hash_verified"])
        merged = self.u.merge(entry)["main"]
        record = self.u.record(entry)
        result = self.cli("verify-credential", self.save(record), "--expected-head", self.u.status()["head"])
        self.assertEqual(result["status"], "valid")
        self.assertTrue(result["anchored"])
        self.assertEqual(result["credential_ledger"]["verified_hash"], merged)
        altered = {**record["credential_ledger"], "verified_hash": "2" * 64}
        result = self.cli("verify-credential", self.save(altered), rc=1)
        self.assertEqual(result["reason"], "receipt_mismatch")
        unknown = {**record["credential_ledger"], "entry_id": "1" * 64}
        self.assertEqual(self.cli("verify-credential", self.save(unknown), rc=1)["status"], "missing")
        wrong_learner = {**record, "learner_ref": "f" * 32}
        self.assertEqual(self.u.verify_credential(wrong_learner)["reason"], "record_mismatch")
        self.assertEqual(self.u.verify_credential(record, "f" * 64)["reason"], "ledger_head_mismatch")

    def test_credential_id_survives_a_mastery_improvement(self):
        slower = copy.deepcopy(CHUNKS)
        slower["steps"] += [{"op": "add", "a": 0, "b": 0}] * 3
        old_attempt = self.u.submit("pipeline/chunks", slower)["attempt"]
        self.u.merge(old_attempt)
        new_attempt = self.u.submit("pipeline/chunks", CHUNKS)["attempt"]
        self.u.merge(new_attempt)
        first = self.u.record(old_attempt)["credential_ledger"]
        latest = self.u.record(new_attempt)["credential_ledger"]
        self.assertEqual(first["credential_id"], latest["credential_id"])
        self.assertNotEqual(first["verified_hash"], latest["verified_hash"])
        self.assertTrue(self.u.verify_credential(first)["valid"])
        self.assertTrue(self.u.verify_credential(latest)["valid"])
        self.u.revoke_credential(first["credential_id"])
        self.assertEqual(self.u.verify_credential(first)["status"], "revoked")
        self.assertEqual(self.u.verify_credential(latest)["status"], "revoked")

    def test_revocation_is_append_only_and_transcript_is_shareable(self):
        attempt = self.completed_course()
        state = self.u.status()
        record = self.u.record(attempt)
        before = self.cli("transcript")
        credentials = {row["kind"]: row["credential_ledger"] for row in before["credentials"]}
        self.assertEqual(len({credentials[name]["credential_id"] for name in ("capstone", "module", "course")}), 3)
        for name in ("capstone", "module", "course"):
            self.assertEqual(self.u.verify_credential(credentials[name])["status"], "valid")
        identifier = record["credential_ledger"]["credential_id"]
        revoke = self.cli("revoke-credential", identifier)
        self.assertEqual(self.cli("revoke-credential", identifier), revoke)
        self.assertEqual(self.u.status()["main"], state["main"])
        stale_claim = self.cli("verify-credential", self.save(record), rc=1)
        self.assertEqual((stale_claim["status"], stale_claim["hash_verified"]), ("revoked", True))
        self.assertEqual(stale_claim["revocation_hash"], revoke["revocation_hash"])
        self.assertEqual(self.u.record(attempt)["credential_ledger"]["status"], "revoked")
        self.assertTrue(self.u.verify_credential(credentials["module"])["valid"])
        self.assertTrue(verify(self.u.export(), self.u.status()["head"])["anchored"])

        after = self.cli("transcript")
        serialized = json.dumps(after)
        for private in (state["learner"], str(self.root), '"recipe"', '"shot_case"', '"entries"', '"evidence"'):
            self.assertNotIn(private, serialized)
        self.assertEqual(self.cli("transcript"), after)
        self.assertTrue(self.cli("verify-transcript", self.save(after))["anchored"])
        self.assertFalse(self.cli("verify-transcript", self.save(after), with_ledger=False)["anchored"])
        self.assertTrue(self.cli("verify-transcript", self.save(after), "--expected-sha256",
                                 after["transcript_sha256"], with_ledger=False)["anchored"])
        self.assertEqual(self.cli("verify-transcript", self.save(before), rc=1)["reason"], "transcript_mismatch")

    def test_transcript_rejects_paths_private_fields_and_tampering(self):
        self.completed_course()
        pristine = self.u.transcript()
        for mutate in (
            lambda data: data["credentials"][0].update(award_ref="../private"),
            lambda data: data.update(password="fixture-private-value"),
            lambda data: data["credentials"][0].update(issued_at="invalid timestamp"),
        ):
            document = copy.deepcopy(pristine)
            mutate(document)
            self.assertEqual(verify_transcript(document)["reason"], "invalid_transcript")
            self.assertNotIn("fixture-private-value", json.dumps(self.cli("verify-transcript", self.save(document), rc=1)))
        tampered = copy.deepcopy(pristine)
        tampered["credentials"][0]["mastery"] = 77
        self.assertEqual(verify_transcript(tampered)["reason"], "transcript_mismatch")
        tampered["transcript_sha256"] = content_id({key: val for key, val in tampered.items() if key != "transcript_sha256"})
        self.assertFalse(verify_transcript(tampered)["anchored"])
        self.assertFalse(verify_transcript(tampered, expected_hash=pristine["transcript_sha256"])["valid"])
        self.assertFalse(verify_transcript(tampered, local=pristine)["valid"])

    def test_verification_replays_hashes_and_hides_raw_inputs(self):
        record = self.u.record(self.completed_course())
        with closing(sqlite3.connect(self.ledger)) as db, db:
            row, stored = db.execute("SELECT seq, record FROM ledger ORDER BY seq DESC LIMIT 1").fetchone()
            event = json.loads(stored)
            event["data"]["raw_credential"] = "fixture-private-value"
            db.execute("UPDATE ledger SET record=? WHERE seq=?", (json.dumps(event), row))
        result = self.cli("verify-credential", self.save(record), rc=1)
        self.assertEqual(result["reason"], "ledger_integrity")
        self.assertNotIn("fixture-private-value", json.dumps(result))
        broken = subprocess.run([*self.command, "--ledger", str(self.ledger), "transcript"], cwd=STUDIO,
                                capture_output=True, text=True)
        self.assertEqual(broken.returncode, 1)
        self.assertEqual(broken.stdout, "")
        self.assertNotIn("fixture-private-value", broken.stderr)
        self.assertNotIn(str(self.root), broken.stderr)
        missing_file = self.cli("verify-credential", self.root / "missing.json", rc=1)
        self.assertEqual(missing_file["reason"], "verification_file_not_found")
        self.assertEqual(University(self.root / "missing.db").verify_credential(record)["reason"], "ledger_not_found")


if __name__ == "__main__":
    unittest.main()
