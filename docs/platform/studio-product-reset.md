# Lightek Studio Product Reset — engineering assignment

**Status:** authorized for branch development only; founder experience approval pending.
**Working branch:** `studio/product-reset`.
**Baseline:** `studio/standalone-desktop` at `ba202e6ded67d7c1178ad871369dfb7c24280f09`.
**Governing contract:** [The Lightek Studio Standard](lightek-studio-standard.md).

## Mission
Replace the frustrating, tool-first experience with a coherent creative-first product. Do not discard assets, useful native rendering/worker infrastructure or backend contracts gratuitously. This is a product reset, not a feature-list expansion, a skin, or an obligation to preserve every existing menu. Preserve the existing standalone branch as a reference and recovery point.

## Expanded founder direction: unified Lightek desktop

Design the product reset with the eventual Studio + Lightek Site desktop workspace in mind. Extend the accepted brand from the launch screen into a distinctive, coherent working experience. Before implementation, propose an original interaction language and navigation model with concrete examples of switching from creative production to publishing or business work while retaining project/account context. Treat this as an architecture requirement now, not a mandate to build every business feature before the first production is accepted.

Map the real backend APIs and identify environment-specific authentication, tenant access, project/media handoffs, publication approval and asynchronous status contracts. Document existing connections and missing capabilities; do not invent endpoints or bypass Gatekeeper, Dymond Bank or existing authorization. Preserve native/offline creation. The next integrated slice, after the first production obtains founder acceptance, should prove a real reviewed Studio-to-Lightek-Site workflow (e.g. export, select owned website, preview publication, explicit confirmation and verified receipt in development). Expand business workflows through the same original interface only after that slice is verified. No production publishing for acceptance testing.

## Founder correction: storyboard and procedural canvas

The presented Story screen with location/event text fields, a Save story button, tabs and a blank scene preview is not the desired creative experience. The founder wants visual storyboarding (the spatial composition and connected-flow principle of visual design tools) and procedural project construction (the composable dependency principle of node-based engines). Do not merely restyle the form, add tabs or hide the same questionnaire behind a canvas.

Design and implement an original Lightek canvas with editable visual story/scene/shot cards; direct create/connect/reorder/duplicate/delete; preview and play; coherent navigation across a story, scene and shot; and contextual dialogue/asset editing. Support procedural creative building blocks for at least cast, place, performance, camera/lighting and output, using typed relationships, actual dependency evaluation, revision/undo, persistent layout and meaningful validation. Distinguish ordered story flow and branching intent from graph dependency evaluation (not all story links are data dependencies). A linear film is valid; no requirement to make interactive branching part of the initial production. Do not force novices to build a low-level technical graph. A simple action or Nevaeh request can generate or update a graph that remains inspectable and editable.

Before asking for founder acceptance, demonstrate in the actual app that a creator can assemble a scene visually without a mandatory story form, connect a reusable character/place to two shots, alter one upstream property, observe the dependent preview/output change without losing unrelated authored decisions, reorder shots and play the sequence, save/reopen the canvas and undo/reapply a modification. Verify that the graph is not decorative and that Nevaeh uses the same operations. Include recorded interaction and tests in the first 30-second production evidence. Retain native performance constraints and the existing no-merge gate.

## Founder extension: production format library and narrative continuity

Design the canvas and canonical project format to support the production format, sequence and continuity requirements in Standard v1.3 from the start. Do not create a separate form wizard for every media type, nor require a creator to manually connect every procedural node. Template instantiation must create the real editable storyboard and production graph with semantic slots, timing and dependencies.

After the required first polished 30-second production earns founder acceptance, the next production-format acceptance slice must demonstrate:
- A new short two-episode series with a reusable show bible, recurring cast, explicit whole-episode time budgets, independent opening and closing productions, and episode-specific credits. The first episode has no default recap; the second includes an editable "Previously on [title]" from the first approved cut. Confirm the rendered durations include titles/recap/credits; show any timing deviation and let the creator resolve it deliberately.
- Independently author/edit title and credit sequences visually, preview their automatic placement in both episodes, update a shared version, and verify impact/pinned revisions and non-destructive override. Demonstrate save/reopen, undo and a previous approved cut unaffected.
- Author a feature/short-film format draft from an empty project, with editable sequence roles/acts and time budget; demonstrate that the scaffold differs meaningfully from the episodic format. Build a curated expandable library (including commercials, documentaries, music videos and promotional output) with tests proving templates are actual editable structures, not generic repeated placeholders.
- Generate and render an editable trailer draft from real approved footage. Supply source cuts/timecodes and a spoiler review list; prove tagged plot revelations, prohibited material and future/alternate episode content are excluded (including speech/audio and title metadata). Mark ambiguous candidates for owner review, provide revisions, and require approval before publishing. Do not claim subjective "best scenes" or spoiler safety as automatically certified.
- Fork a story at a chosen scene/revision into an alternate continuity and spin-off, reuse selected cast/location assets, change its story outcome/wardrobe, verify the original continuity and locked master remain intact, compare the divergent narrative/asset links and review changes before promotion. Show both narrative flow and procedural dependency behavior through the actual creative UI and Nevaeh operations.

