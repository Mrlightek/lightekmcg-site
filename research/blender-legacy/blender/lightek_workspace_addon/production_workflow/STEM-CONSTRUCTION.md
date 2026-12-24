# Reference Engineering and STEM construction

Studio 3.4.33 · Nevaeh Bridge 1.2.11

This increment uses the existing Art Direction board, Set Builder, weighted
Character Creator, PBR map builder, workflow ledger and Bridge. Rebuild the
installers with `package_production_workflow.py` over Studio 3.4.32 and Bridge
1.2.10. It preserves the pinned MakeHuman asset inventory and prior patches.

## Use in Blender

1. In a saved project, open **Production → Art Direction Studio** and choose
   **Inspect Source Pixels** on an existing reference. Supply a region in
   source pixel coordinates, top-left origin, and optionally a zoom center.
   The zoom preview repeats original samples and draws a pixel grid. The
   JSON stores source dimensions and digest, the requested sample, RGB
   histograms, coarse color groups, gradient density and landmarks. A known
   scale may be provided in meters per pixel. A measurement is image-space
   evidence unless calibrated. It does not establish 3D anatomy or material
   physics. For a graph supply `landmarks`, `edges` and optional
   `meters_per_pixel` in the dialog's JSON field.
2. In **Studio → PBR Map Builder → Procedural Surface Brushes**, select a mesh
   with UVs and start a recipe or select an existing Text datablock. Edit its
   JSON in Blender's Text Editor. Apply to the active material slot. Layer
   position in the array determines order. Copy a layer to duplicate it,
   set `enabled` to change visibility, and edit its mask, stamp centers,
   direction, scale, strength or seed. The resulting maps are packed with
   the project. Restore reinstates the original slot. The original mesh is
   untouched unless an empty slot needs to be created. Brush records do not
   automatically become approved presets.
3. **Build Editable Plain Weave** uses count, two pitches and yarn diameter
   in meters to create alternating crossover geometry and an editable bend
   key. The efficient weave brush is available separately as a surface
   recipe. This is geometric bending, with no cloth friction or yarn mechanics.
4. In **Character Creator**, `look: "neutral"` builds the full weighted
   base in matte gray without the wardrobe mask. The existing weighted rig,
   expressions and dimension controls remain in the common builder.
5. **Record Founder Method Evidence** under a focused production task
   records the ten stages as open, verified or blocked. It keeps a versioned
   snapshot in the existing project history and classifies knowledge
   entries by provenance. These entries document decisions. GATE approvals
   still have their original authority and requirements.

## Portable specifications and limits

- `construction_spec.py` has no Blender imports. Surface, textile and founder
  method records use explicit schema version 1. Surface UV orientation in the
  brush recipe follows Blender's bottom-left UV convention. Reference region
  and landmark pixel coordinates use the image's top-left origin.
- The brush evaluator operates in bounded row tiles and has a 1024-square
  ceiling for each current map. Relief is computed in meters, then packed
  into normalized height with a recorded range. The displayed effect uses
  surface normals. Geometry stamping, hair channels, texture segmentation,
  perspective correction, native painting strokes, multi-view reconstruction
  and cloth simulation require separate implementation.
- The reference inspector bounds both decoded source pixels and the sampled
  region. It uses Blender's bundled NumPy and no external service. The
  contrast and brightness calculations use decoded RGB values. The board
  retains reference provenance and permissions.
- Bridge 1.2.11 exposes the same explicit Studio operators for stack application,
  textile construction, reference inspection and founder evidence. It keeps
  existing command opt-ins and does not expose director review. This has
  local companion test evidence. Multi-division institutional retrieval and
  autonomous refinement were outside the completed implementation.
- `fit_folio_surface` is a bounded normal translation candidate using both
  sampled finger patches and the actual cover triangles. It has no articulated
  grip or contact dynamics. A result still requires visible and measured review.

## Validation and workstation procedure

The installed release checks used Blender 3.6.23 Linux and Cycles CPU. The
stock NumPy used here comes from the Blender distribution. The previous
MakeHuman geometry and license notice remain pinned. No extra third-party
source, Python dependency or external texture asset was added to the addon.
The private references in the review project retain their source restrictions.

Install the Studio and Bridge ZIPs in Blender 3.6.0 on Intel Big Sur. Run a
single process with two threads. For peak RSS on macOS use `/usr/bin/time -l`.
Use freshly installed copies for the regression scripts.

```sh
/usr/bin/time -l /Applications/Blender.app/Contents/MacOS/Blender \
  --background --factory-startup --threads 2 --python-exit-code 1 \
  --python tests/blender_stem_construction.py
```

Open `STEM-Clay-Wall.blend`, regenerate from the saved stack, and restore its
previous material on a copy. Check `STEM-Textile.blend` at frames 1 and 24.
Open `STEM-Reference-Board.blend` alongside the bundled production ledger
and inspect source pixels. Confirm the project still requires director
approval. The Intel tests and native standalone integration remain open.
