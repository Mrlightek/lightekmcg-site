# Studio engine architecture

Studio is the host. It owns native windows, the editor, project bundles, NLE, Voice, Series and Character Bibles, AI Director, and lazy cloud workspaces. Its engines exchange versioned data through local adapters. Lightek Intelligence operates on local workflow settings and benchmark evidence. Installing an engine release and applying a workflow change are separate operations.

| Package | Public boundary | Owned source layout |
| --- | --- | --- |
| `shot-contracts` | Shot and chunk schema v1, filter registry, preflight, PNG verification, process cancellation and Draft/Final profiles | Pipeline schemas, `validate_shot_pipeline.py`, `png_verify.py`, `worker_process.py`, `chunk_quality.py`, filter contract data |
| `lightek-intelligence` | Evidence validation, scoring, recommendations, workflow snapshots, policy, rollback and read-only SME reports | `lightek_intelligence/{policy,store,__main__}.py`, Intelligence schemas |
| `raster` | `RasterRenderer` consumes filter maps and layer poses, returns isolated layers and composites | `raster_worker.py`, Pillow-backed image operations |
| `cad` | Scene/anchor lookup, deterministic artifact export, headless Blender and worker dispatch | `cad_scene.py`, `cad_worker.py`, `cad_blender.py`, `web/cad-scene.mjs` |
| `frame-evaluator` | Pure JS evaluation at shot frame N and a Node CLI adapter | `web/{shot-frame,keyframe-sampling,raster-state}.mjs`, TypeScript declarations, `shot-frame-cli.mjs` |
| `png-delivery` | Serial chunk orchestration, PNG verification before FFmpeg, and NLE PNG assembly | `sequence_worker.py`, `png_sequence.py`, `smoke-render-local.sh` |

`engines/registry.json` declares file ownership, SemVer versions and dependency contract majors. `engines/engines.lock.json` pins exact versions and SHA-256 digests of reproducible ZIPs. A compatible patch or minor release changes its own version and artifact pin. Consumers retain their archives and major-version contract. A major release requires changes in affected consumers and compatibility tests. Layout changes must update the package file list. The source checkout keeps flat runtime imports, while the release archives establish independent ownership.

## Data flow and preservation

1. Studio owns the Storyboard/AI Director cues, saved voice takes and preset names, caption and foley timing, Bibles, and NLE clip data. The existing shot sidecars carry portable input references for the render pipeline.
2. GIMP layers and masks feed raster preparation. CAD resolves SceneContinuityState, named anchors, geometry, and textures. JS evaluates shot-local keyframes, beat sync, transitions, compiled FX and PHYS cues, and filter property maps. The worker uses `blender -b` and the chosen Draft or Final preset.
3. The delivery engine asks its injected discovery provider for eligible peers via the central index. The host supplies discovery deadlines and artifact transfer. Index or peer outage falls back to the matching `local-mac`, `local-win`, or `local-linux` worker. Ordered PNGs are verified before video encoding and audio muxing. See [PNG delivery](../schemas/SEQUENCE.md).
4. The Intelligence adapter pins a trusted workflow snapshot at the start of an in-app Blender chunk or a standalone sequence configured with its store. It controls only the bounded Blender thread count and lossless PNG compression. The run pins those settings for every chunk. The host keeps authority over quality selection, timeline content, Bibles, cloud settings and worker destinations.

These boundaries preserve the voice preset, NLE and Bible baselines at `e638edb`, `6567100`, and `a94ddca`. The workflow library is a deterministic Python core. The host adds a token-authenticated loopback controller, the optional AppKit Preferences panel, and a local benchmark child process. The collector uses synthetic inputs, samples the child process tree, and imports only validated numerical evidence. The existing AI Director and lazy lightekmcg-site/PWA integrations stay inside the host.

## Platform and credentials

Python/SQLite, plain JavaScript, and the stdlib packager are shared between Big Sur Intel x86_64, Windows and Linux. The AppKit/WKWebView and Intel Iris Metal adapters target macOS 11. Pillow, Blender, Node and FFmpeg are stage-specific runtime dependencies. Portable package paths and fixed line endings support identical archives across platforms.

The host assigns a user-scoped SQLite path outside project bundles via its platform application-data API. Projects and telemetry carry constrained values and opaque digests. Auth material, absolute paths, free-text logs and environment dumps are outside those interfaces. Authenticated adapters retrieve credentials at point of use through LightekVault::Service or the OS keychain. The trusted release lock provides the archive content pins.

Future hosts can implement platform command adapters around the same contracts. iOS/Android can use an isolated JS evaluator and platform secure storage, dispatching heavyweight jobs to approved workers. A LightekOS host can implement its own process, persistence and keychain adapters. Each requires a host implementation and acceptance tests.

## Implementation and acceptance plan

| Stage | Implementation and acceptance |
| --- | --- |
| Library separation | Registry owns file paths. The contract kit owns shared helpers. The macOS build verifies and stages from source or an offline archive cache. Verify independent compatible updates and reject tampered archives. |
| Workflow kernel | Closed evidence, deterministic scoring, trusted refs, candidate snapshots, opt-in merges and append-only rollback. Test stale branches, competing merges, failed evidence and version mismatches. |
| Current runtime integration | The sequence runner reads trusted settings only when passed a local store. Verify same-quality PNG pixels, continuity, audio/caption timing and worker fallback. |
| Host integration | AppKit Preferences exposes the auto-merge policy, benchmark queue, proposal review, and rollback. The local collector measures elapsed time and process-tree RSS. The coordinator prioritizes editor activity, in-app renders, and standalone renders holding a lease for the same store. |
| Release acceptance | Use a real off-box provider and confirm offline fallback. Exercise Big Sur Intel, native Windows and Linux with the Signed production. Verify restoring main while a render is pinned to the previous snapshot. Mobile and LightekOS acceptance follow their host adapters. |

See the [update and rollback runbook](RUNBOOK.md) and [workflow rules](WORKFLOWS.md).

See [SME report voices and evidence](SME-REPORTS.md) for the proposal-report interface.

[Lightek University](UNIVERSITY.md) runs bounded lab recipes and retains private progression in a separate SQLite ledger. Its learning refs and credentials use their own data model. The University smoke mode builds a short synthetic handoff and runs the production grader and Lab Record validator as separate commands. The matrix CI job uses that same portable Python entry point on Intel macOS, Windows, and Linux. Its scratch University ledger stays outside the project and the workflow database. See the [smoke runbook](RUNBOOK.md#run-the-university-smoke-check).
