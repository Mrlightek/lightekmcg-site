# Character artistry workshop

The original Granny asset for The Island That Dreamed uses independently authored contour paths. It is not a variation of Kai or of the parametric MakeHuman pipeline. This is a painted, layered 2.5D character rig, not a volumetric human head/body or an arbitrary-angle model.

## In Studio

1. Start a new project or open a film scene. Open **Studio tools → Cast & Rig**.
2. Choose **Create Granny · original artwork** or **Start blank artwork** to build a completely new identity.
3. Select an anatomical surface and paint path, zoom into the face, and directly drag contour points. Use **Move surface** to reposition the complete component. Add, duplicate, delete and attach surfaces; draw new filled contours or strokes with the canvas tool. Edit pigment, opacity, feathering, grain, weave, pivot and depth. Eye and mouth expression paths can be edited separately.
4. **Render local review** produces the exact local pigment render. The immediate editing canvas approximates the exact rasterizer. **Export portrait PNG** re-rasterizes the authored paths at double resolution in a fixed portrait framing.
5. **Use character in scene** compiles the source into a depth rig with independently rendered plates, blinking/expressive mouths, and named arm and leg chains. Compatible animation/key tracks are retained on subsequent appearance edits.
6. **Edit original artwork** reopens the canonical source. **Create artwork variant** creates a separate character. **Save project** persists typed objects, source, rig and baked images in the local object database. The portable project copy includes the artwork source; **Save editable artwork** exports just that source as a .ltkcharacter file.

The previous parameterized composer remains available for existing projects. Existing local image rig dependencies supply Pillow and NumPy. The authoring and rasterization paths themselves never require a network, external AI, Blender, or cloud inference.

## LOM and Lightek Language

The canonical artistry object has typed anatomical surfaces, attached parent relationships, authored paint paths, expression variants, transforms and finishes. Native procedural evaluation produces content-addressed image assets and the existing depth puppet contract.

    workflow GrannyArt {
      let src = [LOM project: {"project":"PROJECT_ID","commit":"COMMIT_ID"}];
      let granny = [src artistry: {"object":"granny","name":"Granny","preset":"granny"}];
      let variant = [granny artistry: {"object":"granny","name":"Granny","edits":[{"surface":"headwrap","field":"rotation","value":1.5}]}];
      let result = [variant output: {"title":"Granny art study"}];
      return result;
    }

Use the pinned project and revision with previewProgram / applyProgram in new-production mode. The evaluator accepts a custom authored source, or typed edits on an existing authored rig. Individual surfaces and paint paths are queryable through LOM. A separate object ID is required when starting a new identity alongside a non-artistry character.

## Verification

Run python test/lom-artistry.py to exercise the local compiler, typed evaluation, identity, query/relationship model and database integrity. Run node test/artistry-workflow.cjs against a running local server with Playwright to exercise the actual Studio interface, including drag editing, undo, portrait export, installation and saved project round trip. These are engineering checks, not visual-art approval. Native macOS compatibility requires testing on the target Mac.

## Sculpting painted surfaces

In Cast & Rig, select a surface and paint path. Positive Sculpt height raises the path, negative values recess it. Sculpt softness sets the width of the transition in artwork units. Paint opacity controls pigment independently of relief. Use Render local review to see the result. The interactive canvas shows the underlying curves. Reinstall the character to update baked scene plates.

The Lightek Language artistry edit accepts e.g. `{"surface":"nose","shape":"bridge","field":"lift","value":9}` or the field `softness`. Limits are −60 to 60 and 0.8 to 60 respectively. Existing paths default to zero height. Each surface combines its own strokes into a height field with fixed local lighting before the rig transform. This supports shallow relief only. It cannot expose hidden facial geometry during camera turns. The Granny preset remains a development study.

## Lofted faces and the Recognition shot

In **Studio tools → Cast & Rig → Granny · sculpted performance**, choose **Face close-up** and select **Face, hair and headwrap**. Turn the head, move the gaze, edit the cheek and jaw contours, change skin or cloth color, and wait for the local preview. The face is a loft of horizontal depth sections with sculpted features and a limited range of turns (±28°). The full figure uses articulated 2.5D plates. The camera does not create a rear view or simulate cloth.

With **Sculpt curve points** selected, drag across the cheek to turn the head, across the eyes to change gaze, down over the eyes to blink, or up over the mouth to smile. Release to refresh the local surface. Undo restores the previous pose.

Use **Load pose into controls** to recall a performance pose. Set the time in seconds and choose **Set face key** to add or replace a key. Clear the performance to hold the current expression. Save the artwork for reuse, or **Use character in scene** and save the project. The rest pose drives the still. The face clip uses the keyed performance. A portable project includes the source and cached 12 Hz stage frames, which the editor displays with its bone transforms. The four limb IK chains remain accessible in the motion workshop.

**Export portrait PNG**, **Full-body PNG** and **Face performance MP4** use a dedicated veranda camera. It re-evaluates the source, including gaze, eyelids, lips, cheeks and the rotating head, at 24 fps for the silent 1080 × 1350 close-up. This camera uses the character artwork and its facial keys, with its own fixed lighting, environment and camera movement. For other stage objects, dialogue, body motion and scene cameras, use the regular scene export. The portrait camera does not play the whole scene.

From the repository root on an Intel Mac with Apple Command Line Tools and Python 3.9 or newer, run:

    git switch studio/product-reset
    git pull --ff-only origin studio/product-reset
    bash studio-desktop/macos/Build-Lightek-Studio.command --verify-metal

