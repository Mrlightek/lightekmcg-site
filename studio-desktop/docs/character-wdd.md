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


## WDD iteration: two-photo registration and complete-figure conditioning

- For a cropped source, mark the wardrobe photo's image-left pupil,
  image-right pupil and mouth center. Optionally add an authorized close-up;
  mark the same three landmarks on it. Preview and confirm the actual
  conditioning image. Source images stay local and are not saved in project
  history. The affine face registration has bounded exposure adjustment and
  an inward feather; it is not automated identity detection or verification.
- Cropped photos now produce an explicitly inferred full-length pose scaffold
  with the registered source face and upper wardrobe samples. The guide is
  deliberately not deliverable art. It gives the diffusion provider visible
  limbs and footwear instead of an empty lower canvas.
- The live gate separates native execution from full-figure composition:
  border-connected matte plus dominant connected foreground, canvas coverage
  and lower-body occupancy. The previous real native CI candidate rendered
  successfully but had a dominant foreground height of 62.89%, no bottom
  occupancy, and was visually a cropped head, so it fails this new gate.
  A passing framing result is only a candidate for human visual approval.
- Semantic rig underpainting now uses multi-direction parent samples and
  harmonic relaxation. Eye closure uses the measured eyelid axis and
  inferred tapered crease; lips move via fixed-corner inverse resampling
  with an internally shaded cavity. The benchmark neutral pose remains exact.
  Hidden surfaces, natural teeth/tongue, true 3D and expressive motion quality
  are independent unfulfilled WDD gates.

To reproduce multi-reference input with authorized photos and a JSON file of
normalized wardrobePoints and facePoints (left pupil, right pupil, lip center):

```bash
node test/character-face-reference.mjs wardrobe.jpg face.jpg marks.json /tmp/wdd-input
python test/character-photo-live.py --photo wardrobe.jpg --marks marks.json --face face.jpg --output /tmp/wdd-photo
```

The runner uses a public photograph, never the private benchmark photos.

## WDD iteration: inferred 3D character volume

**Wish:** turn a measured semantic character into a saved, editable 3D cast
study that can rotate to the profile and rear and perform actual joint and
facial deformation. An inferred study is not a verified multi-view reconstruction.

In Look & Cast select a semantic character, then **Adapt to 3D**, review the
comparison, and save the editable study in Projects. Open that project in the
3D stage; the existing Character performance and rig inspector expose its
separate joints, surface meshes, materials and expression morphs. The same
canonical project runs in the viewport and native stage worker.

- Measured guide polygons constrain the frontal silhouette. Large parts form
  rounded elliptical cross-sections; fine features use closed alpha-guided
  surfaces retaining jewelry openings where the grid resolves them.
- Every visible measured region has a separate named mesh and material; hidden
  body regions are approximated. Front textures reuse the visible artwork and
  infer missing pigment; rear materials are separate inferred colors and
  wardrobe swatches, not a mirrored face. All volume depths are estimated.
- Welded surfaces have consistently wound closed edges; UV seams intentionally
  duplicate vertices. Limb weights blend across joints. Brow, eye and lip
  morphs and a short articulation clip deform actual mesh positions. Occluded
  anatomy, fingers, hair strands, mouth interior, clothing topology and
  photorealistic side/back likeness are **not** established by these checks.
- The study persists as a normal LOM project with the source guide and explicit
  `wish-character-volume/1` reconstruction metadata. Its missing views and
  pending artistic status remain visible even after the user reviews the study.
  The production code respects the 60,000-triangle film binding budget.

Reproducible technical acceptance (Linux EGL; the desktop viewport uses its
normal WebGL runtime):

```bash
npm install --no-save --no-package-lock --ignore-scripts @napi-rs/canvas
python test/character-wish-volume.py --actor /path/to/semantic.ltkactor --output /tmp/wdd-volume
```

The command exercises the same project builder as Adapt to 3D, verifies closed
oriented meshes, positive enclosed volume, weights, morph and animation changes,
imports/reopens the actual LOM revision, and renders four 1080p camera angles
and distinct motion frames in the real EGL stage. It emits project files and a
receipt with hashes. CI uses the public Studio cast only. Private benchmarks
must stay local; automated tests do not certify artistic production quality,
true photo-to-3D generation, or Intel Big Sur compatibility.

## WDD iteration: continuous editable surface assembly

**Wish:** the measured character keeps the same silhouette while rotating and
performing, without the artificial cuffs created by independently capped body
segments.

- The native semantic volume provider now builds adjacent anatomical and
  garment segments using shared rounded cross-sections. Every source region
  still has a named material, mesh section and joint, but the complete surface
  group is the closed manifold. Sections intentionally share open boundaries.
