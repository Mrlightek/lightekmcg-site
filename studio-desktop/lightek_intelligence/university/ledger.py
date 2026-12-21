"""Append-only University evidence and progression, isolated from Studio workflow refs."""

from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import sqlite3
from uuid import uuid4

from ..policy import DIGEST, check, content_id
from .artifacts import TARGET, score as artifact_score
from .catalog import Curriculum
from .degree_rules import DegreeCurriculum, category as degree_category, score as degree_score
from .credentials import CREDENTIAL_ID, award_by_id, credential_id, read_claim, status as credential_status, transcript, verify_claim
from .lab_record import project, verify_projection
from .scoring import mastery, shot_inputs, shot_review

APP_ID = 0x4C54554E
MAX_EVENTS = 10000
DEFAULT_POLICY = {"auto_enroll": False, "auto_merge": False}
OPTIONAL = ("elective", "honors")


def shape(value, fields):
    check(type(value) is dict and value.keys() == set(fields.split()), "Invalid University record fields.")


def timestamp(value):
    check(type(value) is str and re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z", value),
          "Invalid University timestamp.")
    datetime.fromisoformat(value[:-1] + "+00:00")


class Progress:
    """Replay validates every receipt, including the rubric and all advancement decisions."""
    def __init__(self, curriculum):
        self.catalog = curriculum
        self.degree_rules = curriculum.initial_rules() if isinstance(curriculum, DegreeCurriculum) else None
        self.events = []
        self.learner = None
        self.main = None
        self.policy = dict(DEFAULT_POLICY)
        self.branches = {}
        self.attempts = {}
        self.bridge_calibrations = {}
        self.advancements = {}
        self.merges = {}
        self.attempt_rollbacks = {}
        self.issued_awards = {}
        self.attempt_awards = {}
        self.latest = {}
        self.passed = {}
        self.credentials = {}
        self.revocations = {}

    def apply(self, record):
        shape(record, "seq previous at kind data digest")
        index = len(self.events)
        parent = self.events[-1]["digest"] if index else None
        check(index < MAX_EVENTS and type(record["seq"]) is int and record["seq"] == index
              and record["previous"] == parent and
              record["digest"] == content_id({key: value for key, value in record.items() if key != "digest"}),
              "University ledger order or digest mismatch.")
        timestamp(record["at"])
        kind, data, digest = record["kind"], record["data"], record["digest"]
        if index == 0:
            shape(data, "learner curriculum")
            check(kind == "genesis" and data["curriculum"] == self.catalog.digest
                  and type(data["learner"]) is str and re.fullmatch((r"engine-" if self.degree_rules is not None else "") + r"[a-f0-9]{32}", data["learner"]),
                  "University ledger curriculum or learner mismatch.")
            self.learner, self.main = data["learner"], digest
        elif kind == "policy":
            fields = "auto_enroll auto_merge"
            shape(data, fields + " allow_could" if type(data) is dict and "allow_could" in data else fields)
            check(all(type(value) is bool for value in data.values()), "Invalid University policy flags.")
            self.policy = dict(data)
        elif kind == "enroll":
            shape(data, "name target reason snapshot automatic")
            target = data["target"]
            assessment = self.catalog.get(target)
            latest = self.latest.get(target)
            degree = self.degree_rules is not None
            if degree:
                check(data["reason"] == ("elective" if degree_category(target) == "could" else "prerequisite"),
                      "Degree branch category does not match its course.")
            check(type(data["reason"]) is str and data["reason"] in ("elective", "remediation", "prerequisite"),
                  "Invalid University enrollment reason.")
            elective = data["reason"] == "elective"
            prefix = "could" if elective else "should"
            check(data["name"] == self.branch_name(prefix, target) and data["snapshot"] == self.main
                  and type(data["automatic"]) is bool and (not data["automatic"] or self.policy["auto_enroll"])
                  and not self.active_branch(target, prefix) and not self.catalog.missing(target, self.passed),
                  "Invalid or duplicate University enrollment.")
            if elective:
                check(assessment["kind"] in OPTIONAL or degree, "Only elective, honors, or degree heuristic work uses could branches.")
            elif data["reason"] == "remediation":
                check(latest and (not self.attempts[latest]["result"]["passed"] or latest in self.attempt_rollbacks),
                      "Remediation requires a failed or rolled-back attempt.")
            else:
                check(target not in self.passed, "Prerequisite already mastered.")
            self.branches[data["name"]] = {**data, "status": "open"}
        elif kind == "bridge_calibration":
            from ..bridge_telemetry import lab_record
            shape(data, "evidence lab_record")
            expected = lab_record(data["evidence"], self.learner, recorded_at=record["at"])
            check(content_id(expected) == content_id(data["lab_record"]), "Bridge calibration evidence mismatch.")
            self.bridge_calibrations[digest] = data["lab_record"]
        elif kind == "attempt":
            fields = "target branch result"
            artifacts = type(data) is dict and "artifact_evidence" in data
            degree = type(data) is dict and "degree_evidence" in data
            check(degree == (self.degree_rules is not None), "Degree evidence belongs in the engine learner ledger.")
            fields += " degree_evidence" if degree else " artifact_evidence" if artifacts else " recipe"
            if type(data) is dict:
                for optional in (("preset_mode",) if artifacts or degree else ("preset_mode", "shot_case")):
                    if optional in data:
                        fields += " " + optional
            shape(data, fields)
            preset = data.get("preset_mode", "final")
            check(preset in ("draft", "final"), "Invalid University preset mode.")
            target, branch = data["target"], data["branch"]
            assessment = self.catalog.get(target)
            check(not self.catalog.missing(target, self.passed), "University prerequisites are incomplete.")
            if branch is not None:
                check(type(branch) is str and branch in self.branches
                      and self.branches[branch]["status"] == "open" and self.branches[branch]["target"] == target,
                      "Attempt must use an open branch for this assessment.")
            if assessment["kind"] in OPTIONAL:
                check(branch is not None, "Enroll in an honors or elective branch first.")
            if degree:
                check(branch and branch.startswith(degree_category(target) + "/"), "Attach degree evidence to its branch.")
                result = degree_score(self.catalog, target, self.degree_rules, data["degree_evidence"])
            elif artifacts:
                evidence = data["artifact_evidence"]
                result = artifact_score(evidence, assessment["rubric"]["mastery"])
                check(target == TARGET and evidence["preset_mode"] == preset, "Invalid artifact lab or preset.")
            else:
                case = shot_inputs(assessment, data["shot_case"]) if "shot_case" in data else None
                result = mastery(assessment, data["recipe"], case)
            check(content_id(data["result"]) == content_id(result),
                  "Lab telemetry does not match the evaluated build.")
            self.attempts[digest] = {**data, "at": record["at"], "preset_mode": preset,
                                     "previous_score": self.passed.get(target, 0)}
            self.latest[target] = digest
        elif kind == "merge":
            shape(data, "attempt previous_main automatic awards")
            attempt = self.mergeable(data["attempt"], data["automatic"])
            target, score = attempt["target"], attempt["result"]["mastery"]
            awards = self.catalog.completions(target, self.passed) if target not in self.passed else []
            check(data["previous_main"] == self.main and data["awards"] == awards, "Invalid progression merge.")
            self.merges[digest] = {**data, "previous_score": self.passed.get(target)}
            if self.degree_rules is not None:
                evidence = attempt["degree_evidence"]
                check(evidence["base"] == content_id(self.degree_rules), "Degree candidate is stale.")
                self.merges[digest]["previous_rules"] = self.degree_rules
                self.degree_rules = dict(evidence["candidate"])
            self.main = digest
            self.passed[target] = score
            self.advancements[data["attempt"]] = digest
            for award in awards:
                key = award["kind"] + ":" + award["id"]
                self.credentials[key] = {**award, "mastery": self.award_score(award, score), "at": record["at"],
                                         "receipt": digest, "attempt": data["attempt"]}
                self.issued_awards[credential_id(self.credentials[key])] = self.credentials[key]
            assessment = self.catalog.get(target)
            self.attempt_awards[data["attempt"]] = self.credentials[assessment["kind"] + ":" + target]
            if attempt["branch"]:
                self.branches[attempt["branch"]]["status"] = "merged"
        elif kind == "rollback_merge":
            shape(data, "merge snapshot")
            check(type(data["merge"]) is str and data["merge"] == self.main and data["merge"] in self.merges
                  and data["snapshot"] == self.merges[self.main]["previous_main"],
                  "Rollback requires the current merge and its exact preceding snapshot.")
            merge = self.merges[self.main]
            if self.degree_rules is not None:
                self.degree_rules = merge["previous_rules"]
            receipt = merge["attempt"]
            attempt = self.attempts[receipt]
            target = attempt["target"]
            if merge["previous_score"] is None:
                del self.passed[target]
            else:
                self.passed[target] = merge["previous_score"]
            event = {"at": record["at"], "digest": digest}
            self.attempt_rollbacks[receipt] = event
            for award in merge["awards"]:
                current = self.credentials.pop(award["kind"] + ":" + award["id"])
                self.revocations.setdefault(credential_id(current), event)
            if attempt["branch"]:
                self.branches[attempt["branch"]]["status"] = "reset"
            self.main = digest
        elif kind == "revoke_credential":
            shape(data, "credential_id")
            identifier = data["credential_id"]
            check(type(identifier) is str and CREDENTIAL_ID.fullmatch(identifier)
                  and award_by_id(self, identifier) is not None and identifier not in self.revocations,
                  "Revocation requires an issued main credential.")
            self.revocations[identifier] = {"at": record["at"], "digest": digest}
        elif kind == "reset":
            shape(data, "branch snapshot")
            name = data["branch"]
            branch = self.branches.get(name) if type(name) is str else None
            check(branch and branch["status"] == "open" and branch["snapshot"] == data["snapshot"],
                  "Reset requires an open branch and its recorded base snapshot.")
            branch["status"] = "reset"
        else:
            raise ValueError("Unknown University ledger entry.")
        self.events.append(record)

    def award_score(self, award, score):
        requirement = self.catalog.modules.get(award["id"]) if award["kind"] == "module" else (
            self.catalog.courses.get(award["id"]) if award["kind"] == "course" else None)
        return min(self.passed[item] for item in requirement) if requirement else score

    def branch_name(self, prefix, target):
        return prefix + "/" + target.replace("/", "-") + "-" + str(len(self.events))

    def active_branch(self, target, prefix):
        return next((name for name, branch in self.branches.items() if branch["target"] == target
                     and branch["status"] == "open" and name.startswith(prefix + "/")), None)

    def allows_auto(self, branch):
        return self.degree_rules is None and self.policy["auto_merge"] and (not branch or not branch.startswith("could/")
               or self.policy.get("allow_could", self.policy["auto_merge"]))

    def mergeable(self, receipt, automatic):
        check(type(automatic) is bool and (not automatic or self.policy["auto_merge"]), "Automatic progression is off.")
        check(type(receipt) is str and receipt in self.attempts, "Unknown University attempt receipt.")
        attempt = self.attempts[receipt]
        target = attempt["target"]
        check(receipt not in self.attempt_rollbacks, "Submit a fresh attempt after rollback.")
        check(not automatic or self.allows_auto(attempt["branch"]), "Could branch auto-merge is off.")
        check(attempt["preset_mode"] == "final", "A passing Final attempt is required to merge.")
        check(attempt["result"]["passed"] and not self.catalog.missing(target, self.passed),
              "Mastery and prerequisites are required before merging.")
        check(attempt["result"]["mastery"] > self.passed.get(target, -1), "Attempt does not improve verified mastery.")
        check(attempt["branch"] is None or self.branches[attempt["branch"]]["status"] == "open",
              "This exercise branch is closed.")
        return attempt

    def status(self):
        return {"learner": self.learner, "curriculum_sha256": self.catalog.digest, "main": self.main,
                "head": self.events[-1]["digest"], "policy": self.policy, "branches": list(self.branches.values()),
                "mastery": self.passed, "recent": {
                    lab: {"attempt": receipt, **self.attempts[receipt]["result"]} for lab, receipt in self.latest.items()},
                "credentials": list(self.credentials.values())}


