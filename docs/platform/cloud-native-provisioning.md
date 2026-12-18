# Native cloud provisioning — development candidate

Follow [The Lightek Standard](lightek-design-standard.md). With a direct super-admin session and fresh MFA, open **Dashboard → Infrastructure → Lightek Cloud → Set up a new server**, or tell Nevaeh **“I want to create a server.”** The guided setup uses the actual reviewed provider catalog. Choose the server name, location, size, OS and maximum monthly cost in USD; choose automatic enrollment when supported. Review the quoted price and type the exact server label to approve. Track allocation and enrollment independently under Recent server setup requests. For existing owned machines, use Connect a server I own. Use Check server health to prepare inventory, patch-status or backup-status checks without a command; confirm each prepared request and view the resulting receipt.

Natural-language shortcuts also work with existing, exact server names:

- "How is server lightek-dev-01?" reads scoped telemetry.
- "Check updates on server lightek-dev-01" prepares a patch status check (approval required; no package is installed).
- "Check inventory on server lightek-dev-01" and "Check backups on server lightek-dev-01" prepare other checks.
- "Connect an existing server", "Check my server health", and "Track server setup requests" open the relevant guided controls.
- "Track server setup for lightek-dev-02" opens the most recent owned native setup receipt with that exact label.

If the named server cannot be uniquely matched within your account, use the fleet controls; Nevaeh does not guess. Expired quotes show a renewal instruction instead of an approval form. Review/reject the stale request before preparing a new quote. Never repurchase an allocated instance to repair its enrollment.

Professional users may also give an exact native command:

    Spin up server lightek-dev-02 on linode region us-east plan g6-standard-1 image linode/ubuntu24.04 budget 1200 cents

Example identifiers and budget only; no claim of current plan availability or price. A read-only provider catalog quote must return the exact region, plan, available image and monthly price within the caller's explicit budget. Review the clickable request, type the exact label, and select Approve and provision server. The quote expires after 15 minutes and price changes require a new request. The budget covers the catalog estimate, not taxes, extra usage or ongoing billing. No provider purchase occurs from the chat command alone.

Existing Vault-backed provisioning registers a GatekeeperNode from provider resource evidence; it does not prove agent enrollment. Do not retry ambiguous allocations. Review the existing provisioning receipt. This candidate requires mocked CI and a separately authorized live lab acceptance before use.

Provider scope: Linode has an existing creation adapter. SSD Nodes currently exposes inventory/images and power operations in Lightek, not purchasing. UTM requires a registered authenticated host-side VM lifecycle adapter. No arbitrary commands, invented endpoints or unattended spending.

Next: authenticated image catalog and checksum pinning for custom Lightek QCOW2; live acceptance of first-boot enrollment; UTM host adapter and independently verified SSD Nodes provisioning contract. Never bake a token into a reusable image or claim provider running state proves guest health.


## Optional first-boot enrollment (Alpha 2 candidate)

Configure the backend with the environment-specific public HTTPS device URL
(`LIGHTEK_CLOUD_AGENT_ENDPOINT`, ending in `/gatekeeper/device`), reviewed
HTTPS package artifact URL (`LIGHTEK_CLOUD_AGENT_PACKAGE_URL`) and lowercase
SHA-256 (`LIGHTEK_CLOUD_AGENT_PACKAGE_SHA256`). Publish only the reviewed
Alpha 2 agent .deb containing the noninteractive enrollment path. Configure
trusted reverse proxies so Rails sees the actual guest public IP. Do not use
a development localhost address, an insecure TLS bypass, or share credentials
across environments. The initial adapter supports only a cloud-init capable
Linode Ubuntu 24.04 public image and a Metadata-capable region.

Example (illustrative catalog identifiers and budget, not a live quote):

    Spin up server lightek-dev-02 on linode region us-iad plan g6-nanode-1 image linode/ubuntu24.04 budget 500 cents and enroll

The existing direct MFA, quoted monthly estimate, exact-label confirmation,
owner binding and uncertain-allocation rule still apply. The enrollment
configuration is pinned to the quote. The approval permits one allocation
and installation of the pinned agent package. It does not permit privileged
patching, production deployment or workloads.

The provider receives a 30-minute single-use bootstrap secret in cloud-init
user data, never the durable device credential. Provider metadata is not a
secret store: the temporary secret is also bound to the allocated node's
public source IP, consumed in a locked transaction and never stored in
plaintext by Rails. The first boot downloads the pinned package over verified
HTTPS without redirects, checks its SHA-256 before installing, exchanges the
bootstrap for a unique device credential and uses the existing enrollment
and unprivileged heartbeat timer. The dashboard separates allocation,
credential issuance, and fresh authenticated telemetry. It does not claim
physical attestation or remote patch authority.

A failed or expired bootstrap, ambiguous exchange response or lost credentials
requires an explicit owner-reviewed enrollment repair on the *same* node.
Do not create another paid server. No automatic billing retry or token
reissue. Private Lightek images, SSD Nodes and UTM creation need verified
provider-specific adapters before automatic provisioning is enabled.

Acceptance: mocked provider verifies exact payload and no secret in receipt;
missing configuration/capabilities block before allocation; wrong owner,
expired/replayed credential and wrong source IP fail; approved request creates
one node/device; guest package digest failure cannot exchange credentials;
real dev VM boots, agent reports metrics and heartbeat returns after reboot.
No production action or live provider allocation is part of the source change.

## Recover an expired enrollment without another allocation

Tell Nevaeh **“Repair enrollment for lightek-dev-02”** (use the exact server
label). She opens the existing owner-scoped request. If the initial bootstrap
expired before any device credentials were issued, the receipt offers a
fresh, 30-minute single-use configuration. Confirm the exact server name.
The download is private and not cached; no provider request is made, no
new charge is initiated, and no existing device credential is rotated.
The original secret is invalidated. The renewal audit records the expiry
and request ID, never the secret.

Recovery is an exception, not an unattended normal provisioning path.
Use a trusted administrative connection to the original guest to place
the downloaded JSON at a root-only path (mode 0600). With the original
first-boot script present, run:
 
    sudo /usr/bin/python3 -I /root/.lightek-bootstrap.py /root/lightek-enrollment-repair.json

Use the actual root-only filename chosen when transferring. Remove the
download on your workstation and any obsolete guest copy after use.
The renewed bootstrap uses the same reviewed package digest and public
source-IP check as the original. Verify fresh telemetry in the existing
receipt. If credentials were already issued, the guest has existing
configuration, or the provider allocation is uncertain, this recovery
does not apply; investigate the existing node instead. No automatic
credential rotation, provider allocation or SSH access is added here.
