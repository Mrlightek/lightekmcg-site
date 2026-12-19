# LTI engineering operating standard

Lightek Technology Intelligence (LTI) is Nevaeh's technical reasoning and planning
subsystem. Gatekeeper remains the policy-enforced execution boundary; LTI cannot
authorize itself. Reuse existing cloud inventory, telemetry, provider catalogs,
provisioning requests, maintenance actions and receipts; do not create parallel
credentials or a second execution engine.

`/brain engineering` (or “Show LTI engineering divisions and capabilities”) lists
nine divisions and their current contracts and gaps: infrastructure, systems,
network, security, software, DevOps/release, reliability, performance and hardware.
The catalog is not a report of successful runtime acceptance.

## Native acceptance prompts

- Design subnet 192.168.1.42/24 for 100 hosts
- Assess infrastructure for 5000 new customers
- `/brain capacity {"current_cpu_percent":50,"current_memory_percent":60,"growth_factor":1.5,"optimization_headroom_percent":20}`
- `/brain hardware {"available":{"cpu_cores":2,"memory_mb":2048,"storage_gb":20},"required":{"cpu_cores":4,"memory_mb":2048,"storage_gb":20}}`
- Review Lightek cloud fleet
- Prepare cloud inventory on node #ID

Expected: /24 has 254 usable addresses; utilization scenario is 72%; hardware
comparison identifies a CPU shortfall. Growth review requires a fresh direct
super-admin MFA session and uses the same scoped Gatekeeper evidence as fleet
review. It never infers future demand from a customer count and isolated samples.
Missing disk measurements, monitoring gaps, stale data and truncated fleet reviews
are not a passing readiness assessment. The 85% scenario threshold is a model
assumption, not evidence of actual service health.

## Engineering workflow

1. LTI identifies the objective, constraints, inventory, current utilization and
   missing observations. Assess security, service impact and recovery evidence.
2. LTI and LRSI benchmark and verify a proposed optimization; LSI contributes
   physical constraints; LFI assesses costs under authorized financial access.
   LI and retained receipts can inform reasoning, subject to live revalidation.
3. Prepare an exact Gatekeeper request (target, action, cost where applicable,
   evidence, expiry); a separate authorized owner approves it.
4. Gatekeeper performs only the approved bounded action. Record provider and
   agent results, verify versions and service health, and require separately
   authorized recovery on failure.
5. Retain evidence from execution rather than reporting intent as success.

The present growth review returns steps 1–3 as a proposed evidence plan, not an
automated cross-domain workflow or an authorization. Linode provisioning and exact
APT patch preparation already exist as candidates on this branch; successful
allocation, deployment, privileged patch execution, rollback, UTM lifecycle
operations, SSD Nodes adapters, automatic agent enrollment, and general release
automation must be integrated and verified independently. Do not claim completion
of Mission 001, a full fleet maintenance campaign, or an Alpha 2 release.

Run the Rails integration suite with `LLM_ENABLED=false bin/rails test test/integration/nevaeh_brain_test.rb`.
Live VM acceptance remains separate; keep the existing DEV-01 reference node
and use a fresh DEV-02 image for enrollment and approved maintenance testing.

## Maintenance evidence review

Ask "Prepare Lightek fleet maintenance plan" or "Prepare Lightek fleet maintenance plan for node #ID". The typed equivalent is `/brain maintenance` with optional `{"node_id":123}`. The Cloud Fleet dashboard also displays the read-only review.

The review requires fresh direct super-admin MFA and inspects up to 100 registered nodes. It only projects maintenance receipts for the signed-in owner's eligible, currently enrolled and monitored nodes. Recent reports mean a receipt within 24 hours, not a current repository refresh. A patch count is never a CVE severity assessment, verified compliance or permission to deploy; a verified backup sample is not a verified machine restore. Stale, missing, pending and inconsistent evidence remain separate. A review creates no approval, remote request, or patch. Continue through the existing exact-target and consent workflow only after trusted advisory/dependency review, a workload recovery point, and owner authorization. The automated security advisories, dependency plan and recovery verification remain gaps.
