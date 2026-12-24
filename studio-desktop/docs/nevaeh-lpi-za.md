# Nevaeh/LPI Z→A planner and artifact ledger — incremental slice

## Authority

Ground truth: LS-Database-Schema-Gemini.zip, SHA-256
`a1d57a56e350bfed90672c97815303425b7e6a0adc03a4584be140a3d33b8135`.
Archive source baseline: 4927d9fc9a8094a49de24316779823c22ed076ff.
Integration reviewed against develop (bb08036ce417b2c2d410c4255422d470026f6ff7).

The current LPI registry already exposes 34 recipes. The new planner walks
terminal stages backward, resolves exact upstream pins (latest along a branch),
reports missing and ambiguous inputs and quality gates, preserves registry
status, and exposes a blocked/advisory Z→A graph through the existing lpi.plan
internal capability. A graph is not a build receipt. No new HTTP route exists.

| Store | Owner / boundary |
| --- | --- |
| projects/commits/members/versions/assets | LOM canonical project history; not modified by this slice |
| lii_vault / lii_blob | private bytes and retention index; read and hash only |
| lii_record / lii_edge | immutable digest-only references and provenance |
| lii_job / lii_output / lii_job_event | existing fenced queue and local output receipts |
| lpi_journal | committed namespaced planner blockers and artifact read-back observations |
| separate workflow store commits/proposals/settings/events | Nevaeh policies, not LOM; untouched |
| LAI | rights registry loaded, no new rights or operations granted |

No schema migration, no extra columns, no private prompt or media in journal.
The journal's committed flag indicates the observation is persisted, not that
a job succeeded. Unknown/ambiguous pins and every unverified provider stay
blocked, including proposed operations. The new graph is advisory to existing
manual Studio workflows; their separate legacy execution routes are not migrated.

## Operation support

- Existing `lpi.plan`: Z→A graph exposed, no dispatch. `record_plan` records
  blockers when called by the existing plan persistence path.
- `record_lii_blockers`: trusted local service-level function, uses the
  existing LII Service dry-run and the LPI journal. Reviewed generation
  contract only; other ops record blockers, never dispatch.
- `audit_lii_artifact`: trusted local service-level function, reads back
  committed LII output and corresponding immutable artwork revision,
  verifies job/attempt/request identity, digests, bytes, PNG integrity,
  dimensions, provenance and current reference consent. Historical output
  verification does not establish planner authorization or human approval.
- LAI publication, export, training, external or non-generation execution:
  deliberately blocked/unbound; no external fallback.
- No automatic retry or new success row. The actual historical LII state is
  independent of the new artifact observation.

## Hardware admission

Always enforce lpi.hardware.mbp2013_bigsur: CPU, at most one heavy job,
5120 MiB maximum admission. Unknown runtime measurements block. This is
an admission check, NOT an OS-enforced RSS limit. The stricter existing
1024 MiB/720p/8-sample specialist limits remain in force.
Source provides a shared film production lock (film/managed.py) but the
LII queue has its own worker lock and no reviewed global bounded execution
adapter. The archive explicitly identifies the missing Gatekeeper contract.
Consequently this slice never dispatches jobs, irrespective of request
parameters. Future dispatch must bind trusted host identity, Gatekeeper
decisions, pinned local weights, actual machine probe and measured peak,
shared production lock, resource-limited worker, lease fence, typed
output checks, and atomic verified receipt before marking accepted.
No approval or provider status is synthesized.

## Reproduce

From studio-desktop, with the owner-supplied archive extracted outside the
repo, run:

```sh
LS_SCHEMA_DDL=/absolute/path/to/02-lom-all.sql \
  python3 -m unittest discover -s tests -p test_nevaeh_lpi.py -v
```

The test DDL initializes only an in-memory SQLite database. Never apply that
snapshot to a live Studio DB. Tests use the source LII store and generated
synthetic PNG fixture to test receipt read-back; no render/AI provider was
executed. Local test platform: Linux; Intel Big Sur runtime, production
model execution, hard resource enforcement and visual quality unverified.

## Increment: existing authority and shared production lock

