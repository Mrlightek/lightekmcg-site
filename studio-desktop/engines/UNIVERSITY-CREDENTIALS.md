# University credential verification and transcripts

Use these tools to verify a University award on `main` and share a transcript without sending the learner database. The verifier replays the local ledger, recomputes each event’s canonical SHA-256 digest and parent link, and reconstructs progression before matching an award to its receipt.

## Verify a Lab Record

Run from `studio-desktop` with Python 3.9 or later. Use `python` on Windows, or `python3` where that is your launcher. The same commands work on macOS, Windows, and Linux without Node, an internet connection, or any model runtime.

```text
python -m lightek_intelligence university --ledger learner.sqlite3 verify-credential final-record.json
```

The input can be the entire [Lab Record](../schemas/lightek-university-lab-record.schema.json) or its standalone `credential_ledger` object. For a full Lab Record, the tool also checks stable learner and grading fields. Live branch recommendations can change and are excluded from this comparison.

| Status | Meaning |
| --- | --- |
| `valid` | A passing Final has a matching merge receipt on University `main`. |
| `pending` | The submission hash matches an existing attempt. The attempt has no award on `main`. |
| `revoked` | The original award hash matches, and the current ledger contains its revocation event. |
| `missing` | The verification file, ledger, or attempt could not be found. |
| `tampered` | The claim, hash chain, trusted head, or recorded award failed verification. |
| `unavailable` | The tool could not read the input or local ledger. |

The response includes `hash_verified` and `valid`. Scripts should check `valid` for acceptance. Pending and revoked receipts may have intact hashes. The CLI writes a JSON result and exits zero only for `valid`; other states exit one. For a pending claim, `verified_hash` must match its attempt. For an issued or revoked claim, it must match the accepted merge for that particular attempt. When an assessment improves later, the initial credential ID stays stable and each merged attempt keeps its own receipt.

If you have a separately trusted current ledger head, pass `--expected-head` with the full digest. This detects a replaced or truncated snapshot, including a snapshot that predates a revocation. Use a head supplied by the originating authority. The stored SHA-256 chain checks integrity, with trust coming from the source of the ledger or the independently obtained digest.

## Export and verify a transcript

```text
python -m lightek_intelligence university --ledger learner.sqlite3 transcript > transcript.json
python -m lightek_intelligence university --ledger learner.sqlite3 verify-transcript transcript.json
python -m lightek_intelligence university verify-transcript transcript.json --expected-sha256 TRUSTED_TRANSCRIPT_DIGEST
```

Replace `TRUSTED_TRANSCRIPT_DIGEST` with the full `transcript_sha256` from a separate trusted channel. `verify-transcript` checks the [transcript schema](../schemas/lightek-university-transcript.v1.schema.json) and SHA-256 of the canonical export body, with the digest field omitted. With an explicit `--ledger`, it also replays the current local ledger and compares the complete transcript. Either an independently supplied digest or the local comparison yields `anchored: true`. Without either, `anchored: false` indicates the file is internally consistent. A matching checksum by itself cannot establish issuer identity or current revocation status. For current status, compare with the originating ledger or obtain a fresh trusted transcript digest.

The transcript contains award types and curriculum references, mastery at issuance, UTC dates, main receipts, and revocation hashes when applicable. It omits learner identifiers, recipes, grading evidence, branch payloads, and local paths. References such as `pipeline/delivery-capstone` are portable curriculum IDs. Credential IDs and receipts are opaque public integrity references. Authentication and signing material belong in LightekVault::Service or the OS keychain. The JSON and CLI exit codes give future hosts a verification interface independent of the Studio UI.

A transcript includes issued and revoked awards, with the original issuance receipt for each. If a [University rollback](UNIVERSITY-WORKFLOW.md#roll-back-the-latest-merge) revokes an award and a fresh merge later qualifies again, the transcript includes both the revoked award and the new credential. Assessment, course, and module awards earned in the same merge have distinct IDs. Keep the existing `university export` command for private ledger backup or full replay. Its contents are richer than the public transcript.

## Record a revocation

With access to the originating ledger, pass the selected credential ID from that transcript:

```text
python -m lightek_intelligence university --ledger learner.sqlite3 revoke-credential CREDENTIAL_ID
```

Revocation appends a hash-verified event for that award. The original merge and mastery history remain in place. Repeating the same command returns the existing revocation receipt. An older issued claim with the correct hash will now verify as `revoked` against the current ledger. Revoking an assessment does not revoke a separately issued course or module credential. Re-export the transcript after a revocation and distribute the new digest if you verify externally.

Run `python test/university-credentials.py` from `studio-desktop` to exercise valid, pending, missing, tampered, and revoked receipts, deterministic export, and data isolation. The University CI matrix runs those tests on Intel macOS, Windows, and Linux. Native Big Sur acceptance uses the same local commands.
