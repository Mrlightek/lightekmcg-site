# Experiential Learning & Discovery — Integration & Architecture Guide

## Components & Epistemic Separation
- **Reasoning Engine V5 (`lib/nevaeh/reasoning/engine_v5.rb`):** Deterministic fact assertion and rule inference with trace and operation counters.
- **ExperienceMemory (`lib/nevaeh/discovery/experience_memory.rb`):** Bounded storage for episodes, failures, and promoted principles, plus falsification deduplication and persistence hooks.
- **DiscoveryEngine (`lib/nevaeh/discovery/discovery_engine.rb`):** Problem decomposition, knowledge sufficiency checks, candidate prioritization, hypothesis formulation (`:hypothesis_unverified`), raw experimental observations (`:experimental_observation`), evidence-gated validated knowledge (`:validated_knowledge`), concept combination, cross-domain transfer, learned-solution caching/reuse, persistence restoration, and Lightek Intelligence submission (`lightek_intelligence_hook`).
- **No Competing Infrastructure:** Reuses existing persistence hooks and Lightek Intelligence integration boundaries without creating another database or distributed knowledge engine; runs CPU-only on a 2013 Intel MacBook Pro running macOS Big Sur.
