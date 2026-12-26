# Cloud OS native film provider (draft integration)

The existing Studio LOM project, resource catalog, typed native operations, and film job manager remain the source of truth. This is an optional local execution target; it is not a separate editor or external AI service.

## Connection (after QCOW2 boot)

1. Verify the signed/pinned build artifact and boot it in UTM. Create your dedicated guest account / SSH key through the existing first-boot process; do not reuse production SSH credentials.
2. Configure UTM guest SSH forwarding on **127.0.0.1 only**, e.g. port 2222 to guest port 22. Verify the guest SSH host-key fingerprint from its console and add only the verified key to a dedicated known-hosts file. Never use accept-new or disable host-key verification for production.
3. Obtain the Studio source revision from the guest console: `cat /opt/lightek/studio-desktop/film-cloud-source-revision`. This is the Studio revision, not necessarily the Cloud OS build commit.
4. In the Studio Production bin, expand **Film runtime**, supply the forwarded port, the verified guest revision, and the paths to the dedicated SSH key and verified known-hosts file. **Connect Cloud OS** checks guest inventory before persisting selection. **Check inventory** does not claim engine readiness; **Verify all 14 engines** runs the actual guest probes and saves LPI evidence. **Use local runtime** explicitly restores the previous host behavior. Alternatively, create `~/.lightek-studio/film-vm.json` (or specify its path with LIGHTEK_FILM_VM_CONFIG):

```json
{
  "port": 2222,
  "identityFile": "/absolute/path/to/dedicated-private-key",
  "knownHostsFile": "/absolute/path/to/verified-known-hosts",
  "sourceRevision": "<40-character Studio revision from guest>",
  "autoRepair": false
}
```

The private key must have mode 0600 (or stricter). Remove or rename the default configuration file and unset LIGHTEK_FILM_VM_CONFIG to explicitly return to the existing local host provider. A configured but unavailable VM fails closed. Do not commit this file or the SSH key. No agent forwarding or host filesystem mounting.

## Execution contracts

- `filmInventory`: real guest inventory, `verify: true` executes the installed film-cloud-verify script. All 14 registry names must match. Reports carry guest platform, source revision and contract fingerprints. LPI stores actual guest evidence, not evidence that the Mac runtime is installed.
- `run_native`: same typed and validated native operations (geometry, physics, rig/pose, image/asset processing and other existing operations). Results return to the calling LOM operation rather than to a new database.
- `filmStart`: existing revision-pinned native still and clip jobs, using the same documented limits. Guest scratch isolated, one guest job at a time; cancellation/disconnection kills the process group. Results are hash-checked and staged, then the receipt is published last. No partial job can claim completion merely because SSH connected.
- The existing Nevaeh `film.*` typed scene operations and `nevaeh.directFilm` dispatch the pinned original `film/direction.py` worker. `nevaeh.produce3D` checks the actual guest episode prerequisites, uses its existing production3d provider, returns the original editable episode and master, and publishes through the host LOM reader/receipt gate. Autonomous dialogue briefs are resolved through the existing host-loopback Nevaeh Ollama provider before dispatch; drafted lines and their provenance stay editable in the pinned job. An unavailable or invalid local model fails closed. The guest has not been exercised on Mac hardware yet.
- `lmmi.nativeTools` reads selected-provider inventory; `lmmi.verifyNativeTools` invokes the same independent probes; Nevaeh health distinguishes guest-connectivity and native verification from Mac repair. Existing LOM intelligence runs record the selected execution evidence.
- Portrait/identity, refine/resume, recipe and UHD jobs dispatch the existing guest executor. Portrait checkpoints and raw frames are private and revision-bound; refinements preserve the original job. LPI takes its recipe prerequisites, resource admission and fresh evidence from the selected guest, and rejects cross-guest cache reuse. Missing supplemental providers remain blockers (14 engine probes alone do not establish recipe readiness).
- Optional Gatekeeper auto-repair saves a root-owned, hash-sealed native runtime checkpoint only after all 14 probes pass. On later verification, it can restore affected prefix components and rollback unless all 14 pass again. System-managed OpenVDB/LLVM and bootstrap failures require separately verified system-package recovery; no automatic system reinstall. No checkpoint or elevation means no repair. Stage still/clip jobs use the selected guest through the existing job transport; no local fallback. Stage contracts include the existing worker and web modules. Clip delivery also requires the existing `public/lightek/studio-music-core.js` installed in the pinned stage source bundle at `/opt/lightek/studio-stage/public/lightek/`. The native runtime uses the separate Cycles C++ Session adapter and standalone CLI; the runtime remains under `/opt/lightek/film-runtime`, with the stage bundle beside it; no second worker service or runtime. A missing or mismatched component fails closed. The old native payload does not itself contain that public asset; live stage acceptance requires the Cloud OS packaging update.
- This patch requires the guest's pinned worker and operation contract files to match the host. Any incompatible revision fails closed. Do not restart the existing QCOW2 build to install this host-side module.

## Z-to-A acceptance (not yet passed)

- Z: From the Mac Studio existing Film workspace generate a native still and clip, reopen the editable source, adjust a rig or material, render again, inspect actual images/audio and compare source revision. Validate cancellation, disconnect, and corruption handling.
- Y: Verify guest output receipt and byte hashes, host project revision, no private asset leakage and no local renderer fallback.
- X: Run `filmInventory verify=true` through Studio; receive all 14 successful guest native probes, including standalone Cycles separately from hosted Cycles. Review evidence in LPI and confirm the host is not falsely certified.
- A: Boot the verified QCOW2 in UTM on the actual Mac; confirm loopback forwarding, verified host key, dedicated account, worker fingerprints, resource constraints and runtime. This requires actual hardware access.
- Tests: `cd studio-desktop && python3 -m unittest -v test_vm_transport`. These transport-unit fixtures prove rejection/validation paths only, not rendering quality or engine readiness.

Run the hardware acceptance command on the Mac once booted, from `studio-desktop`: `python3 verify_cloud_os_provider.py --receipt /absolute/path/to/ls-vm-acceptance.json`. It creates a temporary LOM database, checks the real 14 engines through the same Engine.action route used by Studio UI, and only publishes success after all checks pass. Optional `--render` submits the shipped native film preset and verifies a receipt. The test does not use a remote rendering API or install anything. Studio UI operation and Nevaeh direction acceptance must also be checked on the actual Mac, and full production acceptance remains pending. No render or engine probe is claimed by this change alone.
