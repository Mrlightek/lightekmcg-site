# Lightek University

University is a local Lightek Intelligence program with an ordered curriculum, deterministic lab builds, verified progression, and an exportable credential ledger. Its versioned [curriculum](university-curriculum.v1.json) and [JSON contracts](../schemas/lightek-university.v1.schema.json) ship with the Intelligence engine.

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

## Credential ledger and verification

SQLite transactions append genesis, policy, enrollment, attempt, merge, and reset events. A merge records the previous main snapshot, the evaluated attempt, and the issued awards. Each event carries a sequence number, UTC timestamp, previous digest, and SHA-256 digest of its canonical JSON fields. Credentials include assessment/module/course identifier, initial verified mastery, award time, attempt digest, and merge receipt. Later improvements advance mastery on main and retain the original credentials.

Export includes the opaque learner ID, curriculum digest, trusted progression head, event log head, entries, and credentials. Entries include the evaluated numeric recipes, so the verifier can reproduce rubric scores, validate prerequisite and branch transitions, and recompute awards. Keep the historical curriculum and scorer with historical exports.

```sh
python3 -m lightek_intelligence university export > "$private_export"
python3 -m lightek_intelligence university verify "$private_export" --expected-head "$trusted_head"
```

Obtain `trusted_head` from the originating system over a separate trusted channel. An anchored verification checks the replayed ledger against that digest. Verification without an anchor establishes internal consistency. Learner identity and institutional attestation require separate issuer authentication. The local database format is distinct from the Studio workflow-profile database. University stores integer recipes, local policy, and opaque learner IDs. Authentication belongs in LightekVault::Service or OS keychain integrations. Studio projects and media manifests remain separate.

For script integration, invoke the commands as subprocesses and consume their JSON responses. Put global Intelligence options before the command and University options immediately after `university`. Policy, merge, and reset are explicit local learner operations. The Python API lives in `lightek_intelligence.university`. The CLI and schemas provide integration points for future native screens, mobile hosts, and LightekOS.
