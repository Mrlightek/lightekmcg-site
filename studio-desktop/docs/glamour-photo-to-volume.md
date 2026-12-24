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
