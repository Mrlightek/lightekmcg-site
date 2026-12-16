# LFI advertising participation owner review

This draft is stacked on the LI exchange in [PR #530](https://github.com/Mrlightek/lightekmcg-site/pull/530). The supplied module, tests and benchmark are preserved under `vendor/lfi_participation`. Rails uses its revenue and goal calculations. Dymond Bank stores reserves, balances, ledger entries and settlement receipts in the existing application database.

## Funding and settlement

| Stage | Existing authority and new connection |
| --- | --- |
| Verify collected revenue | Studio's delivered broadcast advertising payment and Dymond Bank's existing verified available-charge check. The source must also match a succeeded USD bank charge and exactly one booked credit on the platform account. |
| Fund rewards | A separate steward action snapshots approved costs and participation basis points. The cumulative customer ceiling is rounded down to cents. The existing station, producer and network allocations are protected before applying the percentage. |
| Reserve | The operator records a reviewed participation evidence reference and an exact recipient-owned account. The pool and funding account locks serialize cumulative reservations. Unique request and evidence keys prevent duplicate allocations. Both accepted and unaccepted reservations count. |
| Customer opt-in | The authenticated recipient can accept the exact saved offer. The request supplies consent only. The account, amount and funding source come from the reservation. |
| Settle | Sidekiq uses Dymond Bank's existing account debit, credit and transaction methods. Both ledger entries, the succeeded transfer receipt and the reward's confirmation commit together. The same request key returns the same settlement. |
| Recover | The existing Sidekiq scheduler requeues due accepted rewards from PostgreSQL. Held or unavailable funds leave the reservation pending. A replacement worker can recover an accepted reward after the original Redis delivery is lost. |

For owner review, `DymondBank::BroadcastAdvertising::Participation.fund!` accepts an existing delivered payment and matching bank transaction. Finance must book the collected platform credit and attach the matching payment, charge reference and idempotency reference before funding. The integration accepts direct broadcast placements. Provider statement, creator view and creator-support payouts keep their existing paths.

`reserve!` is a privileged server-side call. Its evidence reference names an independently reviewed eligibility record. Existing anonymous ad telemetry does not attest to a customer's eligibility. This draft uses operator approval for that decision and does not enable an automatic impression reward. `POST /api/nevaeh/participation/rewards/:request_key/accept` accepts an existing reservation for the authenticated customer when `opt_in` is JSON `true`. There is no enrollment requirement for banking access. Accounting must review subsequent charge disputes and any reversals of already confirmed rewards under its current procedures.

The Nevaeh executable API accepts the read-only capability `money.participation.goal`. Supply `current_progress`, `target_objective` and `avg_reward_per_unit` as USD decimal strings, plus `max_units_per_period` and `periods_remaining` as whole numbers. Optional `opt_out_categories` are echoed as category codes. The reward estimate and limit should already reflect the customer's eligible and preferred activities. The result is a projection and creates no reservation, transfer or LI exchange contribution. Customer records stay in the existing financial and request authorization boundaries.

## Synthetic acceptance

Use a Rails test database and loopback Redis 13. The fixture creates synthetic ledger funds and substitutes only the verified Stripe receipt read. Customer debit, credit, transaction receipts and balances use the actual Dymond Bank models. No provider payment or bank payout is initiated.

```sh
bundle exec ruby vendor/lfi_participation/test/test_lfi_participation.rb
RAILS_ENV=test bin/rails db:prepare db:migrate
RAILS_ENV=test bin/rails test test/integration/ad_participation_test.rb
DB_HOST=127.0.0.1 RAILS_ENV=test REDIS_URL=redis://127.0.0.1:6379/13 STUDIO_CPU_WORKER=1 bundle exec ruby test/acceptance/ad_participation_live.rb
```

The integration benchmark records funding and reservation latency, two-connection PostgreSQL contention, acceptance and enqueue time, Redis-to-Sidekiq queue wait, worker and SQL time, confirmed replay latency and 500 goal calculations. It uses one synthetic placement and makes no production throughput claim.

The [full-stack synthetic acceptance run](https://github.com/Mrlightek/lightekmcg-site/actions/runs/49549340248/job/152559023698#step:13:1) exercised the supplied suite, authenticated Rails requests, the pinned Dymond Bank dependency and a replacement Sidekiq process. The original LI exchange, focused Nevaeh, Studio resources and native CMS checks also passed in that run.
