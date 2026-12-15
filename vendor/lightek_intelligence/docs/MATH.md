# Mathematical foundations

Every algorithm here is a standard, CPU-cheap mathematical procedure. Nothing is learned by gradient descent,
nothing needs a GPU, and every claim below is exercised by a test in `test/`.

## 1. Representation: knowledge is executable data

A **capsule** is a tuple `K = (σ, C, P, θ, D, E)`:

| symbol | meaning | field |
|---|---|---|
| σ | problem signature: ordered input ports `(name, concept, unit, [min,max])`, one output port | `inputs`, `output` |
| C | preconditions: boolean expressions over inputs | `conditions` |
| P | procedure: let-steps plus a result expression | `procedure` |
| θ | parameters with defaults | `parameters` |
| D | dependencies: content ids of capsules invoked by `call` | `dependencies` |
| E | evidence: reproducible vectors, counter-example vectors, aggregated outcomes | `evidence` |

Expressions are S-expressions in JSON (`["mul",["v","l"],["v","w"]]`). They are **data, never code**: the interpreter
(`Evaluator`) has a closed whitelist of 37 operations, so there is no `eval`, no I/O and no way to name a method.

* **Content addressing.** `id(K) = SHA-256(canonical_json(σ, C, P, θ))`. Lineage name, version, evidence and
  provenance are *not* in the id, so the same knowledge discovered twice has the same id, and an id can never
  be re-bound to different content.
* **Exact arithmetic.** Numbers are `Rational`. `1/10` is exactly `1/10`; `sqrt(9/4)` is exactly `3/2`.
  Floats appear only where mathematics forces them (`ln`, `exp`, non-integer powers, `pi`).
* **Deterministic cost.** Every AST node evaluated is one *op*. Ops are machine independent, so costs are
  reproducible (used by the optimiser and in the benchmarks).
* **Single output per capsule.** A multi-output problem is split into single-output sub-problems (`Problem#reduced`,
  one of the "lowest terms" reductions).

## 2. Reduction to lowest terms: exact polynomial normal form

`Simplify` maps an expression to a **Laurent polynomial over ℚ** in *atoms*:
variables `v:x`, constants `c:pi`, and *opaque* atoms (canonicalised sub-expressions such as `sqrt(...)`, `if(...)`,
`ln(...)`). A polynomial is `{monomial → coefficient}`, a monomial is a sorted list `[(atom, exponent)]`.

**Theorem (uniqueness).** The ring ℚ[x₁,…,xₙ,x₁⁻¹,…,xₙ⁻¹] is a free ℚ-module on its monomials, so two ring expressions
are equal as functions on an infinite domain **iff** their coefficient maps are equal. Hence
`(a+b)² = a² + 2ab + b²` and `((a+b)² − (a−b)²)/4 = ab` normalise to byte-identical output
(`test_core#test_ring_identities…`, `test_learning#test_identical_and_structural`).

Rules (all exact):

* `+, −, ×` and non-negative integer powers `|n| ≤ 64`: polynomial arithmetic (repeated squaring). A term-count cap
  (`MAX_TERMS = 400`) bounds the work; beyond it, canonicalisation is abandoned and the raw expression is kept.
* **Division**: by a constant → scale by `1/c`; by a single monomial → exponent subtraction (`xy/y = x`);
  by a multi-term polynomial → the opaque atom `inv(canonical(den))`.
* **Comparisons** become sign tests of a normalised polynomial: `a<b ⇒ gt0(b−a)`, `a≤b ⇒ ge0(b−a)`, `a=b ⇒ eq0(a−b)`;
  the polynomial is scaled by a *positive* constant so the leading coefficient has absolute value 1 (sign is preserved,
  so `2x>2y` and `x>y` coincide). `not` is pushed through (`¬gt0(p) = ge0(−p)`); `and/or/min/max` are flattened, sorted and de-duplicated; `if` with a literal or
  equal branches is folded.
* **Constants** are folded exactly (`sqrt(9/4) → 3/2`, `floor`, `abs`, `exp(0)`, `ln(1)` …).
* **Inlining**: `call` nodes are replaced by the callee's polynomial with arguments substituted, so a composed solution
  is one flat expression; let-steps are substituted sequentially.
* **Positional renaming.** Inputs are renamed `$0,$1,…` in sorted-concept order, so local variable names and input order
  never affect the normal form. `skey = SHA-256(signature, normal form, canonical preconditions)`.

Not claimed: completeness for non-polynomial identities (`sqrt(x²)` vs `x`, trig-like identities). Those are handled by the
probabilistic layer in §6.

## 3. Retrieval without embeddings

Four tiers, cheapest first (`Retriever`):

1. **Exact / adapted** – hash lookup `output_concept → capsules` (O(1)), then a *symbolic* match: the capsule's
   **essential** inputs (free variables of the normal form, i.e. dead inputs are dropped) must be bindable to givens by
   concept, with units convertible. Unit conversion is an exact rational factor `f(u→v) = base(u)/base(v)`
   (`ft→m = 381/1250`), so `10 ft × 10 ft` returns exactly `100 ft²` from an `m`-based capsule. `exact` = identical signature, `adapted` = renaming /
   extra givens / conversions. Preconditions are evaluated on the supplied values.
