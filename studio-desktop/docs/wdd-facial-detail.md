# WDD — editable facial detail, bounded gaze and attached lashes

## Wish (Z)

The same native character should look left/right/up/down independently,
blink during gaze without reopening the aperture, retain closed facial
seams, and carry individually sculpted lash fibers with the measured upper
lid. Lip tissue should respond differently to light than general skin.

This is a functional step toward cinematic facial quality. It is not a
claim of benchmark artistic likeness or a full independently rotating globe.

## Z → A dependency chain

- Native preview and film providers consume the same eight directional
  morph targets (four per eye). Opposing axes cancel, diagonals are bounded,
  and eyelid closure attenuates gaze. The visible iris-bearing cap moves
  in geometry and retains its UV pigment; shared lid-rim vertices do not
  move under gaze. This is explicitly an inferred exposed-surface deformation,
  not a true spherical ocular rotation.
- Each upper lash is a closed, tapered triangular-section curved mesh.
  Its root is assigned to a stable canonical lid-link, and each strand
  follows that joint weighting and all facial morphs of its attachment.
  Blinking additionally bends the lash forward. The editor synchronizes
  lid position, skin weight and morph changes to dependent lash vertices.
  The Studio and film binding validators reject detached or invalid roots.
- The measured lip regions keep the same connected complexion base
  atlas but have their own `lip/1` material with inferred vermilion
  grooves, regional roughness and a distinct subsurface/coat profile.
  The production hosted and standalone Cycles paths consume the profile.
- Improved neutral reflection removal is conditional on a measured dark
  central iris, avoiding a blanket color assumption. The result retains
  source pigment; complete illumination separation is still pending.
- The existing character inspector exposes signed horizontal/vertical
  gaze sliders per eye, writing the same canonical morph weights used by
  Key current facial expression. No disconnected gaze state.

## Run the acceptance

```sh
python test/character-wish.py --output /tmp/character-rig
node test/character-wish-volume.mjs /tmp/character-rig/character.ltkactor /tmp/facial-detail curl-ridge public-ears
python test/wish-facial-detail.py --source /tmp/facial-detail/gaze-performance.ltkstudio --output /tmp/facial-detail-native
python test/hair-render.py --orbit /tmp/facial-detail/hair-views.ltkstudio --motion /tmp/facial-detail/hair-motion.ltkstudio --output /tmp/facial-detail-xml --geometry-only
# Optional local hosted Cycles: actual identical-character frames at exact pose times.
LIGHTEK_CYCLES_HOST=/path/to/blender python test/hair-pathtrace.py --source /tmp/facial-detail/gaze-performance.ltkstudio --output /tmp/facial-neutral --time 0 --spp 8 --require-curves --relight
LIGHTEK_CYCLES_HOST=/path/to/blender python test/hair-pathtrace.py --source /tmp/facial-detail/gaze-performance.ltkstudio --output /tmp/facial-gaze --time 3 --spp 8 --require-curves --relight
```

Measure actual cap displacement, independence of the other eye, triangle
orientation in every cardinal/diagonal direction, opposing-axis
cancellation, blink-plus-gaze equivalence, root-centroid error, attachment
synchronization under artist edits, and material texture dependency checks.
The public fixture is included in CI; private reference and derived private
artwork stay outside Git. Actual geometry must stay below the existing
60,000-triangle film binding cap.

## Scope and remaining work

Full 3D independently rotating eyeballs and recessed sockets, true
occlusion by sculpted upper/lower lid tissue, gaze tracking, denser
cinematic lash grooming, complete source de-lighting, independent
photographic reconstruction and artistic benchmark approval are separate
gates. Native stage and optional hosted Cycles execution do not establish
standalone Cycles binary availability or Big Sur compatibility; the
standalone scene compiler is verified separately.
