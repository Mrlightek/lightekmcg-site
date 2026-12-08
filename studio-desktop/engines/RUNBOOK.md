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
python3 -m lightek_intelligence --store "$workflow_db" enable-auto --allow png_compression --min-score 12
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
