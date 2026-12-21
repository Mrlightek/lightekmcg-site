# Shot pipeline contract v1

Portable handoff for GIMP artwork, CAD layout, JS animation, and numbered PNG chunks. Run preflight from the repository root.

```sh
studio-desktop/validate-render-inputs.sh \
  studio-desktop/schemas/fixtures/waiting-room.shot-pipeline.json \
  studio-desktop/schemas/fixtures/waiting-room.png-chunk-manifest.json
```

The fixture describes a four-second vertical *Nerd Gang* dolly shot in two 48-frame chunks. It includes a character matte, wardrobe alpha, a camera aimed at Nevaeh’s eyeline, animated GIMP blur, a beat-synced focus cue, and opt-in cloth sway. Fixture paths are illustrative. For real shots, pass `--project-root /path/to/project` to check that referenced inputs exist and that resolved paths stay inside the project. After rendering, add `--check-frames` to verify every expected PNG header and dimension for the selected mux quality before invoking an encoder. The runner uses Bash and Python 3.8+ standard library.

## Files and ownership

| Document | Owns |
| --- | --- |
| `.ltkshow` | Existing `lightek.show-profile` v1, including Series and Character Bible assets and defaults. The show reference in the sidecar records its ID, format version, and relative path. |
| `ltkshow-shot-pipeline.v1.schema.json` | Optional sidecar with keyframe and asset inputs for one Storyboard shot. The profile ID, Character Bible IDs, episode ID, and block ID identify existing project records. |
| `png-chunk-manifest.v1.schema.json` | Frame coverage, assembly order, output paths, quality, routing metadata, and a separate mux plan. |

Both sidecars use JSON Schema Draft 2020-12 and share `shot-pipeline-common.v1.schema.json`. Workers should reject unknown format versions. A project-aware caller resolves the show, characters and Storyboard IDs against the active project before dispatch. Existing voice presets, NLE edits (including captions, foley and beat sync), Series and Character Bibles, AI Director cues, and lazy site/PWA workspaces remain owned by their current Studio workflows. The existing Blender MP4 queue still runs on its current input format. The sidecars define a PNG-first worker handoff for that queue to adopt.

For raster execution and the JavaScript injection interface, see the [raster worker](RASTER.md).
For CAD scene resolution and background Blender rendering, see the [CAD adapter](CAD.md).
For shot-frame evaluation, chunk dispatch and verified MP4 assembly, see [PNG delivery](SEQUENCE.md).

Local optimization evidence and policy use separate [Intelligence schemas](../engines/WORKFLOWS.md). Keep workflow settings and telemetry outside the shot and chunk contracts.

## Stage rules

- GIMP color layers reference PNG/JPG files. Alpha masks and mattes reference non-color PNG files. Composition follows ascending `z_order` with document order as the tie-breaker. Filter definitions declare a registered operation, target layer, parameter types, and bounds. Preflight checks those definitions against the operation allowlist. Raster bytes, plugins, scripts and executable expressions are excluded.
- CAD anchors use parent-relative millimetres in a right-handed Z-up coordinate system. Root anchors are shot-relative. Geometry, camera rigs, and camera targets resolve against the shot state. Texture and optional mask bindings use normalized 0–1 UVs. A CAD binding’s mask overrides the layer mask when supplied. Character proxies reference the shot’s tagged Bible IDs.
- JS motion tracks target declared CAD objects and apply absolute property values in the target anchor’s parent coordinate system. Keyframe easing applies from the current key to the next. Values before the first authored key use the base pose or filter default. Values after the last key hold. A filter property omitted from a keyframe has no key at that frame, so other properties keep their own interpolation. Integer filter properties are rounded to the nearest integer, with ties toward positive infinity. Injected maps carry values only and are dispatched to a pre-registered filter implementation.
- Beat triggers use 960 ticks per quarter note and a shot-local frame origin. Convert tick offsets with `floor(tick × 60 × fps / (BPM × 960) + 0.5)`. A trigger can reference a compiled FX or physics cue at that frame. Existing `[FX: ...]` and `[PHYS: ...]` text is compiled upstream into structured cues. Empty physics enables the F-Curve-only path.
- The v1 `continuity` object is the shared `SceneContinuityState` snapshot for both stages. Each chunk repeats the same SHA-256 of that snapshot. Serialize with ASCII keys sorted lexicographically (including nested objects), preserve array order, remove whitespace, and encode in UTF-8. Write all state numbers as base-10 integers with zero normalized to `0`. The optional `previous_hash` identifies the incoming state from an earlier shot. Check cross-shot linkage when assembling multiple manifests.

## Dispatch and muxing rules

- Frames are zero-based and shot-relative at Studio’s 24 fps render cadence. Each chunk owns `[start_frame, end_frame_exclusive)`. Order chunks by `assembly_order` starting at zero. Chunks must cover every shot frame exactly once. Number PNG files with the **shot frame**. The second chunk in the fixture starts at `frame-000048.png`.
- Draft and Final have separate directories under `frames/draft/` and `frames/final/`. Final uses the authored aspect ratio and even target dimensions. Draft uses Studio’s 50% preset, rounded to an even dimension with ties to even before multiplication by two. This can introduce a two-pixel alignment difference at small sizes. The existing quality presets still own EEVEE sampling, effects, and physics fidelity.
- Dispatch the PNG stage through the registered headless Blender worker (`blender -b`, also spelled `--background`). In `indexed_peers` mode, a runtime dispatcher resolves the opaque index ID and can balance independent chunks across eligible workers. `local` mode and index failure use the ordered platform fallback, limited to the current platform or reachable compatible local workers. The schema describes this dispatch contract. Preflight performs no discovery or network requests.
- After every selected-quality chunk passes frame verification, a separate encoder assembles the PNGs in order and adds the existing project timeline’s edited audio as AAC. Output is H.264/AAC under `video/`. Map the shot frames onto the edited timeline beginning at the snapshot’s `timeline_start_frame`. The delivery path owns captions, foley, and occupied-range handling when assembling the episode.
- Keep portable paths relative to the project root. Preflight rejects absolute paths, traversal, drive letters, URIs, Windows device names, overlapping frame directories, duplicate JSON keys, and unexpected fields. Workers should check resolved paths at open time, including symlinks. The sidecars have no fields for credentials, endpoints, or commands. Resolve index configuration and any credentials through trusted runtime settings backed by LightekVault::Service or the OS keychain. Keep identifiers and paths free of secrets.

Run the contract regressions with `python3 studio-desktop/test/shot-pipeline-validation.py`.
