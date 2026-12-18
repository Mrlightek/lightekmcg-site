# Studio product reset · creative journey

## Baseline

The standalone reference opens with eight objective cards inside the previous editing layout. Choosing animation exposes a list of links into separate tool groups. Writing a scene requires opening Plan and knowing Fountain. Camera drafting and dialogue each require finding Nevaeh and moving that draft back to the timeline. Wardrobe, performance, light, camera and publishing are separate editor destinations. Mission 001 and 002 records establish actual local authoring and export. The recorded shortcomings include facial acting, host-independent original character design, object contact, scenery and restrained editorial coverage. Export and test results did not establish artistic quality.

| Surface | Decision | Reason and migration |
| --- | --- | --- |
| Launch, Creator cards, modes and tool groups | Replace as the default journey | Show a creative decision and keep the scene visible as the decision is made. Expose the previous tools in an explicit workbench. |
| Project format, save, local render, PCM takes and existing Mac bundle | Keep | Existing editable scenes open directly. Use the existing in-memory project and worker, and keep the release baseline isolated. |
| Nevaeh command shortcuts | Rework | Route guided and conversational actions through closed, typed, revision-checked LMMI decisions. Render provisional changes in the same preview and apply them through shared history. |
| Storyboard and editorial | Keep as underlying systems | Let people enter spoken lines without markup. Use existing script, storyboard and edit formats downstream. |
| Portrait construction, deformation, wardrobe, set and lighting | Keep editable tools, improve native engine where quality requires it | Imported artwork and simple cutouts support staging. Convincing characters, walking, hands and prop interaction require a distinct engine acceptance pass. |
| Cloud, University, tools setup and publishing | Move outside the ordinary scene journey | Keep existing authority and bundle integration. A local export is a deliberate save operation. |
| LTI, LSI, LRSI and distributed LI | Track genuine integration gaps | This iteration uses the local assets, scene physics, native edit types and Studio worker. No new remote service or claimed knowledge/physics provider integration. |

## Designed journey

1. Start with the kind of work and a title. An empty scene opens in a persistent preview beside creative decisions.
2. Move between Story, People, Place, Performance and Finish without changing documents. Read and revise scene details in plain language. A change appears in preview before applying when it alters the scene.
3. Ask Nevaeh within the same workspace. A recognized request resolves to the same operation as the visual controls. Unsupported requests identify the limit. Previewing, applying, undo, save, opening and export stay in the current workspace.
4. Open the workbench only for deeper controls. The same project returns to the creative view. Old sequence and scene files retain their format and editability.
5. Keep the founder review gate separate from engineering verification. Rollback uses the unchanged standalone reference.

## Observations and gates

The baseline smoke used a fresh Linux Chromium browser window at 1440 × 1000 with the standalone worker. Its launch surface exposed 53 buttons to the accessibility tree. Two clicks navigated from launch to the story editor. The measured automated time from navigation through opening that editor was 875 ms, excluding browser startup and human thinking. The editor exposed New, Import and Save Fountain and produced no scene output at that point.

Retrieved and inspected actual prior films, including sample frames from Signed at 00:04 and Last Signal at 00:06. Signed shows front-facing portrait stand-ins with a visibly different rendering style from the furniture and background. Last Signal shows matching front-facing mechanical figures with limited body posing in a simple room. Their masters decode as 960 × 540 H.264 with AAC. The recordings and previous audits describe limitations beyond the sampled frames.

The new empty entry exposes eight buttons at the tested desktop viewport. An engineering browser run starts from that empty entry, enters title and story, previews/discards/applies an editable set, undoes/redoes it, asks Nevaeh for a lighting change, previews a cut and score, saves, renders, reopens, revises the light and renders again. The initial and revised five-second clips are technical proofs with an empty cast. Checks distinguish local render authorization from the browser client by verifying a request missing the local token is denied.

| Gate | Evidence or blocker |
| --- | --- |
| Local creative decisions, review and undo | Browser controls exercise the same LMMI commands as Nevaeh. Manual workbench operations retain their existing history behavior. |
| Editable save, revision and recovery | Editable native scene and a separate recovery copy use existing save/open. Automatic crash recovery is still absent in this path. |
| Full 30-second founder production | Open. This branch does not have a verified creator-facing path to two convincing independently authored characters with expressive bodies, feet grounded during motion and repeatable hand/prop contact. The mechanical fabrication and portrait-capable workbench are inadequate as evidence of that quality. Stock voice options and the quiet score demonstrate executable tools, with rich performance, sound design and film pacing still open. |
| Real novice trial | Open. UI automation measures actions and wall time. A human trial is required to assess comprehension and creative ease. |
| macOS Intel Big Sur runtime | Open. Shared workspace tested on Linux. A macOS compile or CI result has separate scope. |
| Owner integration approval | Open. Branch-only development. No merge, promotion, publication or release. |

