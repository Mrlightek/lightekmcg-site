# Retrieval-first execution in Nevaeh

The Rails integration uses the supplied reasoning engine 0.2.0. Its Ruby namespace is `LightekReasoning` so the engine can coexist with the application's `Nevaeh` Active Record model. The source archive SHA-256 is `e6c1445cc6c115e0fcfe6a280e7cc0a56c56580a7371371a11c6638249565869`.

The work is stacked on the Rails resource branch from [PR #528](https://github.com/Mrlightek/lightekmcg-site/pull/528). It uses the Studio workspace contracts defined there. [PR #527](https://github.com/Mrlightek/lightekmcg-site/pull/527) remains the separate standalone Studio integration.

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

Nevaeh looks up successful action receipts for the same actor, site, targets and current version of the registered contract. It verifies an exact result against the current domain records before returning it. For changed inputs, it can reuse the verified procedure and rerun the operations. A cache miss sends the structured problem to the supplied engine and derives a bounded plan from the registered outputs. Changes and successful receipts commit together. A rejected result rolls back the selected Studio and CMS writes and retains a failed receipt.

| Existing engine hook | Lightek integration |
| --- | --- |
| `knowledge_provider` | Reads the selected persisted capability bindings and supplies their IDs as provenance for engine facts. |
| `validator_hook` | Calls the scope-bound Studio and CMS verifiers against actual records. Both exact reuse and procedure replay run this hook. |
| `trace_sink` | Captures the engine trace schema, algorithm names, operation statuses and epistemic summary in the existing `NevaehOsAction.result` receipt. The receipt also records the applied procedure, registry dependencies, outcome, evidence, timings and source receipt ID. |

A draft slug already used by a page outside a validated receipt remains subject to the existing CMS duplicate check. Failed receipts are excluded from retrieval. Ordinary Studio library procedure records cannot become executable reasoning receipts.

## Measured acceptance

Linux x86-64, AMD EPYC 9V74, Ruby 3.3.6, Rails 8.0.5.1 and PostgreSQL 17.12. Seven independent runs used fresh accounts, sites and PostgreSQL records. All three modes worked against real persisted Studio and CMS rows. The isolated test app loads Lightek's production worker, Gatekeeper and domain services, and uses lightweight User and DymondSite models to stand in for unavailable private gems. These measurements cover the reasoning service inside the worker. HTTP, Dispatch queue time and the final receipt commit are outside the measured interval.

| Mode | Median total | Range | Solver invoked | Domain writes |
| --- | ---: | ---: | --- | --- |
| Cold reasoning, execution and validation | 59.7 ms | 47.2–87.3 ms | Yes | Assembly and draft |
| Exact validated outcome retrieval and recheck | 26.5 ms | 25.4–31.9 ms | No | None |
| Stored procedure with revised component and new page inputs | 56.2 ms | 45.5–59.0 ms | No | New assembly and draft |

Exact reuse took about 56% less wall time in this test. Procedure reuse skipped the solver and still paid for fresh writes and validation. The observed ranges overlap with cold execution.

The supplied engine suites passed 16 tests and 106 assertions. The PostgreSQL suite passed four tests and 48 assertions, covering the three modes, failed-result exclusion, cross-tenant rollback, disabled capabilities and a draft that was published after validation. The full Rails application boot in this executor was blocked by the private Marlon Git dependency.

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
