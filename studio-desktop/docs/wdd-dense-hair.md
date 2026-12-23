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