Backend boundaries remain the existing signed desktop Cloud controller, authenticated capability discovery and local worker token/origin verification. The reset adds no backend permissions, publishing route or externally invoked synthesis provider. Native actor import, wardrobe and performance tools remain accessible through Studio tools. Facility-specific LTI/LSI/LRSI/LI adapters and validated experience retention are still separate integration work.

## v1.4 storyboard canvas

The Story workspace now opens on the scene-and-shot canvas. Its cards preview actual frames from the editable picture cut. A scene begins with one shot. Add another shot, select a frame to see it on the stage, and open the card details to change its framing, story beat or dialogue. Drag a card to change its place in the cut, or use the ordering buttons. Each change can be previewed and undone. The older form-based browser run above is historical evidence.

Cast and place connections use existing project assets. New shots inherit the visible cast and environment. Open **Cast and place** on a shot to select specific people or an empty stage. Changing a shared person or place updates each connected shot in playback and export. Dialogue attached on a card moves with that shot. Independent picture overlays, audio and other edits retain their own positions. The canvas guards cuts with gaps, rendered picture and advanced timing so a rearrangement cannot silently discard those edits. Those cuts remain available in Studio tools.

The v1.4 engineering run starts from an empty project, imports a geometric test asset through People, connects it to two shots, adds a spoken line, drags a shot, undoes and redoes that move, plays the scene, saves and renders. After reopening, it changes shared assets and verifies both linked shots change before re-rendering. Both renders are eight-second engineering clips. The test does not establish acting, spoken audio quality, physical interaction, novice usability or native macOS runtime acceptance.

## Repeat the engineering journey

On macOS, check out `studio/product-reset` and run:

    bash studio-desktop/macos/Build-Lightek-Studio.command

Choose **Tell a story**, enter a project name and click **Start creating**. Use **Add first scene** and **Add shot** to create two cards. Bring original artwork into People and choose a setting in Place. On each shot, open **Cast and place**, choose the shared setting and select the artwork. Apply each preview. Drag one card before the other, then play the scene. Save the editable project in Finish and render it locally. Reopen that project, change the setting, and play both shots before rendering again. To hear recorded dialogue, use **Review recording plan** in Performance after adding the lines.

Run `node studio-desktop/test/creative-canvas.mjs` for the canvas data checks. Run `node studio-desktop/test/product-reset.cjs` against the local Studio worker with FFmpeg and Playwright installed. Set `LTK_STUDIO_URL` to the worker URL, `LTK_TEST_OUTPUT` to an output directory, and `LTK_RECORD_WORKFLOW=1` to capture playback of the UI workflow.

## One desktop experience

The v1.1 destination adds contextual workspaces to the same window. **Create** stays local and carries the active project and creative decisions. **Publish** will begin with a locally saved export and a preview of the exact media/revision selected by the creator. The desktop will show the selected website and account together, request confirmation within that context, and keep confirmed publication distinct from the locally queued handoff. Returning to Create preserves the open project and edit position. **Run my business** and **Manage infrastructure** will use the same persistent workspace switch and scoped status panel, with no automatic action carried over from Create. Changing account or environment reselects the authorized destination and leaves the local project available.

The current Mac bridge bootstraps an authenticated environment and obtains a CSRF token. Its outbox scopes jobs by origin and authenticated account. Page reads and revision-checked updates use the existing desktop controller. Media preparation uses the existing PWA upload endpoint, and show bundles use the existing Studio upload endpoint. Those operations have different semantics from publishing a verified media revision to a chosen website. The existing Nevaeh execution contract and outbox receipt must be checked against ownership, request idempotency, current authorizations and live publication state before the Publish workspace can represent a completed release. Studio must keep queued, failed and backend-confirmed outcomes distinct. There are no new publication routes in this branch.

The first integration slice should use a development account and an owned development website, verify the selected media and preview, collect the explicit approval, and compare the confirmed receipt with the published record. The desktop must retain tenant boundaries and environment isolation. The Site remains authoritative for business objects, Dymond Bank for finance and Gatekeeper for infrastructure authorization. The creative mission precedes actual integrated publishing work.
