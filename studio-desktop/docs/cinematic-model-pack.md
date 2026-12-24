# Cinematic model and factory-asset pack

WDD: the wish is a visually approved character from a local model, editable body, face, hair, wardrobe and joints, verified in motion and reusable. Installation/probe readiness is **not** artistic acceptance.

## Desktop workflow
Open **Character Creator → Generate cinematic character** (or Look & Cast → Create → Generate locally). Select Cinematic · DreamShaper 8. Review the model card and terms, then choose install. Installation downloads three FP16 components at the exact pinned Hub revision, validates exact byte lengths and SHA-256, reuses the pinned native LII runtime, and runs both txt2img and img2img independently on CPU before an atomic activation. No network or remote inference in the generation path. The CPU path loads Q8_0 weights, mmap, and VAE tiling for long canvases. Use a reference photograph privately or generate from a description. The baseline character pack and wardrobe factory assets are already bundled; they remain available without downloading or supplying a base image.

For a complex background select **Install smart cutout**, then **Smart cutout · local BiRefNet**. This installs a distinct MIT foreground model with a pinned SHA-256 and performs actual ONNX CPU inference. Where the existing CPU ONNX runtime is not installed, the existing depth-runtime installer provisions it. The original RGB is preserved and alpha is predicted; this is not semantic part labeling. Inspect the mask and framing. Select Use as illustrated actor to hand off to editable trace regions/joints; inspect the proposal, adjust or remove absent parts, build and preview motion. Add to cast and save. The Character Creator accepts compatible approved layered actors as new reusable baselines. Source images remain local. Hidden/back surfaces and facial expression plates are inferred.

## Installation details
- DreamShaper 8: Lykon/dreamshaper-8 at a7e52b98680b1ba8ff7bce97c7f9f2e2e5337917 (CreativeML OpenRAIL-M; review publisher terms). 2,132,604,798 bytes of official FP16 weights, no downloaded files committed. Runtime Q8_0; each actual image receipt reports provider, revision, model digest, engine digest, settings and PNG hash.
- BiRefNet Lite: onnx-community/BiRefNet_lite-ONNX at de15b22ba131738a16dff04aab8bdf8dc32e3ac1 (MIT; 224,005,088 bytes). The normal Mac build stages all new Python workers and web modules.
- The UI's processing paths are local only. Model/setup requests do not include private photos, projects or prompts. No fallback to another provider. Unverified weight changes fail closed.
- Additional IP-Adapter face conditioning, pose ControlNet, SDXL, semantic segmentation, super-resolution, authored 3D and licensed high-resolution PBR packs are candidates, not active providers. Existing factory female illustration/wardrobe and material intake are reused, not replaced by unverified assets.
- The Linux developer profile may use 8 threads. The Mac profile uses at most 4. Disk capacity is not a substitute for RAM; Intel Big Sur and 8 GB peak-RSS/timing must be measured on the user's actual machine.

Commands from studio-desktop (review license before execution):
```sh
python3 -m film.cinematic_pack --install --accept-license
python3 -m film.cinematic_matte --install --accept-license
python3 test/cinematic-pack.py
python3 test/cinematic-pack.py --live /path/to/acceptance --reference /path/to/reviewed.png
python3 scripts/export-studio-schema.py --out /path/to/schema --revision <git-sha>
```

The CLI accepts a developer-only native executable and cache override for testing the identical pinned upstream revision. Official Linux binaries with adjacent shared libraries have those bytes copied and hash-checked; default macOS build uses a static CLI. Debug logs are private files only when explicitly requested by a developer. Standard image behavior and receipt schema remain unchanged.

## Acceptance
Record actual inference and image hashes, foreground output, guide review, actual per-layer/joint counts, rest/pose rendered pixels, saved/reopened actor and project. A technical pass must not be called a benchmark likeness or cinematic quality pass. User approval remains the visual standard.