Architect these now so the initial deliverable will not be a dead end. Keep the first 30-second production mission and existing founder review gates unchanged. Sequence subsequent engineering and acceptance rather than claiming full film/series/trailer capabilities from the initial prototype. Evidence must include rendered excerpts/cuts, real project state, editable assets and actual user-facing workflows, not a mockup or checklist.

## Founder extension: Story DNA and creative version-control operations

Use Standard v1.4's DNA-inspired narrative model to design the internal sequence/continuity contract and original visual interaction. Provide creator-language actions with optional technical terms (e.g. Explore an alternative, Bring this scene into another story, Update this storyline from the latest canon). Do not require knowledge of Git or expose Git as the project data model. Reuse existing revision/graph engineering only where it meets the contract.

Add a focused acceptance exercise in the subsequent production-format slice (not a replacement for the first polished production):
- Define a new universe with rules, traceable character relationships, locations and events; establish a shared history and two productions in the same continuity. Render/preview their actual story excerpts. Prove chronology and editorial order can differ (e.g. a flashback).
- Fork at a selected event, branch alternatives and spin-off, and compare shared ancestry, state differences and causal consequences. Introduce a contradiction on one branch and show a clear review/intentional-exception workflow rather than silently changing another branch.
- Cherry-pick a selected scene/event or approved shot into another storyline/trailer, disclose dependencies/provenance and reject restricted or incompatible source material until reviewed. Preserve unrelated edits and the original cut.
- Rebase an alternate development branch onto an updated approved baseline; show a real conflict and explicit resolution; merge compatible selected changes only after creative review, restore a prior revision without destructive rewriting. Verify all prior pinned/locked deliverables and branch histories remain intact.
- Exercise LSI-assisted sequence/continuity checks with deterministic known fixtures; label uncertainty and distinguish intentional divergence from missing evidence. Exercise LMMI's proposed edits through the same real typed project operations as visual controls. No fictitious biological sequencing, fabricated creative decisions, or claim of actual preview/render if unavailable.
- Retain immutable source revisions, scenario inputs, graph snapshots, actual UI recording, tests and evidence of the changed production. Record founder acceptance separately. No merge or release authorization is granted by this assignment.

## Phase A — diagnose and design
- Read repository and Studio instructions, existing LMMI, AppKit UI, project format, local worker, rendering, voice, animation, editorial and backend contracts. Run the current product, create a fresh project and record where a novice gets stuck. Review the actual Mission 001/002 outputs and known defects using available source and playback evidence; never claim to have viewed unavailable assets.
- Record workflow inventory: keep/rework/retire criteria, dependencies, risks, migration and rollback. Document a baseline journey (time, clicks/decisions, manual technical operations, errors and output). Do not count engineering commits as customer value.
- Design the new journey as a creative experience before implementing UI. Show a clickable or working prototype with original visual design and coherent hierarchy; do not merely rearrange existing technical panels or copy commercial software. Follow branding already accepted by founder.
- Provide a clean empty-project entry; objectives and next actions, preview, editable creative decisions and understandable errors. Make advanced tools discoverable but optional. No competing editor windows or mode confusion for basic creation.

## Phase B — connect the actual production pipeline
- Reuse real typed interfaces to LMMI and local production operations. Create a single source of truth for project state. Guided controls and Nevaeh must manipulate the same editable project with revision checking and undo.
- Cover narrative, cast/character construction (anatomy, facial components, clothing, materials, editable rig), world/props, performance (body movement, contact, expression, lip-sync), camera/lighting, voice/music/sound, editorial and render/QA. LMMI should reason with these operations, not only list capabilities or generate instructions for the user.
- Cooperate with existing LTI for resources, LSI for physics/optics/acoustics/materials, LRSI for bounded improvement, LI for reviewed knowledge, and experiential receipts. Where absent, report a gap and implement a verifiable contract rather than a mock or claim. Do not weaken Gatekeeper or backend authority. No external service dependencies hidden in the acceptance path.
- Make previews and render jobs recoverable with progress, cancellation and meaningful failure reasons. Keep local Intel Big Sur support; document what is genuinely validated versus other-platform-only results.

