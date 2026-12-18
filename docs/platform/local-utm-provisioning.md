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
enrollment, inventory, or authorization to manage the guest. UTM's shared
network may require a different identity/routing contract than Linode's
IP-bound enrollment; do not relax the existing bootstrap restrictions.

Acceptance required on Intel Big Sur: verify UTM scripting and qemu-img
compatibility, actual creation and boot, disk expansion, SSH identity,
guest identity and enrollment, fresh authenticated heartbeat, reboot and
maintenance. Host memory budget leaves at least half of physical RAM
unallocated by the requested VM; it does not measure all concurrent
workloads. Review available memory and disk before approval. Current
implementation does not automate guest enrollment, power-off, or deletion.
Mocked host tests are not a live macOS acceptance result.
