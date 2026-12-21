# SME workflow reports

Lightek Intelligence validates paired benchmark evidence first. The scorer computes sample counts, median elapsed time per frame, median peak process-tree RSS, failed frames and output-check results. Its relative score is a delta against that run's baseline. The report reads the immutable base and candidate snapshots, computes the exact settings diff, and gets current merge eligibility from the same rules used by the merge command. Rendering prose does not grant apply authority.

## Voice contracts

| Voice | Leads with measured evidence | Review separately |
| --- | --- | --- |
| Graphics & look-dev | Decoded-frame parity and the lossless PNG setting | Edge halos, alpha mattes, banding, tone/LUT drift, and proxy versus full-resolution texture/mask detail |
| CAD & scene | Scene continuity parity | Sightlines, clearance, anchors, mesh density, rig stability, and spatial constraints |
| Motion & timing | Audio/video output parity | Easing curves, frame holds, beat-sync snap, transition pacing, and FX/PHYS feel |
| Render & pipeline | Frame, audio and continuity gates, elapsed time, and peak RSS | Chunk frame ranges, CPU utilization, disk writes, retries, Draft/Final coverage, and balance across local-mac, local-win and local-linux workers |

All four voices show the same score, before/after measurements, failed-frame counts, and exact setting values. The domain checklist identifies separate inspection work. Use visual review to locate an edge halo, scene measurements to confirm clearance, and a timing review to rate transition pacing. The render voice reports the actual benchmark worker platform. Per-worker counts, retry rates and preset comparisons require their own evidence.

The implementation is a fixed vocabulary and pure formatter in `lightek_intelligence/sme.py`. The formatter uses structured benchmark values, the proposal slug, and opaque snapshot and evidence digests. It runs locally without a model dependency. Keep identifiers free of credentials. JSON exports use the [SME branch report schema](../schemas/lightek-intelligence-sme-report.schema.json). Preferences keeps the detailed projection and exposes the export under its `contract` key. The [synthetic example](../schemas/fixtures/lightek-intelligence-sme-report.json) shows two proposals from the same main snapshot.

## Review and apply

In **Lightek Studio → Intelligence Preferences**, select a workflow proposal, choose a voice, and open **SME Report…**. Fixes and experiments are labeled separately. Merged proposals can still be inspected. Use **Merge into main** for an eligible proposal or **Restore Snapshot…** to return to an earlier trusted configuration.

- **What should be better** covers a `should/*` workflow fix. Manual merge requires a current base and passing safety checks. Auto-merge also requires explicit opt-in, an allowed change, the configured score threshold, and a matching local platform and verified engine set. The idle scheduler additionally requires a locally collected benchmark and an idle editor and renderer.
- **What could be better** covers a `could/*` experiment. A reviewed experiment can merge manually after its hard checks pass. Automatic merge also requires the separate **Allow could/ experiments** opt-in.
- A historical report identifies the recorded merge commit and its pre-merge snapshot. Restoring that snapshot writes a new main commit and restores the entire settings profile at that point, including any settings changed by later merges. Existing renders keep their pinned profile. If main is a rollback commit, its restored snapshot appears in the report.

From `studio-desktop`, use the same local workflow store as Studio:

```sh
python3 -m lightek_intelligence --store "$workflow_db" report should/cheaper-png --voice graphics_lookdev
python3 -m lightek_intelligence --store "$workflow_db" report could/extra-thread --voice render_pipeline --json > sme-report.json
verified_set="$(python3 engine_packages.py verify)"
python3 -m lightek_intelligence --store "$workflow_db" report should/cheaper-png --verified-engine-set "$verified_set"
```

The command omits the verified-engine-set assertion unless it is passed explicitly, so automatic eligibility is blocked if the current set is unverified. The Preferences panel verifies the installed package set before rendering the report. Use [the runbook](RUNBOOK.md) for manual merge, opt-in policy and snapshot rollback commands.

## Contract validation and scoring

```sh
python3 -m lightek_intelligence validate-report sme-report.json
```

The runtime validates the bundled Draft 2020-12 schema without a third-party package. It checks required fields, types, date-time, and enums, then checks matching branch prefixes, unique branches, score arithmetic, portable relative change paths, and coherent merge metadata. The only accepted rollback command is the generated wrapper plus the snapshot digest. Validation reads reports as data. Merge and rollback resolve trusted local SQLite state independently.

The measured performance rating retains its existing elapsed/RSS weighting and hard gates. Report scores use a neutral baseline of 50. The candidate score is 50 plus half the raw rating, so both scores fit 0–100 and their difference is the reported `score_delta`. Policy `min_score_delta` uses these same normalized units. Existing policies are read with their original threshold divided by two and with experiment auto-merge disabled.

The role IDs are `graphics_lookdev`, `cad_scene`, `motion_timing`, and `render_pipeline`. Each report uses a UTC generation timestamp and a job ID derived from the selected immutable candidate IDs and their shared base. Pass several branch names to `report` to include them in one batch. All branches in a batch share its rollback snapshot. The example's synthetic IDs document the shape and cannot establish a snapshot in a user's workflow store.

`pending_review` identifies an eligible unmerged proposal. `skipped` covers stale or gate-blocked proposals. `merged` and `rolled_back` preserve the actual merge mode and commit ID. Auto mode is recorded when a merge actually occurs. A pending or skipped candidate uses manual mode. Before a merge, the rollback block shows the proposed base. When applying the proposal, the merge transaction pins that immutable main snapshot before advancing the ref. After a later rollback, the original merge remains in history and the report reflects whether it is on the effective main lineage.
