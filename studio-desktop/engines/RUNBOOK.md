# Studio engine update and rollback runbook

Run these commands from the repository root unless shown otherwise. Keep engine archives in a user-selected cache. Store the workflow database outside project folders.

## Verify and stage a release

```sh
python3 studio-desktop/engine_packages.py verify
python3 studio-desktop/engine_packages.py build ./studio-engine-cache
python3 studio-desktop/engine_packages.py verify --cache ./studio-engine-cache
```

Verification prints the engine set digest. On macOS, run `bash studio-desktop/macos/Build-Lightek-Studio.command --build-only` to build from the verified source. Add `--engine-cache=/absolute/path/to/studio-engine-cache` to use the cache. The build verifies engine bytes and the app signature before replacing the bundle. On Windows or Linux, distributors can use `engine_packages.py stage <fresh-resource-dir> --cache <cache-dir>` and `stage-host-assets <fresh-resource-dir>` alongside the normal host files and launchers. Keep the source checkout launcher for development.

A failed digest or dependency check blocks staging. Recover by restoring the pinned archive from the trusted release or regenerating it from the matching revision. Package verification is offline.

## Publish an independent engine update

1. Change the affected package and update its ownership list if the boundary changes.
2. Bump its version in `registry.json`. Use the same major for compatible updates. For breaking changes, update affected consumer contracts and validate the migration.
3. Run `python3 studio-desktop/engine_packages.py lock`, then `verify` and `build`. The generator rejects changed bytes under the same or earlier version.
4. Run `python3 studio-desktop/test/lightek-intelligence.py` and applicable shot, raster, CAD, PNG and editor regressions. Check the Signed sequence with existing presets, timeline edits, Bibles, caption/foley timing, and the exact Draft or Final selection. Review and publish the lock with the trusted host release. Retain the previous lock and archives.

Roll back engine releases by rebuilding from the previous trusted checkout and cache as a compatible set, or restoring the previous signed app backup. Verify the previous lock before rebuilding.

## Run the University smoke check

From the repository root, use Python 3.9 or later and put a Node executable compatible with your OS on PATH. The smoke does not need Blender, FFmpeg, Pillow, a GPU, a network connection, or a live learner account.

```text
python studio-desktop/sequence_worker.py --university-smoke
```

On macOS or Linux, use `python3` if `python` is unavailable, or call `bash studio-desktop/smoke-render-local.sh --university-smoke`. Run the flag by itself. Windows can use the Python entry point from PowerShell or Command Prompt.

The runner builds a short two-chunk fixture and isolated ledger in a temporary directory. It validates each grading record via `university validate-record`. It also checks that a missing schema field and inconsistent mastery arithmetic are rejected, and removes the repeat PNG, evaluated state, and GIMP mask in turn to confirm the expected 80, 60, and 40 mastery scores. It verifies that failed Finals and Drafts leave University `main` unchanged, then restores the files, grades a 100-point Final on its remediation branch, and verifies the issued receipt and honors enrollment. Only a fixed summary or a failure diagnostic appears in the terminal.

The [Studio University smoke workflow](../../.github/workflows/studio-university-smoke.yml) runs the same command on Intel macOS, Windows, and Linux. It verifies the pinned engines and runs artifact grading, credential verification, and transcript privacy tests. It runs on pushes and pull requests against `studio/standalone-desktop` that touch Studio or the workflow, and supports manual dispatch. The hosted Intel runner covers current macOS. Use the same local command on an Intel Big Sur workstation for OS and runtime acceptance. Native app builds, GPU rendering, peer transfer, and muxing have their own checks.

