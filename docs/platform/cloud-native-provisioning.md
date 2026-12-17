# Native cloud provisioning — development candidate

In Nevaeh, using a direct super-admin session with fresh MFA, say:

    Spin up server lightek-dev-02 on linode region us-east plan g6-standard-1 image linode/ubuntu24.04 budget 1200 cents

Example identifiers and budget only; no claim of current plan availability or price. A read-only provider catalog quote must return the exact region, plan, available image and monthly price within the caller's explicit budget. Review the clickable request, type the exact label, and select Approve and provision server. The quote expires after 15 minutes and price changes require a new request. The budget covers the catalog estimate, not taxes, extra usage or ongoing billing. No provider purchase occurs from the chat command alone.

Existing Vault-backed provisioning registers a GatekeeperNode from provider resource evidence; it does not prove agent enrollment. Do not retry ambiguous allocations. Review the existing provisioning receipt. This candidate requires mocked CI and a separately authorized live lab acceptance before use.

Provider scope: Linode has an existing creation adapter. SSD Nodes currently exposes inventory/images and power operations in Lightek, not purchasing. UTM requires a registered authenticated host-side VM lifecycle adapter. No arbitrary commands, invented endpoints or unattended spending.

Next: authenticated image catalog and checksum pinning for custom Lightek QCOW2; per-instance secure first-boot agent token delivery and identity verification; fresh telemetry and lifecycle readiness receipt; UTM host adapter and independently verified SSD Nodes provisioning contract. Never bake a token into a reusable image or claim provider running state proves guest health.