## Phase C — first acceptance production
From an empty project, through actual user-facing Studio controls:
1. Create two **new** original characters, with distinct readable silhouettes, convincing faces, wardrobe, and editable components. Do not rely on Havic/Nevaeh stand-ins, bundled demo cast or a preconstructed production.
2. Create a new environment and story with a natural character interaction, including physical contact (e.g. interacting with a prop or sitting), movement, dialogue and expressive reactions. Use original or appropriately licensed assets.
3. Direct the performance, compose intentional shots and lighting, generate/record appropriate sound, and edit to a roughly 30-second scene. Provide natural dialogue with synchronized mouth motion and intentional audio balance.
4. Render an actual playable master and inspect the full clip visually and audibly. Assess visual coherence, framing, character expression, contact, motion, temporal artifacts, lip-sync, dialogue, lighting, materials, editor pacing and audio. Retain evidence and fix material defects before asking for approval.
5. Reopen the editable project in Studio, make a meaningful change (e.g. wardrobe, dialogue or camera), preview and re-export without corrupting prior work. Prove save/reopen, revision/undo and recovery.
6. Repeat the primary creation journey using a beginner-friendly visual workflow and Nevaeh-assisted workflow, with the same real operations. Record setup requirements, wall-clock duration by stage, user actions, required technical intervention, errors/recovery and export settings. No hard-coded scripted shortcuts that bypass the UI to create the acceptance video.

Do not declare creator/founder usability proven without a real user trial. Do not present stills, technical renders, animation with placeholder quality or passing tests as artistic acceptance. Distinguish measurable checks from subjective judgment. If the 30-second mission is blocked by absent engine capabilities, implement the necessary capabilities or explicitly report the blocker; do not substitute another low-quality demo.

## Deliverables and gates
- Reset design/workflow rationale and baseline comparison.
- Working implementation on reset branch, original native project(s), final rendered MP4(s), workflow recording, repeatable test instructions and evidence manifest with commit/version, dependencies, asset provenance, real timings, limitations and defect list.
- Automated regression and authorization tests; actual fresh-project UI acceptance; native Intel Big Sur install/playback/edit/export evidence (founder's Mac may be required, do not falsely claim access).
- **Owner review:** provide exact branch/commit and simple install/run instructions, playable outputs, a guided hands-on session and an honest before/after evaluation. Invite Marlon to create and modify content himself. Record his explicit approval or rejection of that specific revision. Rejection requires revision, not argument.
- Keep all changes on `studio/product-reset` (or clearly subordinate experiment branches) until owner review. A draft PR may target standalone for comparison only. No merge, promotion, deployment, publishing, release, auto-merge, or replacing existing standalone distribution before explicit founder experience approval and normal release gates. Do not treat approval of this assignment as approval of the delivered product.

## Founder amendment — W8 engine priority (December 18, 2026)

The eight launcher labels and IDs remain stable; navigation numbering is not an engineering dependency order. Finish the shared W1 visual architecture (template selection, canonical composition graph, story canvas, timeline, preview, undo and save/reopen). Prioritize LMMI/W8 engine development now on an isolated experiment branch, in parallel with outstanding W1 remediation where dependencies allow. This does not grant founder acceptance of W1 or permission to merge.

After review of the shared W1 architecture, make W8 the next focused production workflow; develop W2/W3 character, environment, lighting and performance capabilities and W7 effects as required for an original W4 music video. Then return to full W1 cinematic/episodic acceptance, followed by the remaining workflow gates. The original polished 30-second W1 and production-format deliverables remain required; engine studies do not substitute for them. Review each actual experience and output with the founder. Do not merge, promote or release without explicit approval.

See [LMMI music and audio engineering mission](../../studio-desktop/docs/lmmi-music-audio-roadmap.md) for the shared engine contract, original voice and full-record production requirements and evidence gates.

## Founder amendment — LMMI engineering standard
Adopt the [LMMI Standard v1.0](lmmi-standard.md) and [Mission 001](../../studio-desktop/docs/lmmi-mission-001.md). Treat LMMI as an independent native intelligence with verifiable capability contracts shared across all workflows, not a set of Studio panels. Existing W1, branch and owner acceptance gates remain binding.

## Execution cadence
Work in verified increments, address root causes, and continue until the relevant acceptance gate or a real blocker. Do not add unrelated tools just because they are technically interesting. The first complete polished experience is the priority; enlarge scope only after acceptance.