| Failure | Check |
| --- | --- |
| Node or fixture builder missing | Verify `node --version`. If running staged Studio resources, verify and restage the pinned engine set. |
| Grader or validator exits unexpectedly | Run the [artifact lab example](UNIVERSITY-ARTIFACT-LAB.md#run-the-sample) with a separate fixture folder and ledger, then rerun `university validate-record` on the resulting JSON. |
| Unexpected score, branch, or receipt | Run `python studio-desktop/test/university-artifacts.py` and compare the failing check with the artifact lab rubric. Keep the fixture and grader on the same Studio revision. |

The [University review workflow](UNIVERSITY-WORKFLOW.md) describes how to review a lab branch and roll back a University merge.

## Use Intelligence Preferences

1. On macOS, choose **Lightek Studio → Intelligence Preferences**. Select **PNG compression** or **Render threads**, then choose **Queue Benchmark**. The benchmark runs on built-in synthetic assets after the editor and render workers become quiet.
2. Choose an SME voice and open **SME Report…** to compare measurements, settings and merge eligibility. Review the evidence before applying a proposal. Choose **Merge into main** for a proposal that passes. Studio pins the settings for each Blender chunk or standalone sequence at job start. The legacy Blender writer maps PNG compression levels to its own lossless scale. For standalone runs, use the same workflow store to share the production idle lease.
3. To opt in, check **Automatically merge approved fixes when idle**, select the allowed settings, set the minimum score, and choose **Save Policy**. The idle coordinator reviews measured local should/ proposals. Use **Restore Snapshot** to restore an earlier main and review the resulting commit.

Install Node, Pillow, Blender, FFmpeg and FFprobe where the Studio worker can find them. The collector discards partial measurement sets when a benchmark is interrupted and requeues it when the editor becomes busy. Cancel removes the queued or running benchmark. Measured proposals persist in the workflow database. The default database is the user-scoped Studio Intelligence directory. Pass `--workflow-store` to the Python host for an explicitly chosen location. The macOS panel uses Studio’s local session authentication. Windows and Linux can use the same Python host and CLI workflow tools.

## Apply or roll back a workflow

From `studio-desktop`, assign a local workflow store. The examples use a shell variable. On Windows, call the same module with the equivalent PowerShell variable.

```sh
cd studio-desktop
workflow_db=/your/private/application-state/workflow.sqlite3
python3 -m lightek_intelligence --store "$workflow_db" status
python3 -m lightek_intelligence evaluate benchmark.json
python3 -m lightek_intelligence recommend benchmark.json
python3 -m lightek_intelligence --store "$workflow_db" propose should/cheaper-png benchmark.json --base "$base_digest"
python3 -m lightek_intelligence --store "$workflow_db" merge should/cheaper-png
```

Set `base_digest` to the commit shown by status. Prepare `benchmark.json` using the [paired telemetry schema](../schemas/intelligence-telemetry.v1.schema.json), with the measured settings and the digest printed by `engine_packages.py verify`. To get recommendations before testing a candidate, duplicate the measured baseline into both groups. A proposal must change at least one setting.

This example opts in to lossless PNG compression changes with a minimum score of 12.

```sh
python3 -m lightek_intelligence --store "$workflow_db" enable-auto --allow png_compression --min-score-delta 6
verified_set="$(python3 engine_packages.py verify)"
python3 -m lightek_intelligence --store "$workflow_db" auto-merge should/another-candidate --verified-engine-set "$verified_set"
```

Create the candidate branch before calling auto-merge. Pass `--workflow-store "$workflow_db"` to `smoke-render-local.sh` to render from the pinned trusted configuration. The path is a runtime option outside the shot and manifest. Use `history`, `branches`, and `events` to review decisions.

```sh
python3 -m lightek_intelligence --store "$workflow_db" disable-auto
python3 -m lightek_intelligence --store "$workflow_db" rollback
python3 -m lightek_intelligence --store "$workflow_db" status
```

Pass an earlier main digest to `rollback` to restore that snapshot. For database recovery, use an SQLite backup through the host backup mechanism or take a file copy with all processes closed. Retain the damaged file for diagnosis and restore the verified backup. Verify the recovered policy and leave auto-merge off until after review.

To test the local coordinator and native loopback contract, run `python3 studio-desktop/test/native-intelligence.py` from the repository root. Set `LTK_LIVE_BENCHMARK=1` to exercise actual Blender and FFmpeg measurements. Build the native app on macOS and check the Preferences workflow there as part of platform acceptance.

## Restore a snapshot from an SME report

Copy the snapshot ID from a report for the merged proposal. From the Studio source or packaged resources directory on macOS or Linux, run the trusted wrapper. Replace the placeholder with the 64-character snapshot ID.

```sh
LIGHTEK_WORKFLOW_STORE="$workflow_db" ./rollback.command "$snapshot_id"
```

The wrapper uses Studio's default workflow store when the environment override is absent. On Windows, run `python -m lightek_intelligence --store <workflow-db> rollback <snapshot-id>` from Studio. Rollback verifies the digest against main's stored history. It writes a new main commit, restores the full settings snapshot, and leaves running renders pinned to their current configuration. Review later merges before choosing an older snapshot. The command restores the entire selected workflow.

To allow automatic merge of experiments, explicitly add `--allow-could-branches` to `enable-auto` or enable **Allow could/ experiments** in Intelligence Preferences. The setting allowlist and benchmark checks still apply.
