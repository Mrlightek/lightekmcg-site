"""Run the engine candidate's calibration labs and guarded promotions."""

from ..policy import check, content_id
from .credentials import verify_claim
from .degree_rules import category, choose, decide, diagnostic, evaluate, history_cases, score
from .lab_record import project
from .ledger import Progress


def observations(records, source):
    if not records:
        return []
    check(source is not None, "Historical Lab Records require their originating ledger.")
    history = []
    for record in records:
        source.verify_record(record)
        lab = record["lab"]
        check(record["track"] == "pipeline_systems" and "PNG sequence and repeat parity" in
              {row["name"] for row in lab["checks"]}, "Degree history requires verified artifact Lab Records.")
        history.append([lab["preset_mode"], lab["passed"]])
    return history


def handoff(root):
    from .artifact_grader import inspect

    return {preset: inspect(root, preset)["stages"] for preset in ("draft", "final")}


def placement(ledger, history):
    def operation(progress, _):
        corpus = progress.catalog.cases + history_cases(history)
        profile = progress.degree_rules
        domains = {}
        for course in progress.catalog.courses:
            selected = diagnostic(corpus, profile, course)
            if selected:
                domains[course] = {"passed": sum(selected.values()), "cases": len(selected),
                                   "misses": sorted(case for case, ok in selected.items() if not ok)}
        predictions = [(evaluate(row["course"], row["values"], profile), row["expected"])
                       for row in corpus if row["course"] == "telemetry"]
        return {"main": progress.main, "rules": profile, "placement": domains,
                "false_positive": sum(actual == "should" and expected != "should" for actual, expected in predictions),
                "false_negative": sum(actual != "should" and expected == "should" for actual, expected in predictions),
                "history_cases": len(history)}
    return ledger.transact(operation)


def train(ledger, target, history):
    def operation(progress, append):
        check(not progress.catalog.missing(target, progress.passed), "Degree prerequisites are incomplete.")
        kind = category(target)
        branch = ledger.open(progress, append, target, "elective" if kind == "could" else "prerequisite")
        base = progress.degree_rules
        candidate = choose(progress.catalog, target, base, history_cases(history))
        evidence = {"candidate": candidate, "base": content_id(base), "history": history, "category": kind}
        result = score(progress.catalog, target, base, evidence)
        graded = ledger.record_attempt(progress, append, target, branch, "final", result, {"degree_evidence": evidence})
        cases = progress.catalog.cases + history_cases(history)
        return {"main": progress.main, "candidate_rules": candidate, "lab_record": graded["record"],
                "benchmark": {"before": sum(diagnostic(cases, base).values()),
                              "after": sum(diagnostic(cases, candidate).values()), "cases": len(cases)}}
    return ledger.transact(operation, write=True)


def promote(ledger, receipt, expected_main, post_handoff=None):
    def operation(progress, append):
        check(progress.main == expected_main, "Degree promotion requires reviewed current main.")
        attempt = progress.mergeable(receipt, False)
        check(attempt["result"] == score(progress.catalog, attempt["target"], progress.degree_rules,
                                         attempt["degree_evidence"]), "Degree benchmark no longer verifies.")
        previous = progress.degree_rules
        merge = ledger.apply_merge(progress, append, receipt, degree=True)
        reason = postcheck(progress, receipt, previous, post_handoff)
        rollback = None
        if reason:
            rollback = append("rollback_merge", {"merge": merge["main"], "snapshot": merge["snapshot"]})
        record = project(progress, receipt)
        return {"main": progress.main, "snapshot": merge["snapshot"], "merge": merge["main"],
                "rollback": rollback, "post_validation": reason or "passed", "rules": progress.degree_rules,
                "lab_record": record, "credential_verification": verify_claim(progress, record["credential_ledger"])}
    return ledger.transact(operation, write=True)


def postcheck(progress, receipt, previous, post_handoff):
    replay = Progress(progress.catalog)
    for row in progress.events:
        replay.apply(row)
    if replay.degree_rules != progress.degree_rules or replay.main != progress.main:
        return "replay_regression"
    record = project(replay, receipt)
    if not verify_claim(replay, record["credential_ledger"])["valid"]:
        return "credential_regression"
    cases = progress.catalog.cases + history_cases(progress.attempts[receipt]["degree_evidence"]["history"])
    before, after = diagnostic(cases, previous), diagnostic(cases, replay.degree_rules)
    if any(passed and not after[key] for key, passed in before.items()):
        return "benchmark_regression"
    if post_handoff is not None:
        try:
            measured = handoff(post_handoff)
        except (OSError, ValueError):
            return "handoff_unavailable"
        if not all(all(stages.values()) for stages in measured.values()):
            return "handoff_regression"
    return None


def route(ledger, root):
    def operation(progress, _):
        status = {}
        for preset, stages in handoff(root).items():
            passed = all(stages.values())
            status[preset] = {"route": evaluate("telemetry", [preset, 0, passed], progress.degree_rules),
                              "failed_stages": sorted(stage for stage, digest in stages.items() if digest is None)}
        return {"main": progress.main, "handoff": status}
    return ledger.transact(operation)


def evaluate_main(ledger, course, values):
    return ledger.transact(lambda progress, _: {"main": progress.main,
        "recommendation": decide(course, values, progress.degree_rules)})
