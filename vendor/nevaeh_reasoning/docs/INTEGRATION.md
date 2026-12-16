# Integration & Epistemic Provenance Guide

## Evidence-Based Epistemic Provenance
Every `Nevaeh::Epistemic::Claim` records its epistemic category (`:fact`, `:assumption`, `:hypothesis`, `:conclusion`) alongside a discrete `validation_state` (`:verified`, `:unverified`, `:failed`, `:falsified`, `:assumed_unverified`, `:externally_verified`, `:revised_needs_revalidation`), supporting `evidence`, `assumptions`, `checks_passed`, and `checks_failed`—eliminating unsupported numerical confidence scores.

## General Engine Coordination & External Hooks
`Nevaeh::Engine#solve_structured_problem` coordinates all ten reasoning algorithms on unfamiliar structured problems without requiring a domain-specific demo wrapper, using `Nevaeh::ExternalBoundary`:
- `knowledge_provider`: Fetches external facts/rules for query keys without duplicating Lightek's knowledge representation or retrieval layer.
- `validator_hook`: Allows external schema/domain validators to inspect synthesized outputs before acceptance.
- `trace_sink`: Emits structured `lightek.nevaeh.v1` JSON/Hash packets to Lightek's external persistence and distributed synchronization subsystems.
