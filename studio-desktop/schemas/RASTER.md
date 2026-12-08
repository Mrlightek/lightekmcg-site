# Raster worker

The raster stage consumes the [shot sidecar and PNG manifest](README.md). It composites 2D artwork and emits lossless RGBA PNGs for downstream CAD and render workers. It runs as a separate local process on the Studio Python runtime. The editor or job scheduler supplies animation data through JavaScript and can run the process in the background.

| Module | Responsibility |
| --- | --- |
| `web/raster-state.mjs` and `web/raster-state.d.mts` | JavaScript evaluator and TypeScript interfaces for layers, masks, filter contracts, continuity overrides, and frame state. |
| `web/raster-filter-contracts.json` | Shared allowlist of filter identifiers and numeric types, defaults, and bounds. |
| `raster_worker.py` | Revalidates the shot and injected frame states, decodes raster assets, applies masks and filters, composites layers, and writes PNGs. |

## Evaluate and render

Install Pillow into the Python environment that runs the raster worker. It is loaded only when rendering raster passes. Use Python 3.9 or later and Pillow 11.3 or later. Pillow publishes Intel-compatible macOS wheels as well as Windows and Linux wheels. The macOS app bundles the Studio runner, schemas and JavaScript, while Pillow is installed separately.

```sh
python3 -m pip install 'Pillow>=11.3'
```

After validating a shot with `validate-render-inputs.sh`, use the evaluator with the bundled registry and save the returned states as a JSON array. A WKWebView caller can obtain the registry with a same-origin fetch. The worker accepts the same serialized states from Node or a different JavaScript host.

```js
import {createRasterEvaluator} from './raster-state.mjs';

const evaluator = createRasterEvaluator(shot, registry);
const states = Array.from(
  {length: chunk.end_frame_exclusive - chunk.start_frame},
  (_, offset) => evaluator.frame(chunk.start_frame + offset)
);
const workerInput = JSON.stringify(states);
```

An evaluator call can include `continuity: {state_id, filters}` and `overrides`, each keyed by filter instance ID then parameter name. Resolution order is authored defaults, continuity overrides, property-specific keyframes, active FX cue bindings, then explicit frame overrides. Easing and FX timing use shot-local frames. The worker supplies registered defaults for missing properties and clamps finite values to author bounds. Unknown filter IDs, undeclared properties, incompatible types, nonfinite values, duplicate frames, and mismatched continuity IDs fail before output. Runtime override values may be clamped, while preflight rejects authored keyframes or FX bindings outside their declarations.

```sh
python3 studio-desktop/raster_worker.py \
  --project-root /path/to/project --shot shot.json --manifest chunks.json \
  --chunk push-00 --quality draft --states evaluated-states.json --layer-pass outfit
```

Each selected frame emits one JSON progress line. Omit `--quality` to use the manifest default. Pass an empty `filters` map in a frame state to use filter defaults. A scheduler can send one frame for scrubbing or a chunk of states for sequence generation. Draft uses the manifest’s working dimensions and scales placement and spatial filter radii from the Final canvas. Raster work uses CPU image operations, a 64 MiB resized-source cache, and a 32-megapixel per-image limit. It does not depend on a specific GPU or macOS graphics API.

## Layer and output rules

- Color layers include scene, character, clothing, and prop roles. Stack by `z_order` with declaration order breaking ties. Blend in sRGB using source alpha, layer opacity, and normal, multiply, screen, overlay, darken, or lighten. Linear source art is converted to sRGB before compositing. A layer without a placement fills the canvas. Optional placement is a rectangle in Final pixels relative to the top-left.
- A mask or matte shares its layer’s rectangle. The default channel is luminance. Choose `alpha` when coverage is in the source alpha channel. Mask feather filters apply to coverage, and the resulting mask multiplies layer alpha. Other filters run in the authored order on layer color and alpha before masking. Placed layers clip to the canvas.
- The registry provides Gaussian blur, opacity, brightness/contrast, glow, color tone, mask feather, and seeded grain. Bind an existing compiled `[FX: ...]` cue ID to a filter property map with optional `gimp.fx_bindings`. Bindings are applied in declaration order for the cue’s active frame range. Grain uses the shot seed, frame, filter ID and layer ID, with a configurable integer seed offset.
- Within the selected manifest sequence directory, the worker writes composites to `raster/composite/frame-000024.png` and optional isolated layers to `raster/layers/<layer-id>/frame-000024.png`. The isolated pass includes applied filters, mask and opacity. Frame numbers are shot-relative. Writes replace individual PNGs atomically. These subdirectories let the downstream CAD or Blender stage retain ownership of the sequence’s top-level frames and the mux stage retain ownership of MP4 outputs.
- Contract files take portable paths, identifiers and bounded numeric state. They carry no raster bytes, executable filters, endpoints or credentials. Native settings own worker configuration. The app's existing timeline and render queue continue to use their current workflows.

Run the raster checks with `node --test studio-desktop/test/raster-state.mjs` and `python3 studio-desktop/test/raster-worker.py`.
