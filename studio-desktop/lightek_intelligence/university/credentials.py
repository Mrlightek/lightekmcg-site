"""Verify University main receipts and share an allowlisted transcript."""

from functools import lru_cache
import json
from pathlib import Path
import re

from ..contract import safe_path, structural
from ..policy import DIGEST, check, content_id

SCHEMA = Path(__file__).resolve().parents[2] / "schemas" / "lightek-university-transcript.v1.schema.json"
CREDENTIAL_ID = re.compile(r"ltk-credential-[0-9a-f]{64}\Z")


@lru_cache(maxsize=1)
def schema():
    return json.loads(SCHEMA.read_text(encoding="utf-8"))


def credential_id(award):
    # Existing assessment IDs are part of the Lab Record contract. Aggregate
    # awards need distinct IDs even when issued by the same merge.
    digest = award["receipt"]
    if award["kind"] in ("course", "module"):
        digest = content_id(["university-award-v1", award["kind"], award["id"], digest])
    return "ltk-credential-" + digest


def award_by_id(progress, identifier):
    return next((award for award in progress.credentials.values() if credential_id(award) == identifier), None)


def main_receipt(progress, entry):
    attempt = progress.attempts[entry]
    merge = progress.advancements.get(entry)
    award = progress.credentials.get(progress.catalog.get(attempt["target"])["kind"] + ":" + attempt["target"])
    if merge is None:
        return {"entry_id": entry, "target_branch": "main", "status": "pending",
                "credential_id": None, "verified_hash": entry}
    identifier = credential_id(award)
    return {"entry_id": entry, "target_branch": "main",
            "status": "revoked" if identifier in progress.revocations else "issued",
            "credential_id": identifier, "verified_hash": merge}


def status(state, reason=None):
    result = {"status": state, "valid": state == "valid", "target_branch": "main",
              "hash_verified": state in ("valid", "pending", "revoked")}
    if reason:
        result["reason"] = reason
    return result


def read_claim(document):
    from .lab_record import schema as record_schema, validate

    if type(document) is dict and "credential_ledger" in document:
        claim = validate(document)["credential_ledger"]
    else:
        claim = document
    structural(claim, record_schema()["properties"]["credential_ledger"], "credential")
    return claim


def verify_claim(progress, claim):
    entry = claim["entry_id"]
    if entry not in progress.attempts:
        return status("missing", "unknown_attempt")
    request_id = claim["credential_id"]
    award = award_by_id(progress, request_id)
    if award and award["kind"] in ("course", "module"):
        expected = award_row(progress, award)["credential_ledger"]
    else:
        expected = main_receipt(progress, entry)
    if any(claim[key] != expected[key] for key in ("entry_id", "credential_id", "verified_hash")):
        return status("tampered", "receipt_mismatch")
    # A previously issued receipt still verifies after revocation. Its current
    # validity comes from the replayed revocation event.
    if claim["status"] != expected["status"] and (claim["status"], expected["status"]) != ("issued", "revoked"):
        return status("tampered", "status_mismatch")
    result = status("valid" if expected["status"] == "issued" else expected["status"])
    result["credential_ledger"] = expected
    if request_id in progress.revocations:
        result["revocation_hash"] = progress.revocations[request_id]["digest"]
    return result


def award_row(progress, award):
    identifier = credential_id(award)
    revocation = progress.revocations.get(identifier)
    return {"kind": award["kind"], "award_ref": award["id"], "mastery": award["mastery"], "issued_at": award["at"],
            "credential_ledger": {"entry_id": award["attempt"], "credential_id": identifier, "target_branch": "main",
                                  "verified_hash": award["receipt"], "status": "revoked" if revocation else "issued"},
            "revoked_at": revocation["at"] if revocation else None,
            "revocation_hash": revocation["digest"] if revocation else None}


def transcript(progress):
    body = {"schema_version": 1, "target_branch": "main", "ledger_head": progress.events[-1]["digest"],
            "curriculum_sha256": progress.catalog.digest,
            "credentials": [award_row(progress, award) for _, award in sorted(progress.credentials.items())]}
    return {**body, "transcript_sha256": content_id(body)}


def verify_transcript(document, expected_hash=None, local=None):
    """Check content integrity and optionally anchor it to trusted external state."""
    check(expected_hash is None or (type(expected_hash) is str and DIGEST.fullmatch(expected_hash)),
          "Expected transcript hash must be a lowercase SHA-256 digest.")
    try:
        structural(document, schema(), "transcript")
        seen = set()
        identifiers = set()
        for row in document["credentials"]:
            item = row["credential_ledger"]
            ref = row["kind"], row["award_ref"]
            revoked = item["status"] == "revoked"
            check(safe_path(row["award_ref"]) and ref not in seen and item["verified_hash"] != item["entry_id"]
                  and (row["revoked_at"] is not None) == (row["revocation_hash"] is not None) == revoked,
                  "Invalid transcript award.")
            if row["kind"] in ("course", "module"):
                calculated = credential_id({"kind": row["kind"], "id": row["award_ref"], "receipt": item["verified_hash"]})
            else:
                calculated = "ltk-credential-" + item["verified_hash"]
            check(item["credential_id"] == calculated and calculated not in identifiers,
                  "Invalid or duplicate transcript credential ID.")
            seen.add(ref)
            identifiers.add(calculated)
    except ValueError:
        return {"status": "tampered", "valid": False, "reason": "invalid_transcript"}
    digest = content_id({key: value for key, value in document.items() if key != "transcript_sha256"})
    if (digest != document["transcript_sha256"] or (expected_hash is not None and expected_hash != digest)
            or (local is not None and local != document)):
        return {"status": "tampered", "valid": False, "reason": "transcript_mismatch"}
    return {"status": "valid", "valid": True, "transcript_sha256": digest,
            "anchored": expected_hash is not None or local is not None}
