# The Lightek Studio Standard
Version 1.5 | Adopted December 18, 2026 by founder direction

**Engineered by engineers. Designed for creatives. Accessible to everyone.**

**Powerful by engineering. Simple by design.**

## Purpose
Lightek Studio exists to turn creative intentions into excellent original multimedia productions. It is not a collection of existing multimedia applications in one interface. A creative person should not need to become a software engineer, 3D technician, sound engineer or professional editor before they can create.

## Product destination: one Lightek desktop experience

Lightek Studio is the unified desktop entry point for the user's creative and business work across Studio and Lightek Site. It must eventually let a user create, manage, distribute and operate their work from one application, without bouncing between unrelated products or manually transferring files. The website remains available as a complementary access surface; the desktop does not replace the authoritative backend or create parallel business records.

The existing logo, Gatekeeper artwork and launch experience establish the creative tone. Carry that identity into the actual workspace: a distinctive Lightek visual language, typography, navigation, interaction, feedback and transitions, with consistent identity across creative and business domains. Branding is not merely a splash screen or an icon. Create an original interaction model rather than assembling familiar editors' layouts. Visual originality does not excuse poor accessibility or misleading controls; preserve useful platform conventions where they benefit users.

Organize the experience around outcomes and contextual workspaces (for example Create, Publish, Run my business and Manage infrastructure), not a mandatory wall of menus. Nevaeh is a shared collaborator with context-appropriate native intelligence and explicitly authorized actions. Local creation must continue when backend access is unavailable; account operations must accurately disclose offline, queued, failed and confirmed states. No invented synchronization or financial records.

Creative production stays local-first and editable. Lightek Site's existing services, tenant isolation, designated API endpoints and authorization remain authoritative for websites, hosting, commerce, accounts, collaboration and publication. Dymond Bank remains the payment/financial authority; Gatekeeper remains the infrastructure and policy boundary. Reuse existing backend domain contracts, avoid duplicate implementations, never embed privileged credentials, and keep development, staging and production endpoints and sessions separated. High-impact actions require the applicable explicit approvals. Native business screens must not merely wrap the whole web dashboard and call that product integration.

This destination is a staged product architecture, not a claim of existing feature parity. The first acceptance production remains the priority; after founder acceptance, extend the same approved experience to progressively integrated business journeys.

## Canvas-first creative interaction

The founder rejected the form-led Story experience (separate text fields for where a story happens and what happens, followed by a save button and blank preview). Simplifying a questionnaire is not the same as simplifying creation.

Make the creative workspace a live, visual composition surface rather than a mandatory sequential form. A story is assembled using directly editable scene/shot/beat cards, visual previews, links and branches; creators can arrange, connect, navigate, revise and play a sequence. Text remains valuable for writing dialogue and narrative, but should belong to the creative object being edited, not a wall of data-entry fields.

Support a procedural project graph underlying the creative surface: reusable characters, places, props, performances, camera, lighting, audio and output operations are connected by typed relationships. A creator can reuse a character across shots, change an upstream asset and preview dependent results, inspect the impact, and undo changes. Distinguish story sequence/branching from evaluation dependencies; reject invalid dependency cycles or incompatible connections, preserve authored overrides and allow explicit graph revisions. A connection must affect actual project state or production behavior, not merely draw a line. Graphs and storyboards are synchronized views of the same canonical project, not separate disconnected editors.

Offer direct manipulation, drag/drop, keyboard-accessible alternatives, meaningful previews, zoom/pan and contextual controls. Reveal low-level procedural internals when desired; a beginner should manipulate intelligible creative building blocks rather than learn shader or rig terminology. Nevaeh and LMMI can compose, explain, review and modify the same graph with explicit revision/undo and existing authorization. Do not copy Xcode, Figma, Blender or another commercial interface; adopt the useful visual composition principle in an original Lightek interaction language. Retain technical inspectors for appropriate fine tuning.

## Production formats, reusable sequences and narrative universes

LMMI must understand the type of production and help structure it before the creator begins. Supply a curated, editable, versioned library of production format templates for episodic series, feature and short films, documentaries, commercials, music videos, trailers and other supported output types. A format is a functional production scaffold (sequence roles, timing, deliverables, dependencies and review rules), not a cosmetic theme, a premade story or a mandatory rigid formula. Creators can start from a format, customize it, create their own reusable format or work freely. Never confuse a template draft with finished creative work.

