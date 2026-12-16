# Nevaeh — Computational Reasoning for Lightek Intelligence (LI)

Nevaeh implements deterministic, CPU-first, mathematically grounded computational reasoning and problem-solving algorithms for **Lightek Intelligence (LI)**.

## Governing Principles
- **Simple concepts combined together create more sophisticated concepts.**
- **Reduce before expanding.**
- **Understand before executing.**
- **Validate before advancing.**
- **Retain what has been learned.**
- **Intelligence should be measured by what it accomplishes with the resources available, not by how many resources it consumes.**

## Scope & Boundary with Other Lightek Teams
Another engineering team builds **knowledge representation, retrieval, persistence, validation, composition, and distributed synchronization**. Nevaeh does **not** duplicate those systems:
- Epistemic claims (`:fact`, `:assumption`, `:hypothesis`, `:conclusion`) and structured `ReasoningTrace` logs are serialized to clean Ruby Hashes/JSON for handoff to external persistence and sync services.
- `Nevaeh::ExternalBoundary` provides optional hook points (`knowledge_provider`, `trace_sink`, `validator_hook`) without coupling Nevaeh to a specific database, storage engine, or network protocol.

## Hardware Target
Designed to run deterministically on standard CPUs with zero external APIs, LLMs, embeddings, or neural networks—explicitly sized for older Intel hardware such as an **8 GB 2013 MacBook Pro** (`Nevaeh::HardwareProfile::MACBOOK_PRO_2013_8GB`).

## Running Tests & Benchmarks
```bash
ruby test/test_nevaeh.rb
ruby benchmark/run_benchmarks.rb
```
