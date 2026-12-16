# Lightek Financial Intelligence (LFI) — Integration & Architecture Guide

## Role in Lightek & Dymond Bank
- **Intelligence Layer Only:** LFI provides financial reasoning, cash-flow and reserve modeling, debt/goal planning, portfolio and risk assessment, purchasing-power projections, opportunity discovery, individual/household/business scoping, evidence-gated reusable knowledge, and measurable customer outcome tracking.
- **No Competing Banking Infrastructure:** LFI does not introduce a replacement banking system, external database, or competing accounting ledger. Integration with Dymond Bank occurs via `dymond_bank_hook` callbacks and explicit account parameters.
- **CPU-Only Execution:** Pure Ruby using standard library + `bigdecimal`, with zero external AI dependencies or GPU requirements—compatible with a 2013 Intel MacBook Pro running macOS Big Sur.

## Entrypoints & Dependencies
- Entrypoint: `bin/lfi_entrypoint.rb` (`LightekFinancialIntelligence.build_stack`)
- Preserved Core: `lib/nevaeh/lfi/core_intelligence.rb` (`Nevaeh::LFI::CoreIntelligence`, `Nevaeh::LFI::DecimalMath`)
- Analytical Suite: `lib/nevaeh/lfi/analytical_suite.rb` (`Nevaeh::LFI::AnalyticalSuite`)
- Dependencies: `Gemfile` (`bigdecimal`, `minitest`)
