# JavaScript frame evaluator and PNG delivery

`web/shot-frame.mjs` exposes `createShotEvaluator(shot, cad, registry).frame(N)`, `transitionAt()`, and `planSequence()`. It has no DOM, clock, file or network dependency. Frame indices are zero-based and shot-relative. Step, linear and cubic Bézier evaluation is shared with the raster filter evaluator. Keys use their outgoing easing. Values before the first key use the authored defaults, and values after the last key hold.

Optional `js.layer_motion` tracks target a GIMP layer ID. Animated properties include position in Final pixels, uniform scale, rotation in degrees, anchor coordinates from 0 to 1, and layer opacity. The raster worker applies the transform within the layer rectangle and scales pixel offsets for Draft. The evaluator also resolves CAD poses, beat ticks and triggers, active FX, physics state, transition weights, and GIMP filter properties. Physics uses deterministic analytic proxy motion for drops, bounces, collisions and sway in this pipeline. The existing Storyboard Blender physics bake remains available through its current workflow.

## Run a shot

```sh
studio-desktop/smoke-render-local.sh \
  --project-root /path/to/project --shot shot.json --manifest chunks.json \
  --quality draft --audio audio/timeline-mix.wav
```

The runner requires Python, Pillow, Node, Blender and FFmpeg. PNG-only runs omit FFmpeg. Mux-only runs verify existing PNGs and need FFmpeg, Python and the metadata files. The pure JavaScript evaluator can also run in WKWebView.

1. The runner validates the sidecars and resolves the shared CAD scene. The JavaScript planner orders chunks by `assembly_order` and requires contiguous end-exclusive frame ranges. Use short chunks for responsive reruns.
2. At each shot frame, it evaluates the same absolute state regardless of chunk partition. It prepares the raster layer PNGs and hands the evaluated state to Blender or a registered peer. After the worker returns, it verifies PNGs and applies delivery overlays and transitions. A crossfade can use `--previous-frame` as the held outgoing PNG. The incoming image fades up from black when no outgoing image is supplied.
3. Assembly stages the selected quality’s ordered PNGs and verifies their dimensions, chunk CRCs and image data before starting FFmpeg. Audio is cut from the supplied project-timeline tracks at `timeline_start_frame`, mixed with silence to the exact picture duration, and encoded as AAC alongside H.264. Supply multiple `--audio` tracks or the existing Studio dialogue, foley and score mix. The browser NLE export uses the same PNG assembly encoder after painting its existing Series, Character, captions and timeline overlays. Its voice sources and audio mix remain controlled by the project.

Use `--png-only` to stop after full verification or `--mux-only` to encode a completed set. To verify it separately, run `studio-desktop/validate-render-inputs.sh shot.json chunks.json --project-root /path/to/project --check-frames --verify-png --quality draft`. Draft and Final use their own directories and dimensions. An explicit quality different from the manifest mux quality adds the quality to the MP4 name.

## Smoke-check the University handoff

Run `python studio-desktop/sequence_worker.py --university-smoke` from the repository root. The shell wrapper accepts the same flag. This standalone mode checks a synthetic two-chunk Draft and Final handoff with the packaged grader and Lab Record schema. It finishes before rendering or muxing. The normal shot flags continue to run the full sequence workflow. See the [University smoke runbook](../engines/RUNBOOK.md#run-the-university-smoke-check).

## Worker routing

Run locally on macOS, Windows or Linux, or provide an installed, trusted discovery callback via `--peer-provider module:function`. It uses the existing CAD adapter contract, taking the central index ID and returning ordered peer callbacks. Each callback receives the artifact and evaluated state paths plus hashes, renders that chunk and places its PNGs in the manifest directory. Worker registration, deadlines and asset transfer are supplied by the provider. Index or peer connectivity errors fall back to the current platform’s `local-mac`, `local-win` or `local-linux` worker. Credentials belong to runtime Vault or Keychain configuration. Sidecars, chunk metadata and frame states contain no secrets. Browser cloud workspaces continue to load on demand.
