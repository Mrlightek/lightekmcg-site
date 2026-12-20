# Studio originals and personal projects

The local product-reset build carries 150 authored Studio productions and four editorial sequences in local-productions. Keep this collection private to the authorized reset branch and local builds. Large compressed originals are stored in ordered parts. Studio reads them directly and verifies the uncompressed SHA-256 before import. The build includes a compressed source copy for offline recovery. Studio stores user edits in the local LOM database outside the application, so replacing the app preserves work.

On launch Studio indexes missing originals in the background, one transaction per production. An interrupted index resumes at the next launch. My projects → Studio originals lets you choose an entry immediately. Reopening an entry returns the current working revision. Create variation forks the selected revision with its own history. The first revision and compressed source remain intact.

My projects → Reusable objects searches saved characters and stage objects across productions, including sequence scenes. Add to scene clones the pinned version and records its source in LOM. Stage blocking, drops, constraints and clip offsets stay behind. Check shot framing after adding a model. Use a variation to retain the complete scene, cameras, tracks and lighting.

## Creating work

The editor saves projects, series and cuts through ObjectSession. New generator integrations must save editable production documents to LOM before reporting completion. Use production_shelf.retain(engine, path) or the production_shelf.py command with the generated portable paths. The optional --pack flag adds these to future private local builds. The Granny stage generator saves both takes automatically. Files created externally are outside Studio's save lifecycle. Never treat a render or a reference image as editable project source.

## Verification

From studio-desktop, run PYTHONPATH=. python3 test/production-shelf.py. The test uses an isolated temporary database. Source keys include a SHA-256 of the portable bytes. New content creates a new entry, and repeated registration preserves edits.