**Series:** maintain an interconnected show bible, seasons, episodes, recurring cast/locations, continuity, series identity and editable runtime budgets. The default premiere has opening and closing credits. Subsequent episodes add a "Previously on [show]" recap drawn from the approved earlier story material, plus opening and closing credits. Recap, cold open, titles, acts, credits and tags are configurable and reorderable. Total runtime includes every segment, not only narrative scenes. Give creators a visible breakdown and warn when over/under budget; do not silently cut dialogue or credits. Support episode-specific credits/overrides and deliberate reuse of reviewed theme assets.

**Films and other formats:** provide meaningful defaults appropriate to the medium, e.g. premise/acts/scenes/title and closing credits for films; source/evidence and narration slots for documentaries; message/product/CTA and duration for commercials; audio/performance/edit beats for music videos. Allow experimental forms without enforcing a single storytelling structure or restricting creativity.

**Independent sequence creator:** opening titles, theme sequences, end credits, recaps, stingers, logos and promotional sequences are first-class editable productions that can be built independently with the same visual storyboard, procedural graph, animation, audio, preview and render tools as any other scene. Maintain stable IDs, version references, editable title/credit fields, timing and audio; allow reusable assets to be inserted at semantic format slots, previewed in context and replaced or overridden at episode/film level. Never silently overwrite a locked or published master; propagate changes through reviewed revisions and preserve previous versions. Credit actual contributors and rights/attribution, not invented names.

**Recap and trailer intelligence:** LMMI should propose engaging, contextually coherent excerpts from the actual approved cuts, using narrative beat metadata, visual/audio quality, continuity and creator-supplied constraints. Recaps only draw from the authorized earlier episodes in the chosen continuity (including optional earlier-than-previous episode context); trailers default to spoiler-safe selection from approved promotional material or explicitly permitted scenes. Mark plot revelations, outcomes and context-dependent spoilers, including dialogue/audio, titles and imagery; exclude uncertain or restricted material until reviewed. Generate an editable cut with source timecodes, reasons, lengths, cue/audio transitions and a reviewable candidate. Never promise automatic spoiler detection is perfect, accidentally expose unpublished episodes/alternate continuities, publish without authorization, or invent source footage. Provide alternate cuts/lengths and allow user adjustments.

**Narrative universes:** treat stories, series, seasons, episodes, scenes, characters and continuity as linked, reusable creative objects. Support explicit alternate storyline forks, canon/alternate continuity labels, what-if scenarios, spin-offs and controlled reuse of source scenes/assets. A fork retains provenance and starts from a chosen revision; branch-specific story facts, character states and overrides remain isolated. Shared asset inheritance is explicit: preview dependency impact, pin or update a revision intentionally, avoid unintended changes across continuities or previously approved cuts. Compare branches, explore alternatives without flattening the original, and promote/merge story changes only as an explicit creative decision with conflicts surfaced. Separate narrative branching (story choices) from technical production dependencies (evaluation graph); neither should destroy independent editable project state.

## Story DNA and creative version control

Founder direction: a universe is a connected, evolving narrative system, not an arbitrary collection of productions. Introduce a **DNA-inspired narrative sequence model (Story DNA)**. This is a computational metaphor for fiction and continuity, not biological DNA sequencing or a claim that a DNA algorithm proves artistic quality.

Represent the universe's foundational facts, rules, characters, relationships, places and events as identifiable, versioned creative objects. An event contains participants, time/interval, location, prerequisite facts/events, affected character/world state, consequences, source revision and visibility/spoiler constraints. A continuity branch has explicit ancestry, ordered events and causal dependency relationships; support concurrent events, uncertain dates, flashbacks and different perspectives. Keep in-world chronology, editorial presentation order, publication order and production dependency graphs distinct. Do not require all stories to lie on one linear timeline. Show a human-readable sequence/relationship canvas with drill-down, not genetic notation or Git commands as the default experience.

LTI supplies reliable versioning, dependency resolution and integrity; LSI contributes sequence-inspired comparison, alignment and state/causal-consistency techniques where independently validated; LMMI applies narrative context, editorial judgment and production operations; LI supplies reviewed knowledge where relevant. Nevaeh coordinates explicit, previewable operations against the same canonical project. Scientific methods are computational tools, not replacements for creative judgment. Contradictions, unknown facts and intentional exceptions must have distinct states.

Support these original, approachable creative operations (technical names optional):
- **Fork:** create a new independent continuity/project from a precise event or revision, retain ancestry and selected reusable assets, never rewrite original canon.
- **Branch:** explore alternative events or creative edits, preserving the parent and branch-specific facts and overrides.
- **Compare:** inspect common ancestry, sequence/relationship differences, downstream consequences and conflicts in context.
- **Cherry-pick:** selectively adopt an event, shot, sequence or production edit into a different branch or trailer with its provenance, required context/dependencies, rights and spoiler restrictions; preview what will be copied, linked or excluded and surface incompatible dependencies.
- **Rebase:** replay selected authored changes on a newer reviewed creative baseline; preview conflicts and impacted events; create a new revision with traceable ancestry. Do not silently rewrite shared history, overwrite existing cuts or automatically resolve incompatible story facts.
- **Merge:** reconcile reviewed compatible changes explicitly, using common ancestry and conflict review; preserve original branches and revision references. A canon promotion requires an intentional creator decision.
- **Restore:** reopen or restore a prior revision without destructive history loss, separately from deleting or unpublishing anything.