2. **Partial** – right output, some essential inputs unavailable; the missing concepts are the sub-goals handed to the composer.
3. **Similar** – sparse TF-IDF over explicit features (`out:`, `in:`, `dom:`, `tag:`, `op:`, words). With
   `idf(t) = ln(1 + N/df(t))`,

       sim(q, d) = Σ_t q_t·idf(t) · d_t·idf(t)  /  (‖q‖·‖d‖)

   Candidates come only from *selective* tokens (`df ≤ max(50, 5% N)`), keeping the best 200, then scored exactly;
   cost is O(candidates × tokens), independent of N for selective queries. Similar hits are hints; they are never executed automatically.
4. Failure memory: failed approaches are stored keyed by `(problem signature, approach)` so they are not retried.

## 4. Composition: cheapest derivation in an AND/OR hypergraph

Nodes are *concepts*; each capsule is a hyper-edge `{input concepts} → output concept` with weight `w = cost(capsule)`.
The cheapest derivation cost satisfies

    c(x) = 0                              if x is given
    c(x) = min over capsules k producing x  [ w_k + Σ_{i ∈ inputs(k)} c(i) ]

The combining function is *superior* in Knuth's sense (monotone, ≥ each argument), so **Knuth's generalisation of
Dijkstra (1977)** computes it exactly: pop the cheapest finalised concept, decrement the pending-input counter of every
consuming capsule, and when it reaches 0, relax the output. Complexity O((V+E) log V) with a binary heap. Only edges
reachable from the givens are touched (the consumer graph is cached per store epoch), so a request costs time proportional
to the *relevant* subgraph: 1.2 ms at 20 000 stored capsules in `bench/RESULTS.md`.

*Caveat (stated, not hidden):* the cost is a *tree* cost; a sub-result used twice is counted twice. Minimum cost with sharing
is NP-hard in general, the tree cost is a safe upper bound.

**Conditional logic.** If several capsules produce a concept and some have preconditions, the alternatives sorted by cost form a
guard chain `if(g₁, A, if(g₂, B, … fallback))` ending at the first unconditional producer (or `na`, "not applicable"). Preconditions of
non-guarded paths are hoisted into the composite's own `conditions`.

**Lowest terms.** The plan is inlined and normalised (§2): a 12-step chain `x ↦ 2x+1` collapses to `4096·x + 4095`;
`area → litres → cost → VAT` collapses to one monomial sum. **N-version check:** an independent plan runner executes the
original capsules step by step and generates the composite's evidence vectors, so a bug in the simplifier would be caught
by validation (`reproducibility` check compares the interpreter with the normal form too).

## 5. Acquisition: discovering formulas by exact linear algebra

Given observations `(xᵢ, yᵢ)`, try models of increasing total degree `d = 0,1,2,…` (Occam order). With monomial basis
`m₁…m_M` solve `A c = y` where `Aᵢⱼ = mⱼ(xᵢ)` by **Gauss-Jordan elimination in ℚ**:

* inconsistent system ⇒ the degree-`d` model is rejected (recorded as a failed approach);
* rank < M ⇒ under-determined, rejected;
* a unique solution is **accepted only if the held-out quarter of the samples is reproduced exactly**.

Sample complexity: at least `M+1` training rows (`M = C(n+d, d)`; 3 variables, degree 3 ⇒ 20 monomials ⇒ 21 rows). The demo shows
the fit *failing honestly* at 24 samples and succeeding at 48.
Noisy data: solve the exact normal equations `(AᵀA)c = Aᵀy` in ℚ, then snap each coefficient to the simplest
rational within `tolerance/10` (`Rational#rationalize`), and require the hold-out error ≤ `tolerance`.
No floating point is involved, so results are reproducible bit for bit.

## 6. Validation and equivalence by random probing

**Schwartz–Zippel lemma.** A non-zero polynomial of total degree `d` over a field vanishes at a point drawn uniformly from `S^n` with probability ≤ `d/|S|`.
Probe coordinates are drawn from `|S| = 1009` values (SHA-256 derived, deterministic across machines), so for `k` probes

    Pr[two different degree-d polynomials agree on all k probes] ≤ (d / 1009)^k   (d=8, k=24 ⇒ < 2⁻¹⁶⁰)

Used for: conflict detection against active knowledge, behavioural deduplication, evolution assessment.
*Caveat:* the bound assumes probes are unpredictable to the contributor. The probe points are a pure function of a seed; a central
server therefore **should** set a private `Probe.salt` (supported, tested) so a contributor cannot craft a function that
agrees on known probes.

