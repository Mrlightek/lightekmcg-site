# WDD: original glamour recipe → editable 3D study

**Wish (Z):** a photo-measured original glamour character that can be posed,
relit and inspected from any angle, without requiring the acceptance illustration.

**Dependencies back to A:** native stage/film pose → manifold face, neck and torso,
independent oral/ocular controls, hair groom and articulated limbs → semantic
region/attachment guide → original independent paint plates → reviewed photo
landmark ratios and sampled material colors. No photographic or benchmark
bitmap is required by the reconstruction step.

In the original glamour workshop, mark the face, sample the colors, paint the
editable character, then choose **Build editable 3D study**. The same canonical
stage provider used by the other semantic actors builds actual geometry. The
installed object retains its source recipe in the model guide, can be edited
in the existing 3D rig tools, and remains an inferred study. The ordinary
**Install as editable actor** path remains available and unchanged.

Source inputs are the author's complete independent plates, not a flattened
character. This allows the complexion atlas to use covered skin without
mistaking the separate hair or clothing plate for missing pigment. The face
albedo starts at the sampled complexion (not the painted key light).
The principal swept lock is segmented from the opposite side of the original
hair plate; installation rejects a groom that blocks any of the four authored
front facial landmark rays. Apertures, iris axes, lip halves, ear attachment windows, and hollow hoop
outlines are independently constructed before the shared volume provider runs.

## Reproducible gate

```sh
node --expose-gc test/glam-volume-outcome.mjs public /tmp/glam-volume
# Or supply a saved photo-measured art recipe in place of "public".
LIGHTEK_CYCLES_HOST=/path/to/local/blender python test/hair-pathtrace.py \
  --source /tmp/glam-volume/face-views.ltkstudio --output /tmp/glam-front \
  --angle 0 --width 960 --height 540 --spp 8 --require-curves
```

The JS acceptance executes the production compiler, verifies all facial shell
edges are paired, checks the real pose changes, and writes canonical projects.
The optional hosted Cycles acceptance executes LS film binding, rig skin,
physical-surface material and native curve packets. It is **not** a standalone
Cycles or Intel Big Sur verification. The 8-angle project includes rear and
side views; these views are inferred, not observations. Benchmark likeness,
anatomical depth, natural strands and wardrobe quality require visual review;
technical tests must not set creative approval to passed.

## Reviewed facial contours (optional 3D input)

A saved original glamour recipe can carry a `sculpt` object with schema
`glamour-sculpt/1`. In the workshop, **Optional 3D sculpt contour guide** accepts that
object as JSON; **Clear 3D guide** returns to the ordinary actor.
Every region has a semantic `role`, normalized `pivot: [x,y]` and a closed
outline expressed by 3–128 normalized `polygon` vertices (closure implicit).
Required: head, left/right wet-eye apertures, irises, lashes, brows, nose,
upper/lower lips. Optional: ears, earrings, front/back/curl hair regions,
and a separate `noseHoop` with normalized center, radius and tube radius.
Coordinates are in the original character canvas, with Y down. The illustrator
must review the coordinates; this is not automatic 3D recovery from one photo.

The volume compiler installs the contours into the independent components,
supports the globe inside a recessed anatomical socket, builds the nose hoop as
a closed surface attached to the face, and tests actual projected triangle
depths for both eyes at 0, ±30, ±60 and ±90 degrees. The compiler rejects a
sampled globe exposure outside the eyelid seam. This sampled frontal-biased
test is not a proof for all continuous viewpoints or expressive poses.

Run the public, synthetic contour fixture through the same provider:

```sh
node --expose-gc test/glam-volume-outcome.mjs public /tmp/glam-sculpt generated-public
```

The private benchmark's artist-reviewed neutral geometry yielded 58,414
triangles, 97 parts, 86 joints and zero outside-aperture samples in all fourteen
eye/view checks. This is geometric evidence, **not** a likeness pass.
No private contour coordinates or photos belong in the source repository.

## Anatomical surface refinement for reviewed contour actors

A sculpt-guided build now uses a smooth cranial depth envelope with a
zero-slope/zero-curvature transition at the cap boundaries instead of the
legacy clipped square-root taper. The measured frontal guide, skin chart,
semantic part names and original rig remain the dependencies. Inferred cheek,
orbital, nasal and mandibular volumes are blended into the physical surface.
The ocular bundle retains its independent globe nodes and strict sampled
coverage gate. Coverage diagnostics report failing view counts.

The facial shell uses 48 anterior columns, 20 posterior columns and 58 rings.
Review-guided limb and wardrobe surface chains use 24 circumference samples
instead of 36, reserving the existing 60,000-triangle budget for facial detail.
This changes sampling, not the source contour or articulated joint hierarchy.
Ordinary non-sculpt semantic actors retain the legacy geometry resolution.

The connected skin map no longer duplicates the eye, nose or lash plates
as painted shadow and line art over their actual 3D geometry. The reviewed
lip palette supplies cosmetic pigment, not baked shine. Irregular UV-anchored
skin microrelief and regional roughness remain relightable. Separate curved
eyebrow fibers are rooted barycentrically on the actual head shell and receive
the same interpolated expression motion; finer lashes maintain canonical lid
links. The derived strand parts and pigment maps remain editable in the rig.

The synthetic fixture and a user's locally saved recipe exercise the same
compiler. The receipt records a finite-difference slope-jump check at seven
depth-profile progress samples, including the former taper kink. It also
reports actual neutral/jaw/brow posed root gaps, both orbital containment
checks, lash counts, manifold edge counts and the hard triangle budget. These
numeric checks do not establish human-like anatomy or prove visual likeness.

For the sculpt-guided groom, the explicit original recipe root/tip colors
remain the upstream palette, and the visible authored forehead alpha drives
the bounded hairline fit. Unsupported hairline rays retain the inferred cap
shape, and the receipt records confidence per sample. Liner faces are restricted
to triangles touching the actual wet-eye rim; no detached painted lash
polygons are classified as dark liner material on the skull.
