# Lightek Studio Desktop

Studio Desktop 0.1 is an offline 2.5D production build. The included **Signed** scene is a 20-second Nerd Gang workflow test. The portraits come from the Studio 3.4.9 sample cast and stand in for Nevaeh and Havic.

## Launch

Keep the `studio-desktop` directory in the source checkout. Launch `Launch-Lightek-Studio.command` from Finder, or run `python3 studio.py` from this directory. The local editor opens in your browser and the Terminal process owns the local worker. Leave it running while editing.

- Python 3.9 or later runs the editor and local worker.
- FFmpeg with H.264 and AAC encoders handles the MP4. FFmpeg handles the audio conversion for stock and custom voices. The Linux stock voice path also needs a libflite-enabled build.
- Blender is used for legacy `.blend` import. Studio's native 2.5D edit, preview, score, and MP4 paths run without Blender.
- For lip sync, install [Rhubarb](https://github.com/DanielSWolf/rhubarb-lip-sync/releases) with its resource directory intact. Put the executable on your path or set `LIGHTEK_RHUBARB` to its absolute path before launching Studio. The Voice panel passes the script to Rhubarb for new WAV takes and can re-align a saved WAV through **Align selected take**. Without Rhubarb, Studio uses reduced-motion audio-driven timing for previews.

On macOS with Apple Command Line Tools, close Studio and run `macos/Build-Lightek-Studio.command` to build and open an ad-hoc signed `Lightek Studio.app`. The script checks the bundle, architecture, and signature before moving the previous app into a backup beside the checkout. If Launch Services fails to open the app, the script launches its executable from Terminal. Leave that Terminal session open until Studio quits. The source build targets macOS 11 or later and defaults to the compiler host’s architecture. Pass **--universal** to build and verify both Intel and Apple silicon slices. The AppKit window hosts the same local editor.

On a Mac with a Metal device, **Metal preview** toggles the native 2.5D compositor. SwiftUI hosts the MetalKit view inside the AppKit window. The editor still draws layered artwork and rigs, and the GPU combines those layers for preview. The standard working surface is 640 × 360. On macOS 13 or later with Apple GPU family 7 support, the app uses 960 × 540. The Canvas preview is the default and takes over if the native view cannot present a frame. MP4 export still uses the original full-size Canvas pipeline.

The Mac app menu includes **About Lightek Studio** and **Preferences** (⌘,). Preferences store the launch defaults for framing guides and timeline snapping, plus the MP4 export size, on this Mac. The Plan, Cast, Stage, Animate, and Finish menus follow the Blender workspace. Their **Blender tools** submenus list add-on commands that still require Blender.

On Windows, run **Launch-Lightek-Studio.cmd** from the checkout with Python 3.9+ installed. It opens the same workspace and projects in your default browser. FFmpeg and optional Rhubarb should be on PATH. Windows stock voices use installed System.Speech voices through Windows PowerShell. The Windows launcher needs a VM runtime check.

See [Blender 3.4.9 migration coverage](BLENDER-MIGRATION.md) for the remaining native workflows.

## Plan a scene

Use **Plan** to write or import a Fountain screenplay and add production notes inside the Studio project. Select a scene in the outline and assign its speaker roles to the existing cast. Add timed camera notes such as **[[SHOT 0 WIDE]]** and **[[SHOT 3 PUSH_A]]** on their own lines. The current views are **WIDE**, **A**, **B**, **ESTABLISH**, **FULL_A**, **FULL_B**, **MED_A**, **MED_B**, **PUSH_A**, and **PUSH_B**. A and B refer to the first and second cast positions.

**Block selected scene** saves a separate Studio project with estimated dialogue timing, camera cuts and the current set and cast. Open that file to edit the shots or add voice takes. The working project stays open. **Save Fountain** exports the screenplay text.

## Make the cut

1. Open the waiting-room shot. Select the chair in **Set** and change style or upholstery. The four chair models and four finishes from Studio 3.4.9 are baked into transparent 2.5D assets for the local preview and export. Position, apparent depth and height stay editable in the project. Use **Place relative to** to anchor the chair to the room, floor, doorway, or planter. The floor anchor uses the center of the stage at its reference depth. Studio keeps the chair in place when switching anchors. Horizontal and depth offsets move the chair along the floor. Moving the planter carries the chair with it when the planter is the selected anchor.
   For exterior shots, choose **Paved road**, **Grass**, **Dirt**, or **Sand** under **Ground surface**. Each replaces the room backdrop. Set the surface color and, for paved roads, the road width.
2. In **Rig**, change a character's dimensions or head angle. Use **Show skeleton** to see how the measured arm chains respond, or replace the portrait with your own transparent artwork.
3. In **Camera**, adjust the lens, target and framing, then select a camera move for the shot. **Framing guides** overlays thirds and the safe area on the monitor. Drag the timeline ruler to scrub, use Left/Right to step by a frame, Up/Down to jump between cuts, or Space to play and pause. Drag an incoming picture clip’s left edge to move its cut, or drag a dialogue clip to reposition the take and its mouth cues together. Snap targets the playhead and clip starts. Zoom expands the timeline for fine edits.
4. In **Voice**, select each line and generate a local take or attach a recording. Audition and select the take that should play in the cut. Adjust **Mouth timing (ms)** on the selected take if you need to move its mouth cues earlier or later while keeping the voice where it is.
5. Open **Music workspace**. Start with a beat preset or toggle individual drum steps. Add bass notes in the piano roll, set the channel levels and select which bars carry the beat. Loop the pattern or play it with picture. Bounce a score-only or full-mix WAV from the Music inspector. Playback and MP4 use the same arrangement.
6. Use **Save project** to write a versioned `.ltkstudio` JSON project with the editable timeline and embedded takes and replacement artwork. Open it again, then choose **Export MP4**. The proof exports at 960 × 540, 24 fps, with an AAC mix.

For a custom voice on an environment with the existing Pocket TTS dependencies and models installed, set `LIGHTEK_POCKET_MODELS` to the model directory and optionally set `LIGHTEK_VOICE_PYTHON` to the dedicated Python runtime. Start Studio from that shell. The Voice panel accepts an authorized 3–15 second reference recording for the current speaker. The reference is held for the session. Generated WAV takes are saved in the project. Refer to the existing dependency manifest and model notice in `docker/studio-media/voice` for the worker and installation context.


### Nevaeh Director

1. Open **Plan → Nevaeh Director** or the **Nevaeh** tab. Choose the current timeline or a selected Fountain screenplay scene.
2. Try “Stage Nevaeh and Havic, and put the reaction shot after Havic’s line.” **Studio commands** handles named cast staging and reaction cuts without a model. An unqualified actor name with “after” uses that actor's last line. Use “first line” or “after line 2” to be explicit.
3. Use **Draft scene** to preview the result. Scrub its timeline, adjust the horizontal marks, and change the reaction target or frame. **Apply draft** puts the result in the scene editor. **Save draft copy** writes that preview as a separate `.ltkstudio` file.
4. Choose **Local Ollama** to let a model interpret the request. Studio sends the request and a limited text description of the scene to a loopback-only Ollama server. Run the existing Big Sur setup on port 11435 with `granite3-moe:1b`, or set `LIGHTEK_NEVAEH_PORT` and `LIGHTEK_NEVAEH_MODEL` in Studio's launch environment. Port 11434 is the usual standalone Ollama port.

Drafting from Fountain creates a fresh dialogue timeline with estimated timing. Drafting from the current timeline keeps its takes and uses the active take length for the reaction cue. The director also supports line delivery, listener holds, and the notice-to-speaker reaction described below.

### Starting a production

Studio opens on an empty stage. **File → New Project** clears the current scene and sequence. **File → New Scene** starts an empty scene while keeping the sequence open. Use **Open Signed Example** to load the sample waiting-room scene.

In **Set**, name the project and scene and set the duration. Choose a **Procedural set** recipe and seed to generate an editable furnished room, road, or park. Reusing a seed with the same recipe gives the same starting layout. Scenes and sets remain editable after generation.

Numeric inspector fields pair sliders with exact-value entry. Drag the slider for quick adjustments, or enter the value and press Return. Measured sets still accept feet and inches.

### Character creator and performance direction

- **Cast → Create Portrait Character** imports your PNG, JPEG, or WebP as a new cast member. A transparent PNG goes straight to the cast. For a photo with a background, **Prepare portrait** opens before the actor is added. Trace around the person, click **Place mouth** and mark the center of the lips, then choose **Use cutout**. On supported macOS 12 or later builds, **Remove background with Vision** can start the cutout for you. The **Rig** inspector edits the name, voice, body measurements, mouth center, and mouth width. Use **Show skeleton** to see the mouth alignment guide in the monitor.
- **Fit mouth with Vision** uses the native Mac app to find the lips locally. Use one front-facing portrait, then refine the coordinates by hand. **Prepare current portrait** also works on an actor already added from a rectangular photo. **Save character** writes a reusable `.ltkactor` including the portrait, rig, and stock voice setting.
- Try a directing note like “Have Havic say ‘I signed off on it’ quietly. Hold on Nevaeh for half a second before she answers. Let her look at the notice, then back at him.” Use double quotation marks around the dialogue when entering it. Edit delivery, hold, and gaze in the draft. Applying the performance opens the directed line in **Voice**. You can generate and align a new take there, and existing takes remain selectable. Quiet delivery reduces the line's mix level. Preset portraits have animated gaze, and imported portraits use a head tilt for the notice cue.
- Character creation in this build is a 2.5D portrait-and-rig workflow. Metal remains available for native preview compositing. Vision fitting and playback on Intel Big Sur require an on-device check.

### Artwork Canvas and layered characters

- **Cast → Build Illustrated Character** opens the illustrated base picker. Choose a sample base, add it to the cast, then replace or layer your own art.
- **Cast → Build 2D / 2.5D Character** imports a base image. In **Artwork**, assign transparent PNG or WebP parts to the head, torso, hips, or limb slots. Their order follows the Blender cutout workflow. Position each layer, adjust opacity, and use **2.5D · parallax** to give layers different screen-space depth as the camera reframes. For predictable registration, export all parts on the same canvas as the base.
- **Cast → Mark Portrait** lets you mark the two mouth corners and the upper and lower inner lips. Studio saves those marks with the character and uses them in speech deformation. Artwork layers and marks remain editable after reopening a .ltkstudio or importing a saved .ltkactor.
- On the Mac app, a manually traced outline is rasterized with Core Graphics. The reference preview still uses the Studio stage, and **Metal preview** composites the stage passes. Studio's MP4 export uses the shared scene renderer.

### Multi-scene sequences

1. Open the **Sequence** tab or choose **Finish → Open Sequence Workspace**. Add the current scene or import one or more saved `.ltkstudio` scenes.
2. Select a clip in the **Scenes** lane. Set its source In and Out in frames and use **Move earlier** or **Move later** to reorder it. Out is exclusive. A range from frame 24 to frame 48 plays one second at 24 fps.
3. Scrub or play across the sequence. The preview and exported MP4 use each source's own cameras, titles, dialogue, and score. Trims apply to both picture and audio.
4. **Save project** writes a self-contained `.ltkcut` while the **Sequence** tab is open. Reopen it through **File → Open Project**. **Export MP4** exports the sequence while this tab is active.

A sequence stores scene snapshots. **Open scene copy** opens a snapshot in the scene editor so it can be saved independently. The sequence supports 24 clips, a four-minute edit, and a 96 MB project file.

### 3D stage

Open **Stage → Open 3D Stage**, then activate it. Add boxes, spheres, cylinders, or a sign with editable lettering. **Import OBJ Mesh** imports geometry from a single OBJ file and fits its longest dimension to one meter. The importer supports vertices and polygon faces, including negative indices, with triangle fan conversion for convex faces. Materials and geometry remain editable in the Studio project. A scene supports 24 objects and 12,000 imported triangles.

- **3D** controls object size, position, elevation, yaw, base color, roughness, and metalness. Set the floor, backdrop, and key-light level. Raise an object and choose **Drop at playhead** to cue gravity toward the floor.
- **Camera** controls the 3D camera position and aim per shot. Choose a dolly or orbit move and optionally animate the focal length. Studio reuses the existing lens and gate settings.
- **Switch to 2.5D stage** returns to the existing stage while preserving the 3D setup. Saved sequences can mix 2.5D and 3D scenes. The 3D view uses WebGL and feeds the existing Metal preview compositor on Mac. Local MP4 export renders the same 3D view and composites dialogue, weather, and titles through the shared Studio pipeline.

### Measured sets

1. Open **Stage → New Measured Set** or choose **New measured set** in the **Set** inspector. Studio starts with a bare room and an optional doorway on the back wall.
2. Set room and doorway dimensions in meters or feet and inches. Imperial fields accept entries such as `16' 6"`, `36 in`, and `13 1/2 in`. Studio stores all dimensions in meters.
3. Add a **Chair**, **Desk**, or **Bench**. Their feet stay at floor level when you change their size. Set each prop's position from the room center and camera wall. Use **Snap prop to grid** to round its position to the room's snap spacing. Studio rejects edits that put the footprint beyond the floor.
4. Use **Save set file** to write a reusable `.ltkset`. **Open set file** applies that room and its props to the current project. Saving a `.ltkstudio` includes a self-contained copy of the set.

Use **Stage → Import Blender Dimensions** to open a JSON file made by Blender Studio's **Export Dimension Preset** command. Studio accepts rooms with rear doorways or no doorway, and places imported chair and desk presets on the measured floor. The room keeps its left, right, and back wall settings. The front is open for the camera and walls render as 2.5D surfaces without thickness.

The measured room renders in the existing 2.5D camera and export pipeline. The camera still crops and moves through the projected view, and the portrait cast composites over the set. Legacy sample sets remain available in projects without a measured room.

### Shot lighting and rack focus

- **Stage → Actor-Follow Lighting** opens the **Light** inspector. Select a shot and an actor. Adjust screen-left or screen-right key direction, key color, fill, and exposure. The treatment follows the portrait as it moves. Use **Reset actor lighting** to clear that actor's settings for the shot.
- **Stage → Set Practical Light** opens the practical controls. Enable the light to add a localized pool of colored light on the set. Adjust its position, radius, and intensity. It stays in place as the camera reframes.
- **Stage → Rack Focus** opens **Focus** in the **Camera** inspector. Select the starting and ending subjects and enter the start offset after the cut, duration, and defocus amount. Choose the same subject at both ends for a fixed focus. A cut ends the current shot's focus treatment.

These controls work on the 2.5D portrait and set layers. Selective focus is based on the chosen subject layers, so you can shift attention between characters staged at a similar depth. Lighting, focus, and the practical render in preview and MP4 export.

### Camera, staging, and finishing

- **Stage → Create Shot Camera at Playhead** inserts a named cut with the current shot's lens and framing. In **Camera**, choose a prime or anamorphic preset or dial in focal length and squeeze. The sensor gate changes the horizontal framing within the 16:9 preview and MP4.
- **Animate → Key Move to Mark at Playhead** adds a staging key for the selected actor. Edit the key's horizontal position, depth, and head angle in **Rig**. Studio eases between keys and holds the first and last poses outside the keyed interval.
- **Stage → World Conditions** opens rain, snow, and fog controls. Intensity controls the amount of precipitation or fog, and signed wind sets the direction of rain and snow. The effects are drawn in two visual layers for the 2.5D stage and are repeatable when scrubbing or exporting.
- **Finish → Add Lower Third at Playhead** inserts a title clip. Edit its headline, optional second line, start, and duration in **Finish**. Click a clip in the Titles lane to select it. If titles overlap, the latest active title takes precedence.

## Legacy migration

**Import .blend** launches a headless Blender subprocess with embedded scripts disabled. It records the source scene object hierarchy, world and local matrices, units, dimensions, camera data, material references, pose skeleton rest data, and supported object action curves inside the Lightek project. The selected native shot picks up the source camera's focal length. The prototype's stage renders the native waiting-room elements. Translating imported mesh surfaces, skeleton binding, custom drivers, lighting and procedural shading to fully native assets remains future work.

The native rig preview includes arm IK guides, root placement, height and portrait head deformation. Limb bindings for arbitrary layered art, full 3D skin deformation, the full Studio Music workstation, and verified Mac packaging are later milestones.

## Acceptance check

With the local worker running on port 18739, run:

```sh
LTK_CHROMIUM=/path/to/chromium node studio-desktop/test/workflow.cjs
```

The test uses Playwright from the caller's Node environment. Set `LTK_STUDIO_URL` for another port and `LTK_TEST_OUTPUT` for the output directory. Set `LTK_BLEND_FIXTURE` to the original **Lightek-Date-Night-Furniture-and-Lenses.blend** to include the migration check. The test generates four takes, edits cast and set values, saves and reopens the project, and exports the full cut.
