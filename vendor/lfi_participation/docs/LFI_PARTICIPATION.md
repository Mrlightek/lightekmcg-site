# LFI Advertising & Economic Participation Intelligence

## Core Invariants
1. **Exact Decimal Arithmetic:** All revenue, allocations, rewards, forecasts, and settlements use `BigDecimal` (`Nevaeh::LFI::DecimalMath`) rather than `Float`.
2. **No Over-Distribution:** Revenue allocation never exceeds available settled/net revenue after operating costs and contractual obligations.
3. **Non-Coercive Participation:** Customers are never required to view advertisements or participate in reward programs to access their own funds or essential banking services.
4. **Anti-Fraud & Cyber Intelligence Hooks:** Blocks bots, fabricated engagement, duplicate impressions, duplicate rewards, and unauthorized allocations, recording alerts for Lightek Cyber Intelligence.
5. **Double-Entry & Idempotency:** Every settlement posts balanced debit/credit entries keyed by `idempotency_key` and supports Dymond Bank ledger hooks.
6. **Privacy-Preserving Learning:** Records only aggregate cohort outcomes (`cohort_size`, `avg_net_benefit_per_participant`, `fraud_rate`) with verified evidence—never PII, account IDs, balances, or transaction histories.
7. **Transparent Reporting:** Separates earned rewards, pending rewards, settled funds, actual realized returns, and non-guaranteed hypothetical investment growth.

## Known Limitations
- In-memory deduplication maps and ledger arrays (`@seen_impressions`, `@seen_reward_keys`, `@ledger_entries`) should be backed by persistent storage and distributed locks in multi-node production environments.
- External advertiser feeds, merchant clearing feeds, and Dymond Bank adapters are wired via hooks/parameters rather than hardcoded external endpoints.
- Large-cohort fan-out (e.g., 1,000,000 users) should run in bounded worker batches on resource-constrained hardware.

## Corrected review package
- `available_user_pool` and `available_settled_pool` are trusted cumulative funded ceilings, not remaining balances. Reward pool IDs and debit accounts must be canonical and authorized by the host. Reservations count pending and confirmed amounts. Reward reservation and bank settlement are separate stages; the host must link each authorized reward to its corresponding bank transfer and prevent unrelated transfers.
- `accounting_state:` optionally shares the same in-process state hash between instances. This is NOT durable storage. Production must map reservations, unique keys and confirmation state to existing Dymond Bank transactional storage with database locks; no new database is included. Do not use this module for real funds before that integration.
- The bank hook must return literal `true` only after durable confirmation and must implement persistent idempotency using the supplied key and identical entry. False/nil or exceptions retain the reservation for retry. Unknown outcomes require reconciliation; no automatic release. A confirmed transfer followed by a process crash is safe only with the production bank's durable idempotency and reservation persistence.
- Inject the existing experience memory via `memory:`; no replacement Discovery class is defined. Without injection, program outcomes remain local and no principle is persisted.
- Individual benchmark loops calculate each user's cent allocation and verify the sum, without creating accounts or posting transfers. Other benchmark metrics are synthetic aggregate projections and fraud checks. Linux Ruby 3.3.8, not Mac runtime acceptance.
- Existing public methods remain; bank hook acknowledgement is now explicit. Existing test fixture was updated to return true. Added regression tests for cumulative limits, retries, missing confirmation, conflicting keys, concurrent rewards, rounding and goal arithmetic.
