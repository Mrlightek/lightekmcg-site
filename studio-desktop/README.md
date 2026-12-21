# Lightek Studio Desktop

<img src="web/assets/gatekeeper-icon.png" width="112" alt="Lightek Gatekeeper emblem">

The native macOS build displays the sapphire guardian during local workspace startup; it dismisses the splash when the first page loads or an error is presented. This is branding, not proof of backend connectivity. The app icon and browser workspace use the same emblem. No API endpoint or environment configuration is changed by this branding work.

Studio Desktop 0.1 is an offline 2.5D production build. The included **Signed** scene is a 20-second Nerd Gang workflow test. The portraits come from the Studio 3.4.9 sample cast and stand in for Nevaeh and Havic.


On Intel macOS Big Sur, run `bash studio-desktop/macos/Build-Lightek-Studio.command --verify-metal` from the repository root to check the GPU before replacing the installed app. The check renders overlapping meshes in the signed build and reads back the visible color. Open a 3D scene and turn on **Metal preview** to use the native viewport. Its tooltip identifies the renderer in use.

## Launch

Keep the `studio-desktop` directory in the source checkout. Launch `Launch-Lightek-Studio.command` from Finder, or run `python3 studio.py` from this directory. The local editor opens in your browser and the Terminal process owns the local worker. Leave it running while editing.

