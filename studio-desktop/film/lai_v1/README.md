# Studio asset workspace

Open Native cinema → Asset studio in a film scene. Geometry insertion needs a bound 3D stage. Click a photographic swatch to fetch three 1K maps on first use. The native worker verifies every file against the bundled manifest before caching it in ~/.lightek-studio/surfaces-v1. Saved scenes embed the bytes and open offline. The set of sources is fixed in photos.json. Replacing a photo with an import requires a new material.

Geometry uses metres, Y-up, +Z front and the existing stage rig evaluator. Drag to orbit the solid preview. Material selection sets the preview tint. Render a frame to evaluate maps and shading. World placements are single-node rigid objects. Attachments inherit a nearby vertex's joint influences in the rest pose. They do not simulate cloth or hair. Saved designs produce editable copies. Recipe export contains geometry parameters and a material ID. For cross-project use choose an available material in the destination.

Nevaeh's styling operation targets named, textured Artistry head and hoop rigs. It uses measured bounds to size attachments, follows the actor's skin, and preserves the source artwork and earlier project revision. It cannot infer unseen anatomy or certify identity. Stage limits remain 90,000 triangles per rig and 120,000 total.

## LAI v1 integration boundary

Studio stores content-addressed object3d, texture and material source revisions in filmScene.laiRevisions within the LOM store. Film overrides and placement remain editable instance state. Derived geometry gets its own content identity. There is no second write path through the proposed SQL tables. LAI schemas and the subset validator are from the supplied lai-1.0.0 package. The digest follows its canonical JSON rules. The mesh digest addresses the generated local mesh before rig placement.

The renderer writes the installed OpenPBR nodedef name, version, source file SHA-256 and MaterialX version, with declared literal defaults explicitly populated. The native adapters translate a subset to Principled shading. A film material pin describes its acquisition source. Changes to the instance do not modify that source. The photo catalogue includes a hash of the CC0 text and provider links. Evidence of download is separate from publication approval. The local artist cannot mint review or publication authority.

## Look & Cast

Select a performer, open Asset Studio and use Nevaeh → Detail anatomy on an adapted Artistry study. Save the editable 3D study from Identity. The worker fits contours, cheek controls, lashes, waterlines and brow fibres to the rest pose. Depth is estimated. Additional geometry recipes are placed separately. The castAssets action edits a copy until the artist saves it.

## Operations

Use laiCatalog for the 25 type names and 20 operation names. Send laiOperation to LOM with project, revision and a request matching the operation schema. Use actor studio.local for interactive calls. Supply a base64 package alongside the request for imports. Read artifacts with laiArtifact using the project ID and digest. See test/lai-operations.py for executable requests.

LOM commits laiHistory, laiBlobs and laiShots with the document. Opening or editing a snapshot validates ancestry, dependencies and byte digests. Quality, request receipts and output bytes live in the local SQLite store. Host authority is a Python interface supplied by a trusted caller. Browser requests cannot assign roles. Capture, rights checks and publication grants require that host. The test host supplies fixtures only. A grant does not upload content.

Type coverage means schema validation and revision storage. Local preview supports raster inputs and Studio triangle meshes. Simulation samples facial curves. Retargeting maps motion tracks to named joints. Interchange uses LAI packages. Unsupported providers and formats return blocked responses. No shot-space conversion is implied by pinning assets.

## Verification

Run in the managed film environment with the CPU renderer. The browser suite additionally needs Playwright and Chromium. Photo tests download missing verified maps.

    python3 test/lai-operations.py
    LS_TEST_NATIVE=1 python3 test/project-home.py
    python3 test/film-atelier.py --photos --render
    python3 test/film-openpbr.py --browser --photos --render
    python3 test/film-surfaces.py --granny --photos
    python3 film/verify_runtime.py

## Fitting facial volumes

After Detail anatomy, return to Nevaeh and choose Fit facial volumes. An existing artistry-contours/1 study can start at this second step. Save the resulting study separately to keep the contour pass available for comparison.

The volumes action uses the selected actor's rest coordinates. The skull, jaw, two cheek muscles and two eye globes are closed meshes. The painted eye surface carries the iris. Three curved strips represent the oral recess, upper incisors and tongue. The mouth opens with Jaw open and both muscles contract with Smile lift. The model estimates depth from one drawing. It has no measured profile, collision solver or anatomical tissue simulation. The Cycles adapter carries the rig's skin scattering weight through nonmetal film overrides. The existing material maps supply the surface colour and normal detail.

Run the regression with an existing contour study in the managed runtime.

    python3 test/facial-volumes.py /path/to/Granny-Anatomy.ltkstudio

The test checks closed topology, articulation, stationary cranial geometry and rejection of a second fit. The native browser suite builds its own study from the original Artistry character.

## Facial tissue and independent features

Select a volume study and choose Nevaeh → Build eyes, teeth and tissue. The tissue action upgrades artistry-volumes/2 to artistry-tissue/3. It removes the painted eye bindings, retains the eyelids, fits curved sclera, limbal ring, iris, pupil and highlight surfaces, and builds eight upper and eight lower visible crowns. Use Look Left, Look Right, Blink L, Blink R, Jaw open and Smile lift in filmExpressions. The glint follows the pupil. The crowns are a stylized approximation of the visible arch. Their shape and location are estimated from the lip seam.

The native rig evaluator uses seven position-based constraint iterations on the head with rest-edge distances, expression targets and one frame of drive history. This is a surface simulation. There is no volumetric tissue collision model. It samples the previous drive by time so frames can render in any order. The browser viewport shows the morph targets. Check final tissue movement in native output.

Cycles Standalone layers two Principled closures over the same albedo and alpha with different scattering scales. The surface uses the normal map where available. Other renderers keep their existing surface path. The skin weights are artistic defaults. The study is intended for visual review.

Run in the managed film environment with a saved volume study.

    python3 test/facial-tissue.py /path/to/Granny-Volumes.ltkstudio

## Optical and volumetric fit

In Nevaeh choose Fit corneas and tissue volume after Build eyes, teeth and tissue. The optical action upgrades an artistry-tissue/3 rig to artistry-optical/4. The original project remains usable. Save the new study separately to retain both versions.

The native evaluator embeds the head in a regular tetrahedral cage with interior anchors. It projects edge length and signed volume constraints against expression targets in head space. The solver samples the previous drive for damping and recomputes each pose independently. It does not integrate an inertial trajectory, simulate contact between organs or solve for individual muscle forces. The browser shows the authored morphs. Use native rendering to assess soft tissue.

Each eye has a closed transparent shell following the pupil. The eye model approximates the shell moving behind a closed eyelid. Standalone Cycles uses transmissive Principled shading with an artistic refractive index of 1.376. Sixteen anterior crowns are replaced and extended into two arches of fourteen rigid crowns and two gingival surfaces. Crown placement is fitted to the mouth seam. Roots and wisdom teeth are omitted. Check extreme poses for intersections.

Standalone Cycles generates distinct linear EXR maps for epidermal pigment, dermal perfusion and subcutaneous scattering from authored albedo. RGB optical depths, scattering lengths and closure weights are artistic approximations. They are not measured biological properties. No image analysis determines ethnicity or diagnoses skin conditions. Other renderers retain their existing shaders.

    python3 test/optical-face.py /path/to/Granny-Tissue.ltkstudio
    LS_TEST_NATIVE=1 python3 test/project-home.py
