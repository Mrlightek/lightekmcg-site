# Lightek Intelligence workflow branches

These refs are local workflow data. The SQLite store updates trusted refs and history in one transaction. Its format is independent of source Git branches, project documents and engine versions.

| Ref | Meaning and apply rule |
| --- | --- |
| `main` | The trusted execution profile. It starts with two Blender threads and lossless PNG compression level three. |
| `should/<slug>` | Measured bottleneck fix. Eligible for manual merge and for auto-merge under the local opt-in policy. |
| `could/<slug>` | Optional experiment. Manual merge after passing evidence gates, or auto-merge after an additional experiment opt-in. |

Use unique lowercase slugs up to 120 characters with letters, digits, dots, underscores and hyphens. Each proposal freezes the main commit it was based on, the full candidate configuration and benchmark evidence. An apply operation creates a commit pointing to the previous main and the candidate. It advances main only if the proposal base is still current. For a stale proposal, create a fresh branch from the new main and rerun the benchmark. Proposal names and receipts remain in history.

## Measurements and score

The [telemetry schema](../schemas/intelligence-telemetry.v1.schema.json) accepts a paired report. A collector measures the same workload, frame range, quality, continuity state, tool builds, engine set and platform. Compute the workload digest from those inputs including relevant media versions. Use the verified lock digest as the engine-set ID. Both groups need 3–15 samples with equal sample and frame counts. Exclude warmup before recording and keep tool builds and host conditions consistent. Studio can collect the report automatically on synthetic footage, or an operator can import prepared measurements. The built-in workload uses eight Draft frames with animated camera, raster masks, transitions, and a generated audio tone. It warms each configuration once, alternates the run order, then records three samples per configuration. Elapsed time covers the measured child render, and peak RSS is the highest sampled process-tree total at about 200 ms intervals. The reference compares decoded PNGs and AAC audio, checks stream timing and frame count, and verifies chunk continuity.

| Metric | Measurement and rule |
| --- | --- |
| Elapsed | Median wall-clock milliseconds per frame. Improvement is 100 × (1 − candidate / baseline). It carries 80% of the score. |
| Memory | Median peak process-tree RSS in MiB. Improvement uses the same ratio and carries 20% of the score. |
| Failed frames | Zero in every baseline and candidate sample. |
| Pixel match | Compare decoded pixels at the same preset. Lossless compression can change PNG bytes. |
| Audio/video match | Compare picture frame order and count, burned-in captions, track selection, audio timing and mux duration. |
| Continuity match | Compare SceneContinuityState, asset and quality inputs, and expected chunk membership. |

Clamp each signed improvement to ±100 before weighting. Round the score to four decimal places. An elapsed or RSS regression greater than 5% blocks either merge mode, as does any failed frame or reference check. A manual merge can accept a score below the automatic threshold after the hard gates pass.

Recommendations come from clean baseline measurements. Median RSS above 2,500 MiB with more than one thread suggests reducing threads. Elapsed time above 1,000 ms per frame and compression above one suggests lowering compression. Under the same elapsed condition, RSS below 1,600 MiB permits an experimental extra thread when below four. These suggestions authorize a benchmark only.

## Auto-merge and rollback

Auto-merge is off by default. Opt-in requires an allowlist and a normalized score-delta threshold from 0 to 100, with 4 as the default. The eligible settings are `render_threads` (1–4) and `png_compression` (1–6). A check verifies the current base, local platform, verified engine set, evidence digest, field allowlist and hard gates. In Studio, enqueue a benchmark from Intelligence Preferences. The coordinator starts after 15 seconds without editing activity, playback or production rendering. If production resumes during measurement, it discards the partial run and waits for idle. The idle auto-merge service considers locally collected proposals. It includes experiments only when `allow_could_branches` is explicitly enabled. Reduced PNG compression and measured memory fixes may qualify. Experiments, including extra render threads, go to could/. Disabling auto-merge blocks new automatic merges immediately. Changes are recorded in the local event log.

Each merge pins its pre-merge main snapshot in the same transaction. Rollback creates a new commit that restores a prior main snapshot. The default target is the immediate parent. An explicit earlier main digest also works. Active jobs retain their pinned settings and the next invocation reads the restored settings. Evidence, proposals and auto-merge policy remain available. Disable auto-merge first when investigating an incident.