The repository's actual Rails authorization implementation is
`app/services/gatekeeper.rb` and `app/services/gatekeeper/authorization_service.rb`.
Its registered-capability check and special persisted-subject policies are not
an offline LII dispatch contract. The desktop site transport only exposes
allowlisted calls to the existing authenticated site executor; none is an LII
authorization-only operation. No endpoint, Rails fallback or permission
mapping has been introduced.

The planner calls the shared existing Studio LCI grant lookup, expiry,
revocation and audit-chain verifier (extracted from `lci_service.handle`),
checks the pinned project head/revision and halt state, validates actor and
existing governance-read permission. This only authenticates the metadata
inspection; even valid credentials leave `GATEKEEPER_LII_BINDING_UNVERIFIED`.
No local grant is treated as creative execution permission. Credentials are
outside the request digest and never recorded in the LPI ledger.

The LII queue's `drain` now acquires the same `film.managed.acquire_production`
file lock as film jobs before recovery/lease. Lock contention leaves queued
jobs unchanged. The lock remains held through the job's terminal transaction
and is released on exit/exception. Existing gallery polling attempts drainage
again. This is limited to the queued LII worker; no other legacy routes or UI
were migrated; a child surviving host process termination is not proven
fenced. No claim of global OS memory enforcement is made.

### Verification (Linux x86_64, cached Studio checkout + pinned touched sources)

- New control-plane tests: 10 passed (including actual separate-process flock
  contention, scoped grant, expiry, revocation, audit tampering and halt).
- Existing `test/lii.py`: 5 passed, 1 skipped (live SD1.5).
- `test/lpi-runtime.py`: 34 recipe plans, 95 Kaiso round trips and evaluations.
- `test/lci-service.py`: 55 Kaiso preview/HTTP approval and review cycles,
  concurrent approval consumption, revocation, halt and audit; 18 unavailable
  capabilities rejected.
- `test/lci-integration.py`: 22 strict examples, 22 unexpected-field checks,
  12 negative cases.
- `test/lpi-reference.py`: 328 cases, 0 failures.
- `test/lpi-input-outcome.py`: incomplete sources rejected before allocation.
- Full repository checkout/CI not run locally (connector source access).

One real local CPU provider attempt: existing BiRefNet lite ONNX matte adapter,
hash-pinned 224005088-byte weights, 128x160 synthetic input; inherited address
space cap 5120 MiB and the shared production lock. Provider exited 1;
adapter reported “Local foreground inference failed; verify the CPU ONNX
runtime and available RAM”. No output artifact or success receipt exists.
The adapter suppresses worker stderr; precise failure cause is unverified.
Status: `FAILED_LOCAL_PROVIDER_PROBE`, `UNVERIFIED_ON_MAC`. No external fallback
or additional live probe executed. The control-plane remains blocked.

## Local SD 1.5 character evidence and CPU enforcement

This increment changes no schema or endpoint and leaves the existing Gatekeeper
dispatch block in place. The owner schema says Gatekeeper supplied no LII
authorization contract; neither the Rails registered-capability check for
another operation nor a Studio LCI governance-read grant establishes creative
execution permission. A separately reviewed Gatekeeper policy binding is still
required at intake, queue and lease.

On the target Mac, from the updated source directory, with Studio production
jobs stopped and previously installed, license-reviewed weights:

    python3 -B -m film.lii_setup --probe-only

This command does not download anything. It rechecks the pinned engine and
weights and runs two small (256 x 320, four steps, seed 42) CPU provider probes
using an original synthetic character prompt and its generated reference.
Normal LII provisioning also runs this revised probe. The probe uses the
existing production flock and CPU adapter; it does not accept private user
inputs or authorize the Look & Cast endpoint.

The native worker inherits the production lock and the tighter of the existing
address-space limits or 5120 MiB; the wrapper does not raise a zero inherited
limit. A separate bounded child must demonstrate that an oversized mapping is
rejected without touching its pages. The native child is timed, its peak RSS
is measured using wait4, and a timed-out process group is killed before release.
The observation is not a proof of whole-machine RAM usage or an adversarial
sandbox. The existing CPU-only build and no-external-inference rule remain.

Evidence is local to ~/.lightek-studio/lii/current/:
- probe-character.png and probe-character-reference.png (synthetic only)
- probe-worker.log (synthetic worker diagnostics, never private references)
- probe.json (existing evidence file; host facts, adapter/verifier hashes,
  CPU limit, peak RSS, and two matching, distinct PNG receipts)