Make crossovers, successive series, spin-offs, trailers, alternate timelines, and retellings reference the same underlying universe where appropriate. A promotional cut references approved source footage and its narrative lineage without changing canon. A new series can inherit approved world events and carry forward characters and relationships while forming its own story. Allow a creator to deliberately diverge from established continuity; identify the divergence and avoid accidental propagation. Shared assets may be pinned or reviewed for update, not implied to be globally mutable. Never automatically publish, promote a canon change, or overwrite a locked master. Retain provenance, revisions, access checks, and reversible approvals.

## LMMI engineering standard

The [Lightek Multimedia Intelligence Standard v1.0](lmmi-standard.md) governs all multimedia capabilities throughout the ecosystem. [Mission 001 — Original Digital Artist Production](../../studio-desktop/docs/lmmi-mission-001.md) establishes the initial reusable engine acceptance gates.

## LMMI music-first production engineering

The founder approved prioritizing the W8 Music & Audio engine after the shared W1 composition foundation, rather than treating W8 as the final engineering stage. Use original songs and digital artists, then their music videos, to prove reusable vocal, musical, performance, character, lighting and compositing capabilities before full film and television production. This changes engineering priority, not launcher numbering or approval requirements. See the [LMMI music and audio mission](../../studio-desktop/docs/lmmi-music-audio-roadmap.md).

## Non-negotiable product rules
1. Start with the creative objective, not technical tools, panels, templates or implementation terminology. Offer an understandable next action, immediate feedback and a clear finished state.
2. Favor direct manipulation, previews and progressive disclosure. Advanced controls must remain available, but never be mandatory for the ordinary creative journey. Use original, coherent interface design; do not reproduce another proprietary application's interface.
3. Make Nevaeh a creative collaborator and LMMI the multimedia reasoning/orchestration layer beneath the interface. Visual controls and Nevaeh should call the same real, typed, authorized production operations. No chat-only claims or fabricated results.
4. Preserve editable project state, author intent, originals, ownership and explicit review. Support undo/revisions, save/reopen and recovery. Never silently replace user work or publish content.
5. Keep technically sophisticated character, environment, motion, audio, camera, editing and rendering systems beneath an accessible experience. Reuse working engineering when justified, replace it where evidence shows it inadequate. Native/local-first; no mandatory Ollama, remote inference, Blender or external image/video generation service for the core acceptance journey. Disclose dependencies and limitations; do not claim native support for an unavailable backend.
6. Treat realistic, convincing visual and audible results as product requirements, not optional polish. Use original or rights-cleared assets. Preserve coherent aesthetics, character and wardrobe continuity, physical contact, expressive motion, intelligible dialogue, synchronization, deliberate cinematography and intentional pacing.
7. Respect the supported Mac baseline (Intel / Big Sur, including the founder's 8 GB machine). Offer a useful preview even when final rendering is slow; no hidden hardware or cloud purchase requirements. Report actual compatibility and performance separately from simulated or other-platform tests.
8. Treat accessibility, understandable errors and recoverability as normal creative workflow requirements, not extra features.

The [visual product reset handoff](../../studio-desktop/docs/visual-handoff/README.md) supplements this standard with the required interaction hierarchy and evidence gates. The [implementation and review matrix](../../studio-desktop/docs/visual-handoff/implementation-evidence.md) records what the current review branch exercises.

## Definition of done
A feature must be technically verified AND creatively usable. Passing tests, counts of PRs, render completion or a screenshot do not alone establish success. Evidence must include actual output, editable sources, reproducible steps, measured task effort and honest defects. Evaluate fresh projects, not only preconfigured demos. Founder experience approval is a distinct release gate, not a substitute for independent correctness, security and compatibility gates.

For the product reset specifically, follow [the reset assignment](studio-product-reset.md). Do not merge the reset into standalone, develop, staging, release or main; do not promote, publish or deploy it before Marlon Henry explicitly approves the actual experience and an eligible integration is authorized. A green CI run, reviewer approval, generic encouragement or an agent's opinion is not founder product acceptance.

The founder's rejection of the previous Studio experience is a material product finding. Do not reinterpret it as a request for more features or cosmetic branding.
