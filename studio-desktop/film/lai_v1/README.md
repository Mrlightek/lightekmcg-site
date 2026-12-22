# Studio asset workspace

Open Native cinema → Asset studio in a film scene. Geometry insertion needs a bound 3D stage. Click a photographic swatch to fetch three 1K maps on first use. The native worker verifies every file against the bundled manifest before caching it in ~/.lightek-studio/surfaces-v1. Saved scenes embed the bytes and open offline. The set of sources is fixed in photos.json. Replacing a photo with an import requires a new material.

Geometry uses metres, Y-up, +Z front and the existing stage rig evaluator. Drag to orbit the solid preview. Material selection sets the preview tint. Render a frame to evaluate maps and shading. World placements are single-node rigid objects. Attachments inherit a nearby vertex's joint influences in the rest pose. They do not simulate cloth or hair. Saved designs produce editable copies. Recipe export contains geometry parameters and a material ID. For cross-project use choose an available material in the destination.

Nevaeh's styling operation targets named, textured Artistry head and hoop rigs. It uses measured bounds to size attachments, follows the actor's skin, and preserves the source artwork and earlier project revision. It cannot infer unseen anatomy or certify identity. Stage limits remain 90,000 triangles per rig and 120,000 total.

## LAI v1 integration boundary

Studio stores content-addressed object3d, texture and material source revisions in filmScene.laiRevisions within the LOM store. Film overrides and placement remain editable instance state. Derived geometry gets its own content identity. There is no second write path through the proposed SQL tables. LAI schemas and the subset validator are from the supplied lai-1.0.0 package. The digest follows its canonical JSON rules. The mesh digest addresses the generated local mesh before rig placement.

The renderer writes the installed OpenPBR nodedef name, version, source file SHA-256 and MaterialX version, with declared literal defaults explicitly populated. The native adapters translate a subset to Principled shading. A film material pin describes its acquisition source. Changes to the instance do not modify that source. The photo catalogue includes a hash of the CC0 text and provider links. Evidence of download is separate from publication approval. No Gatekeeper approval, general operation dispatcher, shot-space conversion or rights workflow is introduced here.

## Verification

Run in the managed film environment with the CPU renderer. The browser suite additionally needs Playwright and Chromium. Photo tests download missing verified maps.

    python3 test/film-atelier.py --photos --render
    python3 test/film-openpbr.py --browser --photos --render
    python3 test/film-surfaces.py --granny --photos
    python3 film/verify_runtime.py
