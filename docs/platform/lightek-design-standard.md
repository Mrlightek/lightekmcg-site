# The Lightek Standard — product experience and execution

Version 1.0 · Founder directive, 2026-12-17

**Powerful infrastructure, simple by design.**

> The sophistication should be underneath the hood. The simplicity should be in the user's hands.

Applies to the Business Operating System, Nevaeh, Gatekeeper, Studio, standalone clients, Cloud OS and future Lightek products. This is a normative engineering and product acceptance standard, not a claim that every current feature meets it.

The subsequent [Human freedom by design standard](human-centered-design.md) governs current implementation; the Cloud Alpha 2 references below are preserved development candidates, not active capabilities.

## Design for outcomes

- Start with what the person wants to accomplish, not the technical subsystem or command they must learn.
- A first-time user must be able to discover, begin, complete and verify a supported task without years of domain experience, a manual, a terminal or developer assistance.
- Provide sensible, visible defaults, plain-language labels, contextual guidance, actionable errors, and transparent costs and consequences. Do not hide prerequisites or pretend unavailable functionality is working.
- Offer guided visual controls, Nevaeh-assisted natural language, and professional controls where appropriate. All modes use the same authorized services, durable records and validation. Switching modes must preserve the work; no separate demo-only pipeline.
- Keep advanced configuration accessible without making it a prerequisite for ordinary tasks. Preserve accessible keyboard navigation, readable contrast, responsive layout and labeled controls.
- Use original, consistent Lightek visual identity. Visual polish and finished output are acceptance requirements, not substitutes for real functionality.

## Intelligence and execution

Intention → gather and validate evidence → explain plan and implications → obtain required approval → execute through the authorized service → independently verify and present a receipt.

Nevaeh uses native intelligence and existing services first. An external LLM is optional assistance, never required for supported native tasks. Do not fake understanding, measurements, readiness or successful actions. Ask only for necessary missing information. Link directly to the review, task, experiment or receipt rather than telling the person to hunt for it.

Gatekeeper enforces ownership, permissions, MFA, scoped credentials, bounded commands and audit. Simplicity never means granting blanket privileges or removing safety controls. Show approval, dispatch, remote execution, verification and recovery as distinct states. Billable, destructive, or sensitive actions require the existing explicit approval gates. No silent retries of ambiguous allocations.

## Acceptance before promotion

Every new or materially changed workflow requires:

1. Functional evidence: complete a real, representative task with the same production-capable code path; mocks establish integration contracts only.
2. Discoverability: a new user can start from the normal dashboard or an ordinary-language request; links resolve for the authorized user.
3. Usability: understandable fields and defaults, recovery from missing/invalid inputs, preserved work, and no mandatory shell commands for an ordinary supported task.
4. Quality: inspect actual output and the entire user journey; a generated file, a successful HTTP response or a passing unit test alone is insufficient.
5. Independence: demonstrate supported native Nevaeh workflows with Ollama and any other LLM inference disabled; disclose genuine dependencies.
6. Safety and evidence: negative tests for authorization, expired approvals, duplicate submission and failed execution; distinguish observed from inferred results.
7. Release discipline: develop → staging tagged candidate → approved tagged release → production via release workflow; main is the definitive source library. Follow existing CI, review and release gates.

## First implementation: Nevaeh and Gatekeeper

A person should be able to ask about a server by its existing name without looking up its internal database ID. Offer an exact-match or selection path; never guess the intended machine. Keep the owner informed of actual progress and expiry, and never describe an already executed request as merely prepared.

Start at Lightek Cloud: set up a server, connect an owned machine, check health, review maintenance, approve changes and track receipts. The guided setup and Nevaeh use the native provisioning service and reviewed catalog; no spend until the owner confirms the quote. Enrollment is separate from allocation and requires a fresh agent observation. Existing UTM registration is not automatic VM creation. See [historical native provisioning candidate](../../research/cloud-alpha2/docs/platform/cloud-native-provisioning.md).

Remaining work includes eliminating manual first-boot steps on owned hosts, actual SSD Nodes/UTM provisioning adapters, verified privileged maintenance, recovery workflows and broader user testing. Apply the same standard to the rest of the dashboard, APIs, clients and Studio incrementally. Do not mark a workflow accepted until its end-to-end evidence exists.

**It's Lightek or it's nothing.**
