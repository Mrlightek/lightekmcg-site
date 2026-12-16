# Architecture

```
                 ┌────────────────────────────── client server (one per customer) ──────────────────────────────┐
 request ─────►  │ Optimizer ─► memo ─► Retriever ─► Composer ─► calculate(legacy code)                          │
                 │     │          │        │            │              │ observations (private, local only)     │
                 │     │          ▼        ▼            ▼              ▼                                         │
                 │     └──────► Store (versioned capsules) ◄── Acquisition ◄── Discoverer (exact linear algebra) │
                 │                 ▲  Index(TF-IDF)  Dedup(skey/behaviour)   Validator   Privacy(Vault+Scanner)  │
                 │                 │ sync!(verify chain+sig, re-validate)         export(authorised, sanitised, signed)
                 └─────────────────┼──────────────────────────────────────────────┬───────────────────────────────┘
                                   │ pull(since)  /  reconcile / fetch            │ signed envelope
                 ┌─────────────────┴──────────────────────────────────────────────▼───────────────────────────────┐
                 │ Central: tenants+keys → signature → replay → quota → pre-check → authorisation → privacy scan   │
                 │          → Validator → Dedup/corroboration → Evolution → trust → signed hash-chained Ledger      │
                 └────────────────────────────────────────────────────────────────────────────────────────────────┘
```

## Requirement → implementation → proof

| # | Requirement | Code | Proven by |
|---|---|---|---|
| 1 | Representation | `capsule.rb`, `expr.rb`, `units.rb`, `schema` in `validator.rb` | `test_core`, `docs/example_capsule.json` |
| 2 | Retrieval without embeddings | `retriever.rb`, `index.rb`, `problem.rb` | `test_retrieval_compose#test_exact_adapted_partial_similar`, bench: 20 000 capsules |
| 3 | Composition | `composer.rb`, `simplify.rb`, `poly.rb` | `test_composition_chain…`, `test_guard_chain…`, `test_cheapest_derivation…` |
| 4 | Acquisition | `acquisition.rb`, `discoverer.rb` | `test_learning` (success, failures remembered, retry, correction) |
| 5 | Validation | `validator.rb` (8 checks) | `test_validation_privacy`, attack gallery |
| 6 | Deduplication | `dedup.rb` | `TestDedup`, bench (200/200 found, 0 false positives) |
| 7 | Distributed sync | `central.rb`, `ledger.rb`, `crypto.rb`, `instance.rb#sync!` | `test_sync_central` |
| 8 | Isolation | `privacy.rb`, `instance.rb#export` | `TestPrivacy`, `test_attack_gallery…` |
| 9 | Resource optimisation | `optimizer.rb`, `cache.rb` | `test_optimizer` |
| 10 | Evolution | `evolution.rb`, `store.rb` (stack), `central.rb#accept_supersede` | `test_supersede_and_rollback_propagate`, `test_supersede_policy…` |

## Data formats

* Capsule: see `docs/example_capsule.json` (all numbers are strings; no floats anywhere in knowledge).
* Contribution envelope: `{"tenant","counter","id","capsule","signature"}`; signature covers `canonical_json({tenant,counter,capsule})`.
* Ledger entry: `{"seq","prev","hash","sig","action":"publish|supersede|promote|rollback","lineage","id","version","trust","capsule"|"restores"}`.
* Trust: `provisional` (validated + attested outcomes `n≥5`, pass-rate ≥ 95 %) → `verified` (corroborated by ≥ 2 independent tenants). Knowledge with neither is held **pending** and not distributed.
  Clients choose `min_trust:`.

## Threat model and what rejects it

