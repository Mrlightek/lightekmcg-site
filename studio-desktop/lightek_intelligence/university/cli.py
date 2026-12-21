"""University CLI embedded in Lightek Intelligence."""

import argparse
import json
from pathlib import Path
import sqlite3

from ..policy import check
from ..store import default_workflow_path
from . import Curriculum, University, verify
from .degree import evaluate_main, observations, placement, promote, route, train
from .degree_rules import DegreeCurriculum
from .credentials import status as credential_status, verify_transcript
from .lab_record import validate as validate_record
from .workflow import review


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
    parser.add_argument("--engine", action="store_true", help="Use the Lightek Intelligence degree learner ledger.")
    commands = parser.add_subparsers(dest="university_command", required=True)
    commands.add_parser("catalog").add_argument("--starter", action="store_true")
    for name in ("degree-placement", "degree-train"):
        runner = commands.add_parser(name)
        runner.add_argument("--history-record", type=Path, action="append", default=[])
        runner.add_argument("--history-ledger", type=Path)
        if name == "degree-train":
            runner.add_argument("assessment")
    promotion = commands.add_parser("degree-promote")
    promotion.add_argument("attempt")
    promotion.add_argument("--expect-main", required=True)
    promotion.add_argument("--post-handoff", type=Path)
    commands.add_parser("degree-route").add_argument("project", type=Path)
    evaluate = commands.add_parser("degree-evaluate")
    evaluate.add_argument("course", choices=("telemetry", "routing", "consensus", "integrity"))
    evaluate.add_argument("signals", type=Path)
    for name in ("init", "status", "export", "transcript"):
        commands.add_parser(name)
    enroll = commands.add_parser("enroll")
    enroll.add_argument("assessment")
    build = commands.add_parser("submit")
    build.add_argument("assessment")
    build.add_argument("recipe", type=Path)
    build.add_argument("--branch")
    build.add_argument("--preset-mode", choices=("draft", "final"), default="final")
    build.add_argument("--workflow", action="store_true")
    grade = commands.add_parser("grade-artifacts")
    artifact_options(grade)
    grade.add_argument("--workflow", action="store_true")
    flow = commands.add_parser("workflow")
    flow.add_argument("attempt")
    flow.add_argument("--merge", choices=("manual", "auto"))
    flow.add_argument("--expect-main")
    flow.add_argument("--transcript", action="store_true")
    rollback = commands.add_parser("rollback")
    rollback.add_argument("snapshot")
    rollback.add_argument("--expect-main", required=True)
    verify_artifacts = commands.add_parser("verify-artifacts")
    verify_artifacts.add_argument("attempt")
    verify_artifacts.add_argument("project", type=Path)
    commands.add_parser("record").add_argument("attempt")
    for name in ("validate-record", "verify-record"):
        commands.add_parser(name).add_argument("record", type=Path)
    verify_credential = commands.add_parser("verify-credential")
    verify_credential.add_argument("claim", type=Path, help="Lab Record or credential_ledger JSON")
    verify_credential.add_argument("--expected-head", help="Trusted current ledger head")
    commands.add_parser("revoke-credential").add_argument("credential_id")
    transcript_verifier = commands.add_parser("verify-transcript")
    transcript_verifier.add_argument("transcript", type=Path)
    transcript_verifier.add_argument("--expected-sha256", help="Independently trusted transcript digest")
    commands.add_parser("merge").add_argument("attempt")
    reset = commands.add_parser("reset")
    reset.add_argument("branch")
    reset.add_argument("--snapshot", required=True)
    policy = commands.add_parser("policy")
    policy.add_argument("--auto-enroll", choices=("on", "off"), required=True)
    policy.add_argument("--auto-merge", choices=("on", "off"), required=True)
    policy.add_argument("--allow-could", action="store_true")
    verify = commands.add_parser("verify")
    verify.add_argument("export", type=Path)
    verify.add_argument("--expected-head")


