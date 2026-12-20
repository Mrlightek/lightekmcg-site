# Editable anatomical characters and look development

## In Studio

Start a scene, open the 3D workspace, and use **Build anatomical character**:
choose age, facial structure, complexion, hair and wardrobe before building.
The options construct a fitted, textured human mesh with its own skin weights,
facial targets, joints, eye geometry, teeth, clothing, and material maps.
Create another character to produce a separate, named object (not an override
of the first). The rig inspector exposes individual surfaces and facial morph
targets. The **Portrait lighting and camera** action creates a standard editable
three-light set and frames the currently selected character. **Render review
frame** submits the selected local film renderer a pinned LOM revision.

This is look development, not an approved final character art pack. The two
initial styles share a female anatomical topology; they are not a comprehensive
age, body type, hairstyle, gender, or wardrobe library. Skin is a photo-based
existing albedo with new authored normal and roughness maps; hair is a fitted
mesh and procedural curls, not a strand-based hair renderer. The headwrap and
botanical textile are authored meshes and procedural textures. The material
pipeline does not yet provide verified physical skin subsurface scattering,
a separate refractive cornea, full brows and lashes, or a sculpt-quality groom.
No visual quality gate is passed simply because a mesh validates.

## Canonical object interface

The existing Film.Human node accepts optional `design` values: hair (`coils`,
`wrap`), face (`rounded`, `angular`, `balanced`), complexion (`warm`,
`deep`), wardrobe (`indigo`, `terracotta`). Age blends the pinned young and
old anatomical targets continuously from 0 to 1. Film.Set accepts
`template: "portrait-studio"` and optional `object` identity to frame a chosen
character. These are the same constructors used by the UI/worker, not separate
image-generation endpoints. For example:

```
let granny = [source human: {"object":"granny","name":"Granny","age":1,"design":{"hair":"coils","face":"rounded","complexion":"warm","wardrobe":"indigo"}}];
let asha = [granny human: {"object":"asha","name":"Asha","age":0.18,"design":{"hair":"wrap","face":"angular","complexion":"deep","wardrobe":"terracotta"}}];
let stage = [asha film: {}];
let portrait = [stage location: {"template":"portrait-studio","object":"asha"}];
```

The existing stage object holds the canonical mesh/skin, independently posed
eyes, named morphs and embedded image maps. No external inference or runtime
download is required. Existing project schema and revision history remain
authoritative. Preserve the CC0 anatomical source attribution and hashes in
`assets/film/anatomy/provenance.json`. The young target is pinned there; other
surface patterns are created by Studio code. Character triangulation now
preserves source UV corners and supports a bounded 60,000 triangles per rig
and 120,000 for the stage. This larger geometry is deliberate; verify memory,
interactive frame rate, and build compatibility on the Intel Big Sur target
before claiming that platform ready.

## Verification

`test/lom-character-quality.py` covers local profile validation, procedural
language roundtrip, mesh variation, UV seam/skin consistency, facial deformation,
material map export, and database persistence across fresh engine instances.
Enable native tests with `LIGHTEK_FILM_NATIVE_TESTS=1` and a configured local
film Python runtime. `test/character-quality-workflow.cjs` exercises the actual
Studio UI through Playwright with local browser and local film runtime.

The new material exporter extracts packed roughness and metalness plus tangent
normal maps for Mitsuba and standalone Cycles, and tints color maps locally.
Mitsuba CPU/OIDN portrait output was inspected. Cycles XML and compatibility
host material changes require runtime verification; this work does not assert
a successful Cycles render or Mac build.
