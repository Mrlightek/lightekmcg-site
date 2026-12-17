# LMMI Mission 001 · Signed

## Run a local production draft

Open **Plan → LMMI Production…** in the Mac app or select **Nevaeh** in the shared Studio workspace. Load a scene with its cast and Fountain script. Choose a screenplay scene and duration and select **Draft production from screenplay**. Review the draft or save a copy before applying it. Applying it replaces the scene timeline. Cast artwork, rigs, set and authored lighting carry into the draft. Explicit Fountain camera cues take precedence over automatic coverage. Each dialogue line is allocated time as written.

**Generate aligned dialogue with system voices** uses the selected stock voice and Studio’s Rhubarb endpoint. A take that overruns its storyboard block or lacks Rhubarb cues fails visibly. Retrying skips lines that already have aligned takes. The Voice inspector can replace a scratch take with an approved recording. The same Storyboard, Camera, Cast & Rig, timeline, project and sequence editors remain available. LMMI uses Studio’s offline planner and yields existing workflow maintenance while dialogue is generated. A language model is optional.

The Mission 001 fixture uses the first five lines of the original “Signed” waiting-room exchange. It embeds Studio’s bundled Nia and Carter stand-in portraits for Nevaeh and Havic. The tape sound is a deterministic scratch Foley WAV from the acceptance script. The cut carries separate Picture, Dialogue, Score and Sound effects tracks through the existing format. The original character artwork and a performance pass for prop handling and expressive acting remain necessary for artistic acceptance. [The Gatekeeper standard](gatekeeper-character-standard.md) sets the artwork and lighting reference.

## Capability audit

**Verified** applies to the exercised paths. **Implemented** covers reviewed code that this run did not exercise. The [migration inventory](../BLENDER-MIGRATION.md) details the underlying add-on features. The [Studio backend documentation](../../docs/studio) and Studio::Workers::Workspace action list cover Rails.

| Division | Standalone status | Rails status |
| --- | --- | --- |
| Story and narrative | **Verified in this slice** for Fountain, cast assignments, Nevaeh staging and storyboard timing. **Implemented** for show bibles, production packs and series files. **Partial** for complex scripted actions and cross-scene continuity. | **Implemented, unverified here.** SceneScriptDraft, production blueprint, writing profiles and workflow planning. |
| Character and costume | **Verified in this slice** for embedded 2.5D assets and editability. **Implemented** for portrait/cutout authoring, wardrobe masks, native import, mesh editing, joints, skin weights, IK and morphs. **Partial** for original-cast artistic fidelity and wardrobe movement. | **Implemented, unverified here.** Cast registration, artwork, artifact intake, library and Blender starter operations. |
| Art direction and world building | **Verified in this slice** for waiting-room framing, cast lighting and practicals. **Implemented** for measured sets, CAD, props, signs, weather, PBR and maps. **Partial** for hair and skin finishing. | **Implemented, unverified here.** Set and asset library, look/material saves, spatial and editor services. |
| Animation, motion and performance | **Verified in this slice** for Rhubarb mouth cues and timed listener direction. **Implemented** for pose keys, rigged mesh animation, collisions, effects and a macOS body tracking path. **Partial** for expressive original performances and prop interactions. | **Implemented, unverified here.** Performance, lip-sync, character scene preparation and placement operations. |
| Direction and cinematography | **Verified in this slice** for scripted camera retention, generated coverage and pushes. **Implemented** for 3D lenses, grips, eyeline and angle dailies. Native camera parity is unverified. | **Implemented, unverified here.** Director, shot board and legacy shot operations. |
| Voice, music and sound | **Verified in this slice** for real stock voice, Rhubarb, score and an independent Foley stem. **Implemented** for Pocket voice, voice effects rack, take manifests and MIDI/grid editing. Native audio parity is unverified. | **Implemented, unverified here.** Voice generation, music and performance workers. |
| Editorial and post-production | **Verified in this slice** for editable scene/cut round trips and multitrack export. **Implemented** for captions, titles, OTIO, XML, flattened EDL and queue persistence. **Partial** for transitions, speed ramps and full episode editing. | **Implemented, unverified here.** Timeline, media editors, recipes, compiler and workflow operation status. |
| Rendering, QA and distribution | **Verified in this slice** for H.264/AAC export in the shared workspace. **Implemented** for HDR/EXR queue, native AppKit/Metal preview and Cloud outbox. **Missing** native Metal finishing and on-device Intel Big Sur acceptance. | **Implemented, unverified here.** Compute guardrails, artifact publishing, CMS, desktop show upload, broadcasting and worker receipts. |

## Intelligence and authorization

LMMI composes the local Nevaeh planner and existing Studio Board, performance, audio, editorial and render paths. The eight divisions show technical handoff status. Artistic acceptance requires review. The bundled local Lightek Intelligence implementation continues to enforce editor activity, render coordination, telemetry and review controls.

The authenticated Rails capability projection deliberately exposes no execution authority. NevaehOrchestration::NativeContracts and Studio::Workers::Workspace use the existing authorization and compute gates. The desktop Cloud bridge keeps its existing signed workspace context, CSRF checks and publishing controls. LMMI does not auto-publish.

Backend receipt registration and validated production experience are **disconnected from LMMI**. No named LTI, LSI or LRSI runtime contracts were found in the standalone paths or inspected Rails registries. Distributed LI is on a separate PR. Local workflow tests do not establish distributed LI or Rails integration.

This Linux executor lacks Ruby and Bundler. The Rails lockfile includes private Marlon and Dymond Bank dependencies. Full Rails runtime and current CI credential access were not exercised.

## Acceptance commands

Install FFmpeg, FFprobe, Rhubarb and Playwright Chromium. The Linux stock voice backend uses libflite. Start the repository’s local Studio worker. Set LTK_STUDIO_URL and LTK_TEST_OUTPUT, then run:

    node studio-desktop/test/lmmi.mjs
    node studio-desktop/test/lmmi-mission-001.cjs

The integration test reopens the editable project and cut, exports the video, and checks 480 frames at 24 fps, H.264 video, AAC audio and a 20-second duration. The evidence JSON contains file hashes and actual alignment and export observations. The report is local execution evidence.

On the Intel Big Sur Mac, from the feature checkout:

    bash studio-desktop/macos/Build-Lightek-Studio.command --build-only
    open "studio-desktop/Lightek Studio.app"

Use the app’s Dependency Setup for Rhubarb. Open the editable project and cut, confirm native playback and export the cut with Blender and Ollama closed. Verify the exported streams with FFprobe and record the machine, OS and renderer. Review the approved original cast, clothing, lighting and performance against the Gatekeeper standard. The Intel GitHub runner verifies the build and deployment target. Native Big Sur playback and export require a Big Sur machine. Extend to 60–90 seconds after the original-cast 20-second scene passes.
