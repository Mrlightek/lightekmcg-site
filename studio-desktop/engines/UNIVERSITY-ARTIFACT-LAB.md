# University lab · Verify a Studio PNG handoff

Use this practical alternative to the `pipeline/delivery-capstone` recipe after merging the **Chunks** and **Budget** prerequisites. The lab uses the same 95-point mastery gate and contributes to the same Pipeline Systems module and course. A passing Final can advance University `main` and unlock Sequence Delivery Honors. A failed attempt offers a `should/*` exercise. Grade a repaired handoff on that branch to close it when the Final merges.

## What the grader checks

| Check | Evidence for 20 points | Remediation |
| --- | --- | --- |
| Shot and chunk contract | `shot.json` and `chunks.json` pass the shipped validators. Frame ranges cover the shot exactly, Draft and Final resolutions match their contracts, and chunks pin the same `SceneContinuityState` hash. | Fix frame gaps, aspect ratios, and continuity mismatches before preparing the downstream files. |
| GIMP layer and mask integrity | Declared raster files are complete 8-bit RGB/RGBA PNGs. There is a masked layer, and each declared layer mask and its source raster share dimensions. The referenced Bible file is present. | Export aligned layer and mask PNGs into the project-relative paths recorded in the sidecar. |
| CAD camera and mask bindings | The Studio CAD resolver resolves geometry, anchors, and constraints. The active camera has a distinct mount and target, and geometry has a bound mask. | Resolve anchor placement and carry the matte binding into CAD before regenerating frame states. |
| JS evaluated frame states | Motion, a transition, and a filter injection exist. Each selected-quality chunk’s `cad/evaluated-frames.json` matches the packaged evaluator for the shot, including its continuity and scene digests. | Re-evaluate the shot and replace stale states after editing timing, filters, beat cues, `[FX: ...]`, or `[PHYS: ...]`. |
| PNG sequence and repeat parity | Both runs contain exactly the expected filenames. Each PNG passes size, CRC, and scanline verification. Every frame matches its counterpart byte for byte. | Travel through the ordered chunks, regenerate the damaged or stale frame files, and rerun at the same quality and lossless compression. |

Each passing check earns 20 points. A failed or blocked check earns zero. All five are required. Mastery tiers, deltas, and credential metadata use the existing University rules and [Lab Record contract](../schemas/lightek-university-lab-record.schema.json). For example, a single failed PNG check with the four other checks passing scores 80, which is Proficient and below this capstone’s gate. Draft checks the Draft paths. Only a passing Final can merge. Existing opted-in auto-merge settings still apply.

The grader uses Python’s standard library and the packaged JavaScript evaluator through Node. It does not open GIMP, render in Blender, contact workers, or mux video. The existing Studio worker still owns headless Blender execution, central-index discovery, peer rendering, and the matching `local-mac`, `local-win`, or `local-linux` fallback. The grader checks the artifacts those paths produce. The same file contract can be consumed by future host implementations. Voice presets, Series and Character Bibles, captions, foley, and timeline audio remain inputs to the production workflow. This exercise ends at the validated PNG handoff before the existing picture/audio mux.

## Run the sample

Run from `studio-desktop`. Use Python 3.9 or later and a compatible Node executable on PATH. On Windows, use `python` if that is your launcher. The fixture builder creates the new `lab-work` folder with a short vertical two-chunk shot, Draft/Final PNGs, JS state files, and prerequisite recipes. Its images are synthetic test data. Use a separate demo learner ledger outside that folder.

```sh
python3 schemas/fixtures/university-artifacts/build_fixture.py lab-work
python3 -m lightek_intelligence university --ledger demo-university.sqlite3 init
python3 -m lightek_intelligence university --ledger demo-university.sqlite3 submit pipeline/chunks lab-work/recipes/chunks.json
python3 -m lightek_intelligence university --ledger demo-university.sqlite3 merge <chunks-attempt>
python3 -m lightek_intelligence university --ledger demo-university.sqlite3 submit pipeline/budget lab-work/recipes/budget.json
python3 -m lightek_intelligence university --ledger demo-university.sqlite3 merge <budget-attempt>
python3 -m lightek_intelligence university --ledger demo-university.sqlite3 grade-artifacts lab-work --preset-mode draft > draft-record.json
python3 -m lightek_intelligence university --ledger demo-university.sqlite3 grade-artifacts lab-work --preset-mode final > final-record.json
python3 -m lightek_intelligence university validate-record final-record.json
```

Replace the angle-bracket arguments with the corresponding `attempt` receipt from each prerequisite submission. For Final use `credential_ledger.entry_id` from `final-record.json`. To try remediation, damage or remove a PNG in the repeat tree, grade again, and enroll with `university enroll pipeline/delivery-capstone` on the same ledger. Repair the handoff, grade a Final with `--branch` and the returned branch name, then merge that attempt.

```sh
python3 -m lightek_intelligence university --ledger demo-university.sqlite3 verify-artifacts <final-attempt> lab-work
python3 -m lightek_intelligence university --ledger demo-university.sqlite3 merge <final-attempt>
python3 -m lightek_intelligence university --ledger demo-university.sqlite3 record <final-attempt> > issued-record.json
python3 -m lightek_intelligence university --ledger demo-university.sqlite3 verify-record issued-record.json
python3 test/university-artifacts.py
```

`python3 -m lightek_intelligence.university.artifact_grader --ledger demo-university.sqlite3 lab-work --preset-mode final` is a standalone script entry point for the same grader. Successful CLI invocations emit one JSON record to standard output whether the lab passes or fails. Inspect `lab.passed` in automation. An invalid invocation or ledger error exits nonzero. Only the merge issues a credential.

For the automated local and CI smoke workflow, run `python studio-desktop/sequence_worker.py --university-smoke` from the repository root. See the [smoke runbook](RUNBOOK.md#run-the-university-smoke-check) for platform coverage and troubleshooting.

## Use a Studio handoff

- Copy the shot and chunk sidecars into the lab folder as `shot.json` and `chunks.json`. Keep declared inputs and output paths relative. For the sample rubric, use two or more chunks and no more than 120 frames, with each assessed PNG at most 16 MiB.
- Use the existing [PNG sequence runner](../schemas/SEQUENCE.md) in PNG-only mode to produce the primary pass. Keep its per-chunk `cad/evaluated-frames.json`. Run the same shot and quality independently with the same PNG compression and place the second run’s PNGs under `repeat/`, preserving the manifest’s relative sequence paths. For a transition, evaluate against black at the opening of this self-contained shot.
- Byte parity measures the files provided. It cannot establish that the two exports ran independently or attest which worker produced them. The GIMP check measures integrity and layer/mask alignment by dimensions. Visual matte quality and editorial or audio review remain separate.
- The private ledger stores versioned stage digests and recomputes the grade from them during replay. Individual Lab Records contain rubric marks and opaque ledger receipts. The original artifacts stay external. Run `verify-artifacts` against a complete attempt to compare the submitted files with its receipts. Keep learner ledgers separate from project bundles and put auth material in LightekVault::Service or the OS keychain.
