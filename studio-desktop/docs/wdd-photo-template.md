# WDD: deterministic photo-to-template illustration

## Desired output and gates

The requested output is a cohesive professional chibi drawn from a photo,
then separated, editable, rigged, and animated locally. The provided
photo-to-template ZIP contains a JSON schema, example preset and loader,
not the actual named geometry, MaterialX, OCIO or Ozz assets. The example
preset and schema are included as unmodified reference inputs. The
implementation uses approved LS artwork and the existing LS native
evening-dress rig, not unchecked example filesystem paths.

### Local UI

Characters → Chibi Creator → Photo-to-template illustration:
1. Load the photograph, trace its subject outline, and mark six visible
   palette slots (skin, hair, main garment, accent garment, metal, lips).
   Load/save reviewed guides to reproduce results.
2. Isolate and sample using the LOM-managed local film runtime. OpenImageIO
   reads/writes the image, OCIO converts once from sRGB Texture to ACEScg,
   and MaterialX validates separate named palette textures and materials.
   No external service is used. A clearly marked mathematical fallback
   is explicit opt-in; it does not claim native OCIO execution.
3. Select the built-in detailed LS illustration (Shelly in blouse and
   trousers), or load a custom illustration and compatible authored profile.
   The local renderer transforms the **complete** image and retargets
   color while preserving its texture and lighting. Review it before
   separating. A template's wardrobe, facial identity and topology are
   retained; this is not automatic synthesis or likeness reconstruction.
4. Run the existing flattened-image trace, seam, expression and rigging
   path. Hidden surfaces are not reconstructed, except facial underpaint.
5. Install the actor or create a separate native 3D evening-dress template
   study in the 3D workspace. The native mesh is not reconstructed from
   the detailed template bitmap, and the 2D and 3D outputs need independent
   artistic review.

### Reproducible local evidence

With the managed native runtime (see film/requirements*.txt):
    
    python test/photo-template-intake.py
    python -m film.photo_template.intake photo.jpg reviewed-guide.json /tmp/ltk-intake
    node --expose-gc test/photo-template-outcome.mjs /tmp/ltk-public
    node --expose-gc test/photo-template-outcome.mjs /tmp/ltk-private photo.jpg reviewed-guide.json /tmp/ltk-intake/intake.json
    node --expose-gc test/photo-template-volume.mjs /tmp/ltk-intake/intake.json /tmp/ltk-volume.ltkstudio
    python -m film.photo_template.render /tmp/ltk-volume.ltkstudio /tmp/ltk-turntable --provider mitsuba --width 288 --height 432 --spp 12

The native intake CLI writes a masked display PNG, premultiplied linear
ACEScg EXR, palette JSON, six constant 16x16 ACEScg EXR UV tiles and a
validated MaterialX document. Constant tiles are **not** a reconstructed
sequin pattern or full UV map. The requested example OCIO config filename
is not shipped; default native intake explicitly uses the bundled
ACES 1.3 Studio Config v1.0 / OCIO v2.1, with optional --ocio-config
and --source-space for CLI workflows. Round-trip evidence checks gamma
and primaries; a reviewed polygon is still necessary for the subject matte.

The optional 5th/6th positional test args allow a custom illustration
and matching native photo-template profile. A run using the target
illustration itself is a supplied-art reuse calibration, not evidence
of independently achieving the same image quality.

The 2D renderer transforms head/jaw, torso/legs and hair width through
bounded continuous mappings; local eye, jaw, mouth and nose controls now
warp the artwork and matching trace contours together. High heel geometry
remains unsupported. The native 3D rig applies compatible bounded
morphs and real torso/thigh joint scales; heel height remains unsupported.
The resolved Ozz JSON documents the desired skeleton and clips; it is
not an Ozz execution receipt. Missing OpenSubdiv executable and Ozz
archives are not claimed to be verified. The volume contact renderer
runs a neutral studio scene using an embedded generated HDRI, independent
of unrelated Gatekeeper floor/score assets. It checks actual rendered
pixels and reports OIDN only if the actual renderer receipt confirms it.

### Current acceptance scope