Missing, invalid, stale, changed, or nonmatching artifacts no longer activate
the SD 1.5 runtime based only on receipt strings. The provisioning probe refuses
to claim success until both PNGs have been re-read and independently verified.
A technical artifact is not visual sign-off or production authorization.

Linux validation: 7 LII tests passed, 1 live model test skipped; 10 existing
planner/receipt tests passed using the owner's schema snapshot (test-only).
The real child RLIMIT_AS soft/hard limits were 5368709120 bytes and the
oversized virtual mapping was rejected. A child retaining the production
lock after its parent was killed was tested with a non-model subprocess.
Actual SD 1.5 probe in this environment: BLOCKED_MISSING_WEIGHTS (exit 1).
Intel Big Sur model execution, peak RSS, and production dispatch remain
UNVERIFIED_ON_MAC. No generated character is claimed.

### Human-confirmed local Look & Cast preview binding

The owner authorized a narrow manual preview binding through the existing
desktop film Gatekeeper. This does not authorize saved-project dispatch,
autonomous jobs, publication, likeness approval or a new schema. Use the
existing loopback Generate route with its session token. The server checks the
existing LII permission registry, an explicit single-preview consent and the
logged-in Mac console user's independent native confirmation. The server
rechecks the input binding and probe evidence under the production flock.
An artist can supply a reference; no Nevaeh role self-authorizes.

Use Standard SD 1.5, As described, 256x320, four steps to match the default
synthetic probe. For a larger canvas or more steps, first obtain a successful
matching probe on that Mac, e.g. (with existing licensed local weights):

    python3 -B -m film.lii_setup --probe-only --size 512x768 --steps 24

The single current proof must match the requested size and cover the requested
steps. No silent fallback. The probe may itself fail at the existing CPU and
5120 MiB bounds. BiRefNet, optional contour correction, and the cinematic model
are not authorized by this binding. Re-run the probe after code/model changes.
The native worker uses the existing shared production lock, CPU address-space
cap and measured peak RSS; admission also requires current Mac memory evidence.
Neither the RSS measurement nor the virtual-address limit is a whole-system
RAM isolation guarantee.

Prompt, reference and preview PNG are read back through an erasable in-memory
LII vault using existing tables; only the existing native CLI scratch files
are transiently written. No saved project is fabricated or committed. The
verified output is returned for manual review; visual approval stays unverified.
Existing LII queued generation operations cannot use this narrow authority.

Linux tests exercise permission, cancellation, lock, receipt and vault paths
with synthetic fixtures; actual provider invocation here blocked on missing
weights. Mac native dialog, provider outcome and hardware qualification remain
unverified until run on the target.

### Automatic LII verification at Studio startup

The native Intel Studio launcher now starts the local LII verifier after its
startup film maintenance completes (including when film checks fail or are
explicitly skipped). The editor opens independently. It does not download
weights, request private inputs, or grant creative dispatch authority.
The existing native app-state event conveys only status, observed memory,
probe digest and tested dimensions/steps; no new endpoint or database schema.

On every launch, rehash the pinned executable and weights, verify both
synthetic PNGs against the current host-bound receipts, and check current
memory admission. For missing, stale or corrupt probe evidence, run the two
fixed synthetic CPU passes behind the existing setup, film runtime and
shared cross-process production locks. With no trustworthy measured peak,
admit against the full 5120 MiB ceiling. Read both artifacts back before
publishing ready. The preview size and step count must match that proof.

Look & Cast disables Generate while waiting or blocked and enables it on
receipt verification. The existing server-side Gatekeeper, explicit native
human confirmation, admission and actual private preview receipt validation
remain mandatory. No automatic generation using private reference photos.
A previously verified larger size is preserved; the automatic fresh probe
uses 256 x 320 and four steps.

If resource contention or verification failed, reopen Studio or choose
Help > Verify Local Character Generation to retry without Terminal.
Help > Open Logs includes Lightek-Studio-lii-startup.log and the synthetic
worker path printed there. Missing weights require normal licensed local
installation; startup does not fetch weights or use external inference.

Linux tests exercise fixture provider receipts and real cross-process lock
behavior. Actual Intel Big Sur inference, native startup UI and app packaging
must still be verified on the target Mac.

### Selection-driven local probe verification