- A periodic angular texture chart blends measured front pigment into
  explicitly inferred side/rear materials. Rear clothing uses mirrored
  repeats of a sampled fabric swatch instead of a warped frontal projection.
  Rear hair length and highlights are inferred from the visible front locks;
  its geometry carries longitudinal sculpted ridges. The original guide is
  preserved. The sleeve and underlying skin are fitted to avoid penetration.
- Persistent group-local vertex identities make position, joint influence
  and morph edits propagate across every duplicated seam vertex in the real
  rig inspector. Normals are accumulated across the complete surface group
  at rest and during active geometric morphs. Imported mismatched borders
  fail the stage/film contract. Raw topology edits on joined sections and
  independent cloth simulation of a joined garment are blocked until a
  group-aware remesh/cloth solve exists, rather than silently opening seams.
- Reproduce using the same `test/character-wish-volume.py` command. The
  gate now checks closed oriented **groups**, shared border normals,
  positions and skin weights, actual posed gaps in JS and native Python,
  edit propagation including morphs, native film binding, LOM persistence,
  and actual 1080p four-view and motion frames. A public fixture runs in CI.
  The 60,000-triangle study budget remains in force.

This is an inferred volumetric reconstruction, not an automated, verified
photo-to-3D likeness model. Fine hair strands, accurate profile anatomy,
mouth interior/teeth/tongue, rear footwear, garment simulation and cinematic
material fidelity remain artistic/production gates. The private example
must not reside in Git.

## WDD iteration: connected facial anatomy and oral performance

**Wish:** orbit a recognizable face and animate its lids and lips without
floating, separately capped facial stickers; actual teeth must be hidden by
closed lips and exposed by an open mouth.

The production Adapt to 3D path now assembles a single closed facial skin
shell. Landmark-driven bridge, tip, alar, cheek and chin relief is geometry
rather than a painted or extruded facial decal. Structured shell windows
connect exact boundary vertices to measured eye contours and upper/lower lip
contours. Existing semantic names become separate editable face sets with
common weld IDs, compatible morphs and a shared complexion/feature atlas.
No independent facial layer can open a seam when the joined-surface edit
transaction is used.

The mouth rim leads to a recessed closed oral wall with independent upper
and lower dentition and tongue meshes. Teeth follow each measured lip crease
and the lower oral components follow the jaw control. Blink morphs reduce
the curved exposed lens against the measured, inclined lid seam. Brow,
round, spread, seal and opening morph names remain canonical across the
viewport and native film binding. The lips do not need a painted mouth card
or an opacity toggle to reveal enamel. The provider retains its 60,000
triangle ceiling. The explicit face metadata distinguishes the inferred
anatomy from a verified multiview reconstruction. Incomplete facial guides
retain the older detail provider with an explicit status; ambiguous or
overlapping opening contours require correction instead of fabricated
geometry.

The volume acceptance command above now also persists close-up views and
an expression project through LOM. Both evaluators exercise the actual jaw
opening. The Python film binding measures native rim separation, aperture
reduction for each eye and zero separation at welded facial control borders.
An actual EGL depth-occlusion test renders a diagnostic copy with green
enamel and all other opaque materials black: the closed mouth must hide
enamel, and the open mouth must reveal it. The regular output renders front,
three-quarter, profile and independent expression states at 1080p.

These checks establish functional topology and expression behavior, **not**
the desired artistic quality. The head still depends on frontal image
pigment, explicit inferred depth, an exposed ocular lens rather than full
ocular globes, estimated dentition, and simplified ear/hair/neck geometry.
There is no anatomical muscle simulation, collision-tested dentition,
verified side/rear likeness, or evidence of a successfully generated
benchmark-quality character from the original photographs. Native Cycles
rendering and the Intel Big Sur execution environment remain separate gates.

## WDD iteration: neck continuity and modeled accessories

**Wish:** turn or tilt the character's head without a visible split from the
torso, edit the neck as its own semantic mesh, and retain actual metal hoops
and a modeled necklace/bracelet when viewed at different angles.

The same Adapt to 3D provider now extends the connected facial shell into
the torso and hips. It replaces the lower cranial and upper trunk caps with
a shared, weighted neck ring sequence. The new `neck` face set shares weld
IDs, normals, UVs and skin weights with adjacent parts. Its blend from head
to torso motion is part of normal rig execution, and the face morph field
fades before the lower neck boundary. The atlas preserves face/trunk pigment
and infers a neck complexion from measured skin, rather than stretching
unknown hair or background pixels across the join.

