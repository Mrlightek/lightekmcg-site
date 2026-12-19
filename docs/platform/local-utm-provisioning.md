# LTI: local UTM provisioning candidate

Development-only first increment. Target: Intel macOS, UTM's QEMU backend and
the reviewed Lightek Cloud QCOW2 distribution. The Rails web and worker
processes must run as the same logged-in Mac user (not root). No paid compute
provider is invoked. No arbitrary shell commands are accepted from chat.

One-time local configuration, in the shell from which both Rails and Sidekiq
are started (absolute paths to the reviewed local artifacts):

```sh
export LIGHTEK_UTM_LOCAL_ENABLED=1
export LIGHTEK_UTM_OWNER_ID='<your development User ID>'
export LIGHTEK_UTM_IMAGE='<absolute path to the pristine QCOW2>'
export LIGHTEK_UTM_IMAGE_SHA256='<verified SHA256SUMS digest>'
export LIGHTEK_UTM_QEMU_IMG='<absolute path to installed qemu-img>'
export LIGHTEK_UTM_SSH_PUBLIC_KEY='<absolute path to your Ed25519 .pub key>'
export LIGHTEK_UTM_PYTHON='<absolute path to python3>'
```

Verify the release artifact checksum out of band. Keep the private SSH key
on the Mac. UTM may ask for macOS Automation permission; do not grant
Full Disk Access or run Rails as root. No existing VM should be deleted.

With fresh direct MFA, ask Nevaeh in Converse/Operate:
"Spin up server lightek-dev-02 on my Mac with 2 GB RAM and 20 GB storage".
Two CPU cores are the default (explicitly shown for approval). The visual
Cloud > Set up a server > Create a server on this Mac uses the same service.
The plan is valid for 15 minutes. Confirm the exact name on the receipt.
The worker re-checks MFA, host configuration, checksum and resource limits;
its environment excludes Rails, database, Vault and provider credentials.
The adapter makes its own disk copy and NoCloud seed with a locked-password
SSH account. A private, exclusive request directory prevents a repeat
creation following an ambiguous outcome. Never delete it to retry blindly.

Track with "Track local server lightek-dev-02" or review the dashboard
receipt. A VM UUID and starting/started state do NOT certify boot, agent
enrollment, inventory, or authorization to manage the guest.

## First-boot enrollment (optional, approved with creation)

Configure the existing reviewed HTTPS agent endpoint, package URL and digest
on both Rails and Sidekiq, plus the local network boundary:

```sh
export LIGHTEK_CLOUD_AGENT_ENDPOINT='<HTTPS URL ending in /gatekeeper/device>'
export LIGHTEK_CLOUD_AGENT_PACKAGE_URL='<HTTPS URL of reviewed agent deb>'
export LIGHTEK_CLOUD_AGENT_PACKAGE_SHA256='<verified package SHA-256>'
export LIGHTEK_UTM_BOOTSTRAP_SOURCE_IP='<exact source IP seen by Rails>'
export LIGHTEK_UTM_GUEST_SUBNET='<actual private UTM shared network CIDR, /16–/30>'
# Only for a private development CA; never supply a private key:
export LIGHTEK_UTM_BOOTSTRAP_CA='<absolute path to one reviewed PEM certificate>'
```

The source address is the address Rails observes with its trusted-proxy
configuration, not the guest's private address. Verify the actual network
from the development Mac; never expose the dev backend publicly for this
feature. The optional CA is fingerprinted in the approval and installed into
the new guest's trust store; configure a certificate valid for the HTTPS
hostname/IP. The approved package must be reachable from the new guest.

Ask: "Spin up server lightek-dev-02 on my Mac with 2 GB RAM and 20 GB storage
and enroll". The equivalent checkbox is on the visual form. Approve once.
The host places a request-specific, expiring one-use bootstrap in a private
NoCloud seed. The guest downloads the pinned package over validated TLS,
exchanges the bootstrap only after the original host receipt exists, registers
its owned node and agent, and enables the packaged heartbeat. The local
exchange requires a configured source IP and a guest IPv4 within the reviewed
subnet, blocks duplicate active addresses, and never relaxes Linode's IP
binding. The guest address is self-reported inventory, not proof of physical
identity or authorization for SSH. No durable agent token is in the seed
or receipt. The seed ISO and cloud-init caches may retain the short-lived
bootstrap: restrict access and detach/dispose of the seed after enrollment.

Track with the receipt or ask "Track local server lightek-dev-02". Only fresh
authenticated telemetry counts as verified. After enrollment, use existing
owner-approved agent checks, e.g. "Check updates on server lightek-dev-02".
Power controls for UTM, lost-response credential repair, and VM deletion are
not implemented by this increment. An expired or failed exchange requires
review of the original VM, not a new allocation.

Acceptance required on Intel Big Sur: verify UTM scripting and qemu-img
compatibility, actual creation and boot, disk expansion, SSH identity,
guest identity and enrollment, fresh authenticated heartbeat, reboot and
maintenance. Host memory budget leaves at least half of physical RAM
unallocated by the requested VM; it does not measure all concurrent
workloads. Review available memory and disk before approval. Current
implementation does not automate power-off or deletion.
Mocked host tests are not a live macOS acceptance result.

