# Native character surface authoring and dimensional study

This slice is on `studio/product-reset`. It expands the existing human composer; it is **not** cinematic-character visual acceptance or a finished film. The default rendering path remains the existing painted profile until the founder approves a replacement. No external AI or downloaded artwork is used.

## In the application

Open a character's composition. The optional Cinematic artwork toggle chooses a new authored surface renderer with relief-based face materials, linear-light shading, iris and eyelid detail, resolved lips and high-pixel-density expression plates. Changing the profile is reversible and opening an existing project does not silently rebake its cast. Anatomical cages and the underlying layered-rig contract remain authoritative.

Select Paint details to draw on an actual rig layer: face, eyes, brows, lips, hair, hands, limbs, garments or jewellery. Select a brush (paint, glaze, shadow, highlight, grain), colour, size and opacity. Marks are masked to the selected component, applied in its rest space and follow the same anatomy warp, posed bone, and expressive variants. Undo/redo and clear-layer edits operate on the source graph. Surface instructions belong to connected face/body/hair/wardrobe nodes rather than the preview canvas. Portable recipes retain the strokes; LOM commits version the source surfaces and individual `Character.SurfaceStroke` objects. Brush strokes are currently clipped to the existing silhouette rather than a free-form silhouette sculptor.

The underlying rig compiler preserves the existing output shape and keeps custom motion clips when applying artwork changes to an existing character. The new rendering mode produces higher-density head layers without changing the logical canvas coordinate system.

## Verification

- Character workshop Playwright: blank graph and typed connections, direct eye/nose/hand cage edits, independent bone and layer changes, undo/redo, animation, cast assignment, LOM save, portable export, reopen and edit.
- Surface workshop Playwright: click the optional profile, undo/redo, draw on the actual cheek, compare raster pixels, commit Granny and Boy into the existing scene, verify high-density expression art, independently unchanged other eye, inspect the typed stroke in SQLite, export and reopen. Existing dialogue, shots, cast IDs and motion clips are retained. No remote requests or JS page errors observed.
- LOM procedure tests: 4 pass, including canonical JSON re-import; LOM engine tests: 4 pass with an optional production-fixture check skipped unless a fixture is supplied. Fixed input traversal to signature order so database serialization cannot reorder emitted source and reject valid project files.
- Native stage frames were drawn at 15.4, 26 and 32.5 seconds. The previous handoff/return distance was essentially zero; the optional profile changes scale enough to introduce 4.68 pixels at 1280 logical stage pixels (under the prior 5px test threshold). Re-calibration should restore exact contact.
- Test platform is Linux Chromium and the actual local LOM HTTP integration harness; a Big Sur native build/runtime was not available for this test.

## Remaining production blockers

The characters still read as stylized 2.5D artwork, especially full-body hair, hands, clothing folds, and facial acting. The reviewer must not confuse better tooling or sharper material with approved cinematic character design. The next native character pipeline needs volumetric anatomy, reusable real surface geometry, hair/groom assemblies, skin/cloth materials, skeletal deformation and a substantially richer authoring workflow. A production-quality image should be an outcome of composing those editable objects rather than an external generated portrait or a static cutout.

Direct character edits are persisted in the evaluated scene. Re-evaluating the earlier fixed Granny-specific workflow from its pinned source objects may regenerate the older cast; lifting the edits into reusable source-object variations for the generalized director is separate work. Exported view-only scene data can be imported and edited without its source database, but full re-evaluation requires the pinned source objects.
