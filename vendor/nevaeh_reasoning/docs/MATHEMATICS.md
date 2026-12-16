# Mathematical & Algorithmic Foundations

1. **Problem Decomposition (`ProblemDecomposer`)**: Models variables, relations, and constraints as a bipartite/undirected dependency graph $G=(V, E)$ and extracts connected components $C_1, \dots, C_k$, ordering subproblems deterministically by dependency depth and unknown count.
2. **Executable First-Principles Reasoning (`FirstPrinciplesReasoner`)**: Evaluates quantitative domain laws (conservation/balance, Euclidean reflection symmetry, periodic lattice tessellation, state invariants, Wilson EOQ convexity, 1D grid partition conservation $N W_{\text{col}} + (N - 1) W_{\text{gutter}} = W_{\text{total}}$, and Little's Law $L = \lambda W$) against applicability predicates and constraints, strictly distinguishing `:verified`, `:failed`, and `:unverified` outcomes.
3. **Analogical Reasoning (`AnalogicalReasoner`)**:
   - *Stippling -> Geometry*: Maps scalar intensity grid $I(r, c)$ to weighted spatial coordinates $(x, y, w)$.
   - *Pointillism -> Pigmentation*: Computes optimal swatch pairs $(S_{\text{even}}, S_{\text{odd}})$ whose checkerboard spatial optical average $\frac{1}{2}(S_{\text{even}} + S_{\text{odd}})$ minimizes squared RGB error to the target pixel while rewarding chromatic separation.
   - *Weaving -> Procedural Material*: Evaluates periodic warp/weft interlacing $(c + r \cdot s) \bmod (w_{\text{warp}} + w_{\text{weft}}) < w_{\text{warp}}$.
4. **Causal Reasoning (`CausalReasoner`)**: Topologically sorts causal DAGs, distinguishes root causes from downstream symptoms, detects shared-ancestor confounders, and evaluates interventions $\text{do}(X = x)$.
5. **Hypothesis Testing (`HypothesisTester`)**: Ranks candidate hypotheses by lowest experiment cost first, executes deterministic probes, and eliminates falsified hypotheses.
6. **Tactical Planning (`TacticalPlanner`)**: Orders milestones by satisfied dependencies and effort tie-breaking with explicit validation gates.
7. **Mathematical Simplification (`MathematicalSimplifier`)**: Combines like linear terms, prunes near-zero coefficients ($|c| < 10^{-12}$), divides out integer GCDs, and compares asymptotic operation costs at scale $N$.
8. **Resource-Aware Decision-Making (`ResourceDecisionMaker`)**: Enforces hardware RAM/CPU budgets and scores candidates across accuracy, reliability, latency, memory efficiency, and CPU efficiency.
9. **Self-Correction (`SelfCorrector`)**: Preserves `:fact` claims during conflicts while demoting contradicted, failed, or transitively affected non-fact claims to `:hypothesis` (`:revised_needs_revalidation`).
10. **Cross-Disciplinary Reasoning (`CrossDisciplinaryReasoner`)**: Composes explicit analytical roles across mathematics, physics, biology, chemistry, engineering, art, economics, and computer science.
