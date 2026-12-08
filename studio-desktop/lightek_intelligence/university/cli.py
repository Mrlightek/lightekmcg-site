"""University CLI embedded in Lightek Intelligence."""

import argparse
import json
from pathlib import Path
import sqlite3

from ..policy import check
from ..store import default_workflow_path
from . import Curriculum, University, verify
from .lab_record import validate as validate_record


def artifact_options(parser):
    parser.add_argument("project", type=Path)
    parser.add_argument("--preset-mode", choices=("draft", "final"), required=True)
    parser.add_argument("--branch")


def artifact_entrypoint():
    parser = argparse.ArgumentParser(description="Grade the University pipeline delivery capstone artifact handoff.")
    parser.add_argument("--ledger", type=Path)
    artifact_options(parser)
    args = parser.parse_args()
    ledger = University(args.ledger or default_workflow_path().parent / "university.sqlite3")
    try:
        result = ledger.submit_artifacts(args.project, args.preset_mode, args.branch)
    except (ValueError, OSError, sqlite3.Error) as error:
        parser.exit(1, f"University artifact grade: {error}\n")
    print(json.dumps(result["record"], indent=2))
    return 0


def register(parser):
    parser.add_argument("--ledger", type=Path)
    commands = parser.add_subparsers(dest="university_command", required=True)
    commands.add_parser("catalog").add_argument("--starter", action="store_true")
    for name in ("init", "status", "export"):
        commands.add_parser(name)
    enroll = commands.add_parser("enroll")
    enroll.add_argument("assessment")
    build = commands.add_parser("submit")
    build.add_argument("assessment")
    build.add_argument("recipe", type=Path)
    build.add_argument("--branch")
    build.add_argument("--preset-mode", choices=("draft", "final"), default="final")
    artifact_options(commands.add_parser("grade-artifacts"))
    verify_artifacts = commands.add_parser("verify-artifacts")
    verify_artifacts.add_argument("attempt")
    verify_artifacts.add_argument("project", type=Path)
    commands.add_parser("record").add_argument("attempt")
    for name in ("validate-record", "verify-record"):
        commands.add_parser(name).add_argument("record", type=Path)
    commands.add_parser("merge").add_argument("attempt")
    reset = commands.add_parser("reset")
    reset.add_argument("branch")
    reset.add_argument("--snapshot", required=True)
    policy = commands.add_parser("policy")
    policy.add_argument("--auto-enroll", choices=("on", "off"), required=True)
    policy.add_argument("--auto-merge", choices=("on", "off"), required=True)
    verify = commands.add_parser("verify")
    verify.add_argument("export", type=Path)
    verify.add_argument("--expected-head")


def run(args, read_json):
    check(not args.store, "Use --ledger for University records. The workflow store is separate.")
    command = args.university_command
    if command == "catalog":
        curriculum = Curriculum()
        return curriculum.starter() if args.starter else curriculum.data
    if command == "verify":
        return verify(read_json(args.export, maximum=64 * 1024 * 1024), args.expected_head)
    if command == "validate-record":
        validate_record(read_json(args.record, maximum=131072))
        return {"valid": True, "verified_against_ledger": False}
    path = args.ledger or default_workflow_path().parent / "university.sqlite3"
    ledger = University(path)
    if command == "init":
        return ledger.init()
    if command == "status":
        return ledger.status()
    if command == "export":
        return ledger.export()
    if command == "enroll":
        return ledger.enroll(args.assessment)
    if command == "submit":
        return ledger.submit(args.assessment, read_json(args.recipe, maximum=32768), args.branch,
                             preset_mode=args.preset_mode)
    if command == "grade-artifacts":
        return ledger.submit_artifacts(args.project, args.preset_mode, args.branch)["record"]
    if command == "verify-artifacts":
        return ledger.verify_artifacts(args.attempt, args.project)
    if command == "record":
        return ledger.record(args.attempt)
    if command == "verify-record":
        return ledger.verify_record(read_json(args.record, maximum=131072))
    if command == "merge":
        return ledger.merge(args.attempt)
    if command == "reset":
        return ledger.reset(args.branch, args.snapshot)
    if command == "policy":
        return {"receipt": ledger.policy(args.auto_enroll == "on", args.auto_merge == "on")}
    raise ValueError("Unknown University command.")
