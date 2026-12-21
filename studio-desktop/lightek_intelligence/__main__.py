"""Inspect, benchmark, merge or roll back a local Studio workflow."""

import argparse
import json
from pathlib import Path
import sqlite3
import sys

from .policy import SETTING_LIMITS, evaluate, recommend
from .store import WorkflowStore, default_workflow_path
from .contract import validate_report, ROLE
from .sme import VOICES
from .university import cli as university


def evidence(path, maximum=65536):
    with path.open("rb") as file:
        raw = file.read(maximum + 1)
    if len(raw) > maximum:
        raise ValueError("Input exceeds the workflow JSON size limit.")

    def members(pairs):
        result = dict(pairs)
        if len(result) != len(pairs):
            raise ValueError("Workflow evidence contains a duplicate field.")
        return result

    return json.loads(raw, object_pairs_hook=members)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--store", type=Path)
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("evaluate", "recommend"):
        commands.add_parser(name).add_argument("report", type=Path)
    for name in ("status", "history", "events", "branches", "disable-auto"):
        commands.add_parser(name)
    propose = commands.add_parser("propose")
    propose.add_argument("branch")
    propose.add_argument("report", type=Path)
    propose.add_argument("--base", required=True)
    review = commands.add_parser("report")
    review.add_argument("branch", nargs="+")
    review.add_argument("--voice", choices=tuple(VOICES) + tuple(ROLE.values()), default="render")
    review.add_argument("--verified-engine-set")
    review.add_argument("--json", action="store_true")
    commands.add_parser("merge").add_argument("branch")
    auto = commands.add_parser("auto-merge")
    auto.add_argument("branch")
    auto.add_argument("--verified-engine-set", required=True)
    enable = commands.add_parser("enable-auto")
    enable.add_argument("--allow", choices=tuple(SETTING_LIMITS), required=True, action="append")
    threshold = enable.add_mutually_exclusive_group()
    threshold.add_argument("--min-score", type=int, default=8)
    threshold.add_argument("--min-score-delta", type=float)
    enable.add_argument("--allow-could-branches", action="store_true")
    commands.add_parser("validate-report").add_argument("report", type=Path)
    commands.add_parser("rollback").add_argument("commit", nargs="?")
    university.register(commands.add_parser("university"))
    args = parser.parse_args()
    try:
        if args.command == "enable-auto" and args.min_score_delta is None and not 8 <= args.min_score <= 100:
            raise ValueError("Legacy minimum auto-merge score must be from 8 to 100.")
        if args.command == "university":
            result = university.run(args, evidence)
        elif args.command in ("evaluate", "recommend"):
            result = (evaluate if args.command == "evaluate" else recommend)(evidence(args.report))
        elif args.command == "validate-report":
            validate_report(evidence(args.report, maximum=1024 * 1024))
            result = {"valid": True}
        else:
            if not args.store and args.command != "rollback":
                parser.error("--store is required for workflow history and settings")
            path = args.store or default_workflow_path()
            if args.command == "rollback" and not path.is_file():
                raise ValueError("No workflow store at the selected location.")
            with WorkflowStore(path) as store:
                operations = {
                    "status": store.main, "history": store.history, "events": store.events, "branches": store.proposals,
                    "propose": lambda: store.propose(args.branch, evidence(args.report), base=args.base),
                    "report": lambda: store.contract(args.branch, args.voice, current_engine_set=args.verified_engine_set),
                    "merge": lambda: store.merge(args.branch),
                    "auto-merge": lambda: store.merge(args.branch, automatic=True, current_engine_set=args.verified_engine_set),
                    "enable-auto": lambda: store.set_policy({
                        "enabled": True, "allowed": args.allow, "allow_could_branches": args.allow_could_branches,
                        "min_score_delta": args.min_score_delta if args.min_score_delta is not None else args.min_score / 2,
                    }),
                    "disable-auto": lambda: store.set_policy({"enabled": False, "allowed": [], "min_score": 8}),
                    "rollback": lambda: store.rollback(args.commit),
                }
                result = operations[args.command]()
        if args.command == "report" and not args.json:
            print("\n\n".join(branch["sme_note"] for branch in result["branches"]))
        else:
            print(json.dumps(result, indent=2, sort_keys=True))
        if args.command == "university" and args.university_command == "degree-promote":
            return 1 if result["rollback"] else 0
        if args.command == "university" and args.university_command in ("verify-credential", "verify-transcript"):
            return 0 if result["valid"] else 1
    except (ValueError, OSError, sqlite3.Error, RecursionError) as exc:
        print(f"Lightek Intelligence: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