Measured visible ears gain cupped pinna geometry with a raised helix,
depressed concha, antihelix, tragus and lobe. The cranial contour retreats
only within the measured pinna envelope; the unobserved opposite ear is
not invented as a measured feature. Thin perimeter-shaped earring guides
produce closed tubular hoops at real attachment pivots, with a separate
articulation channel; filled or unidentified guides keep the previous
explicit detail provider. A draped necklace and bracelet are volumetric
closed loops, with a separate solid cross pendant only when the measured
necklace outline supports it. Their metallic color is sampled locally from
the accessory artwork. Rings remain on the legacy provider until individual
finger anatomy and physical placement are available.

The existing WDD acceptance harness now requires a connected
head/neck/trunk manifold, nonzero blended head-to-torso weights, and closed
positive-volume accessory surfaces (Euler characteristic zero for loops;
two for the pinna). Hoop pivots must lie within the measured modeled
attachment. The same viewport and film evaluator must preserve the
canonical welds through articulation, edits and facial expressions. It
reopens the actual projects through LOM and renders front, oblique, profile,
rear, articulation and expression views. No private photo or character
output is checked into Git. Artistic likeness is not certified by the
manifold/skin tests: the back, pinna anatomy, chain path and neck depth
remain inferred; fine hair, realistic skin/materials, hands, feet,
garment construction, physical jewelry motion/collisions and cinematic
benchmark quality remain open.

The public accessory fixture runs `node test/wish-accessories.mjs`: it
exercises the same provider with synthetic contours, confirms a filled
stud is not mislabeled as a hoop, verifies a measured cross generates a
separate closed pendant, and verifies a neutral-metal bracelet does not
inherit the gold swatch. The volume CI job runs this fixture before the
independent public character reconstruction and native rendering.

## WDD iteration: cinematic hair mesh groom and secondary motion

**Wish:** upload measured hair contours, edit individual groom locks,
turn the character through a complete orbit, and render actual independent
secondary hair motion without reprojecting the source photograph as hair.

Adapt to 3D now uses `wish-hair.mjs` for the measured hair roles. Its fitted
scalp and swept crown locks are inferred from the measured cranial and hair
envelopes. Each long lock is a closed varying-radius swept mesh with
individual longitudinal fiber tubes, UVs, normals and separate skin weights.
The source outlines and masked image structure tensors supply the front sweep, side fall and observed lengths. Parallel roots along an off-center part, coherent S-wave paths, short temple growth and individual tapered edge fibers replace the radial crown. The rear is inferred from the observed length and envelope. Each lock is independently weighted; fine fibers and lock UVs follow the actual curve.
The rear volume is explicitly inferred, not a measured 360-degree capture.
The original raster hair shells are no longer emitted by this path.

The hair palette samples robust local colors from the measured artwork,
excluding facial and accessory guide polygons. Only color swatches feed a
procedural longitudinal base-color and normal chart; no photo pixels,
jewelry, or facial texture are copied into the hair material. The native
Studio stage derives the strand direction from the actual UV tangent field
for two shifted directional specular lobes, with dielectric roughness. Surface maps remain an ordinary
serializable material contract, with zero metallic value. This stage
material is not a claim of an independently verified Cycles hair BSDF.

Each long lock has two named, editable bend/tip joints under its semantic
hair root. Root vertices keep their root influence and tips blend gradually
through the bend chain. The persisted `ls-live-hair/1` rig contract stores the bend chains,
stiffness, damping, inertia and sampled collision profiles. The viewport
and Python film evaluator integrate the same bounded 60-Hz damped spring
over the preceding 0.8 seconds of actual animated head ancestry (including
torso movement and blended clip poses); no per-hair animation channels are
required. Random-access scrubbing is deterministic. The sampled
rest-body centerline guard compares additional penetration against the
rest contact baseline; it is not a full posed-body, strand-to-strand,
world-space wind, or exact mesh contact solver. The rig inspector exposes
each lock's spring settings, alongside the existing mesh, material and
joint controls.

The WDD acceptance harness requires positive-volume manifold lock/fiber
components, the expected Euler characteristic per lock, valid bone
hierarchies and material maps, and real tip deformation compared with a
head-matched rigid control while the root remains attached. An independent nod-and-torso-sway clip without hair channels verifies live dynamic deformation, exact random-access replay, and viewport/native matrix parity. It tests both
the JS viewport and native Python film skin evaluator, preserving existing
face and neck outcomes and the 60,000 triangle budget. It persists the
orbit and groom motion projects through LOM and renders eight horizontal
orbit directions and an elevated crown view at 1080p. Instrumented green
hair masks prove groom visibility in each view and check for cropping.
The frontal source-alpha comparison uses approximate visible-face alignment
and reports silhouette IoU; it is not a photometric or identity score.
There is no side/rear source photograph, so those views are visual review
only. This is a CPU-friendly mesh groom (locks and selected explicit
fibers), not a million-fiber photographic groom or artistic approval.
