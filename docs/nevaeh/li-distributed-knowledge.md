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

The exchange accepts self-contained capsule expressions and reproducible numeric evidence. The export path regenerates public test vectors, removes local provenance and self-reported outcome counts, and checks the local private-value registry. Central admission checks approved content for private patterns and rejects free-text summary, tags and provenance. Scans cannot establish that every identifier or number is public, so explicit exact-content review remains necessary. Rejected payloads are cleared and receipts retain status and classification. Envelopes and private state are filtered from Rails request logging.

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

The tested deployment shape is one central Rails instance and isolated clients on Linux. Provisioning, approval and rollback are privileged service calls. The draft does not include a steward GUI, key rotation, public federation, background synchronization HTTP transport or a bulk repair endpoint. Transfers use authenticated HTTP and repeatable signed pages. Preserve the Vault master key with application backups. A corrupt local checkpoint fails closed. The current compact state is capped at 500 capsules per network or client and 40 release entries per page. These bounds and the loopback measurements do not establish WAN or large-network throughput.
