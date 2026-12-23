# WDD: continuous complexion, jaw, neck and editable pinna

**Wish:** the character remains recognizable in close-up when the camera moves
and the rig performs. No hair, gold hoop or black garment pigment should be
painted around its cheek, temple or neck. The measured visible ear and its
earring must remain editable, attached and animated.

## Production contracts (Z → A)

- Render separate front, three-quarter and profile close-ups and exercise the
  actual stage and hosted Cycles consumers of the editable LOM scene.
- Require a closed continuous face/neck/trunk surface, independent facial
  morphs, smoothly blended neck influence, and a visible ear whose patch
  shares skull vertices and normals. Use the same weld IDs when editing.
- Use the visible ear contour and inferred helix/concha/tragus relief; place
  the earring pivot at the actual lobe, with a forward clearance path away
  from the attachment. Unsupported ear measurements use the existing inferred
  accessory method; an occluded ear is not a verified anatomical reconstruction.
- Build a source-specific complexion atlas using the semantic skin layers,
  excluding hair, ears, jewelry and clothing. Learn robust chromaticity
  from observed head pixels; feather valid-skin coverage with an integral
  image; retain visible feature pigment only at the front. Infer side/rear
  color from smooth skin-only statistics, not stretched cutout pixels.
- Preserve source provenance, per-part weight and morph editability and texture
  coordinates. The local provider rejects a missing reliable skin sample.
  The inferred field is not recovered hidden complexion or verified likeness.

## Acceptance

Run the production build (private actor stays local):
```bash
node test/character-wish-volume.mjs actor.ltkactor out curl-ridge
python test/character-wish-volume.py --actor actor.ltkactor --output native
# Optional hosted CPU Cycles, explicitly configured:
LIGHTEK_CYCLES_HOST=/path/to/blender python test/hair-pathtrace.py \
  --source out/face-views.ltkstudio --output trace --angle 90 --spp 16 --require-curves
```
The public CI fixture adds two synthetic ear contours to the generated semantic
actor and runs the same volume provider:
```bash
node test/character-wish-volume.mjs public.ltkactor out-public curl-ridge public-ears
```

Technical checks inspect actual decoded atlas pixels, the continuous shell
manifold, normalized skin influence, shared IDs/UVs/normals, independent
20-degree pinna rotation, stationary shared roots, hoop attachment pivot,
and animated skin seam distance in both JS and native Python. Face renders
verify eyelid aperture and depth occlusion of the teeth, not a declared pose.
Hair review excludes joined ears from the visible-face alignment mask.

Passing these contracts is **not** an artistic approval. Side/rear surfaces,
ear details, hair occlusion, eye anatomy, wardrobe and lighting remain
inferred. Hosted Cycles evidence is not standalone Cycles or Intel Big Sur
verification. Never publish the private source, actor, or rendered likeness
as a public CI fixture.

## Hosted renderer boundary gate

The original hosted Cycles skin mesh modifier subdivided each editable
semantic section independently. That recreated visible cracks even where
the LS posed weld coordinates agreed. The film packet now carries
actor-scoped surface links. The hosted adapter keeps joined tessellation
intact and calculates area-weighted normals across the posed canonical
surface, assigning identical shared normals to both sections. Its receipt
measures actual host vertex separation and rejects any independent skin
subdivision on joined parts. This keeps editing partitions independent
without allowing the renderer to reopen their borders. Standalone Cycles
does not run that hosted modifier and remains a separate provider gate.
