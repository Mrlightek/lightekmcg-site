# Lightek Financial Intelligence (LFI) — Economic Participation Deliverable

This archive contains the **Advertising and Economic Participation Intelligence** expansion (`Nevaeh::LFI::EconomicParticipationIntelligence`), designed as an additive module without replacing or restarting existing LFI implementations.

## Contents
- `lib/nevaeh/lfi/economic_participation.rb`: Core Ruby implementation using exact `BigDecimal` arithmetic, double-entry settlement, idempotency, anti-fraud and non-coercive participation checks, Dymond Bank & Cyber Intelligence hooks, privacy-preserving aggregate learning, and transparent reporting.
- `test/test_lfi_participation.rb`: Minitest unit and guardrail test suite.
- `benchmark/run_participation_benchmarks.rb`: CPU-first benchmark harness across `1,000`, `100,000`, and `1,000,000` participating users.
- `docs/LFI_PARTICIPATION.md`: Architecture notes, invariants, and known limitations.
