# Lightek foundational design standard — Human freedom by design (v1.1)

**Founder-approved product direction · 2026-12-18**

> Technology should adapt to human creativity, intelligence and individuality. Humans should not have to suppress their natural way of thinking to accommodate technology.
>
> The sophistication belongs in the intelligence engines. The simplicity belongs in the user's hands.

**Powerful infrastructure. Simple by design. It's Lightek or it's nothing.**

## Foundation

The founder's Islamic understanding of fitrah informs this commitment to human dignity, creativity, agency and stewardship. It is an expression of the founder's faith, not empirical evidence, a claim to know divine instructions for other people, or a requirement that customers share a belief. Respect individual choices, including religious differences, accessibility needs and different ways of thinking.

Freedom means eliminating unnecessary technical barriers, not eliminating consent, safety, rights, accuracy, ownership, budgets, law or accountability. People may choose advanced controls; they must not have to master them for ordinary tasks. A person must remain free to inspect, correct, reject, pause, undo or leave a workflow.

## Architectural contract

```mermaid
flowchart TD
  H[Human intention] --> U[Simple visual or conversational workspace]
  U --> N[Nevaeh: understand context and route]
  N --> I[Native intelligence engines: calculate, model, plan, compose, verify]
  I --> R[Reviewable outcome, evidence, risks and required decisions]
  R -->|Authorized action| G[Gatekeeper / Dymond Bank / existing domain authority]
  G --> W[Existing workers and domain services]
  W --> V[Verified receipt and recovery]
  V --> U
  R -->|Clarify only what is missing| U
```

- Put mathematics, physics, rendering, optimization, dependency resolution, domain reasoning, unit conversion, diagnostics and technical sequencing in reusable native intelligence engines and domain services, not in mandatory user rituals. Keep presentation distinct from canonical business and project state.
- Start with the desired outcome, not a menu of implementation details. Choose the relevant installed capability; ask only for necessary missing facts, use scoped verified evidence when available, retain context and explicitly confirm contradictory or risky assumptions.
- Expose first the outcome, evidence status, material risks and next decision in plain language; retain full structured evidence for inspection. Never disguise an unavailable capability as a completed task. A language model may assist as a tool, not substitute for native evaluation, authority or execution.
- Nevaeh and visual controls must use the same typed operations and authenticated state. No parallel demo paths, arbitrary code execution from free text, fabricated provider results or automatically expanded permissions.
- For consequential work preview scope, costs, changes and recovery where applicable, obtain required approvals, reauthorize at execution, verify the actual outcome and show a receipt. Make safe reversible work easy; never make destructive work frictionless by concealing risk. Use existing Gatekeeper, Dymond Bank, Vault, Dispatch and product-specific rules; respect mandatory MFA.
- Preserve keyboard, assistive technology and direct manipulation paths, readable errors, drafts and explicit cancellation. Advanced editing, diagnostics and precision are discoverable, not compulsory. Offer defaults only when appropriate and disclose meaningful assumptions.
- Do not assume one type of user, one creative workflow or one form of intelligence. Preserve manual alternatives and user-defined workflows. Software should help users express their intent, not force conformity to a particular industry UI.

## Balanced advancement — the Lightek equation

Every increase in engineering sophistication must produce a corresponding improvement in human capability, simplicity, accessibility or creative freedom. No feature is complete merely because an engine is more technically capable. Every change must identify the user's existing task, baseline steps/time/quality, the new outcome, and which burden moves from the person into the engine. Preserve existing workflows unless a separately reviewed change improves them. Security, honest evidence, consent and consequential approval are invariants, not friction to hide. Internal maintenance changes may preserve rather than alter the user experience; do not manufacture cosmetic UX changes to satisfy this gate.

## Stable cognitive boundary and independently evolving engines

