# Studio Cloud OS production backbone — foundation slice
Status: proposed / UNVERIFIED_ON_CLOUD_OS. Native desktop remains independent.
Pre-pivot develop: 3c61af6d28f74e72c40d051ca0db9593781632cd.

New opt-in admission covers private image/audio/video ingest only. No new
database tables, APIs, AI providers, or desktop runtime changes. The existing
Studio workspace and Gatekeeper import capability are reused. Existing
Blender, render and ML services are not migrated by this slice.

## Operator rollout (not yet verified on a deployed host)
1. Provision a private MinIO bucket and a limited bucket-scoped credential.
   No anonymous access or root keys in Rails. Configure MINIO_ENDPOINT,
   MINIO_STUDIO_ACCESS_KEY, MINIO_STUDIO_SECRET_KEY, MINIO_STUDIO_BUCKET.
   Keep credentials configured even if cloud routing is rolled back.
2. Build the isolated worker from the repository root with
   `docker build -f docker/studio-media/Dockerfile.ingest -t lightek-studio-ingest:local .`;
   configure STUDIO_MEDIA_WORKER_IMAGE to the inspected local sha256 image ID.
   Use a dedicated restricted Docker daemon/socket accessible only to the
   worker. Verify the service identity, filesystem permissions, mount paths
   and systemd sandbox on the deployed host before enabling.
3. Run the actual pinned-container probe:
   python3 lib/scripts/studio_cloud_media_probe.py /private/scratch/probe --docker-image sha256:...
   Confirm 12 decoded 128x160 frames, receipt digest and artifact bytes.
   The source checkout probe is not proof of the deployed Linux worker.
4. Verify Rails, PostgreSQL, Redis/Sidekiq and MinIO integration: anonymous and
   cross-tenant access denied, authenticated ranges accepted, private signed
   blob routes denied, permission revoked between enqueue and execution
   prevents dispatch, duplicate ready asset replay is a no-op, worker failure
   records failed state, derivative digest matches storage readback.
5. Configure /etc/lightek/studio-ingest.env (0600) and the shared per-host CPU
   slot root, STUDIO_CPU_RENDER_SLOTS=1, and enable the dedicated unit.
   Set STUDIO_CLOUD_BACKBONE=1 on the participating Rails processes only after
   the above checks. Native Mac remains CPU-only, one heavy job, 5120 MiB
   profile. The cloud worker uses a 2 GiB no-swap isolated container.
   No cloud or external service fallback for native generation.
6. Verify actual resource limits and scratch volume; alert at 70%, restrict
   optional derivatives at 85%, pause at 90% or insufficient 2x scratch.
   Does not delete approved masters. Admission checks filesystem free space,
   not a distributed reservation or MinIO cluster capacity measurement.

Rollback: stop admissions by clearing STUDIO_CLOUD_BACKBONE; drain/hold the
studio_ingest queue and stop its service. Keep private service credentials and
authenticated read routes so existing private originals remain readable.
Do not requeue private objects to legacy workers or delete masters. Use the
pre-pivot archival ref to inspect previous code, not to roll back storage data.

Remaining before production: live Rails regression/authorization checks,
container probe and native service validation, separate daemon identity,
full object capability projection, six-state lease/retry/DLQ receipts,
storage-wide capacity monitoring, and other heavy worker isolation. Catalog,
actual streaming proxies, HLS, sprites, captions and SSE are subsequent work.

## Queue lifecycle increment (proposed until deployed)

A Mac-hosted Cloud OS VM is a local boot/smoke environment, not independent
production capacity. Boot web, DB, Redis, MinIO and the idle queue service with
`STUDIO_CLOUD_HOST_MODE=mac_vm` and `STUDIO_CLOUD_BACKBONE=0`. Actual
cloud ingest stays blocked there. Native LII retains its CPU-only, one-heavy-job,
5120 MiB limit. Do not run heavy acceptance workloads on the Mac VM or falsely
declare it dedicated. On an independently provisioned VPS, use
`STUDIO_CLOUD_HOST_MODE=dedicated` only after confirming actual host placement
and the deployment checks above; this is an operator declaration, not automatic
hypervisor or physical-host detection.

The existing registered `studio.workspace.asset.import` capability now has
a scoped Gatekeeper policy for the private ingest path. It checks the persisted
user, asset, site, upload ownership, current PWA/Network permissions, capability
enablement, and current attempt/dispatch identity at execution. No new public
route, DB table, LOM revision or AI service is used.

Private assets record an attempt history in existing StudioAsset.metadata.
UUID-fenced broker messages transition queued → leasing → running → succeeded,
or retrying/dead_letter. Queued distinguishes reservation from adapter-reported
enqueue acceptance; this is not proof of delivery. CPU-slot contention before
execution can schedule at most three retries at 30 seconds; other errors do not
automatically rerun media. Expired unclaimed reservations permit explicit retry;
expired leasing/running attempts remain uncertain and cannot be replayed until
reconciled by the operator. The existing CPU lease sweeper reconciles these
records without superseding a locked executing asset. Old unbound queue jobs
cannot execute private media; retry explicitly. Attempt history is capped at 10
without pruning prior evidence. Application dead_letter states are authoritative
for this slice rather than claiming equivalence to the Sidekiq dead set.

Success requires a locally generated and decoded container probe receipt plus
a source checksum, decoded thumbnail or audio sample and verified private blob
readback hashes. The original serves as proxy when there is no conversion;
this is not a transcoded or HLS playback derivative. Receipt metadata contains
IDs and digests, not media bytes, signed URLs or raw worker logs. The existing
asset listing returns queue state and conservative capability flags; publication,
rendering, editing and sharing flags for this slice stay disabled. Existing
legacy asset functionality is not migrated.

Local VM smoke (no heavy workload): verify the image mounts, network/storage
mounts, service boot, Rails and Redis readiness, then the idle worker status.
Use the packaged `/etc/lightek/studio-ingest.env.example` as the
0600 local VM configuration. Run `lightek-site check` as the lightek account
using the existing environment and `systemctl status lightek-site-web lightek-site-worker
lightek-site-studio-ingest`, and the existing authenticated Studio page.
The actual Mac VM is not reachable from the implementation workspace, so this
smoke remains UNVERIFIED_ON_MAC_VM. No requirement to run container or load
tests on it. Once provisioned on a real VPS, run the container proof and
full persisted Rails/Redis/Postgres/MinIO acceptance sequence above, including
permission revocation, duplicate deliveries, retries, crash reconciliation,
cross-tenant denial, private ranges and digest comparison.

The rebuilt image entrypoint also verifies actual cgroup v2 memory (≤2 GiB),
zero swap, one CPU and PID limits inside each container. Previous unguarded
image pins must be replaced. Native host FFmpeg smoke reports bounds=null;
it must never unlock cloud dispatch.
