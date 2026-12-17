# Lightek Cloud — owned compute and provider fleet

This initial slice extends Gatekeeper rather than replacing provisioning, provider adapters, existing customer release workflows, or billing. Registered node counts are inventory, not a live upstream discovery. Agent-reported telemetry is separate from recorded provider state.

## Local acceptance with an existing UTM Linux guest

1. Apply the database migration in development; sign in as an active super administrator with fresh MFA.
2. Start Ubuntu and find its guest address using `hostname -I`. In Infrastructure → Lightek Cloud fleet, register the existing guest (for example `lightek-utm-01`). Registration creates a Gatekeeper node, linked server agent record and one-time token. No SSH credentials, provider purchases or virtual machines are created.
3. Use the existing `scripts/lightek_device_agent.py` and companion scripts documented in `docs/it-services-device-agent.md`. Copy them to the guest by an approved mechanism. Configure the device URL, identifier and token in a private local environment. The URL must be a reachable trusted HTTPS endpoint belonging to this **same development** application; localhost inside Ubuntu is not macOS. Set up trusted TLS before enrollment; do not disable certificate verification or enroll the development guest in production.
4. Under a dedicated unprivileged local account, run `python3 scripts/lightek_device_agent.py --enroll`, then `python3 scripts/lightek_device_agent.py`. Configure a service timer after successful testing. Repeat the report under five minutes for fresh connectivity.
5. With Ollama off, ask Nevaeh “Review Lightek cloud fleet” or “Review Lightek cloud fleet node #ID”. Compare the reported inventory and metrics with the guest. A stopped guest must show stale/offline, never zero invented utilization.

Existing account-owned provider nodes can be linked to already enrolled and opted-in server agents. The database ensures one agent per node; only an operator's explicit same-owner binding is accepted. Binding is not machine attestation. Registration/linking writes a Gatekeeper operation without logging the token. Existing node/provider permissions do not change.

## Limits and next acceptance gates

This slice does not create virtual machines inside UTM or providers, implement SSD Nodes API mappings, configure remote root access, execute Nevaeh's sandbox, move workloads, change server power state, spend funds, or apply production releases. Existing provider provisioning and fleet release approval workflows remain in place. A single utilization sample does not justify adding hardware. Next: verify real guest TLS and reporting, then connect bounded existing approved maintenance actions and cost evidence, then verify provider capabilities and isolated workload allocation.
