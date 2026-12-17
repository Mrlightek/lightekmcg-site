# Lightek Cloud — owned compute and provider fleet

This initial slice extends Gatekeeper rather than replacing provisioning, provider adapters, existing customer release workflows, or billing. Registered node counts are inventory, not a live upstream discovery. Agent-reported telemetry is separate from recorded provider state.

## Local acceptance with an existing UTM Linux guest

1. Apply the database migration in development; sign in as an active super administrator with fresh MFA.
2. Start Ubuntu and find its guest address using `hostname -I`. In Infrastructure → Lightek Cloud fleet, register the existing guest (for example `lightek-utm-01`). Registration creates a Gatekeeper node, linked server agent record and one-time token. No SSH credentials, provider purchases or virtual machines are created.
3. Use the existing `scripts/lightek_device_agent.py` and companion scripts documented in `docs/it-services-device-agent.md`. Copy them to the guest by an approved mechanism. Configure the device URL, identifier and token in a private local environment. The URL must be a reachable trusted HTTPS endpoint belonging to this **same development** application; localhost inside Ubuntu is not macOS. Set up trusted TLS before enrollment; do not disable certificate verification or enroll the development guest in production.
4. Under a dedicated unprivileged local account, run `python3 scripts/lightek_device_agent.py --enroll`, then `python3 scripts/lightek_device_agent.py`. Configure a service timer after successful testing. Repeat the report under five minutes for fresh connectivity.
5. With Ollama off, ask Nevaeh “Review Lightek cloud fleet” or “Review Lightek cloud fleet node #ID”. Compare the reported inventory and metrics with the guest. A stopped guest must show stale/offline, never zero invented utilization.

Existing account-owned provider nodes can be linked to already enrolled and opted-in server agents. The database ensures one agent per node; only an operator's explicit same-owner binding is accepted. Binding is not machine attestation. Registration/linking writes a Gatekeeper operation without logging the token. Existing node/provider permissions do not change.

## Management candidate

- Ask **Prepare cloud inventory on node #ID**, **Prepare cloud patch-check on node #ID**, or **Prepare cloud backup-check on node #ID**. Follow the clickable receipt, then type the exact displayed action and server name. The approved action is delivered by the existing endpoint agent; a queued or accepted action is not evidence of a result.
- For an account-owned, active built-in Linode or SSD Nodes provider, ask **Prepare cloud restart node #ID**, **Prepare cloud stop node #ID**, or **Prepare cloud start node #ID**. The provider and IP identity are checked before execution. Stop/restart refuse registered workloads and production-marked nodes. The request expires after 15 minutes and needs direct fresh MFA. Uncertain upstream outcomes are not automatically repeated.
- SSD Nodes uses the documented fixed API origin and Vault checkout (consumer Gatekeeper::Compute::Providers::SsdNodesAdapter, purpose compute_management), supported inventory, image and power endpoints only. First page inventory is bounded; not a fleet-wide reconciliation. No provisioning, destruction, or price estimates are implemented for this provider.
- **Review cloud placement for website #ID** opens the existing PWA hosting controls. The platform operator may opt into capacity-aware routing. Only installed isolated, healthy, same-owner ready pools with fresh CPU, memory and disk below 80% and an available member slot qualify. Existing allocations are preserved; absent evidence or capacity leaves demand waiting. This simple conservative threshold is policy, not a measured SLA.
- **Review cloud migration #ID** (member backend ID) opens the existing checkpointed migration controls for a shared-to-paid member transfer. Retry and retained-source restore are existing explicit operator controls, not general VM migration. No new purchase is triggered by reviewing it.

## Acceptance gates

Run focused Rails tests and existing provider/hosting/PWA regressions before merge. Test with a disposable server and synthetic accounts, not a production server. Verify actual agent maintenance results, provider identity and state, fresh MFA, replay refusal, stale telemetry exclusion, and no pool purchase or existing workload move when all candidates are excluded. Do not automatically retry an uncertain power action. General VM provisioning inside UTM, remote hypervisor control, safe arbitrary workload migration, billing reconciliation, patch deployment, and autonomous infrastructure mutation remain outside this candidate.
