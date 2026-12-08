"""The portable SME report contract. Reports are evidence, never executable inputs."""

from datetime import datetime, timezone
from decimal import Decimal
import json
from pathlib import Path, PurePosixPath
import re

from .policy import check, content_id, score_delta

SCHEMA_PATH = Path(__file__).resolve().parent.parent / "schemas/lightek-intelligence-sme-report.schema.json"
ROLE = {"graphics": "graphics_lookdev", "cad": "cad_scene", "motion": "motion_timing",
        "render": "render_pipeline"}
SECRET = re.compile(r"(?i)(?<![a-z0-9])(?:sk[-_](?:proj[-_])?|gh[pousr][-_]|github[-_]pat[-_]|xox[baprs][-_]|"
                    r"akia(?=[a-z0-9]{16}))(?:[a-z0-9_-]{8,})|"
                    r"\b(?:authorization|api[-_ ]?key|password|token)\s*[:=]|"
                    r"\bbearer\s+[a-z0-9._-]{8,}|-----BEGIN [A-Z ]*PRIVATE KEY-----")
PORTABLE = re.compile(r"[A-Za-z0-9._/-]+\Z")
RESERVED = re.compile(r"(?i)(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?\Z")
STAMP = re.compile(r"\d{4}-\d{2}-\d{2}[Tt]\d{2}:\d{2}:\d{2}(?:\.(\d+))?([Zz]|[+-]\d{2}:\d{2})\Z")


def number(value):
    if type(value) not in (int, float):
        return False
    return Decimal(str(value)).is_finite()


def structural(value, spec, path):
    """Evaluate the small Draft 2020-12 keyword set used by the bundled schema."""
    types = spec["type"]
    predicates = {"object": lambda x: type(x) is dict, "array": lambda x: type(x) is list,
                  "string": lambda x: type(x) is str, "boolean": lambda x: type(x) is bool,
                  "number": number, "integer": lambda x: type(x) is int, "null": lambda x: x is None}
    check(any(predicates[kind](value) for kind in ([types] if isinstance(types, str) else types)),
          f"{path} has the wrong type.")
    if value is None:
        return
    check("const" not in spec or value == spec["const"], f"{path} has an invalid value.")
    check("enum" not in spec or value in spec["enum"], f"{path} has an invalid value.")
    if type(value) is dict:
        props = spec["properties"]
        check(set(spec["required"]) <= value.keys() <= props.keys(), f"{path} has missing or unknown fields.")
        for name, child in value.items():
            structural(child, props[name], f"{path}.{name}")
    elif type(value) is list:
        check(spec["minItems"] <= len(value) <= spec["maxItems"], f"{path} has an invalid length.")
        for index, child in enumerate(value):
            structural(child, spec["items"], f"{path}[{index}]")
    elif type(value) is str:
        check(spec.get("minLength", 0) <= len(value) <= spec.get("maxLength", 4096),
              f"{path} has an invalid length.")
        check("pattern" not in spec or re.search(spec["pattern"], value), f"{path} has an invalid format.")
        check(not SECRET.search(value), f"{path} cannot contain credentials.")
        if spec.get("format") == "date-time":
            match = STAMP.fullmatch(value)
            check(match, f"{path} must be an RFC 3339 timestamp.")
            fraction, offset = match.groups()
            try:
                normalized = value[:19].upper() + ("." + (fraction + "000000")[:6] if fraction else "")
                normalized += "+00:00" if offset.lower() == "z" else offset
                check(offset.lower() == "z" or (int(offset[1:3]) < 24 and int(offset[-2:]) < 60),
                      f"{path} must be an RFC 3339 timestamp.")
                datetime.fromisoformat(normalized)
            except ValueError:
                raise ValueError(f"{path} must be an RFC 3339 timestamp.") from None
    elif number(value):
        check(spec.get("minimum", value) <= value <= spec.get("maximum", value), f"{path} is out of range.")
        check("exclusiveMinimum" not in spec or value > spec["exclusiveMinimum"], f"{path} is out of range.")


def safe_path(path):
    parts = path.split("/")
    return (PORTABLE.fullmatch(path) and not PurePosixPath(path).is_absolute()
            and all(part and part not in (".", "..") and not part.endswith(".")
                    and not RESERVED.fullmatch(part) for part in parts))


def validate_report(report):
    structural(report, json.loads(SCHEMA_PATH.read_text(encoding="utf-8")), "report")
    snapshot = report["rollback"]
    check(snapshot["snapshot_id"] == snapshot["previous_main_commit"],
          "The snapshot ID must identify the previous main commit.")
    command = university_rollback_command if report["report_version"] == "university-1" else rollback_command
    check(snapshot["command"] == command(snapshot["snapshot_id"]), "Invalid rollback command.")
    names = set()
    for branch in report["branches"]:
        name = branch["branch_name"]
        check(name.startswith(branch["branch_type"] + "/") and name not in names and name.split("/", 1)[1] not in (".", ".."),
              "Branch types must match unique branch names.")
        names.add(name)
        before, after, delta = (Decimal(str(branch[key])) for key in ("score_before", "score_after", "score_delta"))
        check(after - before == delta, "Score delta must equal score_after minus score_before.")
        check(all(safe_path(change["path"]) for change in branch["changes"]),
              "Change paths must be portable relative paths.")
        state = branch["merge_state"]
        check((state["status"] in ("merged", "rolled_back")) == bool(state.get("merged_commit")),
              "Merge commit must match the branch's recorded merge status.")
        check(state["status"] != "pending_review" or state["mode"] == "manual",
              "Pending review has no recorded automatic merge.")
    return report


def rollback_command(snapshot):
    return "./rollback.command " + snapshot


def university_rollback_command(snapshot):
    return "university rollback " + snapshot


def report_entry(detail):
    branch, score = detail["branch"], detail["rating"]
    delta = score_delta(score)
    status = branch["status"] if branch["merged_commit"] else (
        "skipped" if detail["actions"]["manual"] else "pending_review")
    return {
        "branch_name": branch["name"], "branch_type": branch["name"].split("/", 1)[0],
        "sme_role": ROLE[detail["voice"]], "score_before": 50, "score_after": round(50 + delta, 5),
        "score_delta": delta, "sme_note": detail["text"],
        "changes": [{"path": "workflow/" + item["setting"], "op": "set",
                     "summary": f"{item['before']} → {item['after']}"} for item in detail["diff"]],
        "merge_state": {"status": status, "mode": "auto" if branch["merge_kind"] == "auto-merge" else "manual",
                        "merged_commit": branch["merged_commit"]},
    }


def envelope(details, policy, generated_at=None):
    check(details, "Choose at least one proposal.")
    bases = {detail["branch"]["base_commit"] for detail in details}
    check(len(bases) == 1, "A report batch must share one pre-merge snapshot.")
    base = bases.pop()
    return validate_report({
        "report_version": "1.0.0", "generated_at": generated_at or datetime.now(timezone.utc).isoformat(),
        "job_id": "sme-" + content_id({"base": base, "candidates": sorted(
            detail["branch"]["candidate_commit"] for detail in details)}),
        "target_branch": "main",
        "auto_merge_policy": {key: policy[key] for key in ("enabled", "min_score_delta", "allow_could_branches")},
        "rollback": {"previous_main_commit": base, "snapshot_id": base, "command": rollback_command(base)},
        "branches": [report_entry(detail) for detail in details],
    })