Look & Cast now requests a synthetic verification for a selected existing
canvas (256x320, 384x512, 512x512, or 512x768) and 4–40 steps. The native
loopback main-frame bridge accepts only the two settings; never private
content, a command, provider name or dispatch authorization. Step input
is debounced; native maintenance keeps a single active probe and the
latest pending selection. The selected values stay in the inspector.

A requested proof is re-read from the existing active receipt or a bounded,
per-setting synthetic cache under the installed runtime. Otherwise the
same two CPU probes run under the setup/runtime/production locks. An
unmeasured configuration requires admission at the full 5120 MiB cap.
The existing proof format, pinning, host binding, verification and expiry
are unchanged. Only successful read-back evidence is activated at the
existing probe.json and PNG paths, preserving the preceding valid proof
on a failed larger inference. No silent substitution of smaller settings
or external fallback. Gatekeeper rechecks the active proof and admission
for each actual private preview.

Linux tests use synthetic fixture PNGs and mocked host/provider facts to
exercise larger setting selection, proof reuse, tamper detection and
failure preservation. Native Mac build and actual larger model execution
remain unverified; a 512x768 result cannot be claimed until the target
produces matching real receipts under the unchanged ceiling.

### Diagnostic-driven same-canvas CPU recovery

The reported Intel Big Sur build stopped before the SD 1.5 worker ran:
the inherited 5120 MiB address-space proof failed. Its previous message
did not distinguish reported soft/hard limits, map enforcement, or child
failure. The verifier now records those observations on the actual bounded
exec path (oversized shared and private anonymous mappings, no pages
touched). If inherited enforcement fails, a separate diagnostic child
may reapply the same cap to distinguish the failure, but that result
**never** qualifies the inherited native worker. Report BLOCKED_CPU_LIMIT;
do not run inference, raise the cap, offset virtual memory, or substitute
RSS polling for the hard limit. Native Big Sur enforcement remains unverified.

If the hard-limit proof and live admission pass but a synthetic SD 1.5
worker explicitly reports allocation failure, repeat both synthetic passes
once with one CPU thread and the existing CLI VAE tiling option. Keep the
model, canvas, diffusion steps and seed identical. Never retry a failed cap,
unknown crash, timeout or bad receipt. Keep the shared production lock
through the pair and terminal read-back. Preserve prior active successful
proof on failed selected settings. The measurement records the actual
CPU profile in the existing local probe evidence; manual Generate uses
only that verified profile, with the same existing Gatekeeper checks,
bounds and user approval. No private input in diagnostic logs, no new
HTTP routes, LOM tables or contract changes, no external fallback.
Tiling can change pixel-level appearance; visual quality remains subject
to human review. Linux fixture/proof tests do not certify Mac inference.


### Native Mac hard-cap proof

The pinned SD 1.5 CLI target now contains a guard at its real main entry
point. The existing bounded Python exec wrapper remains in force; inside
the same native binary, the guard reapplies the tighter inherited limit
(up to 5368709120 bytes), checks both limits, and requires ENOMEM for
oversized shared and private anonymous mappings before model loading.
The fixed proof-only argument emits only numeric/boolean admission facts;
every real native invocation repeats the check. No mapping pages are
touched. If the kernel does not enforce the hard limit or the binary
cannot start, no inference is allowed. This is not a claim that Big Sur
supports enforcement or that a large generation has succeeded.

The normal Mac source build stages the guard in film/ and rebuilds an
existing unguarded SD 1.5 engine with its already verified weights.
The local install metadata binds the guard revision and engine hash;
old proof receipts are invalidated. Failed candidates are not activated,
and their synthetic worker logs are retained. The active proof requires
actual native entry evidence on Darwin. After the build, selecting
512x768 with the desired steps triggers the existing per-setting probe.
Only two verified real provider PNG receipts and the unchanged admission
checks can enable Generate. The prior one-retry low-memory policy still
applies only after successful cap proof and explicit allocation failure.
No change to hardware profile, LOM contracts, endpoints or private data.

Linux guard tests compile a tiny native entry fixture and execute actual
oversized anonymous mapping checks. These exercise the guard, including
tight inherited bounds and a simulated non-enforcing kernel; they do not
execute SD 1.5 or verify Intel Big Sur. Target remains UNVERIFIED_ON_MAC.
