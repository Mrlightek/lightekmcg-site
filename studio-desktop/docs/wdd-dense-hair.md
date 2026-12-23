# WDD — adaptive cinematic hair

**Wish:** keep individually editable, live, rigged S-curl locks in an affordable authoring mesh; render their fine fiber detail only when requested.

## Work backwards from the outcome

1. A shot needs an actual detailed, time-varying surface and valid pigment UVs.
2. The render worker requires deterministic tapered microbundle topology, normals and root-to-tip UVs.
3. Generate that geometry from the *posed* first swept UV shell of each authored lock/crown/temple/edge part. The scalp remains the authored mesh. The renderer does not mutate the rig or bake a competing character.
4. The posed guide comes from the existing skin/secondary-motion solver, so guide edits, rig controls, morphs and clips are upstream dependencies.
5. The project inspector exposes independent **Viewport groom** and **Native render groom** settings. A legacy project without the settings uses guide viewport and cinematic film render for compatible live grooms.

| Tier | Purpose |
| --- | --- |
| guide | Editable canonical geometry; best for the Intel Mac authoring workflow |
| detail | 55% nominal fiber count; preview and cheaper final takes |
| cinematic | Full nominal adaptive fiber density |
 
The stage-wide cap is 1.2M *fiber* triangles, proportionately divided over the cast, with explicit failure for malformed swept guides or an impossible minimum density. It does not raise the persistent character mesh cap. The Metal mesh bridge has a separate 160k vertex packet cap: dense choices use the existing raster fallback, not a truncated hair mesh. Cinema shot planning and collision queries continue to use the cheap guides.

LS's EGL/WebGL stage and Python native film paths share the geometry specification. Native film bindings verify the requested quality. Mitsuba expands the current pose; Cycles stores only posed authoring guides plus the sampled transforms in the pose archive, and expands one mesh part at a time in its scene writer or optional hosted worker. This avoids storing the dense geometry for every frame.

## Reproduction

```sh
python test/character-wish.py --output /tmp/wdd-actor
python test/character-wish-volume.py --actor /tmp/wdd-actor/character.ltkactor --output /tmp/wdd-volume
python test/hair-render.py --orbit /tmp/wdd-volume/hair-views.ltkstudio \
  --motion /tmp/wdd-volume/hair-motion.ltkstudio --output /tmp/wdd-dense
```

The public CI gate verifies deterministic topology, rig immutability, tier/cast scaling, malformed input rejection, JS/native position/UV/normal agreement, actual movement, compact guide archives, the standalone XML writer, LOM reopen, nine 1080p orbital views and eight 1080p motion samples. Private reference files are not in source control. Unit/geometry success, rendered pixels, and artistic acceptance are separate gates.

## Limitations

Microbundles are four-sided tapered polygon tubes, not physically simulated individual human hairs. Rendered fibers inherit guide-driven secondary dynamics; dense independent collisions, occlusion-correct hidden surfaces, fiber scattering and artistic benchmark parity remain separate gates. Local EGL evidence does not certify path traced production output or performance on Big Sur. The native film integrations require their respective locally installed runtime dependencies.

## Continuous groom and contact-aware rendering

The second generation of the semantic groom interleaves curl-control lanes with
the main front locks. Both grow from a shared smoothed, measured union envelope
rather than placing a new visible root halfway down the front hair. This
preserves separate lock parts and joint controls. Four fifths of the generated
microbundles now sample the outer cross-section, with staggered ends and the
remaining bundles providing interior coverage. Warm lowlights and a longer
root-to-tip gradient derive from the reference swatches.

The motion contract optionally contains nearest rest-center contact constraints
between adjacent locks. Swept-shell surface samples extend the existing rest
body guard. The deterministic solver reduces only secondary angles until the
body and pair constraints pass; authored head and body motion are unchanged.
These are sampled conservative constraints, not a full deformed-body or
per-strand collision simulation. Old projects without the optional contact
list continue to open. The test checks contact margins in both evaluators and
requires intervention on the actual public fixture.

The local stage uses a tangent-directed, bounded reflection and tinted
transmission approximation. Native film packets supply dielectric IOR and
anisotropy, with normal/metal proxy maps removed. Semantic-groom UVs are
explicitly tagged top-left and converted to Cycles' bottom-up coordinates at
the provider boundary. Legacy unlit plates retain the original conversion.

Optional actual hosted Cycles still acceptance (not the separate standalone
engine, and not a dependency of LS authoring):

```sh
LIGHTEK_CYCLES_HOST=/path/to/trusted/blender \
  python test/hair-pathtrace.py --source /tmp/wdd-volume/hair-views.ltkstudio \
  --output /tmp/wdd-hair-pathtrace --spp 16
```

