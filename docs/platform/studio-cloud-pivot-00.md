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
2. Build the isolated worker from docker/studio-media/Dockerfile.ingest;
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