The public interface is Nevaeh's brain, not an individual engine implementation. A UI, visual tool, desktop, web or mobile client invokes a stable goal or typed operation against canonical project/business state. Nevaeh resolves installed capabilities, builds a plan, coordinates them, and returns a structured, inspectable outcome. Each intelligence owns its implementation and may independently replace algorithms, solvers, renderers, storage adapters or internal workers. This is the V6-to-V8 principle: upgrading the engine does not require rebuilding the car around it.

- Use a versioned capability registry and typed request/result envelopes. Stable capability IDs, input/output semantics, units, validation, evidence status, scope, errors, authorization requirements and provenance are the compatibility boundary. Engines advertise installed versions and readiness, not permissions; Nevaeh selects compatible implementations explicitly.
- Keep domain schemas and canonical project/business data separate from private engine internals. Visual controls use the same operation contracts as conversation; local direct manipulation may use an in-process implementation for responsive previews, not a required chat or network round trip for every gesture. No UI code should import private solver, rendering or provider internals or branch on engine versions to decide ordinary workflows.
- Compatible upgrades must pass shared contract fixtures, regression tests, representative end-to-end native-only journeys, and output-quality/performance comparisons. Introduce breaking contract changes only by explicit versioning, compatibility adapters, migration and rollback plans. Maintain old project readability. No arbitrary runtime module loading, automatic self-promotion or bypass of Gatekeeper/Dymond Bank authority.
- Distinguish unavailable capability, unsupported input, stale evidence, planned action, approval needed, executing, verification failure and verified completion. Preserve the existing authoritative execution paths. Optional models are tools; deterministic capabilities must pass with Ollama stopped.
- Separate engineering ownership: a team can improve one engine without redesigning the UI, weakening another engine, or changing the user's ordinary workflow. Cross-engine orchestration belongs to the brain, not UI scripts. Each engine can itself contain independently tested subcomponents behind its domain contract.
- Acceptance demonstration: run the same saved project or authorized task using two compatible engine versions; unchanged user steps, operation IDs, canonical state semantics, safeguards and verification; show any intended quality or speed benefit and safe rollback. Do not infer successful interchangeability from this specification. Inventory existing hardwired adapters, migrate incrementally, and report actual implementation coverage.

## Universal IDE visual composition

[Universal IDE visual composition standard v1.0](universal-ide-composition.md) is a companion normative requirement for every applicable workspace. Make projects and supported operational workflows editable through coordinated typed composition graphs, visual behavior blocks, domain-specific sequences, context relationships and actual previews/results. Preserve optional expert source access, shared canonical state, stable Nevaeh contracts, and existing authority boundaries. No independent editor state or visual authorization shortcuts.

## All intelligence engines

| System | Engineering responsibility | Human-facing outcome |
| --- | --- | --- |
| LTI | Native technical modeling, capacity, dependency planning, provisioning, diagnostics, algorithms, maintenance and verification | Tell Nevaeh what infrastructure outcome is needed; review cost, target, safety and status; approve where required |
| LSI | Scientific, spatial, mathematical and physical modeling with evidence and limitations | Describe the phenomenon, creative constraint or question; inspect understandable results and assumptions |
| LMMI | Creative graph, Story DNA, composition, production formatting, animation, sound, rendering and cross-domain coordination | Create worlds, stories, music, characters and productions visually; edit and review directly without professional tool vocabulary |
| LMI | Audience and marketing evidence, experiment design, campaign economics, comparison | Describe the audience and goal; receive an evidence-linked plan and review before launch/spend |
| LFI | Accounting analysis, scenario modeling, forecasts and financial reasoning | Ask about business outcomes in ordinary language; understand cash, estimates and risk without manual arithmetic; Dymond Bank retains authority |
| LI | Scoped knowledge acquisition, retrieval, reasoning and source validation | Ask a question or provide authorized knowledge; receive evidence and clear uncertainty without managing storage internals |
| LRSI | Bounded experiments, independent checks, improvement proposals and rollback | Review verified improvement, tradeoffs and approval status; no self-authorized promotion |
| Experience and Nerd Gang | Scoped reusable verified procedure receipts, distributed task coordination where connected | Ask to reuse established knowledge or distribute an authorized task; inspect live verification, consent, availability and receipts |
| Future intelligences (including LCI) | Implement only reviewed, installed domain contracts | Accurately disclose missing capabilities; never claim an implementation from its name |