- Python 3.9 or later runs the editor and local worker.
- FFmpeg with H.264 and AAC encoders handles the MP4. FFmpeg handles the audio conversion for stock and custom voices. The Linux stock voice path also needs a libflite-enabled build.
- Blender is used for legacy `.blend` import. Studio's native 2.5D edit, preview, score, and MP4 paths run without Blender.
- For lip sync, install [Rhubarb](https://github.com/DanielSWolf/rhubarb-lip-sync/releases) with its resource directory intact. Put the executable on your path or set `LIGHTEK_RHUBARB` to its absolute path before launching Studio. The Voice panel passes the script to Rhubarb for new WAV takes and can re-align a saved WAV through **Align selected take**. Without Rhubarb, Studio uses reduced-motion audio-driven timing for previews.

On macOS with Apple Command Line Tools, close Studio and run `macos/Build-Lightek-Studio.command` to build and open an ad-hoc signed `Lightek Studio.app`. The script checks the bundle, architecture, and signature before moving the previous app into a backup beside the checkout. If Launch Services fails to open the app, the script launches its executable from Terminal. Leave that Terminal session open until Studio quits. The source build targets macOS 11 or later and defaults to the compiler host’s architecture. Pass **--universal** to build and verify both Intel and Apple silicon slices. The AppKit window hosts the same local editor.

On a Mac with a Metal device, **Metal preview** toggles the native 2.5D compositor and 3D mesh renderer. The standard working surface is 640 × 360. Supported newer Apple GPUs use 960 × 540. The 3D viewport measures frame delivery during playback and render-to-completion latency during isolated scrubs. Sustained performance under 24 fps first reduces shadow maps from 1024 to 512 and suspends viewport bloom and lens streaks. If it remains slow, Studio lowers shadows to 256 and renders the viewport at 75% of its usual dimensions. Sustained render-time headroom restores the presets in stages, including when the editor is playing at its normal 24 fps cadence. Export settings and project materials are independent of preview quality.

Hover over **Metal preview** to see frame rate, frame time, and shadow resolution. On the Intel Iris Mac, open a representative 3D shot, enable Metal preview, then play and scrub it. Choose **Lightek Studio → Save Metal Performance Readings…** to export the last 300 frames, median effective FPS, and 95th-percentile frame time. The report names the GPU. On-screen numbers can vary with scene, window size, and the operation being measured.

The Mac app menu includes **About Lightek Studio** and **Preferences** (⌘,). Preferences store the launch defaults for framing guides and timeline snapping, plus the MP4 export size, on this Mac. The Plan, Cast, Stage, Animate, and Finish menus follow the Blender workspace. Their **Blender tools** submenus list add-on commands that still require Blender.

On Windows, run **Launch-Lightek-Studio.cmd** from the checkout with Python 3.9+ installed. It opens the same workspace and projects in your default browser. FFmpeg and optional Rhubarb should be on PATH. Windows stock voices use installed System.Speech voices through Windows PowerShell. The Windows launcher needs a VM runtime check.

See [Blender 3.4.9 migration coverage](BLENDER-MIGRATION.md) for the remaining native workflows. The [headless add-on bridge](BLENDER-BRIDGE.md) documents readiness, compatibility, and submitting project jobs from Studio’s bundled CLI.

## Engine updates and workflow optimization

Studio packages its shot contracts, Intelligence, raster, CAD, JavaScript frame evaluator, and PNG delivery as separately versioned engines. The application build verifies the pinned engine set. Lightek Intelligence scores local benchmarks and can merge bounded settings into trusted `main` with an explicit opt-in policy. On macOS, open **Lightek Studio → Intelligence Preferences** or **Preferences → Lightek Intelligence**. Queue a benchmark, review the proposal, and use the same panel to merge or restore a snapshot. The native render queue reads trusted render-thread and PNG-compression settings at job start. Standalone sequences can read the same settings using `--workflow-store`.

- [Engine architecture and implementation plan](engines/ARCHITECTURE.md)
- [Workflow branches, scoring, auto-merge and rollback](engines/WORKFLOWS.md)
- [SME voices and proposal reports](engines/SME-REPORTS.md)
- [Update, package staging and recovery runbook](engines/RUNBOOK.md)

## Run the University smoke check

From the repository root on macOS, Windows, or Linux, run:

```text
python studio-desktop/sequence_worker.py --university-smoke
```

Use `python3` where that is the local launcher. On macOS and Linux, `bash studio-desktop/smoke-render-local.sh --university-smoke` runs the same check. It creates a fresh two-chunk fixture, runs the real grader and Lab Record schema validator, and exercises remediation, honors eligibility, and a Final merge into a disposable University ledger. See the [smoke runbook](engines/RUNBOOK.md#run-the-university-smoke-check) for requirements, CI coverage, and troubleshooting.

## Lightek University

Open **University** from the Studio toolbar to start the Venture Incubator. The five-stage path is the default. **Advanced studio tools → Open Conservatory** opens the existing shot-based labs, Intelligence benchmarks, and credential workspace.

1. **Sign Up & Lock the Venture Bible.** Sign up or sign in to Lightek, create or select the venture’s managed website, and connect its origin through Cloud Workspaces. Lock the active Series Visual Bible and named Character Bible entries. **Lock Venture** verifies your website access and saves the Studio project. **Start in Local Studio** saves a `local-mac` checkpoint and lets you export the render while disconnected. Link your account at the show-drop stage to retain that checkpoint and verify publication.
2. **Build the Shot, Timing & Render Pass.** Open Storyboard or the timeline to work on the cut. **Export Render Pass** saves the timeline MP4 and records its frame count and file fingerprints.
3. **Package & Route the Show Drop.** Use **Package Show Drop** to save the `.ltkshow`. Open **Publish Cut** and **Publish Show Package** to route each artifact through the Studio outbox as a public post. **Verify Routed Drop** finds your published posts by matching their attachments to the Studio exports.
4. **Wire Creator Cards, Susu & Accounting.** Finish the Creator Card profile, join or organize Susu, and create a business accounting book using the exact venture name. **Verify Business Setup** checks those service records under your signed-in account. Business readiness shows four separate service statuses. A creator support offer is a supporter-to-creator subscription with its original principal and fee policy. Hosting uses the site-scoped infrastructure entitlement. Susu shows only the signed-in member’s settled contributions in their current groups. Monthly card balance loads are unavailable until a dedicated funding service exists. Studio does not initiate or settle any of these transactions.
5. **Verify Infrastructure & Go Live.** Publish a homepage and at least one offering from the connected Lightek workspace. **Verify & Go Live** rechecks the public drop, operations, storefront, and the managed website’s public health endpoint. A successful check records graduation and gives you an entry point to the live site.

Each stage retains its deliverables and a SHA-256 checkpoint. Use **Open Required Fix** for a `should/*` branch and **Explore Improvement** for an optional `could/*` branch. Completing a stage resolves its required fix. **Restore Stage Snapshot** resets local verification progress to the selected checkpoint. Posts, accounting records, and hosting are managed in their own Lightek workspaces. Bookkeeping data and session credentials stay in their existing services and Keychain. The connected Rails deployment must expose the authenticated `POST /api/studio-desktop/venture-readiness` endpoint with `rules_version: 2` for Operations and Launch. The response contains four allowlisted status labels and stage check results. Studio preserves old checkpoints during replay and requires the versioned receipt for new business and launch checkpoints. Run `python3 studio-desktop/test/venture-incubator.py` and `ruby studio-desktop/test/venture-money-readiness.rb` from the repository root.

Use `python3 -m lightek_intelligence university catalog` from `studio-desktop` to explore the curriculum. Lab builds, mastery milestones, branch practice, and credential verification run locally against a separate learner ledger. Use `university validate-record` to check exported lab reports and `university verify-record` to verify them against the local ledger. See the [University guide](engines/UNIVERSITY.md).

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

On the first Mac launch with missing dialogue tools, **Local dialogue tools** offers separate downloads for Rhubarb and Pocket TTS. Reopen it from the app menu or the Voice inspector. Studio verifies the downloads and checks each local runtime before enabling it. It stores the tools in the current user's application data. The Big Sur-compatible Mac installer selects Rhubarb 1.13.0. Pocket TTS uses an isolated Python environment with pinned binary wheels and the checksum-verified ONNX model. Intel Macs running macOS 11 through macOS 15.4 use the bundled, checksum-verified CPU runtime built for Big Sur. Stock voices and audio-driven lip preview remain available during setup.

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

### Edit Picture, Dialogue, and Score on the timeline

Click a clip to open the **Timeline Clip Inspector**. Drag its body to move it and its edges to trim it. **Snap** aligns the moving edges to nearby clips and the playhead. Use each track’s **+** button to add a clip. Use **Delete** or **Backspace** to remove the selected clip, **⌘D** to duplicate it at the playhead or in the next open space after the source, and **⌘B** to split it at the playhead. Windows uses **Ctrl+D** and **Ctrl+B**.

Trimmed and split dialogue uses the original take’s source range for audio and mouth cues. Editing a bound Storyboard clip detaches that block and preserves its companion clip as an independent edit. After the first timeline edit, scene MP4 export skips frames with no clips on Picture, Dialogue, Score, or Titles. Picture gaps with audio or titles stay in sync. The working timeline keeps its original frame positions for scrubbing and placing clips.

Use the timeline’s **Undo** and **Redo** buttons or **Edit → Undo/Redo** on Mac for scene clip edits. The shortcuts are **⌘Z** and **⌘⇧Z**. The Mac menu uses the mesh editor’s history when that editor is open and text history while typing. Opening a scene or changing project data outside the timeline starts a fresh timeline history.

### Pocket TTS voices

Once Pocket TTS is ready in **Local Dependency Setup**, select **Warm**, **Clear**, or **Lower & Fuller** under **Pocket TTS voice** in **Cast & Rig → Voice** or **Director & Plan → Storyboard**. The default uses the character's stock voice style. Studio generates each preset reference locally from the platform's built-in speech voices. A preset follows its cast rig across both workspaces and is saved with the project. To override it for the session, load a 3–15 second audio reference you have permission to use. Choose **Use built-in voice** to clear the override. With Pocket TTS unavailable, Voice can still generate system speech.

### Voice effects and pitch stepper

Open **Editorial & Delivery → Voice FX** or choose **Voice effects & pitch stepper** from Music or Voice. Select a dialogue line and take. Warmth, presence, and air apply low-shelf, midrange, and high-shelf EQ. Pitch is in semitones and playback rate controls duration independently. Enable automation to divide the source take into eight steps. Intonation range scales the pitch steps while their rate multipliers continue to control time.

Enable **Use beat grid** for 16 or 32 sixteenth-note cells. Set **Phrase steps** to the length you want and **Source tonic** to the take’s root. Chromatic, major, minor, and major pentatonic lock the available intervals. The grid transposes the source take by semitones. Drag the Pitch tool to paint notes, the Sustain tool to extend notes, or the Rate tool to shape cadence. A higher rate moves through more of the original audio on that step. Notes and cadence share the fixed phrase, which begins on the first project sixteenth at or after the clip starts. Preview plays against the enabled Score at the timeline playhead. Render a new take after changing the BPM or moving the clip to a different beat phase.

**Preview effects** auditions the local render. **Render as new take** retains the source and selects a processed WAV for playback and export. **Apply rack to new Pocket TTS takes** does the same automatically for local reference-voice generation, including queued storyboard dialogue. When Rhubarb is available, Studio realigns the rendered grid take and any previously Rhubarb-aligned take whose playback rate changes. The rack settings and processed takes save in the project. Rendering uses the native Mac app.

### Series & Character Bible

Open **Cast & Rig → Series Bible**. Create a Show Profile from **Ultra-Photorealistic Live-Action Micro-Drama**, **Stylized 3D Animated Comedy / Spoof**, or a custom style. Unlock the series style to edit render, lighting, lens/framing, aspect ratio, and negative constraints, then lock it again. Each profile keeps its own Character Bible entries and reference assets.

Add a Character Bible entry, link it to a cast rig, and lock its identity, wardrobe, and reference images when approved. Fill the front, side, and close-up slots, then choose **Assemble Character Sheet** or upload an existing sheet. **Autotrace Close-Up Rig** uses the close-up as the source for Studio’s portrait workflow. The character’s preset, optional 3–15 second saved reference, and Voice FX defaults follow the linked rig in the active show. A session reference can override the saved voice. The native Voice FX processor applies the Bible rack on generated takes that use Pocket TTS and have no line-level rack.

A **Show Profile** file (.ltkshow) carries the series settings, entries, and embedded references into another episode. **New Scene** carries the existing library forward. In **Director & Plan → Storyboard**, tag characters for a block, enter its action and dialogue, and choose its camera framing. **Copy Prompt** copies the compiled text. **Export Reference Pack** writes a ZIP with the prompt, JSON manifest, and available visual references, assembling a sheet from the uploaded views when needed. **Place Tagged Cast** creates rigs for unlinked tagged entries with a Close-Up Portrait. Visual tokens direct the exported prompt and appear in the reference manifest. Stage placement uses the character artwork and rig.

### Storyboard & Scene Manifest

In **Director & Plan → Storyboard**, add scene blocks and choose the cast rig, dialogue, camera preset, and duration for each. Set the start frame in the inspector. **Apply to timeline** binds the ordered blocks to Picture and Dialogue. Studio preserves other picture cuts and reports overlaps. Reorder blocks in the storyboard, then apply again to move the linked clips and their takes together.

Enable Pocket TTS and Rhubarb in **Local Dependency Setup**. Pick a built-in voice or load an optional reference. **Queue dialogue** applies the binding, generates a local voice take, and attaches Rhubarb mouth cues to the dialogue clip. Each block reserves its own time. If a generated line exceeds it, extend the block and retry. **Go to dialogue** opens the linked clip in Voice. Project saves retain the storyboard and generated takes. The reference recordings are held for the session.

### Captions for shorts and micro-dramas

Use the **Captions** lane or **Editorial & Delivery → Captions**. Add a caption at the playhead, edit its text in the Timeline Clip Inspector, and drag its body or trim handles. **Split at Playhead** (Cmd+B), **Duplicate Clip** (Cmd+D), and Delete work the same way as on other tracks. With Snap on, captions can snap to Dialogue and other clip edges as well as BPM beats. Captions are independent edits. They do not lengthen the scene or fill a gap that the MP4 export would otherwise skip.

**Generate from dialogue** links each caption to its dialogue clip. Moving, trimming, or splitting the dialogue updates the caption timing. Extending a trim can reveal the covered words again. Select a linked caption and choose **Detach from Dialogue** to keep its current timing and edit it independently. Captions created before linking was introduced remain independent. Generation respects current take trims and timed utterance word cues when available. With Rhubarb alone, Studio estimates word timing inside the voiced interval. **Generate from script** uses timed Storyboard blocks or estimates timing from the selected Fountain scene at the playhead. Both add captions around existing captions. Review generated timing before delivery.

Choose a bold font, size, vertical position, colors, outline, shadow, pill, and word or line highlighting. **Toggle safe-zone guides** draws the target frame and subtitle-safe inset in the monitor. **Save as Series default** carries the style in the active .ltkshow profile. A scene can override it independently.

Scene MP4s use the active Series Visual Bible aspect ratio and burn in captions. For narrow output the Stage is center-cropped to the guides. Fixed-size rendered chunks keep their own aspect. **Export SRT** uses the same compacted scene clock as the normal MP4. **Import SRT** maps delivery time back onto the edit. **Import SRT at scene time** uses the original scene clock. SRT carries text and cue times. Studio keeps styling and word timing in the project.

### AI Director in Storyboard

Open **Director & Plan → Storyboard → AI Director**. Use **Concept-to-Storyboard** for a premise, **Script-to-Storyboard** for a pasted screenplay or the selected scene in Plan, or **Re-Direct / Alternate Take** for a different treatment of existing storyboard blocks or script. Studio rules run locally and produce a shot list ordered by beat. Unmapped speakers in screenplay dialogue need a cast rig. The draft includes shot lengths, lens and movement, cast tags, lighting direction, and continuity notes. Existing storyboard dialogue and action carry through an alternate take as written. To change the story, edit the source text or the applied blocks.

**Apply to Storyboard** saves a draft to an empty storyboard or updates the coverage of the current storyboard. **Append Beats** adds a separate version with new block IDs. Both actions leave the timeline alone. Use **Apply to timeline** to bind shots and dialogue after review. Standalone action and reaction blocks bind to Picture. An overlapping manual or detached Picture or Dialogue clip blocks the bind. Extend the scene or move the storyboard start if more room is needed.

Local rules use 2–4 second beats for new coverage, honor explicit focal ranges and locked camera language in the active Series Bible, and plan coverage from the same side of the stage. Lighting and continuity directions are included in compiled prompts. Review generated cues before queuing video. A script can carry its own `[FX: ...]` and `[PHYS: ...]` tags.

In the native Mac app, set `LIGHTEK_STORYBOARD_ENDPOINT` to a full OpenAI-compatible chat completions URL and `LIGHTEK_STORYBOARD_MODEL` to its model name in the app’s launch environment. HTTPS or loopback HTTP is supported. Set `LIGHTEK_STORYBOARD_TOKEN` in that environment if the endpoint uses bearer authentication. Restart Studio and select **Configured model** before generating. That selection sends the beat text, cast descriptions, and active show style to the endpoint. Model results are limited to coverage and concept actions. Script dialogue and existing storyboard text stay under local control.

### Render Storyboard video chunks

In **Director & Plan → Storyboard**, mark the blocks you want, then choose **Queue Selected Blocks** or **Queue Entire Storyboard**. In **Editorial & Delivery → Chunks**, set the preferred chunk length (3 seconds initially, 1–6 seconds supported) and choose **Run Chunk Queue**. The worker runs one chunk at a time. You can also run, cancel, retry, or change the backend for individual jobs. A block or chunk can override the series and project backend defaults.

**Draft Preview and Final Render.** Set **Project render quality** in Chunks, or override it with **Series render quality** in the Series Visual Bible. **Batch render quality** in the Storyboard inspector overrides both for the next queued batch. In Chunks, set **Queued quality** for pending jobs or choose **Chunk quality** on one job. Existing projects and jobs default to Final Render.

Draft Preview renders at 50% of the requested width and height, rounded to even pixels. It uses 4 EEVEE samples, fewer particles, 2 physics substeps per frame, and skips Blender bloom and depth of field. Final Render uses full target chunk resolution, 32 EEVEE samples, full tagged effects, and 4 physics substeps. Both use the same 24 fps timeline, chunk offsets, camera moves, audio timing, and FX cue times. Draft bakes are cached separately. Providers for AI video receive the selected quality and output dimensions.

Choose **Promote to Final** on a completed draft to queue a new render from the same inputs. Studio keeps both MP4s. It replaces the media of the original Picture clip if the draft is still at its original range and no unrelated clip overlaps. A moved, trimmed, split, or removed draft leaves the final available through **Save Chunk MP4**.

Each job captures its shot, show style, prompt, tagged reference images, and the active linked dialogue take and Rhubarb cues when present. Headless Blender renders a 3D proxy scene with the shot framing and authored portraits. Pluggable AI video sends the job to a configured renderer. The local worker normalizes both outputs to H.264/AAC at 24 fps and the selected aspect ratio. If a linked dialogue take exists, its audio is used for the standalone chunk. Picture playback uses the existing Dialogue and Score tracks, and mixes provider audio when no linked dialogue was baked into that chunk.

Completed jobs place a clip into an eligible Picture range after the app sees the result. Existing authored clips, edited blocks, and changed show styles can block automatic placement. Those MP4 files are still available through **Save Chunk MP4**. Save the project to retain the edit. **Clear Completed** archives queue entries and keeps the video files. Jobs and media live in Application Support on macOS under `Lightek Studio/Rendered Chunks/<episode-id>/`. Keep that episode folder when moving the project to another computer. Interrupted jobs return to queued on restart.

**Blender.** The queue discovers Blender on PATH or in Applications. To choose another installation, enter its executable path in **Blender executable** and select **Save Blender Path**. The bundled script uses background mode. FFmpeg is required for deliverable encoding.

**Blender proxy motion and FX.** The renderer uses lightweight UV grids with a subtle reference-card curve. It chooses a front, side, or portrait reference from the shot, and can crop a Studio-assembled three-panel sheet. The queue tries headless EEVEE and falls back to Cycles CPU if the graphics context fails. Set `LIGHTEK_BLENDER_ENGINE=cycles` to select CPU rendering directly. The queue shows the engine that completed the job.

In a block's **Scene action**, add sparse motion cues such as `[BEAT: Nevaeh @ .5 x=.55 depth=1.15 scale=1.08 squash=.92 rotate=5]` and `[BEAT: camera @ 1.25 pan=.2 zoom=1.1 linear]`. Times are in seconds within the block. Actor names and rig IDs work as targets. Actor keys accept `x`, `depth`, `lift`, `scale`, `squash`, and `rotate`. Camera keys accept `pan`, `depth`, `lift`, `tilt`, `rotate`, and `zoom`. Existing Stage pose keys and camera moves are sampled on the same clock. Bezier easing is the default. Add `linear` for a linear beat.

Use `[FX: shake_heavy @ 1.2 + .4]` for a 0.4-second effect starting at 1.2 seconds. Supported Blender presets are `shake_light`, `shake_heavy`, `bloom_dramatic`, `particles_sparks`, `particles_dust`, and `dof_focus`. `flash_hit`, `speed_lines`, `grade_warm`, and `grade_cool` travel as separate source-time overlays. Toggle them with **Chunk FX overlays** in the Timeline Clip Inspector. Studio previews and exports them without rerendering the Blender chunk.

**Blender physics.** Physics is off by default. In **Scene action**, add a cue such as `[PHYS: bounce @ .75 actor=Nevaeh mass=1.2 restitution=.72 preroll=6]`. Times are in seconds from the start of the block. With no time, the cue starts at frame one. If you omit `actor`, the shot’s dialogue actor is used when present, then the first cast member. Quote names that contain spaces.

| Preset | Behavior |
| --- | --- |
| `rigid_drop` | Drops a box proxy against the stage floor. A lifted pose supplies the starting height. |
| `bounce` | Uses the same proxy with higher default restitution. |
| `collide` | Sends a box toward an invisible static collider, or into another cast proxy when you specify `with=Havic`. Stage both actors in the same depth lane for contact. |
| `cloth_sway` | Sways the textured proxy with spring-driven mesh rows pinned along the top. |
| `pendulum_swing` | Swings the proxy around its top edge. |
| `none` | Clears active physics from its cue time. Add `actor=Nevaeh` to clear one character. |

Tags accept `mass=.1…100`, `restitution=0…1`, `gravity=0,0,-9.81` (m/s²), `wind=0,.5,0` (force), and `preroll=0…120` (frames before the cue becomes visible). Use Blender axes for vectors, with Z up. A later cue replaces physics for its target. The lightweight solver layers proxy offsets over authored F-curves. It uses box contacts, a ground plane, and pinned spring rows.

The first applicable chunk bakes the block on a fixed 24 fps clock. Adjacent chunks and retries reuse the same block cache when its inputs match. The queue reports baking, cache reuse, and bake failures. **Clear Physics Cache** purges the episode’s physics samples after active renders stop. It leaves completed video and Picture clips intact. Physics is rendered into the Blender MP4.

Optional atlas references in a Character Bible can supply `uvRegions` keyed by view, and `visemeRegions` keyed by Rhubarb state (A–H or X). A rectangle is `[u, v, width, height]` within the 0–1 UV island, measured from the lower left. Set `visemeView` to the view containing the atlas (the default is `close`). Imported .ltkshow profiles preserve these fields. The atlas needs actual alternate artwork for each state.

**Local AI video.** Set `LIGHTEK_VIDEO_COMMAND` to an absolute executable path in the environment inherited by the Studio process. Optionally set `LIGHTEK_VIDEO_ARGS` to a JSON array of extra arguments. Studio appends the job JSON path and the destination MP4 path. The JSON includes an absolute `referenceDirectory` for relative image and audio paths. The executable can write progress events such as `{"progress":0.4}` to standard output. It must save an MP4 at the destination before exiting successfully.

**Remote AI video.** Instead of a command, set `LIGHTEK_VIDEO_ENDPOINT` to the endpoint URL and optionally supply `LIGHTEK_VIDEO_TOKEN` in the worker environment. Studio POSTs the job JSON with base64 `assets`, optional `audioBase64`, and the `X-Lightek-Job` header. The response can be an MP4, a JSON object with a base64 `video`, or newline-delimited JSON with progress and final video events. For long jobs, send response headers and update progress within each 30-second read window. Cancel sends a best-effort DELETE to the same endpoint with the job header. Use HTTPS for remote bearer tokens. Settings and credentials stay outside project files.

### Character creator and performance direction

- In **Cast & Rig → Rig**, choose **New portrait character** and select a frontal PNG, JPEG, or WebP. Studio traces the head, eyes, and lip line locally, maps the color image onto a 2.5D relief, and connects it to the existing dialogue and expression controls. The native Mac app can supply Vision landmarks, and the local image tracer also works in browser mode.
- Studio can isolate a head more reliably from transparent artwork or a photo with an even background. If it cannot locate facial features, use **Prepare portrait** for a manual fit. The **Rig** inspector can refine the mouth center and width. **Save character** stores the traced facial rig in a reusable `.ltkactor`; projects also retain it.
- Try a directing note like “Have Havic say ‘I signed off on it’ quietly. Hold on Nevaeh for half a second before she answers. Let her look at the notice, then back at him.” Use double quotation marks around the dialogue when entering it. Edit delivery, hold, and gaze in the draft. Applying the performance opens the directed line in **Voice**. You can generate and align a new take there, and existing takes remain selectable. Quiet delivery reduces the line's mix level. Preset portraits have animated gaze, and imported portraits use a head tilt for the notice cue.
- The portrait creator uses a 2.5D portrait-and-rig workflow. Metal remains available for native preview compositing. Vision fitting and playback on Intel Big Sur require an on-device check.

### 3D Character Workshop on Mac

Open **Cast & Rig → Rig → 3D Character Workshop**. Use **Blender & Add-on Setup → Auto-Detect Existing Blender → Verify and Link** to select a trusted Blender 3.6 installation and the extracted Lightek Studio add-on 3.4.23 folder. The Workshop uses those tools locally and the native Stage can subsequently open, pose and render the baked project without the add-on. Guided Install's existing 3.4.4 bundle serves the general bridge and needs the 3.4.23 link for these tools.

1. Enter a name and choose a starter face shape, or provide a self-contained Character Creator `.blend` up to 30 MB. If that file has multiple Creator rigs, enter the exact armature name.
2. Adjust Chest, Waist, Hips and Bust projection independently. Select a garment, fabric and finish, then tailor its waist, hips, fit, length and thickness. Fitted dress patterns can sample the changed body.
3. Load front, left and/or right side, and rear photos. Adjust each crop, offset, rotation and mirror setting. Use sRGB PNG or JPEG files up to 6 MB each. A single side can mirror into the opposite view. Choose roughness, metallic and detail before baking.
4. **Bake & Add to Stage** applies measurements and outfit settings and bakes 512 px maps using the add-on's photo projection. Studio stages a reduced triangle mesh with the armature and base color, metallic/roughness and normal textures. The Stage retains its existing 12,000-triangle imported mesh budget. The full-detail shape keys, garments and packed photos remain in the editable Blender copy.
5. In the 3D inspector, choose the **head** joint, adjust **Joint yaw (°)**, and save the `.ltkstudio`. Reopen it, check the pose and textures, and export an MP4. Reopen the Workshop to save the most recent **Editable Blender Copy** and **Face PBR Maps**, a ZIP containing base color, normal, roughness, metallic and height PNGs.

On Intel Big Sur, verify the app build, use all three photo directions, compare the front, side and rear of the mesh, and render a short shot with a head turn. The optional live browser harness `studio-desktop/test/character-workshop.cjs` exercises the local worker, Studio save and reopen, joint pose, PBR archive and FFmpeg export. Run it with Playwright against a running Studio by setting `LTK_STUDIO_URL` and, if needed, `LTK_CHROMIUM`. The browser harness validates the portable renderer and leaves on-device Intel Iris acceptance to the Mac run.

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

Open **Stage → Open 3D Stage**, then activate it. The scene can hold up to 24 objects and 12,000 imported triangles. **Switch to 2.5D stage** keeps the 3D setup in the project. Sequences can mix 2.5D and 3D scenes. WebGL renders the 3D stage and supplies picture layers to the macOS Metal preview compositor. Preview and local MP4 share the same camera, rig, lighting, motion and effects code.

- **Objects and characters.** Add primitives and editable signs, import a convex-polygon OBJ, or use **Import rigged GLB** for embedded glTF 2.0 triangle meshes. Imported assets fit their longest dimension to the object scale. GLB keeps joint weights, node hierarchy, UV maps, normals, and skeletal clips. Pick a clip, set its start and speed, and adjust the roll of individual joints. Use embedded images or set base-color, packed roughness/metalness (green/blue), and normal maps. Use **Skin** or **Hair** on an entire object or a named GLB material slot.
- **Camera and blocking.** Set a camera's starting position and choose **Technocrane**, **Steadicam**, **Dolly rail**, or **Free orbit**. Adjust rig travel, inertia, boom, swing, weight shift, and camera roll where applicable. The camera's starting and ending focus distances drive a rack across the shot, with defocus computed from the depth buffer, focal length, film gate, and f-stop. Mark performers for line, arc, or staggered group formations. Pick the two continuity subjects, set the reference side, and check framing and facing. **Export six-angle dailies** saves a contact sheet at the playhead. **Queue** can render the same layout as MP4 with timecode and scene audio.
- **Lighting and graphics.** Enable depth-map cast shadows and set a window or blinds gobo, bloom, lens streaks, and fog density and tint. Sign and lower-third text have typeface, size, weight, alignment, tracking, line spacing, italics, and color controls. A vertical bar starts a new sign line.
- **Stagecraft.** Use **Drop**, **Jump**, or **Slide with collisions** at the playhead. Mark props as collision solids. Motion uses fixed 60 Hz contact steps with gravity, bounce, floor friction, mass, and optional trails. Collision shapes use yaw-expanded boxes. Set depth-tested rain or snow, wind, fog, and lightning in the 3D inspector. Thunder renders to the same audio mix as the timeline. Creator Workshop can build city, island, frontier, resort, rooftop, courtyard, and arena layouts as editable props. Assign and cue flight, speed, strength, shield, solar light, and other power effects independently of the character animation.

GLB import supports embedded PNG, JPEG, and WebP maps, four joint influences per vertex, and standard skeletal translation, rotation, and scale tracks. Export Blender assets as triangulated, simplified GLBs. Blender procedural shader graphs, morph-target animation, compressed GLB geometry, groom curves, and IK constraints need conversion or further porting.

### Show bibles, production packs, and editorial

- In **Plan**, open **Load built-in catalog** for the 3.4.9 show bibles and original production templates, including *Nerd Gang · Signed*. Save or import .ltkbible and .ltkpack documents. Edit bible sections or pack segments and build editable reels. Long productions are divided into .ltkcut reels under the existing four-minute and 24-clip limits. Timed camera coverage, cue notes, titles, and editable set layouts are carried into the scenes.
- Fountain recognizes the following stage directions. Wrap names with spaces in double quotes. A blocking cue moves an existing 3D object of the same name, or creates a stand-in. Unstructured action lines remain in the scene notes.

      [[WORLD courtyard]]
      [[BLOCK 0 "Lead Actor" -1 0 0]]
      [[BLOCK 3 "Lead Actor" 1.5 0 0]]
      [[SHOT 0 TOP]]
      [[GRIP 0 crane 2 1 -1]]
      [[FOCUS 0 2.8 4 7]]
      [[POWER 3 "Lead Actor" shield 2]]
      [[STORM 4 65 8]]

  Coordinates are X, Y, Z in meters. Grip takes X, Y, Z travel. Focus takes f-stop and near/end focus distances in meters. Power takes an effect name and duration. Storm takes first flash time, intensity percent, and interval in seconds.

- In **Queue**, snapshot the current scene, sequence, or six-angle dailies. Choose the frame range and output size, then run the local MP4 queue. Frame range ends are exclusive. Jobs survive an app restart, and an interrupted job can be run again. The queue supports 12 jobs and 192 MB of source snapshots. The timeline uses 24 fps. Delivery frame rate is selectable in Queue. For an all-3D source, choose **EXR with Cryptomatte** to export a ZIP of numbered RGBA, camera-space Z, and antialiased object matte frames. The EXR color channels contain the linearized preview. Queue up to 120 frames per EXR range and keep each archive under 160 MB. Studio includes a manifest in the archive and Cryptomatte metadata in each frame.
- Export the current sequence to OpenTimelineIO, CMX 3600 EDL, or Final Cut Pro 7 XML. Studio uses each scene's MP4 as the media reference. You can set a clip's **Editorial media reference** in **Sequence** to link an existing render. OTIO and XML describe picture and scene-mix tracks. CMX exports picture cuts. Use **Import editorial cut** to apply 24 fps cuts to source scenes already loaded in the sequence. OTIO and XML import picture and audio tracks. Studio uses the uppermost picture cut and mixes active audio clips. Use **Sequence → Editorial tracks** to select tracks and edit linked scenes, record position, and source ranges. OpenTimelineIO and XML exports retain those tracks. CMX exports the resulting picture cut. Match the editorial media reference for each source and cover any picture gaps. Bake transitions and retimes before import.

### Authoring and episode delivery

- **3D → Create editable mesh** starts a triangle mesh with a root joint. An imported OBJ can be made editable without rebuilding its geometry. Add or move vertices and triangles, build a joint hierarchy, calculate or edit skin weights, set a chain target, and author facial morphs. Key joint roll into a clip and export a .ltkrigmotion file. Import it on another rig by matching joint names or supplying a source-to-target joint-name map.
- In **Artwork**, bind cutout layers to editable pivots and key the parented limb rotation. Import a grayscale or alpha wardrobe mask for each layer. In **3D**, import a photo relief and optionally supply a grayscale depth map. The relief amount is adjustable.
- In **Voice**, compile dialogue to a Timed Utterance Graph or import a 3.4.9 graph. Edit syllable stress, articulation, pitch, gain, and rate, then synthesize a directed take with the add-on’s speech processing core. Pinned .ltktake manifests carry lossless take audio, mouth cues, and an integrity hash. Directed takes also carry the exact graph used for synthesis.
- **Set** supports freeform partition segments, wall snapping, yaw, and additional measured furniture and sign recipes. **3D** supports imported image gobos, static triangle-mesh collision surfaces, fixed-length links or tethers, and wetness or snow accumulation on surfaces. **Camera** offers the add-on lens kits, aperture shapes, subject focus tracking, and occlusion checks.
- In **Plan**, build reels and choose **Assemble full episode** to open a single editable episode. Save episodes individually as .ltkcut or store several edits in a .ltkseries workspace. Standalone episodes support up to 360 scenes and one hour, subject to the existing 96 MB project file limit. Episode delivery streams audio in scene-sized chunks. **Infer blocking from action** drafts entrances, exits, crosses, and movements to recognized named marks.
- In **Queue**, choose a delivery frame rate, add a slate, or render an individual camera angle as MP4. Enable EXR HDR lighting passes for separate scene-linear ambient, direct, and emission output. The EXR beauty channels retain the linearized preview, alongside depth and Cryptomatte.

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

## Native assets and legacy migration

Use **3D → Import USDZ asset**, **Import OBJ mesh**, or **Import rigged GLB** for editable production assets. Apple Model I/O reads packaged USDZ polygon geometry on Mac, preserves object transforms, and carries supported material and texture attributes into the local project. USDZ uses triangle mesh snapshots. GLB supports embedded skeletal animation. OBJ carries polygon geometry. The 3D inspector shows the imported format and mesh totals, with editable transforms and material properties.

**File → Import Legacy Blender Metadata…** is the fallback for external .blend files. A headless Blender subprocess reads hierarchy, transforms, camera and material references, rest-rig data, and supported action curves, with embedded scripts disabled. Use the native asset formats for production geometry and materials.

## Acceptance check

With the local worker running on port 18739, run:

```sh
LTK_CHROMIUM=/path/to/chromium node studio-desktop/test/workflow.cjs
```

The test uses Playwright from the caller's Node environment. Set `LTK_STUDIO_URL` for another port and `LTK_TEST_OUTPUT` for the output directory. Set `LTK_BLEND_FIXTURE` to the original **Lightek-Date-Night-Furniture-and-Lenses.blend** to include the migration check. The test generates four takes, edits cast and set values, saves and reopens the project, and exports the full cut.


## Cloud Workspaces on macOS

Use **Cloud** in the toolbar or **Cloud → Cloud Workspaces** in the Mac menu. Choose Production, Staging, or Local. Set the origin to the website or member backend that owns the content. Production starts at `https://lightekmcg.com`. Staging accepts an explicit HTTPS origin. Local defaults to `http://localhost:3000`.

Choose **Sign in**, complete the site's regular sign-in flow, return to Studio, and select **Verify account**. The isolated cloud view opens existing PWA and dashboard workflows for social, communities, channels, pages, sections, campaigns, commerce, business, direct messages, and email. When a provider's login or a download requires a separate browser, use **Open in Browser**. The app stores the origin's session with macOS Keychain. The web server retains its existing Vault, account, site and permission checks.

**Queue an action** saves a post, comment, reply, media publication, or page-title update to the Mac's outbox. Use the latest saved MP4 or show bundle, choose a file, or save the current Stage frame. A blank community slug publishes to the account's public feed. A slug sends to that community under the existing posting policy. Publishing a .ltkshow shares its included assets. Keep private references out of public bundles.

The app can attempt a sync after queueing while online, or when the open Cloud workspace sees a connection return. **Sync now** processes a bounded batch and checks previously accepted receipts. During playback and rendering, actions remain queued. A message whose delivery is uncertain is held for review so retrying a connection does not send a second reply. Scope is checked again against the signed-in account and site before submitting the outbox.

The server routes in this branch add version-checked page-title updates and .ltkshow uploads and downloads. Deploy those Rails and PWA changes to the chosen environment before using those two operations. Other editing and business workflows use the existing online PWA and dashboard surfaces.

## Mesh Modeling

Open **Stage → New Modeling Mesh** on macOS, or choose **New modeling mesh** in the 3D Stage inspector. The mesh starts empty. Use **Edit Mesh Topology** to reopen the selected modeling object.

1. Add a vertex at exact XYZ coordinates, or turn on **Place vertices on view plane**. Front uses XY, Side uses YZ, and Top uses XZ.
2. Shift-click two vertices and choose **Connect vertices**. Select three or more in boundary order to **Make face**.
3. Select a vertex, boundary edge, or face and enter an XYZ offset to **Extrude**. Switch to **Perspective** and right-drag to inspect the form. Scroll to zoom or choose **Fit view**.
4. Select a vertex, edge, or face and drag in the view plane. Use **Move** and XYZ for an exact offset. **Subdivide** splits selected edges or faces and shares midpoints with adjoining faces. **Subdivide mesh** adds density over the whole form. **Smooth** relaxes the selection.
5. Choose **Raise**, **Lower**, or **Smooth** and set a radius and strength. The brush works on visible surface vertices within its falloff. One stroke is one undo step. Sculpt after subdivision when the original surface has too few vertices under the brush.
6. Choose **Done** to inspect the form under Stage lighting, then **Save project**. The project stores editable lists of vertices, edges, and faces. Stage preview and export derive triangles from the faces. Construction points and loose edges are visible while modeling.

The modeling overlay runs in the existing AppKit app, with the same mesh available to the native Metal Stage. The modeling tool runs locally without Blender. The reusable foundations support hand-built studies such as the cheek and jaw plane exercise. The existing rig authoring tools remain available in Cast & Rig.

Run the topology and Metal frame packet checks with `node studio-desktop/test/mesh-topology.mjs`. Run `node studio-desktop/test/mesh-modeling.cjs` against a running local Studio worker with Playwright installed. Set `LTK_STUDIO_URL` if using a nondefault port and `LTK_TEST_OUTPUT` to save the seven visual checkpoints.


In **Primitives**, choose Triangle, Square, Circle, Cube, Cylinder, Cone, or Sphere. Set the dimensions, segment counts for round shapes, and up to two initial **Subdivisions**, then choose **Add at origin**. The first three shapes are flat faces. The four solids have closed surfaces. Each insertion adds editable topology to the current mesh and is one undo step. **New Modeling Mesh** starts a separate object.

Choose **Solid** or **Wireframe** in Front, Side, Top, or Perspective. Wireframe reveals edges behind the visible surface. Choose an **Axis** or press **X**, **Y**, or **Z** while the viewport has focus to lock drag, Move, and Extrude to that axis. With **Snap to grid** enabled, mouse moves snap the selection anchor at the specified interval. **Set vertex XYZ** places one selected vertex at an absolute position. Move and Extrude accept exact offsets. Simply disable snapping to place an absolute vertex at an off-grid position.

Run `node studio-desktop/test/mesh-primitives.mjs` to check topology and render normals. Run `node studio-desktop/test/mesh-primitive-workspace.cjs` against the local Studio worker with Playwright installed to test creation, editing, both shading modes, and project reopening. Set `LTK_TEST_OUTPUT` to capture the seven shapes and the four wireframe views.


### Curves and organic forms

**Organic form tools** provides XYZ scale factors around the selection center, or around the mesh center with **Scale mesh**. **Proportional editing** adds quadratic falloff within the influence radius. Move, scale, and selection smoothing honor the chosen **Mirror** axis across the object's local origin. Matching reflected vertices receive mirrored edits, and points on the mirror plane stay on it. **Smooth** uses the adjustable smoothing strength on the current selection. Select all to smooth the whole form.

In **Bézier contours**, start an empty contour and add knots at XYZ, or add a four-knot XZ ring at XYZ. Edit a knot or either tangent handle with the mouse or **Set control XYZ**. **Read control XYZ** loads the selected control into the coordinate fields. Moving a knot carries its two handles. **Smooth handles** derives linked tangents using the tension slider. Switch back to **Vertex**, **Edge**, or **Face** to work on the surface geometry.

**Build loft mesh** joins a range of open or closed contours in creation order. Align the first knot and direction of each contour to control the seam. Caps are available for closed contours. The result is an editable mesh alongside the source curves, which remain editable in the project. Changing a source curve leaves the existing surface in place. Undo the loft or remove its faces before rebuilding if you want to replace it.

Run `node studio-desktop/test/mesh-organic.mjs` for geometry checks. The Playwright workflow in `studio-desktop/test/mesh-organic-workspace.cjs` covers the editable progression and saves both the loft and its source contours. Set `LTK_TEST_OUTPUT` to capture the four stages and the additional view angles.

### Parametric Head

Open **Stage → New Parametric Head** on macOS, or **Stage → 3D → New parametric Head** in the Studio inspector. Head starts with seven closed Bézier contours from chin to crown top and a featureless loft.

Use the paired sliders and number fields for overall width, height, and depth. Choose a **Region** to shape its X and Z radii and adjust its center in profile coordinates. The overall dimensions scale the entire profile. **Samples per contour**, **Subdivisions**, and **Smoothing** update the surface live. Each slider gesture commits as one undo step.

Switch to **Contour** selection to move individual knots or tangent handles and update the loft. Switch to **Vertex**, **Edge**, or **Face** to edit generated coordinates with Move, Scale, Smooth, or the sculpt brush. Vertex displacements are saved on the Head and carried through proportion edits at the same sampling and subdivision settings. A different resolution has its own displacement layer. Returning to the original resolution restores its edits.

The project persists the Head controls, source curves, and surface. **Edit Head** reopens the controls. **Duplicate Head** copies the complete object. **Duplicate as Mesh** makes a separate geometry copy for operations that change connectivity, such as extruding or deleting faces.

Run `node studio-desktop/test/mesh-head.mjs` for topology and regeneration checks. Run `node studio-desktop/test/mesh-head-workspace.cjs` against the local Studio worker with Playwright. Set `LTK_TEST_OUTPUT` to capture the featureless Head variants and an editable sample project.

### Responsive structure

New Heads preserve symmetry across X. In **Structural relationships**, select which symmetry planes to preserve, add transition rings for smoothly interpolated spans, or explicitly allow asymmetric mesh editing. Select a contour region to follow the parent or another contour. **Anchor** chooses the reference edge or center. The existing position is retained when the relationship is assigned. Moving a referenced contour then moves its followers; resizing the parent updates relative sizes and offsets. Local overrides change their component and its dependents in the shared profile frame.

**Fixed dimensions and offsets** captures the current scale for a contour. A contour with a fixed offset can still move with its anchor. **Allow asymmetry and skew** releases symmetry for the selected region, including its center, knots, and local rotation. Set minimum and maximum contour width to bound responsive sizing. The resolved center, width, and depth are displayed below the controls.

The reusable resolver accepts parent IDs, absolute measurements, proportions of arbitrary reference dimensions, bounded sizes, aligned positions, parent-space frames, relative or absolute orientation and explicit axis overrides. Contour transitions use monotone interpolation between existing samples. Structured lofts reject overlapping contour bands, invalid face geometry, open or disconnected surfaces, inconsistent winding, inverted edits and detected triangle intersections. Invalid adjustments keep the previous geometry.

Run `node studio-desktop/test/mesh-structure.mjs` for the non-Head relationship example and geometry checks. The browser workflow `studio-desktop/test/mesh-structure-workspace.cjs` verifies live Head resizing, overrides, rejection and reopening. Set `LTK_TEST_OUTPUT` to save the visual demonstration.

### 3D graph paper

Open **Graph paper** in **Mesh Modeling** and choose **Add plane**. Choose XY, XZ, or YZ, choose a unit, and enter the grid spacing, origin offset, and XYZ rotation. Use **Parallel planes** and **Plane interval** for a stack. Select a **Working layer**. **Face plane** gives an orthographic view aligned to that layer. The labels and U/V entry fields use the selected unit. The XZ plane uses +X for U and −Z for V so successive layers move up in +Y.

Choose **Vertex**, **Edge chain**, or **Bézier knots** and click on the plane, or enter U/V and choose **Place at U,V**. Snapping is evaluated in the plane's own coordinates. An edge chain can span layers. Its latest span shows the three-dimensional length in the chosen unit. Bézier placement starts a separate contour when the plane or layer changes. Close or smooth those contours in **Bézier contours**, then loft them in the usual way. Matching the starting knots and their order keeps the loft seam aligned.

Use **Attach to → Mesh bounds** to follow the current dimensions of a modeled object. On a parametric Head, attach to a named structural contour to follow its center and orientation. **Normal anchor** chooses the low, middle, or high extent along the plane's base normal. Plane offsets and parallel intervals remain in physical units. On a Head, the planes serve as construction guides. Use **Duplicate as Mesh** to add geometry by tracing.

Choose a local reference image to position it on the working plane. **Image width**, **Image U/V**, and **Opacity** control its scale, position, and visibility. Workplane settings and embedded references persist in the Studio project. Reference images are viewport guides and are drawn on the selected layer of their plane set.

Run `node studio-desktop/test/mesh-workplanes.mjs` for projection, snap, units, attachment, and persistence checks. Run `studio-desktop/test/mesh-workplane-workspace.cjs` with Node and Playwright against the local Studio worker. Set `LTK_TEST_OUTPUT` to capture a dimensioned loft and Head attachment studies.

### Backlit tracing paper

In **Graph paper**, select a working layer, choose **Face plane**, then **Add tracing sheet to layer**. Load a local image in **Reference image**, position it, and lock **Original reference**. Turn on **Backlight** for a light drawing surface. Each sheet holds four editable layers in the same U/V coordinates. Use the layer controls to show, hide, lock, change opacity, or reorder them. You can inspect a locked layer while its marks stay protected.

Use **Transparent outlines** to trace points, line paths, and Bézier paths. Choose **Close path** for a closed contour. Select an existing mark to reposition it, adjust its size, or edit a Bézier knot or handle. Click the drawing or enter precise U/V values. The graph-paper snap setting applies to mouse placement. The **Grayscale stippling** layer uses pen size and gray value. The **Color pointillism** layer uses pen size and ink color. Each parallel layer or separate plane can carry its own sheet.

**Use outline as geometry** transfers outline points, line edges, and editable curves through the current plane frame. Choose **Closed paths only** to transfer matched contours for lofting without including open details. Transferred geometry and the original traced marks can then be edited separately. Reference pixels, gray dots, and color dots remain on their tracing layers.

Run `node studio-desktop/test/mesh-tracing.mjs` to verify coordinate registration and conversion. The Playwright workflow `studio-desktop/test/mesh-tracing-workspace.cjs` verifies hand-placed drawing operations, lock and layer controls, native loft, and project reopening. Set `LTK_TEST_OUTPUT` to save the tracing stages and the study.

### Automate a tracing sheet

Add a reference image to a tracing sheet and open **Automate tracing**. **Read pixels** decodes a bounded, coordinate-aligned RGBA array. **Find contours** detects the subject boundary, holes, and internal contrast edges. **Build Bézier paths** converts them into editable outlines. **Generate stipple** varies dot density with local luminance. **Color stipple** copies the current stipple positions and radii and samples the reference RGB at those positions. **Transfer contours** replaces the corresponding automatic curves in native geometry. **Run all** applies these operations as one undoable change.

For opaque images, the mask uses the median border color as the background. Transparent images use their alpha channel when the image has a transparent border. Use **Background tolerance**, **Feature threshold**, and **Stipple density** to tune the result. Internal edges can produce multiple contour fragments for one visible feature. The existing curve and layer limits apply.

The panel tracks the reference registration and the stipple coordinates used for color. Changed inputs mark affected layers for regeneration. Generated marks can be edited with the existing trace controls. Regeneration replaces the remaining automatic marks while preserving manual marks and individually edited marks. It respects locked layers. Transfer updates the prior automatic curves from this sheet. Existing loft surfaces can be rebuilt through the existing modeling tools. The project keeps editable marks and source registration, while the decoded pixel array stays in memory.

The geometry and layer validators run automatically when generated changes are applied. The leaf comparison is reproduced by running `studio-desktop/test/mesh-tracing-workspace.cjs` and then `studio-desktop/test/mesh-trace-automation-workspace.cjs` with the same `LTK_TEST_OUTPUT` and local Studio worker. The comparison measures intersection-over-union against the same pixel mask and checks that generated RGB samples match their stipple coordinates.

### Build a native mesh from a trace

Open **Mesh Modeling → Graph paper → Backlit tracing paper → Construct a mesh from this trace**. Start with a tracing sheet on a plane attached to **Mesh origin** and a mesh with an empty surface.

- **Trace & build** generates an editable Bézier outline and grayscale stipple, then constructs, lofts, subdivides, and smooths the surface in one undoable edit. The original image stays on the sheet.
- **Construction contours** generates four corresponding contours on parallel construction planes from the largest closed exterior path. **Loft contours** creates the capped native surface. **Subdivide & smooth** applies the finishing settings. Each action can use an existing hand-drawn or automated outline.
- Width and height are measured along the sheet's U and V axes. Depth is the full span along the plane normal. Thickness is the distance between the two shoulder contours. Curvature tapers the cap contours. Contour samples control the number of matched points per ring. Subdivision and smoothing use the native modeling tools. The panel displays the smoothing strength that passed surface validation.
- Edits to the source outline or committed dimensions rebuild the linked construction. Use **Contour** mode to edit individual profile knots and handles in their own planes. Vertex, edge, and face moves and sculpting are retained as relative offsets for their corresponding mesh resolution. **Detach construction** keeps the profiles and surface as ordinary geometry for independent topology edits. Undo restores the link.
- The existing surface validator rejects open, inverted, intersecting, or disconnected results. An invalid edit leaves the last valid construction in place. A tracing plane anchored to the result's own bounds would create a circular dependency, so linked construction starts from **Mesh origin**.

Run `node studio-desktop/test/mesh-trace-construction.mjs` for the deterministic geometry and validation checks. Run `studio-desktop/test/mesh-trace-construction-workspace.cjs` with Node and Playwright against the local Studio worker. Set `LTK_STUDIO_URL` and set `LTK_LEAF_REFERENCE` to the saved manual leaf study or leaf trace comparison. Set `LTK_TEST_OUTPUT` to capture each stage and save an editable project.

#### Transfer trace color and values

On a lofted construction, generate grayscale stipple and choose **Automate tracing → Color stipple** to sample RGB from the original reference. In **Construct a mesh from this trace → Trace surface**, choose **Interpolated pigment**, **Pointillist pigment**, **Stipple values**, or **Uncolored mesh**. **Unlit reference color** isolates the selected color layer. **Lit material** shows surface shading and blends in the grayscale values at the selected strength.

The trace surface derives planar UVs from the registered sheet, including on rotated construction planes. Both sides of the loft use the same trace. The continuous view interpolates the existing pigment samples and uses no reference-image pixels as a replacement color texture. Editing pigment or stipple marks updates the material. Paper visibility controls only the paper preview. The mesh stays separate from the editable tracing layers. Resizing the construction recalculates the UVs without rewriting either artwork layer. Detaching the construction keeps the sheet registration for ordinary mesh editing.

The material runs in the modeling viewport and uses the existing texture path in WebGL Stage and native Metal preview. Run `node studio-desktop/test/mesh-trace-surface.mjs` for the mapping and layer checks. The Playwright test `studio-desktop/test/mesh-trace-surface-workspace.cjs` uses the linked leaf project via `LTK_LEAF_REFERENCE` and the standalone worker at `LTK_STUDIO_URL`. Set `LTK_TEST_OUTPUT` to capture previews and save the painted project.

**Internal tracing paths** transfers open paths from the tracing sheet to the same UVs as the pigment. Choose **All open paths** to include automated traces or **Hand-drawn open paths** to use the original authored details. The original leaf study uses its hand-drawn midrib and five branching paths. Line thickness scales the width of each source stroke. Line color is independent of the sampled pigment. In **Lit material**, adjust **Trace relief** to vary the normal map without altering the mesh. **Unlit reference color** shows the flat stroke colors and the underlying pigment. **Stipple values** retains its separate grayscale preview.

Set `LTK_LEAF_MANUAL` to the original backlit tracing-paper study when running the surface Playwright test to compare the original veins with the unlit, lit, and rotated UV surface.

#### Adjust tracing precision

**Automate tracing** exposes the maximum raster dimension, contour precision, Bézier simplification, feature threshold, gap length, stipple density and dot size, and pointillism density. Raising contour precision allows up to 64 knots per path. Lower simplification preserves smaller bends. A lower feature threshold retains weaker contrast edges and can also pick up surface texture. **Connect gaps** joins opposed endpoints only when the connecting pixels stay inside the silhouette and show evidence of a weak edge.

Set **Detail region center X/Y** and **Detail region width** in percentages of the reference from the top left. A width of 0 turns the region off. Apply the settings to see the region on the reference. Rebuild Bézier paths and regenerate stipple and RGB to pick up the new region. Finish the construction to subdivide faces inside the region using the existing face subdivision operation. Other areas keep the globally selected subdivision level. The setup keeps the existing project limits on scene triangles and layer marks.

**Trace surface → Pigment interpolation strength** controls the spread of interpolated color. Lower it to retain local pigment variation. The existing **Contour samples**, **Subdivision passes**, and **Smoothing strength** settings control the native mesh. Finer traces can still lose details smaller than the raster or contour sample spacing. Hand-drawn paths and marks stay editable when automated output is regenerated.

#### Save model configurations

In **Mesh Modeling → Model configurations**, choose **Low**, **Medium**, or **High** to create and apply that configuration on the current model. The preset changes applicable detail parameters using the same Head, tracing, and mesh construction operations. It retains the current dimensions and existing detail region. For a hand-built mesh, the presets restore primitive and loft tool settings for subsequent operations.

Enter a name and choose **Save named configuration** to capture the current settings. Optionally choose **Inherit from** to make a child that stores only its differences from the parent. Select a saved configuration and choose **Apply configuration**. Edits to individual Head contours, trace-sheet settings, construction settings, and pigment settings update the active configuration. When the active configuration is a child, returning a parameter to the inherited value clears that override. Changes to the parent are used when the child is applied again.

With a configuration active, **Apply tracing settings** regenerates previously automated and unlocked layers when their parameters change. References, hand-authored paths and dots, and stored mesh edits remain shared by the model. Mesh edits and contour handles are restored when the matching topology is active. Locked tracing layers retain their current marks until unlocked. Use **Undo** and **Redo** to step through configuration edits and switches. **Duplicate model** in the 3D Stage makes an independent copy of the configurations and geometry.

Run `node studio-desktop/test/mesh-configurations.mjs` for parameter and inheritance checks. The Playwright test `studio-desktop/test/mesh-configurations-workspace.cjs` exercises the existing maple project with `LTK_MAPLE` and `LTK_STUDIO_URL`. Set `LTK_TEST_OUTPUT` to capture the four configurations and save the study.

#### Select detail from the camera

In **Stage → 3D → Selected object → Camera detail**, choose **Automatic by camera size** on a linked native model with saved configurations. Assign a configuration to each camera band. Studio measures the larger projected dimension of the authored model bounds on the logical 1280 × 720 view. Wide uses less than 110 pixels, Medium starts at 110, Close at 250, and Extreme close at 520. The calculation uses the active shot, framing, lens, model transform, and motion. It stays consistent between viewport and delivery resolutions.

**Manual** can use the authored configuration or a named override. **Keep high detail → Whole object** imposes the Close tier as a minimum. **Region from extreme close configuration** applies the extreme configuration's registered detail region at every distance while the rest of the model follows the camera. The extreme configuration must define a nonzero region.

Automatic rendering uses the existing configuration and construction operations. It changes density, subdivision, smoothing, tracing precision, and pigment interpolation where applicable. It retains the authored dimensions, transforms, material settings, and shared source data. The modeling editor continues to edit the authored object. The preview displays authored geometry while a missing render variant is built. Completed variants are cached by source topology and configuration, with up to four retained per source. WebGL and the Metal bridge use the same cached variants. Local video, EXR, and dailies await the selected detail before drawing each frame.

Run `node studio-desktop/test/model-camera-detail.mjs` for camera math, animated thresholds, overrides, and caching. Run `studio-desktop/test/model-camera-detail-workspace.cjs` with `LTK_STUDIO_URL`, `LTK_MAPLE` set to the saved named maple study, and optionally `LTK_TEST_OUTPUT` to write the rendered proof and timing data.

#### Attach a camera to a stage object

In the **Camera** inspector for a 3D shot, set **Camera viewpoint → Object-relative camera** and choose the parent. Local X, Y, and Z are meter offsets from the object's stage pivot. Local pitch, yaw, and roll are independent camera offsets. The mount follows the parent's animated placement and yaw. A parametric Head starts near nominal eye height and just ahead of its featureless surface. Its local +Z axis points forward.

Switch the same shot to **Production camera** to use its external camera settings. The attachment offsets stay saved for switching back. The parent is hidden in its own camera view and appears from the external camera. Add existing 3D blocking keys to animate the parent's position and yaw. Existing position-only keys continue to use the object's yaw setting.

**Stage → 3D → Objects in camera** shows which objects intersect the active view frustum, their distance from the lens to the bounds center, projected size, and the active model detail. This readout can include a model that is obscured by another object. Both renderers and exports use the same camera transform and detail selection. The Camera inspector shows the horizontal and vertical field of view.

Run `node studio-desktop/test/stage-camera-attachment.mjs` for the transform, angular interpolation, frustum, and Metal frame contract. The Playwright test `studio-desktop/test/stage-camera-attachment-workspace.cjs` uses `LTK_MAPLE` and `LTK_STUDIO_URL` to exercise the hierarchy and switching with the saved maple configurations. Set `LTK_TEST_OUTPUT` to save the editable proof and rendered views.

#### Eye cameras

In an object-relative 3D shot, choose **Eye view → Left eye**, **Right eye**, or **Binocular**. Open each eye's controls to set its local position, pitch/yaw/roll offset, horizontal field of view, focus distance, lid opening, and visibility. **Shared gaze** sets pitch, yaw, and the convergence target distance for both eyes. The head's existing blocking keys move and rotate the cameras. Switch to **Production camera** for external coverage.

Use **Blink left**, **Blink right**, or **Blink both** at the playhead to add a 0.32-second blink cue. Eyelids progressively restrict the view as they close. A synchronized full closure produces an opaque black frame. The same time-evaluated head state exposes gaze and lid opening for future anatomical eye animation. Eye settings and cues are saved on the parent object, so eye views in different shots share them.

**Objects in camera** identifies the observing eye or eyes and shows the active detail configuration for each where they differ. Each eye starts with the existing projected-size bands. Detail drops one band beyond twice or within half the focus distance and one band in the periphery. Manual choices and detail pins still take precedence. Binocular playback composites both existing Stage render passes into a flat image with a shared center and extended side coverage. It uses the existing viewport compositor and supports MP4 delivery. Use a single-eye shot for EXR depth and lighting passes.

Run `node studio-desktop/test/stage-eye-state.mjs` for gaze, convergence, per-eye settings, blinks, and detail selection. Run `studio-desktop/test/stage-eye-workspace.cjs` with `LTK_STUDIO_URL`, `LTK_CHROMIUM`, and `LTK_EYE_PROJECT` set to the saved head-and-maples eye-camera study. Set `LTK_TEST_OUTPUT` to capture the rendered views.

#### Third Eye

Open **Stage → 3D → Third Eye** beside **Objects in camera**. For a parametric Head or an object with eye settings, the central mount supplies a position and orientation for spatial queries. Older head-mounted shots without an explicit eye setting open in **Binocular**. Binocular and single-eye playback use the existing left and right optics, and the production camera remains selectable. The Third Eye supplies data only.

The hierarchy lists head-relative X/Y/Z and distance, world-space object velocity, and a half-second forecast of which objects will enter or leave the eye cameras' fields. Occlusion uses a center ray along the scene geometry, so a blocked center can still have visible edges. Previously observed positions are kept in the current scene session, with a new observation history after rewinding or editing the scene. The Third Eye continues sampling during blinks and production coverage.

The local `createThirdEye()` service in `web/stage-third-eye.mjs` exposes a JSON-compatible `snapshot()` for the hierarchy and future Nevaeh integration. It includes the observing object's ID, timestamp, forecast interval, and per-object spatial data, motion direction, occluder ID, last observed position, and preparation state. It reuses the Stage detail rules, shared CPU mesh buffers, and tracing atlases. Playback samples up to eight times per second and queues one preparation job at a time for the current observer. GPU uploads remain on the visual renderer's normal path.

Run `node studio-desktop/test/stage-third-eye.mjs` for the spatial, motion, memory, and preparation checks. The Playwright test `studio-desktop/test/stage-third-eye-workspace.cjs` uses `LTK_STUDIO_URL`, `LTK_CHROMIUM`, and `LTK_THIRD_EYE_PROJECT` with the saved Third Eye maple project. Set `LTK_TEST_OUTPUT` to save actual viewport frames and matching hierarchy readouts.

##### Computational scanning lenses and response

Select the Head in **Stage → 3D → Third Eye**, then expand **Scanning lenses**. Each lens has independent enable, yaw, pitch, coverage, range, sensitivity, priority, and frequency settings. The scope is a 3D cone around the lens direction, with 360° available for an omnidirectional scan. Frequencies are scene-time samples from 0.5 to 8 Hz per lens. Sensitivity controls how much movement qualifies as a change. A priority of zero reports detections without nominating a response target.

| Lens | Scan behavior |
| --- | --- |
| Wide-angle | Broad coverage around the forehead mount |
| Directional | Narrow coverage centered on its own yaw and pitch |
| Distant | Skips the near third of its configured range |
| Motion | Reports qualifying changes in scene-object position |
| Spatial | Nearby positions, distances, and occlusion across the configured coverage |
| Predictive | Checks where scene objects and the authored mount will be 0.5 seconds ahead |

Enable **Respond to detected changes** to let clear changes drive the Head. Priority ranks eligible detections and movement breaks most ties. A short gaze response redirects the existing eye optics first, followed by a bounded yaw offset applied through the existing Head transform. Both offsets settle when detection ends. The response is disabled by default and leaves the authored pose, gaze, and blocking keys intact. Scans use authored geometry and mount orientation, including during blinks, so the response itself cannot create a scan feedback loop. The character's evaluated response is identical when sampled at the same frame during scrubbing or export.

The local Third Eye snapshot exposes per-lens sample times, hits, occluder IDs, priorities, and a response containing target ID, source lens, phase, gaze, head yaw, and convergence distance. The console and rendering use the same evaluated character state. The lens controls save with their parent object. Scan history and caches are reconstructed in the current scene session.

Run `node studio-desktop/test/stage-third-eye-lenses.mjs` for configuration, regions, cadence, and deterministic gaze and head evaluation. Run `studio-desktop/test/stage-third-eye-lenses-workspace.cjs` with `LTK_STUDIO_URL`, `LTK_CHROMIUM`, and `LTK_LENS_PROJECT` set to the editable lens study. Set `LTK_TEST_OUTPUT` to capture rendered frames and the matching response readout.

##### First-person maple comparison

The Reactive and Anticipatory studies replay identical Stage blocking through a single binocular shot. The front maple establishes initial focus. A second maple approaches from outside the open-eye view. The Motion lens in the Reactive study nominates the passing leaf after measurable movement. The Predictive lens in the Anticipatory study nominates it 0.38 seconds earlier. The eyes lead the head turn. The existing model-detail rules increase the passing leaf's detail as its size, focus distance, and position change. Both eyes use synchronized short blink cues, so their image can go black while the Third Eye continues tracking.

Use **Third Eye diagnostics** in the monitor toolbar to show the lens and target, response state, eye and head yaw, focus distance, and current eye detail. This preview overlay stays out of the standard Studio export. **Camera → Camera viewpoint → Production camera** opens external inspection using the saved framing for the shot. Switch back to **Object-relative camera** to restore the binocular view.

Run `studio-desktop/test/stage-third-eye-first-person.cjs` with `LTK_STUDIO_URL`, `LTK_CHROMIUM`, and `LTK_FIRST_PERSON_PROJECTS` pointing to the directory containing both first-person studies. Set `LTK_TEST_OUTPUT` to capture the monitor with diagnostics enabled.

### Independent nose study

Create a nose from **Stage → 3D → New parametric Nose** or open the editable nose study and choose **Edit Nose**. The study includes original grayscale frontal and profile drawings on aligned XY and YZ graph-paper planes. Each sheet keeps its reference, editable exterior and anatomical Bézier paths, and grayscale stipple on separate layers. There is no pigmentation in the study.

**Fit construction to tracing sheets** measures the closed frontal and profile outlines. For custom sheets, place the exterior path on layer 1 of a local XY front plane and a local YZ side plane, with vertical alignment to Stage Y. Native contour frames use relative measurements for the root, bridge, tip, alae, and nostril recesses. Use the Nose controls to adjust alar width, height, bridge depth, tip projection, and nostril width, height, or recess. Symmetry is enabled by default. **Allow asymmetry** enables a tip offset, a right nostril scale, and independent contour and surface edits.

Use **Contour** selection to edit the Bézier knots or their handles. Move vertices or use the existing surface tools to make local adjustments. The study includes **Low**, **Medium**, **High**, and **Localized nostril detail** configurations. The localized option subdivides the faces beneath the tip and alae. Surface edits are retained with the matching mesh resolution. Each nostril has an open rim and inward-extruded walls. The inner end closes within the nose, keeping the surface watertight. The Stage uses smooth vertex normals to show the matte form. The nose is a separate model that can be duplicated or placed independently.

Run `node studio-desktop/test/mesh-nose.mjs` for dimensions, symmetry, contour and surface edits, and named detail. Run `studio-desktop/test/mesh-nose-workspace.cjs` against `LTK_STUDIO_URL` using `LTK_CHROMIUM`. Set `LTK_TEST_OUTPUT` to save the editable study and its reference, wireframe, and Stage views.

#### Open nostrils and inspection

The revised nose preserves the twelve Bézier sections, the original tracing planes, and the existing component identity. **Fit construction to tracing sheets** uses the exterior front width and side bridge, tip, columella and basal landmarks to shape the same parametric loft. The basal loft panels connect to two elliptical rims. Each rim is open into its own tapered cavity with modeled side walls and an internal end.

In **Edit Nose**, the shared width, height, opening angle, and internal depth control both openings in symmetric mode. Enable **Allow asymmetry** to set any of those four measurements independently for each side and adjust left and right alar fullness. **Matte** in the modeling viewport displays the form in grayscale with the editing overlays hidden. Use **Front**, **Left profile**, **Right profile**, **Perspective**, or **Underside**, and switch to **Wireframe** to inspect topology against the graph-paper sheets.

Earlier nose studies update on open. Authored Bézier edits and named configurations are retained. Vertex offsets from the older closed-depression topology remain in the file under their original resolution keys. New sculpt edits are stored against the open-entrance topology.

Run `studio-desktop/test/mesh-nose-refinement-workspace.cjs` using the original study as `LTK_NOSE_STUDY`, with `LTK_STUDIO_URL`, `LTK_CHROMIUM`, and optionally `LTK_TEST_OUTPUT`. The geometry test casts rays through each open rim to verify that the first surface hit is on the interior wall or the internal end.

#### Photographic nose refinement

The photographic study uses three views of the same subject and time point from the right column of Figure 1, cropped to the nasal region. The frontal photo is registered to XY, profile to YZ, and inferior view to XZ. Their backlit sheets carry manually placed Bézier landmarks and grayscale stipple sampled within the traced region. The photographs stay on the construction planes and the sculpture keeps its matte grayscale material.

In **Edit Nose**, choose **Fit construction to tracing sheets** to rebuild the same twelve Bézier sections. The XY boundary sets the section widths, and optional `alar` traces locate the wing grooves. The YZ boundary sets forward projection at each ring height, including the bridge, tip, and underside. An optional open `dorsum` trace calibrates the bridge and tip. Two closed XZ paths tagged `hole` define the location and perimeter of the nostril rims. Symmetric mode averages mirrored measurements. Enable **Allow asymmetry** to use each distinct aperture profile and adjust the sides independently. The rim joins the existing loft and cavity walls, and the fit retains the current subdivision and named detail configurations.

Choose **XY · Frontal overlay**, **YZ · Profile overlay**, or **XZ · Basal overlay** from **View**. Use **Mesh opacity** to compare the grayscale mesh against the photograph and amber Bézier traces. Cyan dashes mark the projected mesh rims on XZ. To edit a trace, use the graph-paper tracing tools on its sheet, then fit the construction again. Use **Contour** to adjust the fitted construction knots and handles. The basal photograph is oblique and is manually compressed in depth for orthographic comparison.

Photographs by Paweł Szychta, 2024. The study uses crops of Figure 1, right column, rows 1, 2, and 4. Graphic-paper registration and hand tracing were added in Studio. [Source figure](https://pmc.ncbi.nlm.nih.gov/articles/PMC10963707/#Fig1) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

A frontal-only study needs a closed exterior boundary on XY. It keeps the current **Bridge depth** and **Tip projection** as artist-set estimates. A closed `tip` path locates the rounded lobule, an open `columella` path measures its width, and two XY `hole` paths shape the projected apertures. The XY overlay marks these rims in cyan. When a pair of registered XZ hole paths is available, the fit uses that pair for shape and depth placement. **Tip breadth**, **Tip fullness**, **Shared wing fullness**, **Wing lift**, and **Columella drop** adjust these regions within the same native loft. The existing individual wing and nostril controls are available in **Allow asymmetry** mode.

Under **Edit Nose**, expand **Central tip form**, **Left wing form**, or **Right wing form** to set width, height, outward rotation, and projection independently. All three use the same rounded falloff on the native surface. The tip follows the central contour frame, and each wing follows its own nostril anchor as nose dimensions change. Projection is relative to nose depth. A zero projection leaves the existing sculpt in place. These settings are stored with named model configurations, and the nostril rims stay in place as the forms blend into the surface around them.

Run `studio-desktop/test/mesh-nose-photographs-workspace.cjs` with `LTK_NOSE_STUDY` pointing to the earlier open-nostril study and `LTK_NOSE_PHOTOGRAPH` pointing to the published 786 × 797 figure. Set `LTK_STUDIO_URL` and `LTK_CHROMIUM` to exercise editing and reopening. Set `LTK_TEST_OUTPUT` to save the editable study, registered overlays, and matching matte views.
