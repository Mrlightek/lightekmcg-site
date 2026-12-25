# Local layered character preparation (Z→A)

Desired outcome: an editable full-body actor with source-visible body, face, hair, clothing and accessory artwork, intact rest composition, and previewable motion.

**Existing path:** Look & Cast → Illustrated character → local image provider or imported transparent upright full-body PNG/WebP → WDD editable rig → inspect/move guide vertices and pivots → preview animation → review → add actor. The UI and Nevaeh's typed `prepareLocalCharacterRig({source,id,name,guide})` operation invoke the same semantic artwork producer. Input is a local data URL, not a remote URL; no hosted model is called by the rigging operation. Imported guides are pending review. LII source generation remains subject to its separate local provider, Mac memory and quality verification gates. The operation will not fabricate a local generation success if that provider is unavailable.

The new overlap pipeline preserves the v1 actor format with optional validated `occlusionPatches` and `jointOverlap` fields. Inferred behind-surface patches only paint the guide intersection with a known target material (separate from the moving layer). The torso patch excludes more specific garment regions. Body patches are bounded near joints. Small source-texture joint caps are activated only when a joint changes. All patches use the existing renderer, decode path, actor serialization, scene preview and export; no alternate character store. Original visible layers are unchanged at rest. A missing source surface creates no patch. The guide and model report remain pending review and explicitly retain missing profile, rear, and occluded geometry. These are 2D inferences, not recovered anatomical geometry, full cloth simulations or skinning weights.

## Acceptance
- `node studio-desktop/test/local-character-occlusion.mjs` uses the same Canvas renderer and existing test dependency `@napi-rs/canvas`: remote source rejection, bounded local fill, joint cap, exact rest, posed changes, actor reopen and invalid patch rejection. Fixture geometry is for test only.
- `node studio-desktop/test/local-character-fullbody.mjs <private-source.png> <measured-guide.json> <output-directory>` runs the actual local source through the shared Nevaeh operation, tests all required visible roles, exact rest tolerance, motion and persisted actor files, then saves independent layers and proof. The supplied source and guide are deliberately not in Git.
- Verify on Intel Big Sur under the existing 5,120 MiB cap, with external AI stopped. Inspect pronounced motion at close-up for skin, hairline and joint seams. Test imported actor/guide in Look & Cast and the real scene export. Treat artistic quality separately from technical acceptance.

Current limitation: a single rendered front view cannot prove hidden anatomy, rear surfaces, individual finger articulation or large-angle deformation. The new patches mitigate bounded local seams; they do not guarantee a seam-free posed whole-body image. A local illustration provider must separately meet the founder's quality benchmark.


## Independent source illustration and volume handoff

The Chibi Creator's Painted illustration path and Nevaeh's `prepareLocalPhotoIllustration({frame,guide,recipe,options})` invoke the same local photo-measured painter. It requires reviewed outlines and creates independent raster plates, rather than using the benchmark as an input. The outfit controls select the existing modular wardrobe recipes. When the face is replaced with source-measured artwork, the modular component recipe remains in photo illustration metadata so serialization still permits the authored component count, but generic glamour regeneration cannot silently replace the measured face.

The 3D review invokes `prepareLocalCharacterVolume({actor,id,name,options})`, which validates the semantic actor before calling the existing volume provider. This is a distinct operation: a 3D study made from a benchmark actor does not demonstrate independent reference-to-illustration generation.

- `node studio-desktop/test/photo-illustration-outcome.mjs <output-directory> [private-photo.png private-reviewed-guide.json [private-recipe.json]]` exercises the shared painter, editable motion, blink, project round-trip and four actual rendered stage frames. Without a photo it also exercises the modular wardrobe regression.
- `node studio-desktop/test/character-wish-volume.mjs <private-semantic.ltkactor> <output-directory>` exercises the shared volume handoff, weights, expressions and posed shared-ring geometry. Inspect actual front, side, rear and motion renders: zero linked joint gap alone cannot certify material coverage or likeness.
- `python3 studio-desktop/test/character-photo-live.py --photo <private-photo.png> --output <private-evidence-directory>` probes the real local image provider. Missing engine/model is a blocker, not a cloud fallback or artistic pass.

Keep the source, reference guide, likeness-bearing assets and evidence private. A production release still requires a benchmark visual review and a verified Intel Big Sur runtime.
