# Nevaeh retrieval capability inventory

This is a source inventory of the current Rails branch. The installed registry and actor-specific `NevaehOs::Guide.catalog(actor:)` remain the source for available actions at runtime. Some entries require an approved ticket or configured integration. Registry presence alone does not establish that a worker is installed, reachable or authorized for a particular user.

| Surface | Existing executable paths | Repetition and current disposition |
| --- | --- | --- |
| Studio | Native workspace actions include resource lookup and assembly, cast and project setup, timeline, voice, render queues and Blender operations. | The existing validated path handles resource lookup and assembly. Render queues, publishing, and GPU or Blender operations keep their job and artifact receipts. |
| CMS | WebsitePages creates drafts. Structured tickets support site pages and sections. WebsiteMarketing and PlatformActions provide site inspection, design, publication and restore. | Draft creation retains its existing validated procedure. Publication, restore and section edits retain their review and revision gates. |
| Business | PlatformActions covers sales leads, tasks and quotes, commerce orders, reservations and accounting workspace access. SpecialistTasks reviews sales, finance, payroll, billing and commerce. | Repeat lead status lookups now reuse a validated procedure. Quotes, fulfillment, bookings, payouts and other state-changing actions keep their existing controls. |
| IT administration | HostingActions covers saved server/project/fleet status, healthcheck queueing and fleet control. ItActions covers recovery, backup drills, DNS and mail repair, and identity reviews. | Saved server status can reuse knowledge. The adapter reads the stored node, with no live probe or remediation. Host commands and recovery actions remain outside this path. |
| Software development | ReleaseAssurance evaluates recorded check evidence and controls staging, publication and promotion. StructuredTickets executes reviewed engineering work and construction releases. | Release readiness reuses the existing evaluator for the actor's assigned candidate. Source publication, build execution and promotion stay under their existing operator and approval paths. |
| Customer service | Cases exposes owner-scoped support requests and invoices. SpecialistTasks has staff review and customer billing paths. ItActions supports replies and explicit confirmation of resolution. | The actor can reread their own case status on their own site. No staff-wide queue, reply body, customer message or resolution write enters a reusable receipt. |
| Marketing | Publication status and scheduling, growth reviews and plans, campaign and media production, and WebsiteMarketing operations. | Repeat publication status checks are connected. Scheduling, posting, ad generation and outbound delivery stay in their existing workflows. |
| Other domains | NativeContracts and the installed registry include community, messaging, social and Susu. PlatformActions also exposes mail, sessions and executive actions. | These remain available through their established commands subject to current access. They were outside this rollout and benchmark. |

## Working structured targets

Use the existing `nevaeh.reasoning.solve` request and action-status receipt. Inputs below are positive record IDs. The actor and site continue to come from authentication and the request host.

| Target | Input | Authoritative source and verification |
| --- | --- | --- |
| `sales_lead_status` | `lead_id` | Existing PlatformActions authorization and lead receipt. Verifies scoped status, revision and linked opportunity. |
| `hosting_server_status` | `node_id` | HostingActions access and stored status. Requires the node owner to match the selected site's account. |
| `customer_case_status` | `case_id` | Customer-service scope for the authenticated owner, on their site. Verifies the case number, status and timestamp. |
| `release_readiness` | `candidate_id` | ReleaseAssurance operator policy and the existing readiness evaluator. Verifies the live revision, blockers, evidence IDs and approval state. |
| `marketing_publication_status` | `slot_id` | Existing publication authorization and receipt. Verifies current slot and provider receipt state. |

Nevaeh first attempts exact revalidation, then same-target procedure replay with the current typed inputs. For a new target combination, it can compose a procedure from committed single-target receipts within the same actor, site and contract. It records a source receipt ID per target and executes and verifies the new procedure before it can become reusable. Composition requires a valid source for every target. Partial coverage falls back to the supplied solver, and stored plans cannot substitute record IDs or supply executable parameters. The Studio and CMS contracts, existing receipt indexes, and vendor engine are unchanged.

These status reads benefit from bypassing repeated planning and duplicate execution on an exact hit. They still consult live state. The ordinary direct-status commands already use their domain readers, so the measurements below compare reasoning workflows only. No routing of existing natural-language commands was changed.

## Measured PostgreSQL acceptance

Five isolated Linux runs with PostgreSQL 17.12 and the production reasoning worker, registry and domain services. The five-status bundle exercises sales, hosting, customer cases, release evidence, and publication receipts. The harness uses lightweight classes for the unavailable host-gem models. Composition timing assumes the individual procedures have already been learned.

| Median | Reasoning service wall | Worker wall | Worker Ruby-thread CPU | DB COMMIT round trip | Post-commit eligibility write |
| --- | ---: | ---: | ---: | ---: | ---: |
| First reasoning and validation | 81.60 ms | 120.08 ms | 90.62 ms | 0.67 ms | 0.95 ms |
| Exact result and live recheck | 55.26 ms | 91.89 ms | 69.75 ms | 0.69 ms | 0.88 ms |
| Stale result with procedure replay | 91.10 ms | 123.19 ms | 99.28 ms | 0.72 ms | 0.90 ms |
| Composed procedure with changed lead ID | 82.15 ms | 118.34 ms | 89.63 ms | 0.63 ms | 0.88 ms |

Exact reuse cut worker wall time by about 23% and Ruby-thread CPU by about 23%. Exact reuse skipped the solver and all five executor calls. Stale refresh and composition skipped the solver and ran the five reads plus validation. Refresh also paid for a failed freshness check. CPU values omit the database process and are not system CPU totals. Dispatch queue time, HTTP and provider latency are outside the direct-worker harness.

The PostgreSQL suite passed 11 tests and 210 assertions on each run. It checks cross-site and operator denial, stale sales and publication records, retained provenance, and composition with changed input. The original engine suite and Studio catalog also passed. Full Rails application boot and macOS acceptance remain outside this verification.
