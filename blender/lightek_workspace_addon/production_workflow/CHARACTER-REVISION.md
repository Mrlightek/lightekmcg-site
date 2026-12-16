# Character review release 3.4.32

Studio 3.4.32 and Nevaeh Bridge 1.2.10 extend the existing weighted human path. Rebuild with `package_production_workflow.py` using Studio 3.4.31 and Bridge 1.2.9. The installed Character Creator operator uses the same portable character spec and still produces a candidate. Existing saved characters are editable and need an explicit rebuild to get the new modeling and wardrobe treatment.

## Changes

- Rest-space facial sculpt uses eye landmarks and small cheek, mouth, and brow corrections while retaining the established weighted topology. Inspect separate lid, brow and mouth shape keys in Blender. Sculpt controls coexist with the weighted rig.
- Sculpted eyelid openings, adjusted globe placement, tinted sclera and radial iris shading work together. Brow and upper lash strands sample the face surface. This implementation retains a single eye globe material and does not provide a separate refractive cornea or a full facial action unit rig.
- Skin has separate complexion pigment and regional roughness attributes. The tests catch attribute misassignment, inspect UV preservation and verify the face keys on both characters.
- The tunic and sleeve retain working mesh modifiers and adjustable thickness. Expanded overlap, chest-to-upper-arm weighting and corrective smoothing address the shoulder seam. Headwear includes five UV-mapped, curved fabric strips with bound edges and thickness over a supporting cap.
- The folio contact helper refines a blocked pinch using Blender's existing finger chains and keyframes. Bone-tip distances are proxies. The correction has no automatic skin collision guarantee.

## Reproducible Intel Big Sur checks

Install both ZIPs in Blender 3.6.0 on the Intel Mac and keep only one version enabled. Run the board smoke test with one background process and two CPU threads.

```bash
/usr/bin/time -l /Applications/Blender.app/Contents/MacOS/Blender \
  --background --factory-startup --threads 2 --python-exit-code 1 \
  --python tests/board_runtime.py
/usr/bin/time -l /Applications/Blender.app/Contents/MacOS/Blender \
  --background --factory-startup --threads 2 --python-exit-code 1 \
  --python tests/blender_weighted_character.py -- /tmp/lightek-weighted-revision.json
```

In the editable review project, open **Production → Art Direction Studio** and compare a recorded reference with a still under `character-plates`. Scrub the medium shot through reach, pinch and lift, then the close-up through the reaction. In a test copy, record a requested revision and confirm that the outstanding criteria remain visible to the Bridge and that governed rendering continues to require approval. The Linux Blender 3.6.23 check is independent from workstation and director acceptance.
