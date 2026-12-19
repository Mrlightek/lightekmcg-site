# W1: Local painted-human character composition

This is an original Studio character production adapter, not an external image generator, a rendered import, or a renamed Kai template.

## Production workflow

Open the production project, choose Scene 1, and select **Create Granny**. Elder roles in the production plan open the mature female character composer. The starter graph is populated from a reusable local elderly-woman recipe; **Start empty** clears the draft for manual assembly. Use the component library, add nodes, connect a component to the matching output port, and adjust its inspector. Drag a source socket to the matching input or select the output and choose the input source by keyboard. Drag component title bars to reposition them (Alt+arrow keys are the keyboard alternative). Open or save a versioned .ltkcharacter recipe, including incomplete drafts.

The preview is the actual procedural raster artwork generated from the graph. Full body and close-up use the same geometry and materials. Motion previews compile and play real rig animation locally; no remote renderer, AI model, or downloaded asset is required.

**Add to cast** compiles all required inputs into the current project's existing actor and layered-rig contracts. The original cast role is assigned as part of that action. The .ltkstudio project and .ltkactor character retain the graph and embedded, independently editable raster layers, pivots, bones, depths, animation clips and motions. **Edit character composition** regenerates the current actor without changing its actor ID or screenplay assignment. Existing stage placement, motion clips, compatible manual pose keys and custom animations stay attached. Rebuilding anatomy/materials recalculates layer shapes and pivots; manual layer geometry overrides are not transferred. **Create character variant** creates a new actor. The legacy Kai/image-rig paths remain available, including for the Boy until the child anatomy adapter is made.

## Contracts

- `typed-composition.mjs` is a domain-neutral local typed, acyclic dependency graph validator and evaluator. It rejects missing node refs, incompatible port types, multiple inputs, cycles, and missing required output inputs. A source variant changes the output only after it is connected.
- `human-character-graph.mjs` defines version 1 character composition components: body/stature/posture, facial anatomy/age, skin, hair/headwear, wardrobe, dimensional light, motion. Each known field is validated and consumed by the same deterministic local adapter. Stable component IDs and positions are stored with the graph, not a separate document. The editor's undo/redo modifies a draft; apply is an explicit project edit.
- `human-character-painter.mjs` compiles original local painter geometry, multi-stop skin and textile shading, raster grain, age-dependent facial creases, anatomically attached components and a native Studio layered rig. It paints separate cropped PNGs (no external artwork). The existing renderer draws them, using the same rig contract, stage, timeline and reusable motion tooling.
- `human-workshop.mjs` renders the composer, validates typed edits, runs the deterministic renderer, and commits through existing native project state. An incomplete graph cannot be added to the cast.
- `chibi-rig.mjs` remains the compatible layered-rig contract: previous actor files still work, new graph metadata is validated on load.

## Acceptance scope

Run `test/human-character-workshop.cjs` against the local Studio server, preferably with `LTK_PLAN_PROJECT` pointing to the actual Granny's Story draft; also run the existing `test/production-workbench.cjs` and `test/open-project-workspace.cjs`. The browser integration verifies actual painted preview changes, blank graph authoring, inactive variants, typed edge/cycle rejection, undo/redo, disconnected output, animation, casting, save/reopen and in-place re-edit with stable actor ID. Monitor for non-local requests.

This is a first mature female illustration/art-direction draft. It is not approval of final cinematic art, full free-form human mesh modeling, photoreal generation, complete viseme/expression rig, full IK, or a finished scene; child/male geometry adapters, expressive face animation, advanced deformations, shared Nevaeh operations and broader cross-domain behavior graph integration remain to be implemented. Founder visual review and an Intel Big Sur native build remain required. Do not merge or deploy to main as part of this review.
