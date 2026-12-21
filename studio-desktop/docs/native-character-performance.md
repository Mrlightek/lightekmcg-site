# Native character performance bridge

Review branch only. This change joins the normal Stage.Scene objects (the same
objects inspected and edited in the 3D workspace) to the local filmmaking worker.
It does not approve W1, distribute a release, or authorize a merge.

## Using Studio
- Open or create a 3D stage. **Build anatomical character** creates a genuine,
  editable weighted human from MakeHuman CC0 topology, rig, anatomical target,
  skin, fitted clothing and hair assets. Choose an age variation. Its anatomical
  mesh parts, bones, weights, clips and facial morphs are accessible through the
  existing Mesh and skeleton inspector. No Blender or inference service runs.
- Blend two clips, key a facial morph at the playhead, select a separate
  garment surface and enable cloth, and adjust the ordinary camera. Cloth can
  use pin indices and joint collider radii/offsets in the underlying LOM object.
- **Render review frame** or **Render current shot locally** in the 3D composer.
  These actions use a revision-pinned native job with progress/cancellation
  and a real file download. They are distinct from the established viewport
  export, which still supports existing timeline/audio workflows.
- Lightek Language: `human` builds a character, `film` binds a stage,
  `retarget` maps a Studio rig-motion by name, `perform` sets timed facial,
  blend and cloth data, `atmosphere` declares a participating medium, and
  `output` writes the normal Studio document. Same pinned-source graph
  evaluation, preview/apply transaction, and composition inspector.
  Nevaeh read-only previews use the established approved LOM route.

## Real engines
- OpenMesh reduces the sourced human anatomy into the current preview budget.
- Actual source skin weights and inverse-bind transforms are stored in the
  Studio rig. CPU skinning applies canonical channel curves, facial deltas,
  user joint offsets and CCD IK; the viewport also evaluates blend and facial
  curves. Ozz performs local translation/rotation blend at native render time.
- Bullet soft-body mass-spring solver runs at 240 Hz, pins follow the skinned
  garment and optional joint sphere colliders follow the animated character.
- Mitsuba CPU meshes and vertex normals update each frame, with thin-lens
  cameras, area lighting and a homogeneous participating medium. OIIO, OCIO,
  EXR, MaterialX and OTIO retain the existing film pipeline.
- Asset provenance: see assets/film/anatomy/provenance.json; CC0 MakeHuman
  geometry and textures from the public system asset pack. No external AI
  or network dependency during creation, posing, or rendering.

## Scope and limits
This is not a production-quality character acceptance. The 12,000-triangle
stage budget remains, clothing and hair have low-detail surfaces, the
anatomical variation is a bounded preset rather than arbitrary photo-to-human
construction, and the current retarget transfers compatible local joint
axes (not universal mocap orientation correction). No captured performance
was used in the review shot; its source motion is keyframed. CCD chains
are not whole-body contact-aware IK. Cloth is one garment with sparse
collider proxies, not a complete collision/wardrobe simulator. The viewport
evaluates blend and facial curves; full Bullet cloth and volumetric light
transport are computed in native review renders, not real-time viewport.
The native output path currently supports single-shot scenes and an embedded
authorized score, not the full dialogue/audio/timeline edit or all stage
primitives/procedural topology, effects and camera rigs. Use the existing
viewport export for unsupported jobs. Cycles/OpenVDB remain unintegrated.
Native Intel Mac Big Sur runtime and UI are not verified by Linux CPU tests.

**Follow-up revision:** see [Native contact, expression, cloth and sparse atmosphere](native-contact-volume.md)
for the expanded 16,000-triangle preview budget, simultaneous contact bakes, bounded
position-based garment solver, additional expression targets, OpenVDB and optional
hosted Cycles. The standalone Cycles executable and owner acceptance remain open.
