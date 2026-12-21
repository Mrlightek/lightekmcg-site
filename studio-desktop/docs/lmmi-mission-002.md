# Creator Experience Reset · Mission 002

## One project across three ways of working

A new Studio project opens in **Create**. Choose what to make and add a creative intention. Each path leads to the existing timeline and authoring tools. The optional brief lives in the same scene document as the artwork, timings, and take revisions. **Work with Nevaeh** reviews a bounded local action before running it. **Manual editing** returns to the current inspector, timeline, and project. Neither command creates a parallel project or needs an account, model server, or external generation service.

Eight objective paths are available. They cover animation and series, character creation, environments, music videos, commercials, documentaries, visual effects, and audio/music. They are starting points for existing authoring capabilities. Each still has its own production and quality constraints.

Local assisted requests can build a furnished room, park or road, configure a product and draft its shots, stage the chosen screenplay scene, or generate local takes. Changing the scene after reviewing an action requires a fresh review. Commercial drafts use the existing revision-checked preview and require an empty scene, so they cannot discard another production's authored stage or cut. Existing AppKit menus, native stage commands, library, Cloud bridge, and Metal packet formats remain in use.

## Three original productions

All three started with a new empty project through the shared Studio workspace. Playwright used the same labels, controls, file-open paths, save dialogs and local worker endpoints as an operator. The production tests each re-opened the editable project, staged a sequence and exported through Studio. The production bundles include editable scene and sequence files, a recording of the workflow, authored inputs, and asset/encode evidence. The movies use no inherited waiting-room footage or stand-in portrait art.

| Production | Authored material | Completed from the UI |
| --- | --- | --- |
| **Last Signal**, 32 seconds | Original weather-relay scene with Vey and Toma. Separate original robot portraits, articulated cutout layers, jackets and accessories. New measured set and sign. | Entered the Fountain scene, fabricated both characters from parameters, lit and framed the set, drafted coverage with Nevaeh, generated seven Rhubarb-aligned lines, keyed a forearm in Artwork, saved and re-opened the edit. |
| **Stillbeam One**, 18 seconds | An original teal-and-brass table lamp made from seven independently editable stage pieces. Three camera beats, title and a score programmed in the step sequencer. | Configured and reviewed the product and camera draft, placed score notes, switched editing modes, saved/reopened and exported. |
| **Before Contact**, 30 seconds | An observational short about a simulated falling ceramic sphere and its shadow. Original model and camera scene, three original narration takes, and opening and contact titles. | Built the scene from native shapes, authored drop physics and camera moves/cuts, added and timed an off-screen narrator, saved/reopened and exported. |

## First-time workflow findings

| Observed friction or quality problem | What changed | Remaining gap |
| --- | --- | --- |
| Empty project presented technical tabs and a demo shortcut before a creative decision. | Create opens on empty projects, saves the brief and keeps a route to the active manual workspace. | The routes have been exercised by automation and engineering review. A real first-time creator usability session is outstanding. |
| Producing a first set or camera draft meant knowing where the controls lived. | Guided objectives point to the correct workspace. Nevaeh proposes and runs supported local actions through the existing authoring paths. | Free-form intents beyond the supported command set require the appropriate manual editor. Wardrobe choices, automatic continuity checks, nuanced acting and creative QA still need an operator. |
| An original cast needed imported art or manual mesh creation. | Character fabrication creates editable cutout head, garment, limb and accessory layers with native joint controls and mouth landmarks. | The two shell designs are stylized mechanical characters. General original character sculpting, expressions, walking, full-body performance and convincing prop contact remain unproven. |
| An off-screen voice required a visible character. | Voice adds narration at the playhead without artwork. Takes are editable in the existing sound and dialogue paths. | Scratch voices lack natural interpretation and a designed mix. The full documentary plan's external evidence form still takes a JSON dossier. |
| The commercial inherited an on-screen construction grid and visibly faceted curved surfaces. | Added a floor-guide control to both stage render paths and radial cylinder normals. The product draft starts with guides off. | Key/fill control, material highlights, branded presentation and product realism need refinement. |
| A documentary camera cropped the subject and needed an explicit pass through playback. | Widened and raised the opening aim. Kept subject and shadow in frame, added moving coverage and hard cuts. | The short uses one simulated event, static holds and basic titles. It needs richer observational visuals, pacing and editorial transitions for a finished documentary. |
| A creator needed several saves to hand off a production. | Scene, cast layers, takes and sequence can be revised and reopened. Explicit draft review protects existing scene content. | Multi-scene changes can still require separate scene and cut files. There is no one-screen production handoff, and film assets still need manual review in context. |

## Acceptance judgment

In the reviewed frames, the fabricated characters keep a consistent silhouette and wardrobe across cuts. Dialogue mouth shapes and keyed motion are visible. Sustained body acting, hand contact with the environment, nuanced eye and facial expression, and room realism fall short of finished drama. The product reads consistently across its shots and the environment no longer looks like a construction viewport, but the materials, shadow edges and shot rhythm remain a prototype. The documentary clearly separates wide observation and ground-contact detail, while the single event, extended holds and synthesized voice limit it to a study.

The three files meet the requested durations and passed video/audio decoding. That establishes repeatable authoring and export in the tested environment. **Professional visual and audio acceptance is still open.** The execution environment was Linux Chromium and the real standalone worker. Intel macOS CI exercises the AppKit build and native components. Actual playback, voice behavior, editing usability and export still need Intel Big Sur application acceptance.

## Repeat the UI tests

Use the existing local Studio launcher, FFmpeg and FFprobe, Playwright Chromium, and Rhubarb for the dramatic piece. Set LTK_STUDIO_URL and LTK_TEST_OUTPUT, and set LTK_RECORD_WORKFLOW=1 to capture the visible workflow.

    node studio-desktop/test/creator.mjs
    node studio-desktop/test/creator-workspace.cjs
    node studio-desktop/test/creator-documentary.cjs
    node studio-desktop/test/creator-drama.cjs

The project can also be edited from the Mac app through **File → Creator Workspace**. Use each delivered .ltkstudio file for scene authoring and its .ltkcut for the edit and master export.
