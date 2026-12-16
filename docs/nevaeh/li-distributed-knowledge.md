# Nevaeh distributed knowledge review

[Draft PR #530](https://github.com/Mrlightek/lightekmcg-site/pull/530) is based on verified release review commit `34aac3719ea27a9726c7661f846f1d26e45a171a` on `release/nevaeh-529-review`. The [owner review sequence for #527–#529](release-integration-527-529.md) still applies. After the Rails release stack lands, replay or retarget the LI changes against the approved Rails base and rerun acceptance.

## Integration inventory

| Responsibility | Implementation |
| --- | --- |
| Nevaeh objectives, capability authorization, execution and validation | Existing Nevaeh reasoning, goal checkpoint, application capability and receipt paths. Studio resources and native CMS drafts still use their existing authorization and validation. |
| Mathematical capsule representation, fitting, retrieval, composition, deduplication and evolution | The original LI implementation in `vendor/lightek_intelligence`, with its original test suite. `NevaehKnowledge::ClientSession` restores the client before calling LI. Its optional calculator hook is for trusted internal callers. The HTTP solve endpoint accepts numbers and typed concepts and calls the same client service. |
| Private observations, failure memory, capsules, local provenance and checkpoints | The caller's encrypted PostgreSQL JSONB client record. Lightek Vault sealing binds the private key and state to the owner and the client identity. The caller can retain separate clients for different networks. |
| Public promotion, distributed history and receipts | The network JSONB snapshot, signed append-only release rows and exact-digest admission receipts in PostgreSQL. A network row lock covers votes, promotion, release and receipt in one transaction. Client checkpoint and imported state commit together. |
| Authentication, approvals and recovery | The existing Rails session, lifecycle checks, CSRF enforcement, Vault, Redis, Sidekiq and Sidekiq Cron. The worker rechecks membership and steward authorization before writing. The cron job picks up older queued rows after an enqueue or worker interruption. |

A capsule evaluates LI's bounded mathematical expressions. A capsule cannot identify or invoke a Studio, CMS or other platform operation. The existing Nevaeh reasoning engine owns that boundary and validates the receipts for those operations. Future experiential learning can use the typed local client boundary and retain its own application validation evidence.

## Exchange operation

Provision a network through `NevaehKnowledge::Exchange.create_network!(actor:)` with an active release steward. Distribute its Ed25519 public key and network UUID through the existing trusted operator channel. Each client calls `NevaehKnowledge::ClientSession.create!(actor:, network_key:, central_public_key:)` against its own Rails storage. Enroll its public key and client UUID against its existing Rails principal on the central server using `Exchange.enroll!`. The client private key is sealed locally. Mac Studio can continue to operate without a Rails connection through its existing native resource library. The distributed exchange itself runs in Rails.

1. Acquire or retrieve a capsule through the owner-scoped `ClientSession`. Mark a capsule shareable explicitly with `authorize_sharing` in that session, then produce its final envelope with `public_export`.
2. Review the exact envelope for generic applicability and confidential information. A different active steward records consent for `LI::Canon.digest(envelope)` through `Exchange.approve!`. This review is a privileged server-side operation, and its authorization expires after 24 hours. Contributors can withdraw pending authorization and a steward can revoke membership. Submit envelopes in signing-counter order.
3. Use a normal authenticated Rails session and its POST CSRF token to submit `{"envelope": ...}` at `POST /api/nevaeh/knowledge/:client_key/contributions`. Poll `GET /api/nevaeh/knowledge/:client_key/contributions/:digest` for validation and publication status. Consent is specific to the signed envelope. Retrying identical bytes returns the same receipt.
4. Fetch `GET /api/nevaeh/knowledge/:client_key/sync?sequence=N&hash=HASH` using the locally persisted checkpoint. Genesis uses sequence zero and 64 zeroes. Apply the response through `ClientSession.sync!` and continue until the signed page checkpoint reaches the signed head.
5. Retrieve and compose locally through `ClientSession.solve!` or the authenticated `POST /api/nevaeh/knowledge/:client_key/solve` with `{"problem":{"goal":{"concept":"total"},"givens":[{"concept":"width","value":"4"}]}}`. Numeric inputs are strings representing decimals, integers or fractions. The response gives a value when solved, the strategy, operation count and capsule ID when available. Private inputs remain in the caller's scope.
6. Correct a version with a superseding capsule and reproducible correction evidence. A steward can roll a known lineage back through `Exchange.rollback!` with a stable request UUID. Replay of the same rollback returns the existing signed entry. Clients retire derived formulas when a dependency is corrected or rolled back.

Only enrolled active accounts can contribute and synchronize. One account and one Ed25519 public key can contribute one independent vote per network. New shared capsules require two distinct votes. A validated correction from the lineage owner, with separate consent for the contribution, may publish as provisional. Client and central transfer signatures always use Ed25519, and Rails refuses unsupported key types. The upstream HMAC fallback is preserved inside the upstream testable package and is never selected by the Rails adapter.

The exchange accepts self-contained capsule expressions and reproducible numeric evidence. The export path regenerates public test vectors, removes local provenance and self-reported outcome counts, and checks the local private-value registry. Central admission checks approved content for private patterns and rejects free-text summary, tags and provenance. Scans cannot establish that every identifier or number is public, so explicit exact-content review remains necessary. Rejected payloads are cleared and receipts retain status and classification. Envelopes, private numeric solve requests and private state are filtered from Rails request logging.

## Verification and operating limits

Run in the full application with its pinned private dependencies, PostgreSQL and Redis. Use an isolated database and Redis database 13. The existing live harness restricts its configuration to test, loopback PostgreSQL and the specified Redis URL.

```bash
RAILS_ENV=test bin/rails db:prepare
RAILS_ENV=test bin/rails db:migrate
RAILS_ENV=test bin/rails test test/integration/nevaeh_knowledge_exchange_test.rb
RAILS_ENV=test bin/rails test test/services/nevaeh_os/reasoning_test.rb test/services/nevaeh_os/objectives_test.rb test/integration/lightek_design_studio_test.rb test/services/studio/library/resources_test.rb
(cd vendor/lightek_intelligence && bundle exec rake test && bundle exec ruby bin/demo.rb && bundle exec ruby bench/benchmark.rb --quick)
DB_HOST=127.0.0.1 RAILS_ENV=test REDIS_URL=redis://127.0.0.1:6379/13 STUDIO_CPU_WORKER=1 NEVAEH_LIVE_KNOWLEDGE=1 bundle exec ruby test/acceptance/nevaeh_live.rb
```

The live proof uses three distinct authenticated principals with separate sealed records, three fresh Rails client processes, Puma HTTP, the PostgreSQL release ledger, Redis and a restarted Sidekiq process. Its JSON output reports HTTP round trips, Redis enqueue-to-worker wait, job runtime and SQL event time. PostgreSQL time is instrumented from Active Record in the worker, including transaction SQL. The forced worker outage is included in the queue samples. Operation counts are LI's estimator and are different from elapsed milliseconds.

The [full application run on `560a37f`](https://github.com/Mrlightek/lightekmcg-site/actions/runs/49501443645/job/152392639849#step:11:1) used Ruby 3.3.6, Puma 8.0.2, PostgreSQL 16, Redis 7 and Sidekiq 8.1.7. Three clients each discovered a distinct formula from 30 private observations read back from encrypted PostgreSQL records. Three fresh client processes applied the signed releases. The worker changed from PID 3979 to 4083. The clients composed the answer 43, retrieved the retained formula on changed input to return 51, applied the correction to return 37, then restored 43 through rollback. Five signed releases were retained. The unchanged release harness also resumed Nevaeh's committed goal checkpoint, reused the validated procedures for a different page, and edited the unpublished draft in the native CMS without altering its source Studio release.

| LI full-stack measurement | Samples | Median | Maximum |
| --- | ---: | ---: | ---: |
| Loopback HTTP | 57 | 11.17 ms | 49.89 ms |
| Redis enqueue to Sidekiq start | 7 | 1.09 ms | 4,382.64 ms |
| Sidekiq job runtime | 7 | 36.96 ms | 70.21 ms |
| PostgreSQL SQL time within the worker | 7 | 5.01 ms | 15.49 ms |

The measured first composition took 18 operations and 41.46 ms over HTTP. A subsequent request with changed input used 10 operations and 20.86 ms. This is one measured pair. The full Rails run also passed the 56 original tests (329 assertions), the standard three-instance demonstration and 32 hostile-contribution rejections, four Rails exchange tests (125 assertions), 24 existing Nevaeh and native CMS tests (587 assertions) and two Studio resource tests (25 assertions).

The [verified release base](https://github.com/Mrlightek/lightekmcg-site/actions/runs/49408286236/job/152076305235) and [LI acceptance run](https://github.com/Mrlightek/lightekmcg-site/actions/runs/49500722368/job/152390186135) reported the same 209 Rails and system failure names. Broad Rails counted 126 failures, 36 errors and seven skips. System counted 12 failures and 35 errors. The Ruby static scan reported 46 warnings on both the verified base and the LI run. The owner review continues to track these separately in the [paired CI report](pr-529-ci-readiness.md).

The tested deployment shape is one central Rails instance and isolated clients on Linux. Provisioning, approval and rollback are privileged service calls. The draft does not include a steward GUI, key rotation, public federation, background synchronization HTTP transport or a bulk repair endpoint. Transfers use authenticated HTTP and repeatable signed pages. Preserve the Vault master key with application backups. A corrupt local checkpoint fails closed. The current compact state is capped at 500 capsules per network or client and 40 release entries per page. These bounds and the loopback measurements do not establish WAN or large-network throughput.
