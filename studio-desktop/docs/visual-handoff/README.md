# LIGHTEK STUDIO — visual product reset handoff

**Status: founder review candidate, not permission to merge, release, deploy or publish.**
This is a screen-level implementation brief for the approved Studio direction (v1.1–v1.4). It supplements existing standards; an engineering demo is not founder acceptance. Use this alongside the prior product-reset standards, not in place of working code.

## Founder-approved launcher and sequential workflow implementation

Follow [Workflow-by-workflow acceptance](workflow-acceptance.md). The founder approved the 10:27 AM launcher screenshot's visual identity and UX direction, not all functional workflows or release. Preserve that baseline. Complete and obtain founder experience review for W1–W8 one by one before broad Universal IDE authoring expansion. Existing A0/A0.1 requirements remain; build on actual existing functionality.

## 0. Founder correction — template-first creation (2026-12-18)

The 77-second recording `Screen Recording 2026-12-18 at 9.29.59 AM.mov` shows the approved branded start, a creative objective dropdown at 8s, project name entered at 16s, an empty Story canvas at 20s, a blank thumbnail and four-second shot at 35s, and composition/settings controls with a blank preview at 50–65s. The edit timeline is still blank at 71s. The canvas work is useful but the beginner journey is rejected: the first creative decision immediately transfers production setup back to the user.

Keep the branded initial experience. Replace the Story-to-empty-canvas default with:

```mermaid
flowchart LR
  A[Visual multimedia workflow entrances] --> B[Browse selected workflow production packs]
  B --> C[Preview a real editable production pack]
  C --> D[Name project / choose episode if relevant]
  D --> E[LMMI builds linked project and sequences]
  E --> F[Canvas with working shots, preview and editable cut]
  B --> G[Start from scratch — explicit option]
  G --> H[Empty canvas]
```

**Template selection is a core creative capability, not a settings form.** Show a visual, browsable gallery for the selected objective; e.g. Story: episodic series, feature film, animated short, documentary, limited series and alternate anthology. Music, advertisements, characters, sets and other objectives get their own suitable packages rather than forcing a Story template. Each card shows actual representative preview (from a validated original or licensed pack, explicitly labelled), format/runtime range, included sequences, editable assets and readiness. Provide a useful default, search/filter when needed, and a deliberate blank-project option. No empty project name requirement before browsing. No automatic production spending or publication.

A production pack is a versioned recipe with canonical editable graph entities, narrative and shot structure, reusable opening/closing sequence references, sound and title timing, camera/lighting and composition defaults, asset provenance and dependency validation. For series, episode 1 includes opening/closing; later episodes offer a previous-episode recap using available authorized source material; show missing recap material honestly. Provide a full editable runtime budget and preserve explicit user edits. A film uses film structure; other formats are distinct. LMMI proposes and composes the relationships, LTI supports graph/dependency integrity, LSI supports physical constraints. Instantiate a real local project in one undoable transaction; no fake preview, no static flattened video disguised as editable production, and no mandatory manual node wiring. Preview and editing use the same actual graph and media pipeline. Where no quality assets or execution capability exist, display what is unavailable and the next useful choice; never claim production quality from a placeholder.

**Acceptance gate A0 (before further broad tooling work):** starting from the approved branded launch, choose Story; browse at least three independently meaningful, functional production packs (series, film, short); preview actual media from each; choose a series, supply only necessary project identification, and open an immediately playable editable production pack with coherent shot cards, linked cast/world/camera/audio, opening/closing and explicit runtime. Modify a shot and preview the actual updated cut; undo/save/reopen. Create episode two with an actual reviewed recap or an honest blocked recap; prove episode one remains unchanged. Repeat with film and explicit blank project. Record number of mandatory decisions, user corrections, time to first useful preview and real output quality; founder reviews the actual Mac experience. Keep the original empty canvas test as the expert/blank route, not the default. Do not merge the product reset without founder experience approval.

Nevaeh is the stable intent/typed-operation boundary; LMMI's template internals and other intelligence engines evolve behind compatible contracts. The visual tool uses the same canonical operation model, including efficient local direct manipulation, and does not depend on private engine implementation details. Every increase in sophistication must relieve a corresponding user burden or improve creative freedom. Do not redesign the launch unnecessarily.

### A0.1 — Replace the dropdown with the multimedia workflow entrance

![Multimedia workflow entrance layout](workflow-launcher.svg)

Founder clarification, 2026-12-18, screenshot at 9:46 AM: the approved Gatekeeper artwork and opening brand identity remain visible. The opposite panel currently contains a creative-objective dropdown, project-name field and Start creating button. Replace those controls with immediately visible, large clickable illustrated workflow entrances; expand the chooser panel responsively if required to give each entrance room. Keep Open a project and optional Start from scratch. Do not require naming a project, clicking a redundant Start button, or choosing "Tell a story" before the user sees workflows.

