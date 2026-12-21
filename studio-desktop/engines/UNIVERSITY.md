# Lightek University

University is a local Lightek Intelligence program with an ordered curriculum, deterministic lab builds, verified progression, and an exportable credential ledger. Its versioned [curriculum](university-curriculum.v1.json) and [JSON contracts](../schemas/lightek-university.v1.schema.json) ship with the Intelligence engine.

Open **University** in the Studio toolbar to capture a Picture shot, run a lab, compare results, and merge a passing Final into University `main`. For hands-on Studio assignments, remediation drills, and sample receipts, see the [starter course guide](UNIVERSITY-STARTER.md). Run `python3 -m lightek_intelligence university catalog --starter` to get the machine-readable guide joined to the pinned rubric.

| Department | Starter course | Capstone |
| --- | --- | --- |
| Graphics and Look Development | Raster Compositing | Build alpha compositing and full-resolution versus proxy byte budgets. |
| CAD and Spatial Systems | Scene Layout | Resolve world anchors, check opening clearance, and calculate the widening required. |
| Motion and Timing | Shot Timing | Clamp holds, snap to beats, and calculate transition start. |
| Pipeline and Systems Engineering | Sequence Delivery | Plan chunk counts, intermediate sequence storage, and the verified-prefix resume boundary before muxing. |
| Production Craft | Editorial Planning | Deliver a frame-accurate cut with bounded media handles and timing in milliseconds. |

Each starter course has a module with a lab, checkpoint, and capstone in that order. Production Craft requires mastery in the other four courses. Sequence Delivery includes a tighter-budget honors build after its core capstone. The curriculum file supplies each assignment, input register order, reference cases, named outputs, and rubric. Cases are reproducible educational fixtures. Course awards require every required assessment and use the lowest verified assessment score in that course at award time.

## Build recipes and grading

A submission is a JSON recipe with a `steps` array and an `outputs` array. Each case loads its ordered inputs into registers beginning at zero. Every step appends a result register. Operands are bounded integer literals or an earlier register such as `{"ref": 0}`. Output operands follow the assessment's output order. Supported operations are `add`, `sub`, `mul`, `div` (floor), `ceil_div`, `min`, and `max`. Recipes use up to 64 steps. Division by zero and intermediate magnitudes over one billion count as failed builds.

The engine executes the recipe on every case and computes reference results locally. The submission provides a build recipe, with telemetry collected by the evaluator.

| Dimension | Calculation |
| --- | --- |
| Accuracy | Floor of 100 times correct outputs divided by required outputs across all cases. |
| Reliability | Floor of 100 times wholly correct cases divided by total cases. |
| Efficiency | The lower of 100 and floor of 100 times the lab's operation budget divided by the recipe's operation count, with denominator at least one. |
| Mastery | Floor of the weighted score, using 60% accuracy, 25% reliability, and 15% efficiency. |

Every verified result needs zero failed builds and must meet the assignment's separate accuracy, reliability, and mastery gates. Core lab gates are 75/75/85, checkpoints are 100/100/90, and capstones are 100/100/95. The honors build requires 100/100/98. Efficiency measures deterministic work, so the same recipe and catalog produce the same score across platforms. It does not grade actual render time or GPU output.

## Learning branches