These are design obligations, not an inventory of completed connections. Do not weaken each engine's numerical precision, source attribution, privacy, capability/authority boundaries, or evidence semantics to improve usability. Retain native-only acceptance with Ollama stopped and inference calls disallowed for deterministic workflows.

## All product surfaces

- **Lightek Studio / Desktop:** visual story canvas and procedural composition, reusable production assets and formats, direct previews, native local creative operations, integrated business workspaces. Maintain founder-approved product-reset review branch and approval gate. Do not equate primitive test fixtures with artistic acceptance. See the Studio visual handoff on `studio/product-reset`.
- **Gatekeeper / Cloud OS:** describe desired server, image, provider, maintenance or recovery operation; resolve installed adapters and existing resources; present cost, scope and required approval; securely enroll, execute and verify supported work. No routine manual SSH/CLI work for the CEO after supported setup; diagnostics remain an option.
- **Dymond Bank / LFI:** one canonical financial and payment authority; plain financial outcomes with assumptions, ledger/settlement distinctions, review and recovery. Financial/human approval remains mandatory where required.
- **Lightek Site / CMS / Commerce:** create and run a business through task-driven actions, direct page design and shared operational records; avoid making users wire databases or API contracts; preserve visible commerce and publication authorization.
- **Nevaeh / Workforce / University:** consistent context-aware conversation, visual workspaces, guided clarification, accessible learning and honest blocked states. Delegate through registered capability contracts and verified receipts rather than asking a nontechnical user to reconstruct execution.
- **Desktop, web, mobile, CLI and owned Linux:** same identity, permissions, evidence and vocabulary across surfaces; optional expert tools, no mandatory technical interface for ordinary supported work. Keep environment and release scopes explicit.

## Acceptance gates for every change

For engine changes, include the balanced-advancement comparison and stable-contract compatibility evidence above; do not force a UI redesign merely because the engine changed.

1. A representative user can start with a natural goal, discover the correct action and complete the real workflow without specialized jargon or unnecessary technical setup.
2. Record unnecessary manual steps, repeated inputs, time to real useful outcome, errors, recoverability and user feedback. Preserve a reproducible signed-in workflow and previous baseline; do not score satisfaction from automated tests.
3. Compare actual outcome quality, correctness and useful creative freedom to the intended task. Inspect real media, installed service, verified ledger, published revision or domain evidence as appropriate.
4. Show semantic consistency across UI, Nevaeh, engines and backend. No hidden data loss, stale context, placeholder results or authorization regression. Include negative tests and native-only execution for installed deterministic paths.
5. Retain auditable structured detail and optional expert controls. Distinguish planned, queued, executed, verified and blocked. Require explicit approval for release and consequential operations.
6. Report implemented, partial, blocked and unverified separately. A passing test is not human acceptance. Founder review is required for the separate Studio reset; no merge or release without its existing gate.

## Rollout

This standard changes the product contract for new work and sets the audit/remediation direction for existing surfaces. First implementation slice: immutable versioned native brain design profile, plain-language native results with structured evidence retained, progressive missing-input clarification, and regression tests. Next: inventory installed contracts and real user journeys by workspace; prioritize Nevaeh and Gatekeeper infrastructure provisioning/enrollment and Studio/LMMI on its isolated branch, then Dymond Bank/LFI, Site/CMS/Commerce and remaining workspaces. Each change needs actual acceptance evidence, not a checkbox claiming ecosystem-wide compliance.

The operating contract in [IT-first business operations](it-first-operations.md), [product contract](product-contract.md) and [Nevaeh operating workspace](../nevaeh_operating_system.md) remains in force. Development flows to develop, then reviewed/tagged staging and release; only authorized tagged release paths deploy production. Main is the definitive source, not a shortcut around release authority.