Recover the previously agreed eight creative objectives and present them as coherent studios/workflow entrances, not eight separate applications. Display names below are proposed concise names; the founder may refine them. Select one entrance to navigate directly to its own full production-pack gallery (previews, formats, editable contents, durations where relevant, and explicit readiness); then select a pack to instantiate an actual editable project. No second generic objective selector and no generic empty Story canvas as the default.

| Visual entrance | Examples of production packs | Initial workspace after selecting a pack |
| --- | --- | --- |
| Film & Television | Feature film, episodic series, limited series, animated short, alternate anthology | Connected narrative, scenes, shots, cut, titles/recaps/credits |
| Characters | Original 2D/2.5D character, rigged character, wardrobe collection | Character design, reference and editable construction, performance |
| Worlds & Environments | Interior set, exterior location, world/scene collection | Editable environment, lighting, props and spatial composition |
| Music Videos | Performance, narrative, lyric/music visualization | Audio-linked visual scenes, shot timing, editorial cut |
| Commercials | Product spot, campaign promotion, social ad | Product/story beats, brand/title assets, duration, deliverables |
| Documentaries | Interview, narrated essay, episodic documentary | Research/source notes, narration, interview/coverage, chapters |
| Visual Effects | Title animation, compositing, procedural motion | Editable effect graph and real playback |
| Music & Audio | Song, score, voice recording, soundtrack | Editable audio session, tracks, timing and mix |

All are LMMI workflows using the same project identity, reusable assets, native operation contracts and extensible production graph. Cross-workspace reuse must be possible (e.g., character in film, soundtrack from audio, trailer from completed episode). Preserve visibility of real installed capability; a card for an unsupported production must explain what is unavailable instead of manufacturing a result. Artwork in this layout reference is deliberately symbolic; use existing actual Gatekeeper illustration, and high-quality authentic visual examples for workflow entrances and packs in the built app. Do not ship this SVG as the actual UI.

Acceptance: record the actual Mac app launch with all eight visible or discoverable through a responsive visual gallery, no objective dropdown; select Film & Television, Music & Audio and at least one other entrance and demonstrate materially different template galleries and relevant editable working outputs for supported packs. Back navigation preserves choice; cancel does not create a project; no data or existing project is overwritten. Use A0's real playable pack and founder approval checks. If packs are not ready, document the exact gap, not an invented preview. Never merge on the strength of screenshots alone.

The [A0 review workflow and evidence scope](a0-evidence.md) describe the implemented packs and the remaining founder decision.

## 1. The screen that must replace the current default experience

![Creative workspace](workspace.svg)

The reference illustrates layout, hierarchy and interactions, not final art quality. Use the existing actual Lightek/Gatekeeper artwork, typography and startup identity; maintain that quality throughout. The illustrated thumbnails depict fictional sample shots, not engine outputs or acceptable final character art. Do not ship the diagrams as the UI or fake rendered thumbnails.

The current recording shows a form-led People/Finish workspace, an orange motion marker, simple sets and render progress. The existing docs correctly describe the geometry clips as technical proof. Do not call this a creative product reset.

- First-run: choose creative intention, browse and preview production packs, choose format, name project, and open a populated editable canvas. Explicit blank projects show one clear create action, not fields. Directly create scene, drag in cast and world, add shots, play. See gate A0 above.
- Default workspace: visual story cards with camera thumbnails generated from the actual current scene revision; pan/zoom, selection, drag/reorder, connect, branch, context actions, keyboard alternative and undo/redo. A real preview stays visible, and the cut updates from the scene structure. A blank project must remain genuinely empty until creator adds content.
- Persistent project identity and Create / Business / Cloud workspace switch. Keep publishing within authorized business services, and preserve current project, selection and playhead on navigation.
- Context-appropriate inspector, not a mandatory tab wizard. Direct manipulation first; precise inspector controls available on demand. Beginner path never requires editing JSON, a terminal, a node schema or professional vocabulary.
- Nevaeh is contextual: selects/creates/edits the same objects as the creator, reports actual limits, previews changes and permits apply/discard/undo. Show real commands and results, not scripted simulated assistant output.

## 2. Functional visual composition

![Composition graph](composition.svg)

Use native editable project data as the source of truth. Nodes are typed references (cast, rig/wardrobe, set, props, light, camera, performance, dialogue, sound and cut); links have actual dependency semantics. Share the same revision between canvas, graph, viewport, editor, LMMI and export. Do not implement disconnected demo state. Dependency edit scopes: shared asset, branch override, scene override, shot override. Show affected shots before applying. Invalid connection/type/cycle and missing assets must fail safely; pin reproducible revisions, track invalidations, preserve overrides. Use existing functional render, audio, asset and history systems where sound. No required Blender knowledge or external hosted generation.

### Universal IDE expansion — visual programming and composition across every workspace

Follow the founder-approved [Universal IDE visual composition handoff](universal-composition.md) for three additional screen references, shared graph/behavior/timeline semantics, domain-specific templates and cross-domain acceptance. Preserve the prior A0/A0.1 and founder-approval gates; do not interpret the expanded scope as authorization to merge or deploy.

## 3. Universe DNA and creative versioning

![Story DNA](story-dna.svg)

