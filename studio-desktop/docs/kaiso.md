# Kaiso • Lightek workflow language 0.3

Kaiso is the working name for Studio’s existing workflow language. Graph version 1 and its earlier selectors remain supported. In My projects, select a Studio project and choose New Kaiso variation. Studio inserts a project and commit pin. For an existing procedural project use Kaiso composition. Preview source, inspect the evaluated changes and warnings, then apply. A new variation preserves the source project. Subsequent edits create revisions.

## Editing Kaiso

A zero-argument function describes one composition. Each let binding names a node. Method calls take named arguments. A trailing configuration closure accepts literal assignments through its local name. Lists and nested objects accept JSON literals and contextual enum cases. Return the output binding. Studio can read older bracket syntax and shows it in the current notation. Kaiso does not execute arbitrary Swift.

    func VerandaStudy() {
        let original = LOM.project(project: "project-id", commit: "commit-id")
        let scene = original.veranda(arrangement: .intimate, edition: 2, melody: [72,76,79,74,72,67,69,72,76,74,67,72,76,74,72,67])
        let styled = scene.productionStyle { look in
            look.style = .islandDawn
        }
        let film = styled.output(title: "A Familiar Tune")
        return film
    }

Type a dot after `look.style = ` to choose `.auto`, `.islandDawn`, `.blueHour` or `.masNight`. Kaiso derives the available cases from each method’s domain. For instance, `.dance` belongs to the music and arrangement controls. The compiler stores stable string values in the graph so existing quoted values still work. Register a recipe once in the versioned production style schema to update source generation, documentation and completion.

Edition 2 stages the six-second Granny performance against the coast with an editable score. Omit edition to replay the earlier studio study. The current comparison is in My projects → Granny · Veranda · Three Styles.

Use My projects → Granny-Ears → Nevaeh · A Familiar Tune to fill in the local project and commit IDs. Select an arrangement, preview the source and apply it to create an independent variation. The veranda method replaces the study camera settings and score in the variation and stages a railing and lanterns around the existing performance. The three arrangements use the same melody. Change arrangement and style separately to isolate either effect.

Type a dot or press Control Space in the source editor. Use the arrows to select a suggestion, Tab or Enter to insert it, and Escape to dismiss. Click the signature, Command-click a method or press F1 to see required arguments, choices and available field units and limits. Optional arguments have a question mark. The documentation picker also works without a complete program.

## Contextual cases

Type a dot where a setting has a fixed set of choices. The method and the argument determine which cases appear. Choose a case with Tab, Enter or a click. Click the field hint for a usage example and stored values, or Command-click the case. F1 opens help for the current argument. The same controls work inside a configuration closure.

    let world = original.scene(fps: .fps24, working_space: .acesCg, view_transform: .agX)
    let key = world.light(kind: .areaRect, role: .key, cast_shadow: .true)
    let shot = key.productionStyle { look in
        look.groups = [.environment, .lighting]
        look.recipes = {"environment": .garden, "lighting": .sunrise}
        look.overrides = {"environment": {"weather": .fog}}
    }
    let render = shot.renderSettings(bit_depth: .bits16, output_format: .png16)

Kaiso stores the original value and type in LOM. For example, `.fps24` stores the integer 24, `.type4C` stores the hair type string “4C”, and `.true` stores a Boolean. Existing literal values still work. A case from another field produces a compilation error with the valid choices. Titles, asset IDs, object references and other open-ended inputs keep their normal literal syntax.

The editor obtains each method’s cases from `kaisoHelp`. Extend the underlying schema or recipe table when one exists. For other finite choices, register the values under the method and argument path in `option_paths`. Array elements use the array’s path and nested keys use dots. A duplicate case spelling fails validation.

## Granny example

Keep the opening project declaration that Studio generates. Replace the lines after it with the following body, retaining the closing brace.

    let look = original.preset(name: "cinematic_stylized_granny")
    let key = look.lightRig(key_azimuth: -45)
    let portrait = key.camera(focal_length: 85, f_stop: 2)
    let eyes = portrait.eye(id: "nearEye", gaze_pitch: 2)
    let glance = eyes.animCurve(target: "nearEye.gaze_pitch", interp: "linear", keys: [[0,2,0,0],[0.6,4,0,0]])
    let result = glance.output(title: "Granny • Recognition study")
    return result

## Contract

The realismSchema operation supplies the selectors, exact definition and content digest. SQLite stores the versioned specification in lom_schemas and the field index in lom_properties. The base object engine version stays unchanged. Opening an older workspace registers the additional contract without touching project heads. Never edit a published schema in place. Give each changed definition a new ID and provide a migration for stored component data.

