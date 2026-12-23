# WDD — relightable facial optics and skin microstructure

## Wish (Z)

A reference-driven editable character should retain visible iris pigment when the lighting changes, with a curved eye surface that actually closes during a blink and skin that has nonuniform roughness and fine relief. This is a technical milestone, not a claim of benchmark likeness or a production-complete photo-to-character generator.

## Work backwards (Z → A)

- Actual render requires a complete, local physical surface graph: distinct ocular and skin IOR, roughness maps, normal map and skin scattering; no external model or image service.
- Graph requires semantic, independently editable eye/iris material slots and a welded head UV chart. Ocular pigment is isolated from the complexion; compact bright neutral highlights within the measured iris are replaced using nearby pigment, without recoloring sclera or guessing eye color. It remains a source-visible pigment approximation, not a fully de-lit diffuse map.
- Geometry requires the measured bilateral eye and iris regions, continuous lid boundary, curved anterior surface, positive-area neutral mesh and blink controls that collapse the opening while preserving canonical welds. The added ring must remain within the 60,000 triangle film budget.
- Skin requires measured complexion and a deterministic inferred UV-anchored microstructure / regional roughness map. The microstructure is not recovered from the source.
- Source requires a semantic actor with measured head, nose, lips and eyes; absent iris art is explicitly reported as missing rather than synthesized as measured evidence.

`physicalSurface` is a versioned canonical rig material contract. `skin/1` requires base, surface and normal maps; `ocular/1` requires base and surface maps. Both use absolute roughness in the green channel, nonmetallic mapped pigment. Both the viewport rig validator and native film binding reject missing dependencies. The hosted Cycles worker records actual connected BSDF inputs rather than treating a shader request as execution. Explicit film material overrides remain authoritative.

## Reproduce

```sh
# Start with an actual measured semantic actor, or generate the public fixture.
python test/character-wish.py --output /tmp/character-rig
node test/character-wish-volume.mjs /tmp/character-rig/character.ltkactor /tmp/face-optics curl-ridge public-ears
python test/hair-render.py --orbit /tmp/face-optics/hair-views.ltkstudio --motion /tmp/face-optics/hair-motion.ltkstudio --output /tmp/face-geometry --geometry-only

# Optional installed hosted Cycles provider: actual frames, native hair curves
# and actual shader-input evidence. No Blender authoring or external AI.
LIGHTEK_CYCLES_HOST=/path/to/blender python test/hair-pathtrace.py --source /tmp/face-optics/face-views.ltkstudio --output /tmp/face-front --spp 8 --require-curves
LIGHTEK_CYCLES_HOST=/path/to/blender python test/hair-pathtrace.py --source /tmp/face-optics/face-views.ltkstudio --output /tmp/face-relight --spp 8 --require-curves --relight
LIGHTEK_CYCLES_HOST=/path/to/blender python test/hair-pathtrace.py --source /tmp/face-optics/face-views.ltkstudio --output /tmp/face-profile --angle 90 --spp 8 --require-curves
```

Acceptance is evidence from the private measured illustration and the public fixture: source highlight replacement counts, actual nonflat normal and roughness samples, independently bound material slots, missing-dependency rejection, triangle budget, manifold / pose weld and aperture tests, real viewport views and expression motion, and actual hosted shader graphs plus renders under changed lighting.

Limitations: the visible optical cap is not an independently rotatable full eyeball or a transmissive cornea; rear and side anatomy remains inferred. Lashes / lips retain source feature pigment, and the skin still contains measured illumination and makeup. The art-quality gate remains pending, including benchmark-comparable face sculpture, true eye globes and gaze, separately structured eyelashes and lips, photo-to-character likeness and full 4K output. The standalone Cycles XML compiler is exercised, not the standalone executable on Big Sur; optional hosted Cycles is not a substitute for verified standalone installation. No private reference images or reconstructed private character data belong in the repository.
