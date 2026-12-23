# WDD: cinematic character from photographs
The target is a polished full-length cinematic illustration with faithful visible
identity, stylized anatomy, dimensional skin and eyes, individually constructed
hair and wardrobe, and expressive movement. Work backwards from a reusable,
editable, animated result. A good image is not proof of a rig; a rig is not
proof the generator created a good image.

## Local production chain
1. Choose a private photo in Look & Cast → Illustrated character → Generate
   locally (LII). Use the WDD full-body profile and select full or cropped source.
   A cropped image leaves inferred lower-body/footwear space. The current
   CPU diffusion provider uses one conditioned image; additional photos are
   reference material for human artistic comparison, not fused identity data.
2. The SD-CPP runtime must have verified binary and model hashes and completed
   both install probes. Provision using `bash film/install-lii.sh --download-sd15`
   after reviewing model terms, or supply licensed compatible weights. No
   cloud fallback. A native provider result includes its model, engine, seed,
   resolution, source conditioning hash and generated image hash.
3. Inspect the candidate and optionally refine local 512px tiles on a 1024×1536
   canvas. This is bounded image-to-image refinement, not a guarantee of
   preserving the subject or proof of independent source-resolution detail.
   Compare to the photos and benchmark, inspect anatomy, skin, hair, eyes,
   fabric, sequin material, jewelry and silhouette. The matte flood fill is
   border-connected, not semantic person segmentation. Review transparency.
4. Rebuild in WDD semantic-rig mode. The exact private reference artwork uses
   measured polygons; unrelated images get explicitly provisional silhouette
   guides. Correct polygons and pivots; do not mistake estimates for detected
   landmarks. All visible pixels are partitioned with a single owner. Missing
   core body and face regions block adding to the cast. A saved rig keeps
   semantic parts, editable transforms and joint keys. Fill under moved
   features is locally inferred, not recovered hidden pixels.
5. The same rig renderer executes on the cast monitor and stage; evaluate rest,
   motion and dialogue. Save and reopen the LOM project, render and inspect
   deliverable frames. Confirm expression and material continuity manually.
6. A full 3D body needs actual side/back and occluded geometry, independent
   materials, UVs and deformation/weight validation; a 2.5D semantic rig does
   not meet this gate. Do not label the current result full 3D.

## Reproducible evidence
The exact 1024×1536 reference PNG SHA-256 is documented in
`web/character-wish-guide.mjs`; it is not stored in the repository.
The private original photos stay local. To run the technical rig gate:
```bash
python -m pip install numpy pillow playwright
python -m playwright install chromium
python test/character-wish.py --benchmark /path/to/reference.png --output /tmp/wdd-rig
```
Run the photo-generation gate on any authorized local photo:
```bash
npm install --no-save --no-package-lock --ignore-scripts @napi-rs/canvas
python test/character-photo-live.py --photo /path/to/photo.jpg --output /tmp/wdd-photo
```
A blocked native provider fails this command and leaves a failure receipt.
A generated image passes only execution/integrity checks, never artistic
acceptance. CI runs against existing non-private Studio artwork and a public test photograph from the scikit-image example data. Photographs,
artwork, generated candidate and rig evidence from the private benchmark
exercise must not be committed. Human visual review, actual likeness from
photo, broad automatic landmark accuracy, full 3D and final Big Sur native
validation remain distinct open gates.