Implement stable IDs and versioned semantic entities: universe, branch, event, relation, character state, location, scene, shot, work, episode, asset and release. Model causal links and canon scope, not only scene order. LSI models consequences using explicit fictional rules, LTI models graph/version/dependency mechanics, LMMI proposes alternate narrative and creative revisions. Native reasoning is the foundation; optional models are tools, never necessary for deterministic operations.

- Fork from a selected event or revision without mutating canon. Compare changes by meaningful story/asset differences.
- Rebase a branch on newer canon with conflict detection; cherry-pick a selected event/scene/asset change with dependency validation; merge only selected reviewed changes. No silent conflict resolution or loss. Retain parent revisions and undo.
- Separate chronological (world event order), narrative (audience order), production (work/render order) and release (distribution order). Reordering one never rewrites another.
- Example: Nerd Gang alternate dream episode where Havic never becomes CEO. Show impacted people/events and alternate consequences; preview, render and save separately. Canon remains unchanged. Support future spinoff reuse.

## 4. Production formatting and reusable sequence creators

![Production format](production.svg)

Create versioned editable templates for series, films/short films, documentaries, ads/promos, music videos and configurable custom work. Show the full runtime budget from the start. Series episode one defaults to opening and closing; subsequent episodes default to recap, opening and closing. The illustration is one editable schedule, not rigid defaults. Support creator overrides and correct sequence insertion; prevent double credits and silent runtime drift. Opening ident, closing credits, recaps and trailers are separate projects/sequence assets, editable and referenced by revision. Use visual title cards, typography, timing, transitions, audio and preview. LMMI can propose a compelling trailer from allowed source shots, exclude spoilers via tagged reveals and creator constraints, and provide an independent editable cut before publication. Never claim an artistic or spoiler-free guarantee without creator review.

## 5. One Lightek ecosystem, not two products

Native local-first creative work, on Intel Big Sur first; existing native worker, adaptive preview and local render. Keep the launcher, brand, document compatibility and functioning engineering. Test on actual target Mac; no assumption that Linux/Chromium automation establishes Mac behavior. Keep Windows parity a later phase. Existing Site backend remains canonical for account, media, CMS, members, commerce and related business objects. Reuse existing authenticated, scoped, environment-specific APIs. Gatekeeper remains infrastructure policy authority; Dymond Bank remains finance authority. Show signed-in account, environment and destination when relevant. Explicit approval and actual confirmed receipts before any externally visible publish, financial action or infrastructure execution. No new permissions, production tokens or deployment during this assignment. Native-only testing with Ollama stopped, not merely model-selection UI.

## 6. Implementation and evidence gates

Work from current `studio/product-reset`; isolate additional feature branches as necessary. Do not merge into develop, standalone-desktop, staging, release or main without explicit founder approval of actual experience. Never reset or delete existing work. Run existing tests; preserve working native functionality. First identify code, data paths and migration risks. Update the official standard and preserve earlier commitments. Build vertical slices, not batches of isolated placeholder panels.

| Gate | Actual acceptance evidence |
| --- | --- |
| A. Canvas-first experience | Unedited screen recording starting at launch through fresh project, directly adding and connecting multiple scene/shot cards in the default workspace, rearranging, previewing, undoing, saving/reopening. UI must visibly follow reference hierarchy and Lightek branding. |
| B. Functional composition | Share cast and world across two shots; change wardrobe and lighting through a visual graph, show affected shot thumbnails and live playback change, undo, export and compare frames. Invalid connections fail visibly. |
| C. Original production | Create from empty project, two new convincing original characters (not markers, capsules, stand-ins or pre-rendered clip), distinct wardrobe, convincing environments, grounded motion, expressive performance and intelligible synced audio. Produce an original coherent >=30-second finished scene and project. Review artistic quality separately from machine tests. |
| D. Universe DNA | Create a small original universe and two episodes, fork alternate causality, inspect impacts and conflicts, selectively reuse a scene, demonstrate preservation of canon and four independent timelines before and after reopening. |
| E. Templates and trailer | Author opening and closing sequences separately, use them in two episodes, insert recap only where configured, validate duration, create spoiler-constrained independent trailer, preview and export. Show real editable projects and generated media. |
| F. Unified desktop | Navigate Create to authorized Site business workspace and back with retained state; demonstrate dev environment and real authenticated APIs; publishing review only unless separately approved. |
| G. User/target acceptance | Founder uses actual Mac build, no developer intervention or terminal while authoring; record completion time, pain points, failures, and requested improvements; compare documented quality targets with actual output. Founder gives explicit product approval, not inferred from tests. |

Send screenshot at each major workspace, real interactive build, exact commit/branch, reproducible build/run instructions, unedited workflow recordings, editable source project files, rendered media, tests and a matrix of implemented/partial/missing gates. Distinguish fixture data, simulated actions, local render, actual Mac runtime and real backend receipts. Do not use the sample drawings in this handoff as produced footage. Do not return another primitive stand-in render as product acceptance.

**Powerful infrastructure. Simple by design. It's Lightek or it's nothing.**