Each selector accepts JSON properties, an optional id and an optional bind string. A component defaults to its type name as ID. Reusing the ID updates that instance. Use unique IDs for multiple lights, eyes and curves. Units come from the field reference. Asset values must be SHA-256 digests in the local media store. Component references generate relationships when they resolve locally. External bone and vertex references remain strings. Only keyable fields accept curves. Times are seconds, gaps are milliseconds, and each key carries time, value and two tangents.

The camera selector writes an explicitly supplied focal length to the first shot or the shot named by bind. The lightRig selector writes key_azimuth to an existing 3D stage. Other fields and curve keys are editable through the workflow and preserved for downstream evaluation. The supplied derived expressions and probe descriptions are reference data. They do not run arbitrary code or certify rendered output.

Run PYTHONPATH=. python3 test/kaiso-realism.py from studio-desktop to exercise the contract.

## Character types and effect groups

Set Character type in the character or 3D inspector. The character keeps its type when copied. Realistic selects photoreal, Animated selects cinematic stylization and Other leaves settings alone until given an explicit style or override. An untagged character defaults to Other during automatic styling. Existing untagged anatomy keeps its original guidance unless a stylized profile is present. Only human proportion advice is suppressed for animated and other characters. Hard ranges still apply.

In My projects → Character styles, choose the cast and effect groups, review the proposed material changes, and create a variation. Reusable objects expose the character binding and suggested style to Nevaeh. Use the characterStyles operation for available groups and recipes. The read-only planCharacterStyle operation takes the project ID, revision and params matching a Kaiso style message. The existing applyGraph operation requires review of that exact proposal.

    let cast = original.style(bind: ["granny","auntie"], groups: ["hair","wardrobe"])
    let silver = cast.style(bind: "granny", groups: ["hair"], overrides: {"HairMaterial":{"roughness":0.35}})

The human and artistry creation messages also accept characterType. When supplied, they resolve the type's recipe at creation. Automatic styling copies the validated group defaults into the individual rig and preserves unrelated parameters. Explicit changes to selected recipe fields replace previous settings for those fields. Other groups, character anatomy, stage lights and camera stay independent. Use custom for overrides without bundled defaults. Surface roughness is written through to matched rig materials. The remaining controls are stored for evaluation by their respective engines.

## Production styles

In My projects → Production styles, select a scene or cut, choose a look and review the proposed control changes. Create a variation to preserve the original. Reuse a saved project’s recipe on a different production and select fresh targets. Source object IDs do not transfer.

| Look | Environment | Props | Lighting | Camera | Music |
| --- | --- | --- | --- | --- | --- |
| island_dawn | garden | woven | sunrise | portrait | intimate |
| blue_hour | harbour | brushed | moonlight | observational | atmospheric |
| mas_night | festival | lacquer | stage | performance | dance |

    let dawn = original.productionStyle(style: .islandDawn)
    let evening = dawn.lightingStyle(style: .moonlight)
    let mix = evening.musicStyle(style: .dance, bind: "lead")

The other selectors are environmentStyle, propStyle and cameraStyle. A productionStyle message accepts groups (environment, props, lighting, cinematography, music), per-group recipes, overrides and targets, and an optional characters request. Bind props, shots and tracks in individual scenes. A cut resolves auto from the opening scene once. Its automatic fades respect existing transitions and apply only at the outer boundaries.

Auto uses a saved look first. A uniform realistic cast suggests Blue Hour, animated or other suggests Island Dawn. Without a uniform cast, a rhythm track suggests Mas Night. The fallback is Island Dawn. These are editable defaults. Music settings affect existing tracks and mastering. Tempo, focal length and aperture stay unchanged by default.

Nevaeh can call productionStyles for the catalog, readProductionStyle for a pinned recipe and planProductionStyle for a read-only preview with project, revision and params. Apply the reviewed graph with its receipt using applyGraph in new mode. Missing assets are skipped during general styling. An explicitly requested missing target fails validation.

## Project members

Open a Studio project, choose **New Kaiso variation** and keep its generated project pin. Type `Granny.` on the right of a let declaration to inspect this character. Open the rig and its named materials, joints or expression tracks with another dot. Hover over a suggestion or use the arrow keys to see its type, current value and available limits. Click the hint, Command-click a member or press F1 for documentation.

    let originalHeight = Granny.height
    let placed = Granny.set(width: originalHeight, rotation: 10)
    let portrait = Granny.rig.materials.Portrait.set(roughness: 0.65)
    let silver = Granny.hairMaterial(roughness: 0.38)
    let result = silver.output(title: Granny.name)
    return result

The editor names objects from the selected revision. Characters, props and shots have separate entries. Duplicate display names get numeric suffixes. The Project entry exposes other project fields. Local bindings take precedence. The editor displays counts for large geometry arrays and omits inline asset contents. Member navigation is limited to seven nested levels and 512 items per collection.

A property read captures the selected revision’s value at preview time. A bound method applies to the latest scene or project in the function. Preview shows the expanded Kaiso with explicit object IDs, material slots and literal values. Editing those generated values is supported. Reads do not establish live links between properties. A new variation preserves the original scene.

