# University lab review and main workflow

Grade a lab or build, review the SME findings, and merge a passing Final with a verified credential. Open **SME Branch Report** under **Mastery & Credentials** in Studio. Automation can read the same result through the Intelligence CLI.

University `main` records mastery and awards. The Studio render-optimization `main` still owns settings such as render threads and PNG compression. Both use the SME branch report contract. University reports identify their workflow as `university-1` and use a University rollback command descriptor.

## Grade and review a branch

Run from `studio-desktop` with an initialized University ledger. Use the [starter course](UNIVERSITY-STARTER.md) for recipe prerequisites or the [artifact lab](UNIVERSITY-ARTIFACT-LAB.md) for a PNG handoff. The examples use PowerShell- and POSIX-compatible command arguments. Use the appropriate Python launcher for your host.

```text
python -m lightek_intelligence university --ledger learner.sqlite3 grade-artifacts lab-work --preset-mode draft --workflow
python -m lightek_intelligence university --ledger learner.sqlite3 enroll pipeline/delivery-capstone
python -m lightek_intelligence university --ledger learner.sqlite3 grade-artifacts lab-work --preset-mode final --branch BRANCH --workflow
python -m lightek_intelligence university --ledger learner.sqlite3 workflow ATTEMPT
```

Substitute the branch name returned by `enroll` and the attempt digest from `lab_record.credential_ledger.entry_id`. A failed attempt recommends or opens a `should/*` remediation branch. Enroll in an eligible elective or honors assessment to open its `could/*` branch. The recipe command `submit` accepts the same `--workflow` flag. A passing core attempt without an attached branch still has mastery and credential data, with a null SME report. Grade the remediation Final on the named branch to retain the branch history.

Each workflow response contains the validated Lab Record, the SME report for the attached or recommended branch, current University `main`, any manual merge blocker, and a credential verification result. The SME role follows the curriculum domain. CAD reports use `cad_scene` and Pipeline Systems uses `render_pipeline`. The report cites actual rubric checks and points. The mastery delta is relative to the score at submission. A Draft or failed attempt can be reviewed before it is eligible to advance.

For scripts, extracts of `lab_record` and `sme_report` can be checked with `university validate-record` and `lightek_intelligence validate-report`, respectively. Save the originating ledger for receipt verification.

## Merge and verify

```text
python -m lightek_intelligence university --ledger learner.sqlite3 workflow ATTEMPT --merge manual --expect-main REVIEWED_MAIN --transcript
```

Use the workflow response’s current `main` digest as `REVIEWED_MAIN`. Review and merge run in one transaction. A stale expected main blocks the merge. Passing Finals must meet the rubric and prerequisites and improve current mastery. A merge records its exact preceding snapshot and verifies its credential receipt in the response. Add `--transcript` to any workflow review to include the shareable transcript, or export it separately using the [credential guide](UNIVERSITY-CREDENTIALS.md).

Automatic progression requires `policy --auto-merge on` with an explicit `--auto-enroll on` or `off` choice. Add `--allow-could` to opt in for electives and honors. This policy applies to eligible submissions and to an explicit `workflow --merge auto`; neither bypasses Final and mastery gates. Existing ledgers with the older all-branch auto-merge setting retain that behavior. Save the policy again without `--allow-could` to restrict it. Manual review of a `could/*` branch remains available with automatic progression off.

## Roll back the latest merge

```text
python -m lightek_intelligence university --ledger learner.sqlite3 rollback PREVIOUS_SNAPSHOT --expect-main MERGED_MAIN
python -m lightek_intelligence university --ledger learner.sqlite3 workflow ATTEMPT --transcript
```

Use `sme_report.rollback.snapshot_id` as `PREVIOUS_SNAPSHOT` and the merge digest as `MERGED_MAIN`. When running a `university-1` report’s rollback descriptor, add the Intelligence launcher and the reviewed `--expect-main` digest as shown. The command restores only the latest merge’s exact predecessor. It rejects intervening merges and unrelated snapshots. Rollback appends a new main event and keeps the original evidence. It restores the prior mastery, closes the affected branch, and revokes newly issued awards from that merge. If the merge only improved an existing award, rollback revokes the improvement receipt and preserves the earlier award. Submit a fresh attempt to advance again. An open practice branch can still be discarded with `reset` before any merge.

The workflow runs locally with bounded deterministic checks. Artifact grading uses the existing Studio JS evaluator. Report references and artifact paths stay portable. No API keys, signing material, or model runtime are required. The transcript omits learner identifiers and private evidence. The Lab Record carries an opaque learner reference and is intended for the learner’s workflow and authorized reviewers. The two JSON contracts can also serve future host adapters.

Run `python test/university-workflow.py` from `studio-desktop` for the end-to-end checks. The University smoke matrix runs them on Intel macOS, Windows, and Linux. Run the same command for Big Sur acceptance.
