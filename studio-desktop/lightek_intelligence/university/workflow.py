"""Compose University mastery, branch review, and main credentials from one replay."""

from ..contract import ROLE, university_rollback_command, validate_report
from ..policy import check
from ..sme import VOICES
from .credentials import transcript, verify_claim
from .lab_record import project

DOMAIN = {"graphics": "graphics", "cad": "cad", "motion": "motion", "pipeline": "render", "production": "render", "telemetry": "graphics", "routing": "cad",
          "consensus": "motion", "integrity": "render", "intelligence": "render"}


def blockers(progress, receipt):
    try:
        progress.mergeable(receipt, False)
    except ValueError as error:
        return str(error)
    return None


def report(progress, lab, attempt, receipt, merge, blocker):
    target = attempt["target"]
    branch = attempt["branch"]
    if branch is None and not lab["lab"]["passed"]:
        branch = next((item["branch_name"] for item in reversed(lab["branches"])
                       if item["target_ref"] == target and item["branch_type"] == "should"
                       and item["status"] in ("active", "recommended")), None)
    if branch is None:
        return None

    name = branch.split("/", 1)[0]
    voice = DOMAIN[lab["course_id"]]
    rating = lab["mastery"]
    score = f'{rating["previous_score"]} → {rating["score"]}/100 ({rating["delta"]:+d}), gate {rating["threshold"]}'
    checks = "; ".join(f'{item["name"]} {item["score"]:g}/{item["max_score"]:g} '
                       f'({"pass" if item["passed"] else "fail"})' for item in lab["lab"]["checks"])
    focus = "What should be better" if name == "should" else "What could be better"
    merged = progress.advancements.get(receipt)
    rolled_back = receipt in progress.attempt_rollbacks
    state = "rolled_back" if rolled_back else "merged" if merged else "skipped" if blocker else "pending_review"
    ready = "Ready for reviewed degree promotion." if progress.degree_rules is not None else "Ready for a reviewed Final merge."
    verdict = ("Merge rolled back." if rolled_back else "Merged into University main." if merged else blocker or ready)
    snapshot = merge["previous_main"] if merge else progress.main
    note = f"{VOICES[voice].title} · {focus}. {attempt['preset_mode'].title()} rubric: {checks}. {verdict}"
    if blocker and not merged:
        note += " " + VOICES[voice].follow_up[0]
    operation = "set" if rating["previous_score"] else "add"
    change = f"Mastery: {score}"
    if rolled_back:
        operation = "remove" if merge["previous_score"] is None else "set"
        change = f'Rolled back mastery {rating["score"]}/100 to {merge["previous_score"] or 0}/100.'
    return validate_report({
        "report_version": "university-1",
        "generated_at": progress.events[-1]["at"],
        "job_id": "university-" + receipt,
        "target_branch": "main",
        "auto_merge_policy": {"enabled": progress.policy["auto_merge"], "min_score_delta": 1,
                              "allow_could_branches": progress.policy.get("allow_could", progress.policy["auto_merge"])},
        "rollback": {"previous_main_commit": snapshot, "snapshot_id": snapshot,
                     "command": university_rollback_command(snapshot)},
        "branches": [{
            "branch_name": branch, "branch_type": name, "sme_role": ROLE[voice],
            "score_before": rating["previous_score"], "score_after": rating["score"], "score_delta": rating["delta"],
            "sme_note": note,
            "changes": [{"path": "university/main/" + target,
                         "op": operation, "summary": change}],
            "merge_state": {"status": state, "mode": "auto" if merge and merge["automatic"] else "manual",
                            "merged_commit": merged},
        }],
    })


def summarize(progress, receipt, include_transcript=False):
    lab = project(progress, receipt)
    attempt = progress.attempts[receipt]
    merged = progress.advancements.get(receipt)
    merge = progress.merges.get(merged)
    blocker = blockers(progress, receipt)
    rollback = progress.attempt_rollbacks.get(receipt)
    return {
        "main": progress.main,
        "lab_record": lab,
        "sme_report": report(progress, lab, attempt, receipt, merge, blocker),
        "merge_blocker": blocker,
        "rollback_receipt": rollback["digest"] if rollback else None,
        "credential_verification": verify_claim(progress, lab["credential_ledger"]),
        **({"transcript": transcript(progress)} if include_transcript else {}),
    }


def review(university, receipt, mode=None, expected_main=None, include_transcript=False):
    def operation(progress, append):
        if mode:
            check(mode in ("manual", "auto") and expected_main == progress.main,
                  "Merge requires the current University main reviewed in the report.")
            university.apply_merge(progress, append, receipt, automatic=mode == "auto")
        return summarize(progress, receipt, include_transcript)

    return university.transact(operation, write=mode is not None)
