# LAI scene-linear fixture verification (proposed / unverified)
This is strictly an offline, CPU-only control-plane fixture slice: no endpoint,
provider dispatch, LOM write, real actor authorization, or real likeness sign-off.
The archived lifecycle, operations, permissions, quality-profiles and photo
template schema remain authoritative. Quality is proposed_uncalibrated and Mac
hardware is unverified. The fixture IDs and synthetic pixels are not source
references. No private prompt or reference bytes are committed.

Run from studio-desktop in a dedicated worker (Linux example):
```sh
ulimit -Sv 5242880
ulimit -Hv 5242880
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 PYTHONPATH=. \
  LAI_FIXTURE_OUTPUT=/tmp/lai-fixtures python tests/test_lai_fixture_quality.py -v
```
Use an empty output directory. Requires numpy and jsonschema. The verifier
rejects an uncapped process and takes the existing cross-process production lock.
No fallback. The Mac must independently prove that its process limits apply.

The compiler verifies all 15 archived lighting/object cases, using matched
camera, seed, samples, resolution, target revision digest and preset digest.
Synthetic 8x8 FLOAT B/G/R files carry explicit AP1/D60 chromaticities and
scene-linear ACEScg / no-view metadata. At present only uncompressed, single
part scanline FLOAT RGB (<=512 px per edge) is supported; other EXRs are
not_run, not silently converted. Metadata declares fixture settings and is not
proof of actual rendering. The relative error convention is per RGB component,
abs(candidate-reference)/max(abs(reference),1e-6). Per-case mean and nearest
rank p99 are aggregated by maximum; nonfinite pixels are counted once for
either image, summed across cases. RSS is the verifier process high-water mark,
not the provider/render peak or virtual memory. Missing/mismatched/nonfinite
data cannot produce a passing quality receipt. Input file SHA-256 digests,
registry and preset schema digests and receipt artifact are checked; lifecycle
compiler only consumes a fresh measurement, not a supplied receipt.

Simulated lifecycle events use existing core.transition and registry rules.
Nevaeh assisted writes are proposals until simulated acceptance; autonomous
requires a simulated scoped project/budget/checkpoint. A distinct simulated
reviewer and explicit simulated visual signoff are required for approval;
rejection and quarantine follow their registry roles. The resulting fixture
ledger is separate from real state. No real human signoff or rig readiness is
inferred. The separately generated fixture ledger records riggingBlocked=true.

Before any real rigging: manually review silhouette, edges, editable layers in
GIMP (private source remains in erasable vault); confirm input EXR color
metadata, review display-mapped contact sheets separately, render the real
matrix using a verified local provider, verify MaterialX/Ozz assets and
topology/weights, and obtain independent human likeness approval.
