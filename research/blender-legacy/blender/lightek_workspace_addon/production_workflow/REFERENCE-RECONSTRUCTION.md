# Studio Reference-to-Character 3.4.34

Studio 3.4.34 · Nevaeh Bridge 1.2.12

This increment builds on the existing Art Direction board, neutral weighted
Character Creator, PBR Map Builder, procedural noise evaluator and GATE
ledger. The release recipe applies the increment over Studio 3.4.33 and
Bridge 1.2.11. The installer contains no reference photographs.

## In Blender

1. Register each image in **Production → Art Direction Studio** and preserve
   its source, credit and permitted use. Create a neutral weighted human
   from Character Creator. Save the project so the active workflow ledger
   resolves its original images.
2. In **Lightek → Character Creator → Reference-to-Character**, choose a Text
   datablock containing a version 1 reference specification. The evidence
   project includes its editable specification and the original data. Crops
   and points are top-left source pixel coordinates. Landmark records are
   `[mesh vertex index, source x, source y, confidence]`. Check landmark
   indices against the selected base mesh. Front views estimate X and Z.
   Profile views refine depth, with no contradictory vertical pose solve.
   Rear, three-quarter and full-body crops can be analyzed. Only front and
   profile views participate in this version's weak-perspective solver and
   color projection. Use up to six registered sources.
3. **Fit Reference Landmarks** creates an adjustable Reference fit shape
   key. Existing rig, UVs, weights, identity controls, and expression keys
   retain their data. The fit bounds displacement and checks for triangle
   inversion. Review neutral geometry and use **View Reference Analysis**
   to inspect grayscale, contrast, edges, fine detail, sketch, contours and
   mask data. Named feature paths and automatically thresholded segments are
   editable Blender curves in the Outliner. Update the Text specification
   when corrections should propagate into a new fit. Curve edits do not
   automatically remap landmarks.
4. **Bake Reference Skin Layers** writes 256, 512 or 1024-square packed maps.
   Use the four review buttons to switch between uniform, regional,
   reference-derived and multilayer materials. Mask polylines and excluded
   regions limit allowed source color. The confidence map identifies
   photo-influenced UVs. Rear and unseen skin use a regional fallback.
   Normalization discards absolute image luminance and downweights uncertain
   colors. White balance, local shadows and mixed illumination can still
   affect source chromaticity. Pore detail is inferred.
5. Regional skin colors are Gaussian-interpolated over the fitted 3D surface,
   then baked through the original UVs. Map padding limits seams between
   charts. Complete skin exposes separate pigmentation, undertone, roughness,
   follicle, normal and optional marking maps. Use `markings` entries of the
   form `{"vertex": 783, "radius_m": 0.005, "opacity": 0.25, "linear_rgb": [0.11,0.041,0.026]}`
   for an intentionally placed mark. The acceptance asset uses no invented
   identity marks. Brush noise produces bounded UV normals. Blurred
   fine-detail energy can modulate procedural pore strength by up to 16%.
   Source luminance never becomes displacement. Adjust layer nodes or
   replace packed images in Blender to refine the bake.
6. The Bridge exposes the same two operators with bounded JSON. The
   acceptance experiment exercised local Bridge invocation. The director
   approval command remains outside the Bridge catalog.

## Limits and compatibility

The fitted comparison residual measures constraints used in the solve, with
no independent camera calibration or held-out scan validation. Expression,
profile and light comparisons test the editable result visually.
The app retains original images with their Art Direction provenance. The
benchmark's portrait is US public domain and the profile crop has its own
CC BY-SA attribution. Study derivatives from the profile remain separate
from the add-on source distribution. No code from an external image-processing
library was introduced. The tool uses Blender and its bundled NumPy.

Install the ZIPs on the Intel workstation and run one background process at
a time. The installer was tested with Blender 3.6.23 on Linux. Blender 3.6.0
on Intel macOS Big Sur remains an on-device check.

```sh
/usr/bin/time -l /Applications/Blender.app/Contents/MacOS/Blender \
  --background --factory-startup --threads 2 --python-exit-code 1 \
  --python tests/blender_reference_reconstruction.py -- /path/to/Reconstruction-Study.blend
```

Open the editable study beside its reference files and workflow ledger. Run
the fit and fresh bake in a copy. Review front, profile, three-quarter and
animated views, change the key light direction and examine observed UVs.
The GATE state remains Revision Required.
