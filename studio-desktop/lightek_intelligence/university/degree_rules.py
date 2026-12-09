"""Pinned, bounded curriculum and deterministic calibration benchmarks."""

from itertools import product
import json
from pathlib import Path

from ..policy import check, content_id
from .catalog import Curriculum

ROOT = Path(__file__).resolve().parents[2] / "engines"
WORKERS = ("local-mac", "local-win", "local-linux")
CAPSTONE = "intelligence/degree-capstone"


class DegreeCurriculum(Curriculum):
    engine_candidate = True

    def __init__(self):
        self.data = json.loads((ROOT / "intelligence-degree.v1.json").read_text(encoding="utf-8"))
        benchmarks = json.loads((ROOT / "intelligence-degree-benchmarks.v1.json").read_text(encoding="utf-8"))
        self.cases = benchmarks["cases"]
        self.digest = content_id({"curriculum": self.data, "benchmarks": benchmarks})
        self.assessments, self.modules, self.courses = {}, {}, {}
        for course in self.data["courses"]:
            identifier = course["id"] + "/" + course["lab"]
            module = course["id"] + "/" + course["module"]
            self.assessments[identifier] = {
                "course": course["id"], "module": module, "kind": "capstone", "rubric": {"mastery": 100},
                "courses_required": course["requires"], "assessments_required": (), "rules": course["rules"],
            }
            self.courses[course["id"]] = [identifier]
            self.modules[module] = [identifier]

    def initial_rules(self):
        return dict(self.data["initial_rules"])

    def validate_rules(self, rules):
        bounds = self.data["bounds"]
        check(type(rules) is dict and rules.keys() == bounds.keys() and
              all(type(rules[key]) is int and low <= rules[key] <= high for key, (low, high) in bounds.items()),
              "Invalid degree rule profile.")


def evaluate(course, values, rules):
    if course == "telemetry":
        preset, gap, chain_ok = values
        return "should" if not chain_ok or gap >= rules[preset + "_gap"] else "clear"
    if course == "routing":
        operation, final, passed, prerequisites, snapshot, gain = values
        if operation == "merge":
            return "eligible" if final and passed and prerequisites and snapshot and gain > 0 else "blocked"
        if not passed:
            return "should"
        return "could" if gain >= rules["optional_gain"] else "clear"
    if course == "consensus":
        _, graphics, cad, motion, render = values
        return "review" if graphics + cad + motion + rules["render_vote"] * render >= 3 else "clear"
    chain_ok, snapshot_ok, receipt_ok, age = values
    if not (chain_ok and snapshot_ok and receipt_ok):
        return "blocked"
    return "verified" if age <= rules["review_age"] else "refresh"


def decide(course, values, rules):
    def shape(size):
        return type(values) is list and len(values) == size

    def bools(items):
        return all(type(value) is bool for value in items)

    def count(value):
        return type(value) is int and 0 <= value <= 100

    if course == "telemetry":
        valid = shape(3) and values[0] in ("draft", "final") and count(values[1]) and bools(values[2:])
    elif course == "routing":
        valid = shape(6) and values[0] in ("route", "merge") and bools(values[1:5]) and count(values[-1])
    elif course == "consensus":
        valid = shape(5) and values[0] in WORKERS and bools(values[1:])
    elif course == "integrity":
        valid = shape(4) and bools(values[:3]) and count(values[-1])
    else:
        valid = False
    check(valid, "Invalid degree signals.")
    return evaluate(course, values, rules)


def diagnostic(cases, rules, course=None, split=None):
    selected = [case for case in cases if (course is None or case["course"] == course)
                and (split is None or case["split"] == split)]
    return {case["case"]: evaluate(case["course"], case["values"], rules) == case["expected"] for case in selected}


def guarded(cases, base, candidate, course):
    before, after = diagnostic(cases, base), diagnostic(cases, candidate)
    if any(passed and not after[key] for key, passed in before.items()):
        return False
    if all(before[key] for key in before):
        return False
    return all(sum(diagnostic(cases, candidate, course, split).values()) >
               sum(diagnostic(cases, base, course, split).values()) for split in ("train", "holdout"))


def choose(catalog, target, base, history):
    lab = catalog.get(target)
    if target == CAPSTONE:
        return dict(base)
    names = lab["rules"]
    ranges = [range(low, high + 1) for low, high in (catalog.data["bounds"][name] for name in names)]
    lesson = [row for row in catalog.cases if row["course"] == lab["course"] and row["split"] == "train"]
    protected = [row for row in catalog.cases if row["split"] == "train"] + history
    baseline = diagnostic(protected, base)
    ranked = []
    for values in product(*ranges):
        candidate = {**base, **dict(zip(names, values))}
        trial = diagnostic(protected, candidate)
        if any(ok and not trial[key] for key, ok in baseline.items()):
            continue
        ranked.append((-sum(diagnostic(lesson, candidate).values()),
                       sum(abs(candidate[key] - base[key]) for key in names), values, candidate))
    return min(ranked)[-1]


def validate_history(history):
    check(type(history) is list and len(history) <= 1000, "Invalid degree history size.")
    for row in history:
        check(type(row) is list and len(row) == 2 and row[0] in ("draft", "final") and type(row[1]) is bool,
              "Invalid degree history observation.")


def history_cases(history):
    validate_history(history)
    return [{"case": f"history-{index}", "course": "telemetry", "split": "history",
             "values": [preset, 0, passed], "expected": "clear" if passed else "should"}
            for index, (preset, passed) in enumerate(history)]


def category(target):
    return "could" if target in (CAPSTONE, "routing/branch-gates") else "should"


def score(catalog, target, base, evidence):
    check(type(evidence) is dict and evidence.keys() == {"candidate", "base", "history", "category"},
          "Invalid degree evidence.")
    candidate = evidence["candidate"]
    catalog.validate_rules(candidate)
    check(evidence["base"] == content_id(base), "Degree candidate is stale.")
    lab = catalog.get(target)
    check(evidence["category"] == category(target), "Invalid degree candidate category.")
    check(all(candidate[key] == base[key] for key in base if key not in lab["rules"]),
          "Degree candidate changed rules outside its course.")
    cases = catalog.cases + history_cases(evidence["history"])
    chosen = choose(catalog, target, base, history_cases(evidence["history"]))
    check(candidate == chosen, "Degree candidate differs from deterministic training.")
    after = diagnostic(cases, candidate)
    if target == CAPSTONE:
        gates = {"Full integrated benchmark": all(after.values()), "Rule profile reproduced": candidate == base}
    else:
        gates = {
            "Training suite": all(diagnostic(cases, candidate, lab["course"], "train").values()),
            "Held-out suite": all(diagnostic(cases, candidate, lab["course"], "holdout").values()),
            "Measured gain and zero regression": guarded(cases, base, candidate, lab["course"]),
        }
    gates["Historical replay"] = all(after[key] for key in after if key.startswith("history-"))
    width = 100 // len(gates)
    checks = [{"name": name, "score": width if passed else 0, "max_score": width, "passed": passed}
              for name, passed in gates.items()]
    return {"mastery": 100 * sum(gates.values()) // len(gates), "passed": all(gates.values()), "checks": checks}
