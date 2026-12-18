# LIGHTEK STUDIO — visual product reset handoff

**Status: founder review candidate, not permission to merge, release, deploy or publish.**
This is a screen-level implementation brief for the approved Studio direction (v1.1–v1.4). It supplements existing standards; an engineering demo is not founder acceptance. Use this alongside the prior product-reset standards, not in place of working code.

## 1. The screen that must replace the current default experience

![Creative workspace](workspace.svg)

The reference illustrates layout, hierarchy and interactions, not final art quality. Use the existing actual Lightek/Gatekeeper artwork, typography and startup identity; maintain that quality throughout. The illustrated thumbnails depict fictional sample shots, not engine outputs or acceptable final character art. Do not ship the diagrams as the UI or fake rendered thumbnails.

The current recording shows a form-led People/Finish workspace, an orange motion marker, simple sets and render progress. The existing docs correctly describe the geometry clips as technical proof. Do not call this a creative product reset.

- First-run: choose creative intention and format, name project; open the canvas immediately. Empty state shows one clear create action, not fields. Directly create scene, drag in cast and world, add shots, play.
- Default workspace: visual story cards with camera thumbnails generated from the actual current scene revision; pan/zoom, selection, drag/reorder, connect, branch, context actions, keyboard alternative and undo/redo. A real preview stays visible, and the cut updates from the scene structure. A blank project must remain genuinely empty until creator adds content.
- Persistent project identity and Create / Business / Cloud workspace switch. Keep publishing within authorized business services, and preserve current project, selection and playhead on navigation.
- Context-appropriate inspector, not a mandatory tab wizard. Direct manipulation first; precise inspector controls available on demand. Beginner path never requires editing JSON, a terminal, a node schema or professional vocabulary.
- Nevaeh is contextual: selects/creates/edits the same objects as the creator, reports actual limits, previews changes and permits apply/discard/undo. Show real commands and results, not scripted simulated assistant output.

## 2. Functional visual composition

![Composition graph](composition.svg)

Use native editable project data as the source of truth. Nodes are typed references (cast, rig/wardrobe, set, props, light, camera, performance, dialogue, sound and cut); links have actual dependency semantics. Share the same revision between canvas, graph, viewport, editor, LMMI and export. Do not implement disconnected demo state. Dependency edit scopes: shared asset, branch override, scene override, shot override. Show affected shots before applying. Invalid connection/type/cycle and missing assets must fail safely; pin reproducible revisions, track invalidations, preserve overrides. Use existing functional render, audio, asset and history systems where sound. No required Blender knowledge or external hosted generation.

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
