"""Portable lab records derived from local, replayed University receipts."""

from fractions import Fraction
from functools import lru_cache
import json
from pathlib import Path

from ..contract import safe_path, structural
from ..policy import check, content_id

SCHEMA = Path(__file__).resolve().parents[2] / "schemas" / "lightek-university-lab-record.schema.json"
TRACKS = {"graphics": "graphics_lookdev", "cad": "cad_spatial", "motion": "motion_timing",
          "pipeline": "pipeline_systems", "production": "production_craft"}
BRANCH_STATES = {"open": "active", "merged": "merged_to_main", "reset": "deferred"}
FOCUS = {"remediation": "Practice the assessment's unmet checks.",
         "prerequisite": "Master the required prerequisite.",
         "elective": "Attempt the optional honors or elective build."}
ADVISORY = "Efficiency"


@lru_cache(maxsize=1)
def schema():
    return json.loads(SCHEMA.read_text(encoding="utf-8"))


def tier(score):
    if score >= 95:
        return "ivy_distinction"
    if score >= 80:
        return "proficient"
    if score >= 60:
        return "practitioner"
    return "novice"


def total(rows):
    points = sum(Fraction(str(row["score"])) for row in rows)
    maximum = sum(Fraction(str(row["max_score"])) for row in rows)
    return int(100 * points // maximum)


def validate(record):
    """Validate shape and arithmetic; local ledger attestation is a separate check."""
    structural(record, schema(), "lab_record")
    lab, rating, receipt = (record[key] for key in ("lab", "mastery", "credential_ledger"))
    check(all(safe_path(ref) for ref in (record["course_id"], record["module_id"], lab["lab_id"])),
          "Lab curriculum references must be portable.")
    checks = lab["checks"]
    names = {row["name"] for row in checks}
    check(len(names) == len(checks) and names != {ADVISORY}, "Lab check names must be unique and include a required check.")
    for row in checks:
        check(row["score"] <= row["max_score"], "Lab check exceeds its maximum.")
    score = total(checks)
    expected_pass = score >= rating["threshold"] and all(
        row["passed"] for row in checks if row["name"] != ADVISORY)
    check(rating["score"] == score and rating["level"] == tier(score)
          and Fraction(str(rating["delta"])) == score - Fraction(str(rating["previous_score"])),
          "Lab mastery totals, delta or level do not match the checks.")
    check(lab["passed"] == expected_pass, "Lab outcome does not match the mastery threshold and required checks.")
    names = set()
    for branch in record["branches"]:
        name = branch["branch_name"]
        check(name.startswith(branch["branch_type"] + "/") and name not in names and safe_path(name)
              and safe_path(branch["target_ref"]), "Invalid or duplicate lab branch reference.")
        names.add(name)
    pending = receipt["status"] == "pending"
    check((receipt["credential_id"] is None) == pending, "Lab credential ID does not match its status.")
    if pending:
        check(receipt["verified_hash"] == receipt["entry_id"], "Pending credential must identify its attempt receipt.")
    else:
        check(lab["preset_mode"] == "final" and lab["passed"] and receipt["verified_hash"] != receipt["entry_id"],
              "Credential requires a passing Final attempt and a distinct verification receipt.")
    return record


def evaluated_checks(result, rubric):
    return [
        {"name": "Accuracy", "score": result["accuracy"] * 60 / 100, "max_score": 60,
         "passed": result["accuracy"] >= rubric["accuracy"]},
        {"name": "Reliability", "score": result["reliability"] * 25 / 100, "max_score": 25,
         "passed": result["failed_builds"] == 0 and result["reliability"] >= rubric["reliability"]
         and result.get("shot_passed", True)},
        {"name": ADVISORY, "score": result["efficiency"] * 15 / 100, "max_score": 15,
         "passed": result["operations"] <= rubric["operation_budget"]},
    ]


def branches_for(progress, target, failed):
    lab = progress.catalog.get(target)
    electives = {name for name, other in progress.catalog.assessments.items()
                 if other["course"] == lab["course"] and other["kind"] in ("elective", "honors")
                 and name not in progress.passed and not progress.catalog.missing(name, progress.passed)}
    relevant = {target} | electives
    rows = [{"branch_name": branch["name"], "branch_type": branch["name"].split("/", 1)[0],
             "focus": FOCUS[branch["reason"]], "target_ref": branch["target"],
             "status": BRANCH_STATES[branch["status"]]}
            for branch in progress.branches.values() if branch["target"] in relevant]
    # Keep the recent branch history bounded even when a learner resets often.
    rows = rows[-96:]
    recommended = [("could", name, "elective") for name in sorted(electives)]
    if failed and target not in progress.passed:
        recommended.append(("should", target, "remediation"))
    for prefix, name, reason in recommended:
        if not progress.active_branch(name, prefix):
            rows.append({"branch_name": prefix + "/" + name.replace("/", "-") + "-recommended",
                         "branch_type": prefix, "focus": FOCUS[reason], "target_ref": name, "status": "recommended"})
    return rows[-100:]


def project(progress, receipt):
    check(type(receipt) is str and receipt in progress.attempts, "Unknown University attempt receipt.")
    attempt = progress.attempts[receipt]
    target, result = attempt["target"], attempt["result"]
    lab = progress.catalog.get(target)
    grade = result["mastery"]
    previous = attempt["previous_score"]
    merge = progress.advancements.get(receipt)
    credential = progress.credentials.get(lab["kind"] + ":" + target) if merge else None
    lab_id = target.split("/")[1]
    return validate({
        "schema_version": "1.0.0", "recorded_at": attempt["at"], "learner_ref": progress.learner,
        "track": TRACKS[lab["course"]], "course_id": lab["course"], "module_id": lab["module"].split("/")[1],
        "lab": {"lab_id": lab_id, "title": lab_id.replace("-", " ").title(), "preset_mode": attempt["preset_mode"],
                "passed": result["passed"],
                "checks": result["checks"] if "artifact_evidence" in attempt else evaluated_checks(result, lab["rubric"])},
        "mastery": {"score": grade, "threshold": lab["rubric"]["mastery"], "level": tier(grade),
                    "previous_score": previous, "delta": grade - previous},
        "branches": branches_for(progress, target, not result["passed"]),
        "credential_ledger": {"entry_id": receipt, "target_branch": "main", "status": "issued" if merge else "pending",
                              "credential_id": "ltk-credential-" + credential["receipt"] if credential else None,
                              "verified_hash": merge or receipt},
    })


def verify_projection(progress, record):
    validate(record)
    expected = project(progress, record["credential_ledger"]["entry_id"])
    # Branch routing can change as later events are applied. This command checks the current view.
    check(content_id(record) == content_id(expected), "Lab record differs from the current verified ledger projection.")
    return {"valid": True, "verified_against_ledger": True, "target_branch": "main",
            "entry_id": record["credential_ledger"]["entry_id"]}
