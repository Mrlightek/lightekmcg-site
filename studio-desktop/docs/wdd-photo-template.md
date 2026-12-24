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
bounded continuous mappings; eye scaling and high heel geometry are
not implemented there. The native 3D rig applies compatible bounded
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
