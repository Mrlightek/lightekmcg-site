"""Inspect, benchmark, merge or roll back a local Studio workflow."""

import argparse
import json
from pathlib import Path
import sqlite3
import sys

from .policy import SETTING_LIMITS, evaluate, recommend
from .store import WorkflowStore
from .sme import VOICES


def evidence(path):
    with path.open("rb") as file:
        raw = file.read(65537)
    if len(raw) > 65536:
        raise ValueError("Workflow evidence exceeds 64 KiB.")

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
    review.add_argument("branch")
    review.add_argument("--voice", choices=tuple(VOICES), default="render")
    review.add_argument("--verified-engine-set")
    review.add_argument("--json", action="store_true")
    commands.add_parser("merge").add_argument("branch")
    auto = commands.add_parser("auto-merge")
    auto.add_argument("branch")
    auto.add_argument("--verified-engine-set", required=True)
    enable = commands.add_parser("enable-auto")
    enable.add_argument("--allow", choices=tuple(SETTING_LIMITS), required=True, action="append")
    enable.add_argument("--min-score", type=int, default=8)
    commands.add_parser("rollback").add_argument("commit", nargs="?")
    args = parser.parse_args()
    try:
        if args.command in ("evaluate", "recommend"):
            result = (evaluate if args.command == "evaluate" else recommend)(evidence(args.report))
        else:
            if not args.store:
                parser.error("--store is required for workflow history and settings")
            with WorkflowStore(args.store) as store:
                operations = {
                    "status": store.main, "history": store.history, "events": store.events, "branches": store.proposals,
                    "propose": lambda: store.propose(args.branch, evidence(args.report), base=args.base),
                    "report": lambda: store.report(args.branch, args.voice, current_engine_set=args.verified_engine_set),
                    "merge": lambda: store.merge(args.branch),
                    "auto-merge": lambda: store.merge(args.branch, automatic=True, current_engine_set=args.verified_engine_set),
                    "enable-auto": lambda: store.set_policy({"enabled": True, "allowed": args.allow, "min_score": args.min_score}),
                    "disable-auto": lambda: store.set_policy({"enabled": False, "allowed": [], "min_score": 8}),
                    "rollback": lambda: store.rollback(args.commit),
                }
                result = operations[args.command]()
        if args.command == "report" and not args.json:
            print(result["text"])
        else:
            print(json.dumps(result, indent=2, sort_keys=True))
    except (ValueError, OSError, sqlite3.Error, RecursionError) as exc:
        print(f"Lightek Intelligence: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
