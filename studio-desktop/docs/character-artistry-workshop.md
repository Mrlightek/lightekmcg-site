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
