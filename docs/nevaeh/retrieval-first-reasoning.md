# Retrieval-first execution in Nevaeh

The Rails integration uses the supplied reasoning engine 0.2.0. Its Ruby namespace is `LightekReasoning` so the engine can coexist with the application's `Nevaeh` Active Record model. The source archive SHA-256 is `e6c1445cc6c115e0fcfe6a280e7cc0a56c56580a7371371a11c6638249565869`.

The work is stacked on the Rails resource branch from [PR #528](https://github.com/Mrlightek/lightekmcg-site/pull/528). It uses the Studio workspace contracts defined there. [PR #527](https://github.com/Mrlightek/lightekmcg-site/pull/527) remains the separate standalone Studio integration.

The [capability inventory](retrieval-capability-inventory.md) lists the additional business, IT, software development, support and marketing read targets, composition behavior and the separate cross-domain benchmark.

## Request contract

Submit JSON through the existing authenticated and CSRF-protected `POST /api/nevaeh/execute` route. The operating action binds to the authenticated user and the site resolved from the current host. A request key is an idempotency key for one submission. Use a fresh key for another objective execution.

```json
{
  "capability": "nevaeh.reasoning.solve",
  "payload": {
    "request_key": "character-cms-example-01",
    "objective": "Read and assemble the selected character resources, then draft the CMS page.",
    "targets": ["studio_resource", "studio_assembly", "draft_page"],
    "inputs": {
      "resource_id": 41,
      "assembly_name": "Character assembly",
      "parts": { "hair": 41 },
      "page_title": "Character introduction",
      "page_slug": "character-introduction"
    }
  }
}
```

The accepted targets and input fields are closed:

| Target | Fields | Registered operation and acceptance |
| --- | --- | --- |
| `studio_resource` | `resource_id` | `studio.workspace.library.lookup`. Checks the live scoped asset identity and revision. |
| `studio_assembly` | `assembly_name`, `parts` | `studio.workspace.library.resources`. Checks the live assembly against every current component snapshot. |
| `draft_page` | `page_title`, `page_slug` | Existing `site.page.create` structured action through the registered `nevaeh.os.execute` worker and WebsitePages. Reads back the site, title, slug and draft status. |

Poll the receipt with the same route and `{"capability":"nevaeh.reasoning.status","payload":{"action_id":123}}`. Reads are scoped to user and host site. Previously saved results also require current domain permissions. The objective is descriptive. The validated targets and inputs determine which capabilities can execute.

## Persistence and verification

The existing OS Dispatch worker owns the execution receipt. It checks permissions at submission and execution. The reasoning adapter checks the registered bindings, Gatekeeper, the Studio workspace and the existing website/package policy again where applicable. The JSON contract accepts typed input values. Operation names, parameters and the engine specification are assembled by the server.

Nevaeh looks up successfully validated receipts for the same actor, site, target set and current registered contract. The worker saves successful results as `pending_commit` with the domain changes. A post-commit promotion makes the receipt eligible for reuse. A failed or rolled-back attempt has an `ineligible` receipt with an audit trace and no reusable procedure, outcome or evidence. If promotion is interrupted, an authorized worker redelivery can promote the already-committed receipt. Older v1 receipts remain audit history.

PostgreSQL partial indexes scope both lookups to eligible receipts. The exact lookup also indexes an input digest and compares the full JSON inputs. Each search uses descending ID cursors, up to eight pages of 16 candidates, with a two-second check between pages and candidates. A stale candidate does not prevent an older applicable receipt from being checked. If the search budget runs out, Nevaeh can use a previously matched procedure or reason from the current inputs.

Exact reuse checks the current records and permissions. A procedure replay reexecutes the registered operations and validates the newly created records. The CMS verifier locks the page through receipt commit and rejects published pages. A rejected result rolls back the selected Studio and CMS writes.

| Existing engine hook | Lightek integration |
| --- | --- |
| `knowledge_provider` | Reads the selected persisted capability bindings and supplies their IDs as provenance for engine facts. |
| `validator_hook` | Calls the scope-bound Studio and CMS verifiers against actual records. Both exact reuse and procedure replay run this hook. |
| `trace_sink` | Captures the engine trace schema, algorithm names, operation statuses and epistemic summary in the existing `NevaehOsAction.result` receipt. The receipt also records the applied procedure, registry dependencies, outcome, evidence, timings and source receipt ID. |

A draft slug already used by a page outside a validated receipt remains subject to the existing CMS duplicate check. Failed receipts are excluded from retrieval. Ordinary Studio library procedure records cannot become executable reasoning receipts.

## Measured acceptance

Linux x86-64, AMD EPYC 9V74, Ruby 3.3.6, Rails 8.0.5.1 and PostgreSQL 17.12. Seven independent runs used fresh accounts and sites. The isolated app loads the production worker, Gatekeeper and domain services with lightweight User and DymondSite models for the private host gems.

| Mode | Reasoning service median | PostgreSQL COMMIT median | Eligibility UPDATE median | Worker total median |
| --- | ---: | ---: | ---: | ---: |
| Cold reasoning, execution and validation | 58.966 ms | 0.579 ms | 0.748 ms | 77.096 ms |
| Exact outcome retrieval and live recheck | 28.337 ms | 0.624 ms | 0.707 ms | 44.229 ms |
| Procedure replay with new inputs | 51.422 ms | 0.646 ms | 0.740 ms | 67.105 ms |

Service time includes lookup, execution and validation. PostgreSQL COMMIT time is the observed SQL round trip for the receipt and domain transaction. The eligibility UPDATE is the separate post-commit SQL round trip. Worker total includes these layers, the action lock and authorization. The medians are calculated independently. Dispatch queue and HTTP timings were unavailable because the isolated test invokes the worker directly.

The PostgreSQL suite passed nine tests and 155 assertions, including validator rejection after execution, pending and non-joinable commits, older procedures, stale Studio revisions, CMS publication and revoked capability access. The captured PostgreSQL plans use scoped reasoning indexes. The supplied engine suites passed 16 tests and 106 assertions, and the Studio catalog regression passed three tests. Full Rails boot remains blocked here by the private Marlon Git dependency. macOS remains unverified.

With the application bundle and PostgreSQL test database installed:

```sh
bin/rails test test/services/nevaeh_os/reasoning_test.rb
```

An isolated PostgreSQL pass uses a temporary schema in a local test database, plus the public Rails and PostgreSQL gems:

```sh
NEVAEH_REASONING_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1/nevaeh_test \
  NEVAEH_REASONING_BENCHMARK=1 \
  ruby -I test/standalone/support/reasoning_postgres test/services/nevaeh_os/reasoning_test.rb
```