def run(args, read_json):
    check(not args.store, "Use --ledger for University records. The workflow store is separate.")
    command = args.university_command
    curriculum = DegreeCurriculum() if args.engine else None
    if command.startswith("degree-"):
        check(args.engine, "Use --engine before the degree command.")
    if command == "catalog":
        if curriculum is not None:
            return {"curriculum": curriculum.data, "benchmark_cases": len(curriculum.cases),
                    "curriculum_sha256": curriculum.digest}
        curriculum = Curriculum()
        return curriculum.starter() if args.starter else curriculum.data
    if command == "verify":
        return verify(read_json(args.export, maximum=64 * 1024 * 1024), args.expected_head)
    if command == "validate-record":
        validate_record(read_json(args.record, maximum=131072))
        return {"valid": True, "verified_against_ledger": False}
    filename = "intelligence-degree.sqlite3" if args.engine else "university.sqlite3"
    path = args.ledger or default_workflow_path().parent / filename
    ledger = University(path, curriculum)
    if command in ("degree-placement", "degree-train"):
        records = [read_json(path, maximum=131072) for path in args.history_record]
        history = observations(records, University(args.history_ledger) if args.history_ledger else None)
        return placement(ledger, history) if command == "degree-placement" else train(ledger, args.assessment, history)
    if command == "degree-promote":
        return promote(ledger, args.attempt, args.expect_main, args.post_handoff)
    if command == "degree-route":
        return route(ledger, args.project)
    if command == "degree-evaluate":
        return evaluate_main(ledger, args.course, read_json(args.signals, maximum=4096))
    if command in ("verify-credential", "verify-transcript"):
        source = args.claim if command == "verify-credential" else args.transcript
        try:
            document = read_json(source, maximum=8 * 1024 * 1024)
        except FileNotFoundError:
            return credential_status("missing", "verification_file_not_found")
        except (ValueError, RecursionError):
            return credential_status("tampered", "invalid_verification_file")
        except OSError:
            return credential_status("unavailable", "verification_file_unreadable")
        if command == "verify-credential":
            return ledger.verify_credential(document, args.expected_head)
        local = None
        if args.ledger is not None:
            if not path.is_file():
                return credential_status("missing", "ledger_not_found")
            local = private_transcript(ledger)
        return verify_transcript(document, args.expected_sha256, local)
    if command == "transcript":
        return private_transcript(ledger)
    if command == "revoke-credential":
        try:
            return ledger.revoke_credential(args.credential_id)
        except (OSError, sqlite3.Error):
            raise ValueError("Credential ledger could not be written.") from None
    if command == "init":
        return ledger.init()
    if command == "status":
        return ledger.status()
    if command == "export":
        return ledger.export()
    if args.engine and command in ("enroll", "submit", "grade-artifacts", "policy"):
        raise ValueError("Use degree-train and degree-promote for the engine candidate.")
    if command == "enroll":
        return ledger.enroll(args.assessment)
    if command == "submit":
        result = ledger.submit(args.assessment, read_json(args.recipe, maximum=32768), args.branch,
                               preset_mode=args.preset_mode)
        return review(ledger, result["attempt"]) if args.workflow else result
    if command == "grade-artifacts":
        result = ledger.submit_artifacts(args.project, args.preset_mode, args.branch)
        return review(ledger, result["attempt"]) if args.workflow else result["record"]
    if command == "workflow":
        return review(ledger, args.attempt, args.merge, args.expect_main, args.transcript)
    if command == "rollback":
        return ledger.rollback(args.snapshot, args.expect_main)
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
        return {"receipt": ledger.policy(args.auto_enroll == "on", args.auto_merge == "on", args.allow_could)}
    raise ValueError("Unknown University command.")


def private_transcript(ledger):
    try:
        return ledger.transcript()
    except (ValueError, OSError, sqlite3.Error, TypeError, KeyError, RecursionError, OverflowError):
        raise ValueError("Credential transcript requires a readable, verified University ledger.") from None