class University:
    def __init__(self, path, curriculum=None):
        self.path = Path(path)
        self.catalog = curriculum or Curriculum()

    def transact(self, operation, *, write=False, initialize=False):
        if initialize:
            self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            try:
                os.close(os.open(self.path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600))
            except FileExistsError:
                pass
        check(self.path.is_file(), "Initialize a separate University database first.")
        location = self.path.resolve().as_uri() + ("?mode=rw" if write else "?mode=ro")
        db = sqlite3.connect(location, uri=True, timeout=5)
        try:
            with db:
                db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
                identity = db.execute("PRAGMA application_id").fetchone()[0]
                if initialize and identity == 0:
                    check(not db.execute("SELECT 1 FROM sqlite_master LIMIT 1").fetchone(),
                          "Choose a dedicated University database.")
                    db.execute("CREATE TABLE ledger (seq INTEGER PRIMARY KEY, record TEXT NOT NULL)")
                    db.execute(f"PRAGMA application_id = {APP_ID}")
                else:
                    check(identity == APP_ID, "Choose a dedicated University database.")
                progress = Progress(self.catalog)
                for row, in db.execute("SELECT record FROM ledger ORDER BY seq"):
                    progress.apply(json.loads(row))

                def append(kind, data):
                    record = {"seq": len(progress.events), "previous": progress.events[-1]["digest"] if progress.events else None,
                              "at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ"), "kind": kind, "data": data}
                    if kind == "bridge_calibration":
                        from ..bridge_telemetry import lab_record
                        record["data"] = {**data, "lab_record": lab_record(data["evidence"], progress.learner,
                                                                          recorded_at=record["at"])}
                    record["digest"] = content_id(record)
                    progress.apply(record)
                    db.execute("INSERT INTO ledger VALUES (?, ?)", (record["seq"], json.dumps(record, separators=(",", ":"))))
                    return record["digest"]

                if not progress.events:
                    check(initialize, "University ledger is missing its initial entry.")
                    prefix = "engine-" if progress.degree_rules is not None else ""
                    append("genesis", {"learner": prefix + uuid4().hex, "curriculum": self.catalog.digest})
                return operation(progress, append)
        finally:
            db.close()

    def init(self):
        return self.transact(lambda p, _: p.status(), write=True, initialize=True)

    def status(self):
        return self.transact(lambda p, _: p.status())

    def policy(self, auto_enroll, auto_merge, allow_could=None):
        data = {"auto_enroll": auto_enroll, "auto_merge": auto_merge}
        if allow_could is not None:
            data["allow_could"] = allow_could
        return self.transact(lambda p, a: a("policy", data), write=True)

    @staticmethod
    def open(progress, append, target, reason, automatic=False):
        prefix = "could" if reason == "elective" else "should"
        branch = progress.active_branch(target, prefix)
        if branch is None:
            branch = progress.branch_name(prefix, target)
            append("enroll", {"name": branch, "target": target, "reason": reason,
                              "snapshot": progress.main, "automatic": automatic})
        return branch

    def enroll(self, target):
        def operation(p, append):
            lab = p.catalog.get(target)
            missing = p.catalog.missing(target, p.passed)
            if missing:
                needed = missing[0]
                return {"branch": self.open(p, append, needed, "prerequisite"), "target": needed}
            latest = p.latest.get(target)
            if latest and (not p.attempts[latest]["result"]["passed"]
                           or (latest in p.attempt_rollbacks and lab["kind"] not in OPTIONAL)):
                return {"branch": self.open(p, append, target, "remediation"), "target": target}
            if lab["kind"] in OPTIONAL:
                return {"branch": self.open(p, append, target, "elective"), "target": target}
            return {"branch": None, "target": target}
        return self.transact(operation, write=True)

    def submit(self, target, recipe, branch=None, *, preset_mode="final", shot_case=None):
        def operation(p, append):
            lab = p.catalog.get(target)
            result = mastery(lab, recipe, shot_case)
            evidence = {"shot_case": shot_case} if shot_case is not None else {}
            return self.record_attempt(p, append, target, branch, preset_mode, result, {"recipe": recipe, **evidence})
        return self.transact(operation, write=True)

    def submit_artifacts(self, root, preset_mode, branch=None):
        from .artifact_grader import inspect
        evidence = inspect(root, preset_mode)

        def operation(p, append):
            result = artifact_score(evidence, p.catalog.get(TARGET)["rubric"]["mastery"])
            return self.record_attempt(p, append, TARGET, branch, preset_mode, result, {"artifact_evidence": evidence})
        return self.transact(operation, write=True)

    def verify_artifacts(self, receipt, root):
        from .artifact_grader import inspect

        def evidence(p, _):
            check(type(receipt) is str and receipt in p.attempts and "artifact_evidence" in p.attempts[receipt],
                  "Choose an artifact attempt receipt.")
            return p.attempts[receipt]["artifact_evidence"]

        expected = self.transact(evidence)
        check(all(expected["stages"].values()), "Only a complete artifact handoff has all stage receipts.")
        check(inspect(root, expected["preset_mode"]) == expected, "Lab artifacts differ from the stored evidence.")
        return {"valid": True, "entry_id": receipt}

    def record_attempt(self, p, append, target, branch, preset_mode, result, evidence):
        receipt = append("attempt", {"target": target, "branch": branch, "preset_mode": preset_mode,
                                     "result": result, **evidence})
        remedy = None
        if p.degree_rules is None and not result["passed"] and p.policy["auto_enroll"] and target not in p.passed:
            remedy = self.open(p, append, target, "remediation", automatic=True)
        merged = None
        if (preset_mode == "final" and result["passed"] and p.allows_auto(branch)
                and result["mastery"] > p.passed.get(target, -1)):
            merged = self.apply_merge(p, append, receipt, automatic=True)
        return {"attempt": receipt, "result": result, "should_enroll": target if not result["passed"] else None,
                "remediation_branch": remedy, "merged": merged, "record": project(p, receipt)}

    def submit_bridge(self, evidence):
        def operation(p, append):
            entry = append("bridge_calibration", {"evidence": evidence})
            return {"receipt": entry, "record": p.bridge_calibrations[entry], "snapshot": p.main}
        return self.transact(operation, write=True, initialize=True)

    def record(self, receipt):
        return self.transact(lambda p, _: project(p, receipt))

    def lesson(self, target, receipt=None):
        def read(progress, _):
            lab = progress.catalog.get(target)
            attempts = [{"receipt": key, "at": attempt["at"], "preset": attempt["preset_mode"],
                         "score": attempt["result"]["mastery"], "passed": attempt["result"]["passed"]}
                        for key, attempt in reversed(tuple(progress.attempts.items())) if attempt["target"] == target][:30]
            selected = receipt or (attempts[0]["receipt"] if attempts else None)
            review = None
            if selected:
                check(type(selected) is str and selected in progress.attempts
                      and progress.attempts[selected]["target"] == target, "Attempt is outside this lesson.")
                attempt = progress.attempts[selected]
                from .workflow import summarize

                review_data = summarize(progress, selected)
                case = attempt.get("shot_case")
                review = {"record": review_data["lab_record"], "merge_blocker": review_data["merge_blocker"],
                          "sme_report": review_data["sme_report"],
                          "result": attempt["result"], "recipe": attempt.get("recipe"),
                          "shot": shot_review(lab, attempt["recipe"], case) if case is not None else None}
                if progress.degree_rules is not None:
                    evidence = attempt["degree_evidence"]
                    review["degree_telemetry"] = {key: evidence[key] for key in ("candidate", "base", "category")}
            merge = progress.merges.get(progress.main)
            rollback = ({"main": progress.main, "snapshot": merge["previous_main"]}
                        if merge and merge["attempt"] == selected else None)
            return {"attempts": attempts, "review": review, "main": progress.main, "rollback": rollback, "requires": progress.catalog.missing(target, progress.passed),
                    "optional": lab["kind"] in OPTIONAL, "main_score": progress.passed.get(target),
                    "branches": [branch for branch in progress.branches.values() if branch["target"] == target
                                 and branch["status"] == "open"]}
        return self.transact(read)

    def verify_record(self, record):
        return self.transact(lambda p, _: verify_projection(p, record))

    def verify_credential(self, document, expected_head=None):
        try:
            claim = read_claim(document)
        except (ValueError, TypeError, OverflowError, RecursionError):
            return credential_status("tampered", "invalid_claim")
        if not self.path.is_file():
            return credential_status("missing", "ledger_not_found")
        def operation(p, _):
            if expected_head is not None and p.events[-1]["digest"] != expected_head:
                return credential_status("tampered", "ledger_head_mismatch")
            result = verify_claim(p, claim)
            if result["hash_verified"] and "credential_ledger" in document:
                expected = project(p, claim["entry_id"])
                if any(document[key] != expected[key] for key in expected if key not in ("branches", "credential_ledger")):
                    return credential_status("tampered", "record_mismatch")
            if result["hash_verified"]:
                result["anchored"] = expected_head is not None
            return result

        check(expected_head is None or (type(expected_head) is str and DIGEST.fullmatch(expected_head)),
              "Expected ledger head must be a lowercase SHA-256 digest.")
        try:
            return self.transact(operation)
        except (ValueError, TypeError, KeyError, OverflowError, RecursionError):
            return credential_status("tampered", "ledger_integrity")
        except (OSError, sqlite3.Error):
            return credential_status("unavailable", "ledger_unreadable")

    def transcript(self):
        return self.transact(lambda p, _: transcript(p))

    def revoke_credential(self, identifier):
        check(type(identifier) is str and CREDENTIAL_ID.fullmatch(identifier), "Invalid credential ID.")

        def operation(p, append):
            existing = p.revocations.get(identifier)
            receipt = existing["digest"] if existing else append("revoke_credential", {"credential_id": identifier})
            return {"status": "revoked", "credential_id": identifier, "revocation_hash": receipt}

        return self.transact(operation, write=True)

    def apply_merge(self, p, append, receipt, automatic=False, *, degree=False):
        check(p.degree_rules is None or degree, "Use degree-promote to validate the rule profile after promotion.")
        attempt = p.mergeable(receipt, automatic)
        target = attempt["target"]
        snapshot = p.main
        awards = p.catalog.completions(target, p.passed) if target not in p.passed else []
        main = append("merge", {"attempt": receipt, "previous_main": snapshot, "automatic": automatic, "awards": awards})
        if p.degree_rules is None and p.policy["auto_enroll"]:
            for aid, lab in p.catalog.assessments.items():
                introduced = any(branch["target"] == aid for branch in p.branches.values())
                if lab["kind"] in OPTIONAL and not introduced and not p.catalog.missing(aid, p.passed):
                    self.open(p, append, aid, "elective", automatic=True)
        return {"main": main, "snapshot": snapshot, "awards": awards}

    def merge(self, receipt):
        return self.transact(lambda p, a: self.apply_merge(p, a, receipt), write=True)

    def reset(self, branch, snapshot):
        return self.transact(lambda p, a: a("reset", {"branch": branch, "snapshot": snapshot}), write=True)

    def rollback(self, snapshot, expected_main):
        def operation(progress, append):
            restored = append("rollback_merge", {"merge": expected_main, "snapshot": snapshot})
            return {"main": restored, "rolled_back": expected_main, "snapshot": snapshot}
        return self.transact(operation, write=True)

    def export(self):
        return self.transact(lambda p, _: {"schema_version": 1, "learner": p.learner,
                                           "curriculum_sha256": p.catalog.digest, "main": p.main,
                                           "head": p.events[-1]["digest"], "entries": p.events,
                                           "credentials": list(p.credentials.values())})


def verify(export, expected_head=None):
    shape(export, "schema_version learner curriculum_sha256 main head entries credentials")
    curriculum = DegreeCurriculum() if isinstance(export["learner"], str) and export["learner"].startswith("engine-") else Curriculum()
    p = Progress(curriculum)
    check(type(export["schema_version"]) is int and export["schema_version"] == 1 and
          export["curriculum_sha256"] == p.catalog.digest and type(export["entries"]) is list and
          1 <= len(export["entries"]) <= MAX_EVENTS, "Invalid University export version or curriculum.")
    for entry in export["entries"]:
        p.apply(entry)
    head = p.events[-1]["digest"]
    check(export["main"] == p.main and export["head"] == head and export["learner"] == p.learner
          and content_id(export["credentials"]) == content_id(list(p.credentials.values())), "University export summary mismatch.")
    if expected_head is not None:
        check(type(expected_head) is str and DIGEST.fullmatch(expected_head) and expected_head == head,
              "University export does not match the trusted head.")
    return {"valid": True, "anchored": expected_head is not None, "head": head, "main": p.main,
            "credentials": len(p.credentials)}
