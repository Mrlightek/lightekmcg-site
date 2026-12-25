# Cloud OS native film provider (draft integration)

The existing Studio LOM project, resource catalog, typed native operations, and film job manager remain the source of truth. This is an optional local execution target; it is not a separate editor or external AI service.

## Connection (after QCOW2 boot)

1. Verify the signed/pinned build artifact and boot it in UTM. Create your dedicated guest account / SSH key through the existing first-boot process; do not reuse production SSH credentials.
2. Configure UTM guest SSH forwarding on **127.0.0.1 only**, e.g. port 2222 to guest port 22. Verify the guest SSH host-key fingerprint from its console and add only the verified key to a dedicated known-hosts file. Never use accept-new or disable host-key verification for production.
3. Obtain the Studio source revision from the guest console: `cat /opt/lightek/studio-desktop/film-cloud-source-revision`. This is the Studio revision, not necessarily the Cloud OS build commit.
4. On the Mac, create `~/.lightek-studio/film-vm.json` (or specify its path with LIGHTEK_FILM_VM_CONFIG):

```json
{
  "port": 2222,
  "identityFile": "/absolute/path/to/dedicated-private-key",
  "knownHostsFile": "/absolute/path/to/verified-known-hosts",
  "sourceRevision": "<40-character Studio revision from guest>"
}
```

The private key must have mode 0600 (or stricter). Remove or rename the default configuration file and unset LIGHTEK_FILM_VM_CONFIG to explicitly return to the existing local host provider. A configured but unavailable VM fails closed. Do not commit this file or the SSH key. No agent forwarding or host filesystem mounting.

## Execution contracts

- `filmInventory`: real guest inventory, `verify: true` executes the installed film-cloud-verify script. All 14 registry names must match. Reports carry guest platform, source revision and contract fingerprints. LPI stores actual guest evidence, not evidence that the Mac runtime is installed.
- `run_native`: same typed and validated native operations (geometry, physics, rig/pose, image/asset processing and other existing operations). Results return to the calling LOM operation rather than to a new database.
- `filmStart`: existing revision-pinned native still and clip jobs, using the same documented limits. Guest scratch isolated, one guest job at a time; cancellation/disconnection kills the process group. Results are hash-checked and staged, then the receipt is published last. No partial job can claim completion merely because SSH connected.
- Stage preview, Nevaeh direction/episode orchestration, LPI recipe execution and automatic repair are **not** migrated by this patch. Explicit local selection required for stage/direction paths; Mac-specific repair plans must not be applied to the guest.
- This patch requires the guest's pinned worker and operation contract files to match the host. Any incompatible revision fails closed. Do not restart the existing QCOW2 build to install this host-side module.

## Z-to-A acceptance (not yet passed)

- Z: From the Mac Studio existing Film workspace generate a native still and clip, reopen the editable source, adjust a rig or material, render again, inspect actual images/audio and compare source revision. Validate cancellation, disconnect, and corruption handling.
- Y: Verify guest output receipt and byte hashes, host project revision, no private asset leakage and no local renderer fallback.
- X: Run `filmInventory verify=true` through Studio; receive all 14 successful guest native probes, including standalone Cycles separately from hosted Cycles. Review evidence in LPI and confirm the host is not falsely certified.
- A: Boot the verified QCOW2 in UTM on the actual Mac; confirm loopback forwarding, verified host key, dedicated account, worker fingerprints, resource constraints and runtime. This requires actual hardware access.
- Tests: `cd studio-desktop && python3 -m unittest -v test_vm_transport`. These transport-unit fixtures prove rejection/validation paths only, not rendering quality or engine readiness.

The local SSH configuration is an interim operational setup. Studio UI connection management, remote repair orchestration and full production acceptance remain pending. No render or engine probe is claimed by this change alone.