Validation checks (`Validator`): schema (strict allow-list) → safety (whitelist, depth ≤ 24, nodes ≤ 400, `|exponent| ≤ 64`, no unbound variables, call depth ≤ 4)
→ identity (content id) → **applicability** (preconditions satisfiable on the declared domain, procedure *total* on every admissible probe, fuel/magnitude budget)
→ **correctness** (≥3 evidence vectors reproduced) → **reproducibility** (two runs bit-equal; interpreter equals normal form) → **compatibility** (no disagreement with active
knowledge with the same signature) → **efficiency** (static cost ≤ 400 ops).

## 7. Deduplication

Three tiers: identical id → equal `skey` (ring-equivalent) → **behavioural**: same output concept/unit and input concepts/units (order and
local names free), different algebra. For the behavioural bucket key evaluate the capsule on the *diagonal* `f(v,…,v)` at 6 points, which is invariant under input permutation, hash it with arity and output; candidates in the same
bucket are then compared on 24 probes (`both-defined ≥ 6`, no disagreement, same domain). **Different input concepts are never assumed to be aliases**: merging `paint = area/10` with `tax = amount/10`
would destroy knowledge; vocabulary aliases must be declared explicitly.

## 8. Resource optimisation: which operation is cheapest?

For a request with concrete values the strategies are *memo*, *retrieve*, *compose*, *calculate*, each with estimated cost `cᵢ` (ops) and success probability `pᵢ`
(Laplace estimate `(s+1)/(n+2)` from observed outcomes, i.e. the mean of a Beta(1,1) posterior). Trying them in order σ costs

    E[σ] = Σ_k c_σ(k) · Π_{j<k} (1 − p_σ(j))

**Claim:** `E` is minimised by sorting ascending on `c/p`. *Proof (exchange argument):* swapping adjacent strategies `i,j` after a prefix reached with probability `R`
changes `E` by `R·[(c_j + (1−p_j)c_i) − (c_i + (1−p_i)c_j)] = R·(p_i c_j − p_j c_i)`, which is ≥ 0 exactly when `c_i/p_i ≤ c_j/p_j`; so any inversion can be removed without
increasing `E`. (`test_optimizer#test_ratio_rule_minimises_expected_cost` checks this against all 120 permutations for 50 random instances.)

Calculation is the last resort *and a learning opportunity*: each calculated answer is recorded as a private observation; once enough exist, §5 turns them into a capsule and
later requests are retrieved (40 → 5 ops in the demo). Cached results remember the capsules that produced them and are ignored once any is no longer active; composites are retired when a constituent is superseded.

## 9. Synchronisation, versioning, rollback

* **Hash-chained signed ledger.** `hash_n = SHA-256(canonical(entry_n ∥ seq_n ∥ hash_{n−1}))`, signed with Ed25519 (HMAC-SHA256 fallback on runtimes without Ed25519).
  A client verifies sequence, chain link, hash and signature before applying anything, then **re-validates the capsule locally** (never trust the server blindly).
* **Incremental.** A client asks for `entries since seq`; transfer is O(new entries) (benchmark: 10 new entries = 14.7 KB).
* **Contributions** are signed envelopes `{tenant, counter, capsule}`; strictly increasing counters defeat replay.
* **Anti-entropy.** Active ids are bucketed by first hex digit (16 buckets), root = H(bucket hashes). A root mismatch after a pull triggers a
  signed bucket diff and a signed per-capsule fetch of only the differing buckets (`test_reconcile_heals_divergence`).
* **Versions & rollback.** Each lineage has an append-only version list and an activation *stack*; supersede pushes, rollback pops (or jumps to a named id).
  Nothing is ever deleted, ids are immutable, history is always complete.

## 10. Isolation

Data may leave an instance only if **all** hold: (1) a human/steward authorised that capsule; (2) it passes the schema allow-list (no free-form fields, 160-char printable summary);
(3) no scanner finding (e-mail, SSN, Luhn-valid card numbers, phones, IPs, API keys, JWTs, private-key headers, credential assignments, high-entropy tokens, numeric literals > 12 digits,
the tenant's **vault** — salted SHA-256 digests of private values — and a term deny-list); (4) the exported capsule is self-contained (no local dependencies), its evidence is
*regenerated synthetically* at generic points from the procedure itself (customer-observed vectors never leave), and only an *aggregate* `(n, passes)` is attached when `n ≥ 5`.
Central re-runs the privacy scan independently. Limits: scanners are heuristics, so the explicit authorisation gate is the primary control, and a procedure's structure and constants are
disclosed by design; no differential-privacy guarantee is claimed.

## 11. Evolution

`Evolution.assess(old, new)` compares behaviour on 48 probes aligned by concept:
**correction** (they disagree *and* counter-example vectors that `new` satisfies prove `old` wrong), **coverage** (agree on the overlap, `new` defined on more), **efficiency** (identical behaviour, ≥20% fewer ops).
Disagreement without proof, a narrower domain, or no measurable gain are rejected. The lineage's owner may supersede directly; anyone else needs corroboration by ≥2 tenants. Supersession moves the
pointer; rollback moves it back.