- **main** points to the latest verified merge receipt. A normal passing attempt is staged for review. Merge uses current prerequisite checks and requires an improvement over any verified mastery for that assessment.
- **should/** opens a targeted remediation exercise after a failed result, or points to the first unmet prerequisite when enrollment is blocked. Submit subsequent recipes with that branch selected.
- **could/** opens an eligible elective or honors exercise. Awards from that work are optional and leave required course progress independent.
- **Opt-in policy** controls enrollment and merge separately. Auto-enrollment opens remediation after an eligible failure and offers optional work when prerequisite mastery is verified. Auto-merge applies only passing improvements through the same gates as manual merge. Both start disabled.
- **Branch reset** uses the branch's recorded main snapshot. Reset closes the open experiment and leaves its evidence in the ledger. Pending attempts on a closed branch lose merge eligibility. The current main, earned credentials, and later verified merges remain intact. Re-enroll to continue on a fresh branch.

## Local CLI

Use Studio's normal Python environment from `studio-desktop`. Supply `--ledger` after `university` to select an isolated learner database. The default is `university.sqlite3` alongside the local Intelligence workflow database in the user's Studio data directory. Keep exported records in a private location outside Studio projects.

```sh
python3 -m lightek_intelligence university init
python3 -m lightek_intelligence university catalog
python3 -m lightek_intelligence university enroll graphics/matte
python3 -m lightek_intelligence university submit graphics/matte schemas/fixtures/university-matte-recipe.json
python3 -m lightek_intelligence university merge "$attempt_id"
python3 -m lightek_intelligence university status
```

Set `attempt_id` to the receipt returned by `submit`. The worked matte recipe demonstrates register syntax. To submit branch work, pass `--branch "$branch_name"`. To reset it, run `university reset "$branch_name" --snapshot "$branch_snapshot"`. To enable automatic enrollment while keeping manual review, run `university policy --auto-enroll on --auto-merge off`. Use the existing native Python launcher on Windows.

## Lightek Intelligence degree

Lightek Intelligence can enroll as an engine candidate and calibrate bounded rules on a separate University ledger. See the [degree curriculum, lab runner, and promotion guide](UNIVERSITY-INTELLIGENCE-DEGREE.md).

## Branch review and rollback

Use the [University review workflow](UNIVERSITY-WORKFLOW.md) to combine the Lab Record, SME branch report, reviewed merge, and credential verification. The Studio University panel displays the same SME assessment for a named branch.

## Credential ledger and verification

Use the [credential verification and transcript guide](UNIVERSITY-CREDENTIALS.md) to verify an award and export a shareable summary. The private ledger export below is for replay and recovery.

SQLite transactions append genesis, policy, enrollment, attempt, merge, and reset events. A merge records the previous main snapshot, the evaluated attempt, and the issued awards. Each event carries a sequence number, UTC timestamp, previous digest, and SHA-256 digest of its canonical JSON fields. Credentials include assessment/module/course identifier, initial verified mastery, award time, attempt digest, and merge receipt. Later improvements advance mastery on main and retain the original credentials.

Export includes the opaque learner ID, curriculum digest, trusted progression head, event log head, entries, and credentials. Entries include the evaluated numeric recipes, so the verifier can reproduce rubric scores, validate prerequisite and branch transitions, and recompute awards. Keep the historical curriculum and scorer with historical exports.

```sh
python3 -m lightek_intelligence university export > "$private_export"
python3 -m lightek_intelligence university verify "$private_export" --expected-head "$trusted_head"
```

Obtain `trusted_head` from the originating system over a separate trusted channel. An anchored verification checks the replayed ledger against that digest. Verification without an anchor establishes internal consistency. Learner identity and institutional attestation require separate issuer authentication. The local database format is distinct from the Studio workflow-profile database. University stores integer recipes, local policy, and opaque learner IDs. Authentication belongs in LightekVault::Service or OS keychain integrations. Studio projects and media manifests remain separate.

For script integration, invoke the commands as subprocesses and consume their JSON responses. Put global Intelligence options before the command and University options immediately after `university`. Policy, merge, and reset are explicit local learner operations. The Python API lives in `lightek_intelligence.university`. The CLI and schemas provide integration points for future native screens, mobile hosts, and LightekOS.

## Lab record contract

[Intelligence Lab Record schema](../schemas/lightek-university-lab-record.schema.json) defines the portable report for one evaluated attempt. The [sample record](../schemas/fixtures/lightek-university-lab-record.json) shows a Final matte lab that advanced `main` through a remediation branch. It uses a synthetic learner and is useful for validator and UI development.

`submit` returns the report in its `record` field. Use `record` with the original attempt receipt to get current branch and credential status after a merge or reset. Attempt time and scores stay fixed. `learner_ref` is the opaque ID of the ledger, and `course_id`, `module_id`, and `lab_id` identify the curriculum location. Track names are `graphics_lookdev`, `cad_spatial`, `motion_timing`, `pipeline_systems`, and `production_craft`.

| Field | Rule |
| --- | --- |
| `lab.checks` | Accuracy, Reliability, and Efficiency contribute up to 60, 25, and 15 points respectively. Scores add up before flooring the percentage. Accuracy and Reliability must pass their rubric gates, including zero failed builds for Reliability. The Efficiency flag shows whether the operation budget was met. Its points still contribute if it misses that budget. |
| `mastery` | Uses the rubric's mastery threshold. Delta is the attempt's score minus the verified score for that assessment at submission, defaulting to zero as the baseline for a first attempt. |
| `lab.preset_mode` | Draft grades practice and can recommend remediation. A passing Final is eligible for manual or opted-in automatic merge, subject to prerequisites, branch state, and improving verified mastery. The CLI defaults to Final, and earlier ledger attempts replay as Final. These labels apply to University attempts. |
| `branches` | `should/*` is remediation or prerequisite practice. `could/*` is eligible elective or honors work. `recommended` means available to enroll, `active` means open for submissions, `merged_to_main` means accepted, and `deferred` means reset. Branch targets are portable curriculum references. |
| `credential_ledger` | `entry_id` is the attempt SHA-256 receipt. A pending record has a null credential ID and repeats the attempt receipt in `verified_hash`. An issued record carries the stable credential ID from the first qualifying merge for that assessment and the SHA-256 merge receipt for this attempt in `verified_hash`. Imports can structurally represent `revoked`, while this local ledger records issuance and preserves earned credentials on branch resets. |

| Mastery score | Tier |
| --- | --- |
| 0–59 | `novice` |
| 60–79 | `practitioner` |
| 80–94 | `proficient` |
| 95–100 | `ivy_distinction` |

```sh
python3 -m lightek_intelligence university submit graphics/matte schemas/fixtures/university-matte-recipe.json --preset-mode draft
python3 -m lightek_intelligence university record "$attempt_id" > "$private_lab_record"
python3 -m lightek_intelligence university validate-record "$private_lab_record"
python3 -m lightek_intelligence university verify-record "$private_lab_record"
```

`validate-record` checks the versioned JSON contract plus cross-field rules for point bounds, score and delta arithmetic, branch types and paths, and credential status. `verify-record` replays the selected local ledger and compares the report with its current projection, including the recorded curriculum and award receipts. Refresh the report after any branch or credential status change. For portable verification of a historical state, export and verify the full ledger with its independently obtained trusted head. Scripts can use the packaged test fixture for shape and semantic validation and the local ledger for attestation. A lab record contains neither submitted recipes nor auth material. Keep exports separate from project bundles and share learner records only as intended.