| Attack | Control | Result class | Test (gallery row) |
|---|---|---|---|
| unknown/extra fields, unbound variables, injected code in names, floats | strict allow-list schema, identifier regexes | `invalid` | "unknown top-level field", "code injected as variable name", … |
| unknown operation, huge exponent, nested-power magnitude bomb, depth bomb, 70 kB payload | whitelist, limits, fuel + bit-length budget, size cap | `malicious` | "unknown operation 'system'", "nested-pow resource bomb", … |
| tampering (content id ≠ content) | content addressing, ledger hash chain | `malicious` | "tampered content id", `test_tampered_entry…` |
| lying evidence / undefined on its own domain / no evidence | re-execution of every vector, totality check on probes | `incorrect`, `inapplicable` | 3 rows |
| poisoning (contradicts verified knowledge) | probe-based conflict detection; supersession needs proof + owner/quorum | `incompatible` | "poisoning: contradicts published area" |
| unenrolled / forged signature / replay / revoked / no authorisation / wrong scope | Ed25519, monotone counters, enrolment, sharing block | `unauthorized` | 7 rows |
| e-mail, SSN, card, API/AWS keys, private key, IP, credentials, account-number literals | scanner at the client **and** again at the server; vault digests | `confidential` | 9 rows + client-side vault tests |
| repeated abuse | strikes → quarantine; quota | `unauthorized` / `rate_limited` | `test_lineage_collision…quarantine_and_quota` |
| malicious/compromised server or MITM on sync | chain + signature verification, **local re-validation** of every imported capsule | `SyncError` | `test_tampered_entry…`, `test_forged_central_signature…`, `test_reconcile…forged_repair` |

Residual risks (not claimed solved): a *colluding quorum* of tenants can corroborate a wrong rule (mitigate with operator reference tests, staged rollout, and `rollback`); scanners are heuristic;
probe-agreement is probabilistic (set `Probe.salt`); evidence in shared capsules is synthetic by design, so empirical correctness rests on attested aggregates + corroboration, not on raw data.

## Rails 8 / PostgreSQL / JSONB / Redis / Sidekiq integration

The core library has **zero runtime dependencies** (stdlib: `json digest set openssl`). Integration points, deliberately thin:

| Concern | File | Notes |
|---|---|---|
| Persistence | `db/schema.sql`, `Store#snapshot/restore/save/load` | `li_capsules.data jsonb` (+GIN), `li_lineages.stack jsonb`, signed `li_ledger`. The Store is in-memory by design (fast, CPU-first); load from PG at boot, write-through on `put/activate`. |
| Memo cache | `adapters/redis_cache.rb` | any client with `get`/`set(ex:)`; entries carry the capsule ids that produced them. |
| Background work | `adapters/sidekiq_jobs.rb` | `SyncJob` (schedule every N minutes), `SubmitJob(capsule_id)`; they include `Sidekiq::Job` only if Sidekiq is loaded. |
| HTTP | none shipped | `Central#submit(envelope)`, `#pull(since:)`, `#reconcile`, `#fetch` all take/return plain JSON-able Hashes: expose them from a Rails controller (`render json:`). |

```ruby
# config/initializers/li.rb  (sketch)
LI::Adapters::Registry.instance = LI::Instance.new(ENV.fetch("TENANT"), central_descriptor: JSON.parse(ENV.fetch("LI_CENTRAL_KEY")),
                                                   cache: LI::Adapters::RedisCache.new(Redis.new))
LI::Adapters::Registry.central  = CentralHttpClient.new(ENV.fetch("LI_CENTRAL_URL"))  # implements pull/buckets/reconcile/fetch/submit
```

**What was and was not executed here.** Everything in `lib/li/*.rb`, the tests, the demo and the benchmarks ran on Ruby 3.2.3. The Redis adapter is tested against a fake client with the same interface, the Sidekiq
jobs are tested by calling `perform` directly. **Rails, PostgreSQL, a real Redis and a real Sidekiq were not available in the build sandbox, so `schema.sql`, the controller sketch and the initializer are unexecuted.**
The code avoids Ruby ≥ 3.2-only syntax (it needs Ruby ≥ 3.0, Ed25519 needs the `openssl` gem ≥ 3.0, otherwise it falls back to HMAC automatically).

## Known limitations

* Knowledge is single-output, numeric, and polynomial/rational-centred; discovery fits polynomials (rational data). Richer function classes (piecewise, iterative solvers) are captured as hand-written procedures, not discovered.
* Normal-form equivalence is complete only for ring expressions; other identities rely on probing.
* Composition cost is a tree cost (shared sub-results are over-counted). First composition after a store change rebuilds the consumer graph (0.8 s at 20 000 capsules; warm requests ~1 ms).
* `lineage` names are tenant-local labels; central forks colliding names (`name~<id8>`).
* No vocabulary alias registry: concept names must match across tenants for retrieval/composition/behavioural dedup.
