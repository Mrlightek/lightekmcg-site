"""Offline end-to-end smoke check for the University artifact grading contract."""

from copy import deepcopy
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

STUDIO = Path(__file__).resolve().parents[2]
FIXTURE = STUDIO / "schemas/fixtures/university-artifacts/build_fixture.py"
CAPSTONE = "pipeline/delivery-capstone"
HONORS = "pipeline/delivery-honors"
GRADER = ("-m", "lightek_intelligence.university.artifact_grader")
CLI = ("-m", "lightek_intelligence", "university")


class SmokeFailure(Exception):
    """A safe, fixed operator diagnostic."""


def check(condition, message):
    if not condition:
        raise SmokeFailure(message)


def command(label, *args, rejection=None):
    try:
        result = subprocess.run([sys.executable, *args], cwd=STUDIO, capture_output=True,
                                encoding="utf-8", errors="replace", timeout=60)
    except (OSError, subprocess.TimeoutExpired):
        raise SmokeFailure(f"{label}: could not complete the Studio command.") from None
    if rejection is not None:
        check(result.returncode == 1 and rejection in result.stderr,
              f"{label}: expected rejection ({rejection}).")
        return None
    check(result.returncode == 0, f"{label}: Studio command exited with status {result.returncode}.")
    if not result.stdout.strip():
        return None
    try:
        return json.loads(result.stdout)
    except ValueError:
        raise SmokeFailure(f"{label}: expected JSON from Studio.") from None


def require_branch(record, kind, target, status):
    rows = [branch for branch in record["branches"] if branch["branch_type"] == kind
            and branch["branch_name"].startswith(kind + "/") and branch["target_ref"] == target
            and branch["status"] == status]
    check(len(rows) == 1, f"Expected one {kind} branch for {target} with status {status}.")
    return rows[0]["branch_name"]


def exercise(work):
    project = work / "shot handoff"
    ledger = ("--ledger", str(work / "smoke.sqlite3"))
    record_path = str(work / "lab-record.json")

    def university(action, *args, rejection=None):
        return command(action, *CLI, *ledger, action, *args, rejection=rejection)

    def validate(record, rejection=None):
        Path(record_path).write_text(json.dumps(record), encoding="utf-8")
        return university("validate-record", record_path, rejection=rejection)

    def grade(preset, points, tier, passed, branch=None):
        selection = ("--branch", branch) if branch else ()
        record = command(f"Grade {preset}", *GRADER, *ledger, str(project), "--preset-mode", preset, *selection)
        check(validate(record)["valid"], "Lab Record schema validation failed.")
        lab, mastery, receipt = record["lab"], record["mastery"], record["credential_ledger"]
        check((record["track"], record["course_id"], record["module_id"], lab["lab_id"])
              == ("pipeline_systems", "pipeline", "delivery", "delivery-capstone"),
              "Unexpected fixture grading target.")
        check(lab["preset_mode"] == preset and lab["passed"] is passed and mastery["score"] == points
              and mastery["threshold"] == 95 and mastery["previous_score"] == 0 and mastery["delta"] == points
              and mastery["level"] == tier, f"Unexpected {preset} mastery; expected {points}/100 ({tier}).")
        check(receipt["target_branch"] == "main" and receipt["status"] == "pending"
              and receipt["credential_id"] is None, "Grade must begin with a pending main receipt.")
        return record

    command("Build two-chunk fixture", str(FIXTURE), str(project))
    university("init")
    for name in ("chunks", "budget"):
        prerequisite = university("submit", f"pipeline/{name}", str(project / "recipes" / f"{name}.json"))
        university("merge", prerequisite["attempt"])
    baseline = university("status")["main"]

    draft = grade("draft", 100, "ivy_distinction", True)
    university("merge", draft["credential_ledger"]["entry_id"], rejection="Final")

    invalid = deepcopy(draft)
    del invalid["credential_ledger"]["target_branch"]
    validate(invalid, rejection="missing or unknown fields")
    invalid = deepcopy(draft)
    invalid["mastery"]["delta"] = 99
    validate(invalid, rejection="mastery totals")

    # Remove required files one at a time while preserving all other positive controls.
    manifest = json.loads((project / "chunks.json").read_text(encoding="utf-8"))
    chunk = min(manifest["chunks"], key=lambda item: item["assembly_order"])
    output = Path(chunk["sequences"]["final"]["directory"])
    name = chunk["sequences"]["final"]["filename_pattern"] % chunk["start_frame"]
    mutations = (
        (project / "repeat" / output / name, 80, "proficient", "PNG sequence and repeat parity"),
        (project / output / "cad/evaluated-frames.json", 60, "practitioner", "JS evaluated frame states"),
        (project / "masks/nevaeh-head.png", 40, "novice", "GIMP layer and mask integrity"),
    )
    removed_checks = set()
    for path, points, tier, missing_check in mutations:
        path.rename(path.with_suffix(".missing"))
        removed_checks.add(missing_check)
        failed = grade("final", points, tier, False)
        check({row["name"] for row in failed["lab"]["checks"] if not row["passed"]} == removed_checks,
              "Missing artifacts affected unexpected rubric checks.")
        require_branch(failed, "should", CAPSTONE, "recommended")
        university("merge", failed["credential_ledger"]["entry_id"], rejection="Mastery")
    check(university("status")["main"] == baseline, "Rejected attempts moved University main.")
    remedy = university("enroll", CAPSTONE)["branch"]
    for path, *_ in mutations:
        path.with_suffix(".missing").rename(path)

    final = grade("final", 100, "ivy_distinction", True, branch=remedy)
    require_branch(final, "should", CAPSTONE, "active")
    entry = final["credential_ledger"]["entry_id"]
    check(university("verify-artifacts", entry, str(project))["valid"], "Artifact receipts could not be replayed.")
    merge = university("merge", entry)
    issued = university("record", entry)
    check(validate(issued)["valid"] and university("verify-record", record_path)["verified_against_ledger"],
          "Issued record failed schema or ledger verification.")
    receipt = issued["credential_ledger"]
    check(receipt["target_branch"] == "main" and receipt["entry_id"] == entry and receipt["status"] == "issued"
          and receipt["verified_hash"] == merge["main"] != baseline and bool(receipt["credential_id"])
          and university("status")["main"] == merge["main"], "Final merge did not issue its main receipt.")
    require_branch(issued, "should", CAPSTONE, "merged_to_main")
    require_branch(issued, "could", HONORS, "recommended")
    honors = university("enroll", HONORS)["branch"]
    enrolled = university("record", entry)
    check(validate(enrolled)["valid"], "Record after honors enrollment failed schema validation.")
    check(require_branch(enrolled, "could", HONORS, "active") == honors,
          "Honors enrollment did not open its recommended branch.")
    check(university("status")["main"] == merge["main"], "Honors enrollment moved University main.")


def main():
    try:
        check(shutil.which("node"), "Install a compatible Node executable on PATH.")
        check(FIXTURE.is_file(), "University smoke fixture builder is missing from Studio resources.")
        with TemporaryDirectory(prefix="lightek-university-") as folder:
            exercise(Path(folder))
    except SmokeFailure as error:
        print(f"University smoke failed: {error}", file=sys.stderr)
        return 1
    except (ValueError, OSError, TypeError, KeyError, AttributeError, StopIteration):
        print("University smoke failed: Fixture files or Studio response are incomplete.", file=sys.stderr)
        return 1
    print("University smoke passed: Draft and Final, schema rejection, four mastery tiers, remediation, honors, and main receipt.")
    return 0