Use **Set up local image tools** for NumPy and Pillow. The performance export requires FFmpeg with libx264. A source-only session also works from studio-desktop with python3 studio.py. For command-line rendering use a Python environment with NumPy and Pillow, and supply a local project or artwork file. Replace the example filename with the actual saved filename. Quote any path that includes parentheses or spaces. The output MP4 must be a fresh path.

    cd studio-desktop
    python3 -m artistry.camera Granny-Recognition.ltkstudio Granny-Closeup.png --mode portrait
    python3 -m artistry.camera Granny-Recognition.ltkstudio Granny-Full.png --mode body
    python3 -m artistry.camera Granny-Recognition.ltkstudio Granny-Views.png --mode views
    python3 -m artistry.camera Granny-Recognition.ltkstudio Granny-A-Familiar-Face.mp4 --mode clip

Lightek Language accepts the artistry preset `loft`. For example, use `[src artistry: {"object":"granny","name":"Granny","preset":"loft","edits":[{"surface":"head","field":"nose","value":1.08}]}]`. The head owns an Artistry.FaceLoft object. The keys field contains rows in the order time, turn, gaze, blink, brow, smile and lip separation. Times must increase and stay within five seconds. Previously saved contour-only artwork continues to use the original renderer.

Run python3 test/loft-performance.py and node test/loft-playback.mjs /path/to/Granny-Recognition.ltkstudio to check the procedural round trip, frame selection and IK.

## Tissue controls in Cast & Rig

Choose **Granny · sculpted performance** for the new tissue model. Existing lofts without an identity field retain the former geometry, shader and seven-value keys. To preserve a prior design, start a separate character.

**Bone structure and tissue** edits the skull half-widths, soft-tissue thicknesses in mm and habitual creases. The 13 width samples start at y = −115 mm and end at the chin at 109 mm. The terminal width is fixed at zero. The skin lies on a sampled front surface. Age redistributes the temple, cheek and jowl volume. The model uses inverse displacement to attach pigment to moving tissue, an approximation of surface compression to raise adjacent areas, and layered diffuse filtering. It remains a limited-turn 2.5D rig with approximate accessory depth. It does not simulate volumetric muscles or light transport.

For a small smile, load the pose at 3.04 s. Under **Muscle to key** select **Raise lower lids** and choose **Key independently**. Adjust the activation and press **Set face key**. Compare the eye shape before and after. Restore automatic control to couple that muscle to the expression again. Undo restores its independent keys. Save artwork or bake the actor back into the scene.

In Lightek Language use an artistry edit with fields `{"surface":"head","field":"muscle.squint","value":null}` to initialize independent control from the automatic values at the current keys. A number from zero through one sets a rest value. Use `"auto"` to remove the override. For keyed motion update the keys as well. New rows contain time, turn, gaze, blink, brow, smile, lip separation and vertical eye pitch in degrees followed by enabled activations in the order defined by MUSCLES in artistry/loft.py. Automated clients should use channels(p) to read that order. The loft is stored on Artistry.FaceLoft in LOM.

From studio-desktop run:

    python3 test/tissue-acting.py
    python3 test/tissue-acting.py --sheets /tmp/face-review

Review the nine smiles under fixed light, five clay and shaded poses, and isolated muscle examples at 0, 0.5 and 1. The clay view shows the underlying loft before hair, wrap and eye shading. Keep the jaw and skull consistent across the turn. Check for sliding freckles, lid gaps and discontinuous changes in the far cheek.

### Painted Granny

Choose **Granny · sculpted performance**, select the head and expand **Painted skin · HSV**. The four editable stops run from shadow through core and lit to highlight. Hue is in degrees. Saturation and value use percentages. Skin pigment adjusts the overall hue, chroma and brightness of that palette. The wrap dye controls the woven base color. Set face keys as usual and save the editable artwork or install it in the shot. Reinstall edited artwork to refresh baked performance frames.

The optional four triples in `identity.ramp` select the painted proportions and material treatment together. Older tissue portraits omit this property and retain their original proportions and lighting. The painted head uses the shared depth and normal buffer, with washes and graphic features anchored to facial coordinates. The bounce tint represents the veranda. The existing vector wardrobe and body keep their own material treatment.

Run `python3 test/painted-portrait.py /tmp` to make a review sheet and print patch values. It samples a frontal 3.4 s pose at two pixels per millimetre. Review the neutral Lambert image, the painted result and a blur with radius 5% of face width. Review the skin, silver hair and satin separately. Use the shot camera to check turns and the collar transition. The numeric checks cover the default palette only.

### Veranda lighting

The sculpted Granny preset saves `identity.lightRig` as `veranda`. The preset uses the same key, cool fill, left rim and background bounce for the portrait and editable body surfaces. The camera and baked plates use the local CPU renderer. Existing painted files without the new setting retain their previous appearance. Start with the updated preset or open the new character file to use the revised geometry and neck attachment.

The neck and exposed chest share the neck surface under the head. Edit the neck contour there. The warm chin shadow is anchored to the authored rest pose. Check the contact after large head or torso edits. Body relief uses the artwork's lift strokes and garment folds. The head, hair and wrap share a depth buffer. Each spherical neckline bead has an editable radial fill.

Run `python3 test/veranda-light.py` for the new preset. Check the actual picture at shot size, in silhouette, with the face covered and mirrored. Compare the lit and shaded color patches on the frontal pose before judging a palette change.
