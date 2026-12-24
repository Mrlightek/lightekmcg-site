# WDD: local layered photo chibi

**Wish:** Import a photo and create a stylized, reusable 2D character that
retains visible facial and hair details, can be posed, blink, change mouth
shapes, and be saved as a Studio actor. Separate illustration import is
available when the artist has already created an approved chibi image.

**Work backwards:** reusable actor → native ChibiRig and rendered
composite → independently editable body and costume plates, source-derived
face and hair, reconstructed face underpainting and expression variants →
reviewed contours, upright alignment and photo → local upload.

## Studio
Open Character / Rig → **Chibi Creator**. Upload an upright frontal photo.
Click both pupils, chin and crown, then outline each feature/hair region.
The selection shows the outline on the source image. Save a reviewed guide to
reopen with that same source photo. Preview, adjust the eye exaggeration,
head scale, color and brightness, then use the motion scrubber and install.
Save the character to the asset library through the existing actor workflow.
The creator also opens the existing **Reuse existing illustrated chibi**
tracing path for transparent artwork.

This is a locally executed guided phototexture-and-paint workflow, **not**
a text-to-image model or a complete 3D reconstruction. Photo pixels are
embedded in derived parts in the actor; they are never sent to a service.
Body anatomy, unseen occluded surfaces, wardrobe and mouth openings
are inferred illustrations. Eye gaze variants shift the eye plate, not a
separately segmented iris. Artist review is required before calling any
result visually accepted. The photograph and any personal trace profile
must not be included in the public repository.

## Outcome gate

    node --expose-gc test/photo-chibi-outcome.mjs /tmp/chibi-public
    # Optional private photo and reviewed normalized guide:
    node --expose-gc test/photo-chibi-outcome.mjs /tmp/chibi-private photo.jpg guide.json

The public generated fixture requires no person or external image. Gate
executes the native authoring compiler, validates the resulting rig and
project, tests ten independent source plates, expression variants, actual
pose/blink pixel changes, underpainting visibility and manual hair edits.

## Detailed illustration reuse
Choose the artwork path and start a detailed profile. The 27-part starter
lists eyes, brows, nose, mouth, three hair sections, earrings, head, jointed
arms and legs, dress panels and torso. Imported reviewed profiles may define
up to 32 parts. Adjacent seam support is optional; the detailed profile
enables it to reduce gaps during small pose changes. Local facial underpaint
and expression variants are built on the traced source; other occluded
surfaces are not reconstructed. Use the motion preview to check expressions.

    node --expose-gc test/chibi-illustration-outcome.mjs /tmp/chibi-art-public
    # Optional: provide a private transparent illustration and a trace profile.

The gate reopens a serialized Studio project and runs the production stage
at four times in 1920x1080 resolution, in addition to comparing independent
neutral, blink and speech-pose renders.

## Native painted photo illustration (WDD)
Painted illustration is now the default photo workflow. The local compiler
measures the reviewed feature outlines, eye spacing, proportions, robust
color samples and a low-frequency complexion field from the photograph.
It paints new independently editable facial plates, expression variants,
three strand-painted hair sections and a shaded articulated body. The
reference illustration is never a compiler input; there are no copied
photographic pixels in the resulting artwork. Wardrobe colors can be
estimated or directly overridden. Body, wardrobe pattern, hair and
concealed surfaces are inferred rather than measured reconstructions.

The optional Mac Vision bridge proposes face contours; hair outlines and
other approximations MUST be reviewed and accepted before compilation.
Manual outlines and reviewed guide import work without Vision. This is
a guided local illustration engine, not unguided photograph recognition
or a photorealistic generative model.

Run:
    
    node --expose-gc test/photo-illustration-outcome.mjs /tmp/chibi-painted
    node --expose-gc test/photo-illustration-outcome.mjs /tmp/chibi-painted-private photo.jpg guide.json

The public fixture and a private original-photo run verify 32 independent
parts, 32 bones, 16 expression variants, changed pixels for blinking and
performance, editable hair controls, saved actor/project round trips and
four distinct 1920x1080 frames from the actual Studio stage renderer.
The test receipt separates technical success from artistic approval.
Neither a passing technical receipt nor a source-derived illustration
establishes benchmark-level artistic likeness. The tested original-photo
render remains below the supplied detailed reference; artistic gate is
open. Big Sur native UI/Vision execution is not established by this
Node canvas test. Private source photos, reviewed guides and renders are
not published to the repository.