## Live property links

Use a direct member reference in a link to keep a relationship live. In the veranda project, insert these statements after loading the project.

    let follow = Rail.link(x: Granny.x, scale: 1, offset: 0.25)
    let move = Granny.set(x: 0.5)
    let film = move.output(title: "Follow Granny")
    return film

Rail.x becomes 0.75 m. Moving Granny in the saved variation updates Rail again. Scale defaults to 1 and offset to 0. Values use the properties’ native units with no automatic conversion. For an independent value, use `let free = Rail.unlink(property: .x)` before the output and call `free.output(...)`. This keeps the last resolved position.

The Kaiso source panel lists current drivers. Use dot completion for stage transforms, dimensions, appearance, actor x and depth, shot focal length and named rig materials’ roughness and metallic values. A direct property read outside a link still takes a snapshot. Links operate on editable project values, not per-frame animation samples.

One source can drive multiple targets. Each target accepts one driver and follows it until unlinked. Link endpoints use object IDs and check both slot and name for materials. Unlink before removing an endpoint or rearranging material slots. Cycles, missing endpoints and out-of-range results block the save. Undo and redo restore both links and values.

## Frame dependencies and starter storyboards

Open **My projects → Studio originals → Granny · A Familiar Tune · Linked performance** and choose **Kaiso composition**. Play or scrub the six-second scene. The live readouts show Granny's cheek curve driving a small head turn and smile, with a counter-tilt driven by the turn.

    let turn = Granny.frames.link(yawHead: Granny.frames.faceCheekLift, scale: 4)
    let tilt = Granny.frames.link(rollHead: Granny.frames.yawHead, scale: -0.5)
    let smile = Granny.frames.link(faceSmileLift: Granny.frames.faceCheekLift, scale: 0.75)

Use the actual member names from completion for other rigs. A frame unlink such as `Granny.frames.unlink(property: .yawHead)` restores the underlying authored curve or control. Frame samples never overwrite authored values.

* SQLite stores the ordered stage links as Dependency.Frame records. Endpoints contain object ID, channel family, key and slot. The evaluator checks rig names against slots and rejects cycles and duplicate drivers.
* Clip translation, scale and quaternion components are read-only samples of the active clip before blending. They respect start time, playback rate and looping. Joint yaw and roll are local additive controls in degrees. Morph, blend and IK weights use 0–1. Placement uses stage units and eased blocking. Bake physics before linking placement.
* Each seek samples the requested time directly. The viewport and film workers apply the resulting controls before posing and skinning. Per-frame targets currently include characters and meshes. These links are distinct from edit-time properties.
* Studio builds the frame pickers from the same revision-scoped member definitions as completion. Drag nodes by their titles. Drag a socket to a compatible input or use the input menu. The layout is session-local. The graph connections are persistent.
* Choose **Storyboard · New Kaiso variation** and select a starter. Select a shot to seek or change its lens. Use the node inspector or Kaiso source and preview changes before applying. A successful preview regenerates both views. Apply saves the evaluated graph and program together.
* To reuse a production style, choose **Save as starter** on its inspector. Starter definitions live in lom_starters. An entry named harbour_evening becomes `original.productionStyle(template: .harbourEvening)`. Opening a new storyboard loads the latest catalog. Preview expands templates into explicit parameters so later recipe edits do not change saved programs. New execution semantics still require a registered evaluator.

## Editing and rendering the saved performance

The node library reads Kaiso signatures and port compatibility from LOM. Add an operation, choose its inputs and edit the inspector. Editing either source or nodes starts a revision-checked sync. Incomplete drafts remain on the edited side until they validate. Sync parses the program and checks graph structure without executing or saving. Preview evaluates the draft and Apply saves the reviewed result. A project revision change invalidates the pending review.

The Linux headless stage worker requires Node, EGL with surfaceless GLES, Pillow and FFmpeg for movies. It runs the Studio viewport shaders and uses the Studio audio mix. Select **Render current frame** or **Render stage clip** on a saved 3D composition. The frame is 1920 × 1080 and the movie is 1280 × 720 at 24 fps. This path supports a single 3D stage camera with embedded textures and synthesized score. Browser-only canvas lettering, stereo eye compositing, browser audio decoding, editorial overlays and native film-only passes are outside this worker's scope.

Run from studio-desktop with PYTHONPATH=. for these checks.

* python test/catalog-parity.py checks the registered signatures, inspector fields, ports and source round trips.
* python test/frame-links.py installs the linked performance in a temporary database and checks all 144 frames and reverse seeks.
* python test/linked-performance.py exercises the board's Connect handlers with headless controls and compares the evaluated scene and receipt against typed Kaiso. Set LIGHTEK_OBJECT_DB to a temporary database to keep this isolated.
