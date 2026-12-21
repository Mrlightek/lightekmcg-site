# Lightek Intelligence degree

Lightek Intelligence enrolls itself as an engine candidate in a dedicated University ledger. It calibrates a bounded recommendation profile using deterministic benchmarks. A human approves each promotion by supplying the reviewed University `main` hash. Studio production grading, renderer options, and human learner records remain independent of the engine candidate's profile.

| Course | Module | Capstone lab | Prerequisites |
| --- | --- | --- | --- |
| Telemetry & Rubric Calibration | Handoff scoring | `telemetry/calibration` calibrates separate Draft and Final gaps while preserving required GIMP, CAD, JS, and PNG checks. | Placement establishes the baseline. |
| Branch Routing & Merge Discipline | Advancement | `routing/branch-gates` calibrates which optional gains warrant a `could/*` recommendation. Fixtures cover failed rubrics, missing prerequisites, stale snapshots, Draft, and zero-gain merge requests. | Telemetry |
| SME Consensus & Conflict Resolution | Cross-worker review | `consensus/sme-consensus` calibrates the render evidence weight in a four-role vote. It tests graphics, CAD, motion, and render disagreement across the three local worker profiles. | Routing |
| Ledger Integrity & Rollback Safety | Main receipts | `integrity/snapshot-safety` calibrates when otherwise valid evidence needs refreshing. The fixtures require a valid chain, matching snapshot, and verified receipt. | Consensus |
| Lightek Intelligence Degree | Integrated calibration | `intelligence/degree-capstone` reproduces the approved profile across every protected case and issues the program credential. | All four courses |

The [curriculum](intelligence-degree.v1.json) and [labeled benchmark cases](intelligence-degree-benchmarks.v1.json) are pinned together in the engine ledger. Worker profiles in the benchmark are deterministic scenarios. The cross-platform CI runs on real operating systems. This program does not measure worker latency or distributed routing performance.

## Run placement and calibration

From `studio-desktop`, use a separate writable ledger for the engine candidate. Substitute the attempt receipt from `lab_record.credential_ledger.entry_id` and the main digest returned by training. Use the Python launcher appropriate to your platform.

```text
python -m lightek_intelligence university --engine --ledger degree.sqlite3 init
python -m lightek_intelligence university --engine --ledger degree.sqlite3 catalog
python -m lightek_intelligence university --engine --ledger degree.sqlite3 degree-placement
python -m lightek_intelligence university --engine --ledger degree.sqlite3 degree-train telemetry/calibration
python -m lightek_intelligence university --engine --ledger degree.sqlite3 workflow ATTEMPT
python -m lightek_intelligence university --engine --ledger degree.sqlite3 degree-promote ATTEMPT --expect-main REVIEWED_MAIN
```

Repeat training and promotion in prerequisite order. Training opens a `should/*` branch for remediation or a `could/*` branch for optional routing optimization and integrated capstone work. Candidate selection searches the published integer bounds, considers only the course's fields, and ranks training accuracy first and distance from the current profile second. The held-out suite does not participate in search. Promotion requires a strict gain on both the training and held-out suites for tuning courses. Any previously correct case that becomes incorrect blocks promotion. The degree capstone requires full parity and leaves the approved profile in place.

Placement reports misses and false alerts or missed defects. To include past artifact results, add `--history-ledger learner.sqlite3 --history-record lab.json` to placement or training. Repeat `--history-record` for more results. Each artifact record is checked against its originating University ledger. Only Draft/Final and pass/fail are copied into the engine ledger. Those historical observations exercise required evidence handling. Labeled fixture cases supply the grading-gap and cross-SME disagreement benchmarks.

## Consume approved rules and verify a promotion

Use `degree-route lab-work` to inspect a real Studio handoff with the packaged artifact grader and categorize its Draft and Final results. Node is required for grading actual handoffs. Use `degree-evaluate telemetry signals.json` to route bounded caller telemetry through the approved profile. The fixture `values` arrays are examples of the input format.

| Course selector | Ordered JSON signals |
| --- | --- |
| `telemetry` | Preset, gap points, all required checks passed |
| `routing` | `route` or `merge`, Final flag, pass flag, prerequisite flag, snapshot flag, gain points |
| `consensus` | Worker profile `local-mac`, `local-win`, or `local-linux`, then four review votes in graphics, CAD, motion, render order |
| `integrity` | Chain verified, snapshot matches, receipt verified, evidence age in snapshot steps |

After changing `main`, the promotion transaction independently replays the ledger, verifies the new credential, and checks protected benchmark parity. Add `--post-handoff lab-work` to verify the actual Draft and Final handoff in the same transaction. A post-check failure immediately appends a rollback, restores the old rule profile, revokes the affected credential receipts, and exits with status one. Manual rollback requires the exact predecessor and current merge digest. The standard University merge command cannot bypass degree promotion.

```text
python -m lightek_intelligence university --engine --ledger degree.sqlite3 rollback SNAPSHOT --expect-main MERGED_MAIN
python -m lightek_intelligence university --engine --ledger degree.sqlite3 verify-credential final-record.json
python -m lightek_intelligence university --engine --ledger degree.sqlite3 transcript > transcript.json
python -m lightek_intelligence university --engine --ledger degree.sqlite3 verify-transcript transcript.json
```

Engine learners use `engine-` followed by an opaque 32-character hex reference. Degree Lab Records use the `intelligence_systems` track and the shared Novice through Ivy Distinction mastery bands. Final degree milestones require every assessment gate. Credential hashes, transcript redaction, and rollback audit use the existing University contracts. Full private exports replay against the pinned curriculum and fixture digest. Keep Vault or OS keychain material outside code, rule profiles, manifests, and evidence. The JSON interfaces can be consumed by future mobile and LightekOS hosts.

Run `python studio-desktop/test/university-degree.py` from the repository root. CI exercises the suite on Intel macOS, Windows, and Linux. Use the same command on Intel Big Sur for native acceptance.