The probe uses the actual LS guide pose, native render packet, authored
three-point studio scene and hosted Cycles worker. It decodes embedded maps
with Pillow in this test harness to avoid requiring the unavailable MaterialX,
OIIO and OTIO stack. It is provider-level evidence only; it does not replace
the full film pipeline or certify standalone Cycles/Mitsuba, final image
quality, all angles' hidden-surface likeness, or Intel Mac performance.

## Contour-locked groom, posed-body guard and non-regression review

The measured alpha union of front and curl artwork supplies row extents;
small triangular row averaging suppresses isolated antialiasing samples.
The original semantic scanline envelope is the fallback for occluded rows.
A bounded monotonic warp redistributes lanes *inside* that envelope instead
of moving the entire groom with a sinusoid. A reduced distal taper, short
stagger, rounded cross sections and alternating depth groups maintain full
curl volume through the tips without adding triangles to the authoring rig.
Crown and rear radii are constrained relative to the measured head, with the
rear still inferred. This does not reconstruct unseen surfaces from evidence.

New rigs optionally store `profileJoints` aligned with the rest-body profiles
(head, torso, wardrobe and independently posed arms/forearms). Both evaluators
build relative root-to-body bind-space transforms using actual pre-secondary
pose matrices, including primary animation and posed limbs. The sampled
swept-shell guard limits new penetration relative to the same primary pose
with rigid hair; the existing rest-body and neighboring-lock constraints
remain in force. It preserves the authored primary pose and cannot remove
intersections already authored into that pose. This is **not** exact
triangle/cloth/per-strand contact; implicit joint-bound profiles approximate
deforming anatomy. Old rigs without the optional array retain their behavior.

`Adapt to 3D` now invokes the actual Studio guide renderer with diagnostic
material slots on a copy of the candidate. The production review aligns
measured alpha to visible head bounds and records a source hash, intersection,
union-derived overlap and pending artistic status on the editable document.
Automatic rebuilds for the *same measured source* retain the previous study
if the candidate score regresses or has no valid evidence. A changed source
starts a new benchmark; user artistic acceptance remains separate. The
diagnostic is not a photometric similarity, identity or hidden-surface score.
The public acceptance worker exercises the same production review scene and
measurement with real EGL pixels, and measures pose-aware sample margins,
actual guard interventions and JS/Python depth parity. It also verifies
that a lower-scoring candidate cannot automatically replace a stronger one.

## Sculpted curl and root material pass

The output dependency is a visible, editable hairstyle that remains attached
through articulation. The production groom now separates the front curtain
into phase-offset sculptural groups **without merging the independently
editable locks**. Each group uses a broad S-wave warp, staggered lateral
weave, variable elliptical cross sections, and a depth crest applied
*after* rest body clearance. The latter is essential: the earlier max-depth
clearance operation suppressed the authored relief. Nine of the fourteen
front lanes in the full reference fixture return upward at their distal
ends, instead of having only a monotone declining centerline. The rear
sweep remains inferred and contracts toward the skull on the lighter side.

The side-part temple sweeps now follow the asymmetric scalp hairline
parametrically, rather than interpolating a straight chord across it.
The short individual hairline growth guides follow a more pronounced
sweeping arc; they are scalp pinned. Masked root/mid/tip swatches drive
longitudinal procedural pigment; material roughness affects the width of
the raster reflection/transmission lobes. Hair is dielectric (IOR 1.55),
with actual geometry normals on the render microbundles and increased
anisotropy in the native scene packet. This is a mesh-based directional
surface shading approximation, not an independently simulated physical
cylindrical scattering model for human hairs.

The acceptance test measures mesh ring centroids, signed changes in
lateral and depth direction, actual upward returns at the physical tips,
and pinned edge geometry. It rejects metadata-only claims, malformed
guides, topology changes, and motion/clearance regressions. The same
private/public fixture test exercises the production native skinning,
standalone scene XML serialization, and JS/Python render-fiber parity.
Scene review retains the prior guide if a same-source candidate scores
lower; the actual benchmark still requires a human artistic review.
The sculpted-groom integration is production code, but **artistic
benchmark quality is not yet demonstrated**: the sweep needs broader,
more separated curls, smoother continuous side-part coverage and more
realistic light scattering. Side/rear artistic likeness, standalone
Cycles execution and Big Sur runtime performance remain unverified.

A single fixed profile is not appropriate for all measured sources. Adapt
to 3D now builds the sculpted and contour geometry profiles sequentially,
renders both diagnostic candidates through the existing Studio thumbnail
provider, and keeps the higher measured overlap for the same source hash
(tie: sculpted). Only the selected project is persisted. Review failures
are recorded and cannot score above a valid rendered candidate; the
pre-existing same-source revision gate still rejects a result weaker
than an already saved study. Run the actual two-profile build/render gate:

```sh
node test/hair-profile.mjs /tmp/character.ltkactor /tmp/wdd-profile
```

An optional third argument is the previous same-source review JSON. The
gate asserts that the selected project does not regress against that
receipt, and saves both measured results and the chosen editable document.