Public and original-photo tests executed locally on Linux with the
actual native image, color, MaterialX and Mitsuba CPU/OIDN providers.
The 2D stage reopened the actor and produced distinct 1080p frames.
The 3D volume contact sheet is a low-sample preview from four angles,
not a full-resolution master. Native Intel Big Sur runtime/UI remains
unverified. The independent 2D template retains blouse/trousers rather
than the benchmark gown; the native 3D dress model does not match the
benchmark's visual quality. Therefore the artistic WDD gate remains
open. No original user photo, target illustration, private contours,
or private renders are added to Git.


### Template library and visual cleanup (WDD iteration)

The Photo-to-template workshop now browses three source-shipped illustration
templates: Shelly (full-body fashion), Nia (knit portrait), and Carter (knit
portrait). Category, keyword, wardrobe, thumbnail, editable metadata and
pinned variant relationships are native LOM resources. A portrait template
cannot advertise full-body leg controls. The library can store custom
complete artwork with its own authored profile; saving a new variant does
not invent missing garments. A portable `.ltktemplate` contains embedded
template art, guide, default morph controls, metadata and parent revision.
It does not contain the original photograph or intake samples. Saved
templates remain local in the versioned LOM database, with content-addressed
media deduplication and stale-write protection.

The renderer now resamples premultiplied linear color through an
antialiased authored matte; feature warps are invertible and the rig's
polygon boundaries follow the same deformation. Material regions were
visually reviewed and corrected around the hairline and knit necklines.
Mouth opening uses actual lip bounds and a shaded inferred cavity rather
than an oversized flat oval. These are still authored 2D cutouts with
limited underpainting; hidden surfaces, automatic identity transfer,
interchangeable garment geometry and cinematic speech remain open.

Run the following against installed local dependencies:

    node test/photo-template-library.mjs /tmp/ltk-library
    python test/photo-template-library.py /tmp/ltk-library
    python test/photo-template-library-http.py /tmp/ltk-library/nia.ltktemplate
    node test/photo-template-workshop.mjs

Pass an existing native intake JSON as the second argument to the first
command to use its sampled color palette. The library test renders three
templates, performs local feature forward/inverse checks and verifies
pixel-identical rerender after portable package roundtrip, then separates
and animates the actual art. The Python test exercises actual LOM
transactions including a pinned variant and metadata revisions. The HTTP
test verifies authentication and survival across two desktop service
process lifetimes. The optional browser test requires Playwright and a
working Chromium installation (set CHROMIUM_EXECUTABLE when needed), plus
the managed native intake runtime. It was not executed successfully in
the current environment because the Chromium executable was missing.
The benchmark illustration reuse calibration is still not independent
photo-to-chibi generation and the visual acceptance gate is not closed.

### Reference-locked artwork reuse

The unchanged approved illustration is now the default output, independent
of whatever generic preset or photo happens to be loaded. The workshop
has two separate opt-in controls: geometry edits and palette adaptation.
A transparent authored PNG can be reused and rigged without photo intake,
without resampling, recoloring or automatic face morphs. Opaque artwork
still needs a reviewed matte before separation. Portable templates retain
their explicit adaptation settings; old packages without settings open
with both operations disabled rather than silently changing likeness.

At neutral, each source pixel belongs to exactly one visible rig layer.
Expression underpainting and body seam support are separate assets used
only for the corresponding motion. A static composite is not substituted
for the rig: the neutral image is drawn from the editable parts, and the
same parts are reopened and animated. The alpha channel is included in
the fidelity comparison; semitransparent hair/edge pixels must survive.

    node test/photo-template-preservation.mjs /tmp/ltk-preserve
    node test/photo-template-preservation.mjs /tmp/ltk-private artwork.png profile.json

The test uses a deliberately incompatible proportion preset without
enabling geometry edits: the source PNG must remain byte-identical.
It checks the composited visible premultiplied RGBA pixels and near-opaque
face pixels at native resolution, including after actor serialization.
It also verifies distinct blink and speaking frames. This verifies
neutral likeness preservation, not hidden anatomy or cinematic speech.
