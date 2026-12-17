# Lightek Cloud OS — development alpha
Lightek Cloud OS is a Lightek-branded Ubuntu-derived owned-server image, not an official Ubuntu flavor or independent distro. Ubuntu remains the kernel, package and security-update base. No production promotion, licensing changes or embedded secrets.

## Start a fresh UTM lab on Intel Mac
Keep the old VM powered off and intact. Create a new x86_64 virtualization VM in UTM, 2 vCPUs, 2 GB RAM (adjust when running Rails), at least 25 GB disk, shared/NAT networking. Install an official supported Ubuntu Server amd64 ISO; choose a fresh administrator account and password, enable OpenSSH, then eject the ISO. Do not reuse production credentials. After boot, run `ip -br address` and confirm the lab IP. Install the brand package copied to the guest with SCP:
```sh
sudo apt install ./lightek-cloud-brand_0.1.0~alpha1_all.deb
dpkg-query -W lightek-cloud-brand
cat /usr/share/lightek/branding/edition
sudo reboot
```
The package is the same payload installed by the reproducible QCOW2 recipe. It registers files, GRUB config and login messages with dpkg; it does not replace Ubuntu's identity, configure access, or enroll a node. Keep SSH host-key verification enabled. Enrollment is a separate authenticated Gatekeeper action; never clone an enrolled node.

## Build the QCOW2 golden image on Linux
Use the existing `script/lightek/build_owned_ubuntu_image.sh` with the official unbooted standalone QCOW2 and SHA256 from an independently verified signed Ubuntu manifest. Install qemu-utils, libguestfs-tools, python3, dpkg-dev on the build host. The image recipe now installs the actual brand package offline and performs qemu-img check. On UTM import the output disk into a new VM; do not attach the installer ISO. Cloud images need per-instance cloud-init access setup; do not boot a generic cloud image expecting an existing username/password. Use the installer route above if you lack cloud-init tooling.

## Native Lightek Site service package
The build recipe is not a released binary yet. It reuses Rails and Sidekiq as Linux services rather than rewriting the application or requiring Docker. Build on the target Ubuntu version/architecture with Ruby 3.3+ and compatible Bundler. Ubuntu installations with older system Ruby need a supported native Ruby package first. Build in a clean isolated checkout of the selected revision with authorized access to the private gems; precompile assets and bundle for the exact target Ruby/OS ABI. Export only approved source, compiled assets and runtime gems into a clean staging tree; remove build-time SSH/config files, VCS caches, local bundle config, logs and runtime data. Never include Vault/master keys, database passwords, or private build credentials. Audit the payload for secrets and licenses beyond the automated filename check. Native libraries required by bundled extensions must also be installed on the target; this initial dependency list needs VM verification.
```sh
packages/lightek-linux/build-site-deb.sh '0.1.0~alpha1' /path/to/audited-prepared-app lightek-site_0.1.0~alpha1_amd64.deb
sudo apt install ./lightek-site_0.1.0~alpha1_amd64.deb
sudo install -m 0600 /etc/lightek/site.env.example /etc/lightek/site.env
sudoedit /etc/lightek/site.env
```
Set up a dedicated lab Postgres database/role, Redis, Rails credentials and the original lab Vault key privately. Do not enable worker until database and authorization checks pass. The package intentionally does not start services or perform schema changes automatically. Run migrations under the same systemd environment:
```sh
sudo systemd-run --wait --collect --pipe -p User=lightek -p Group=lightek -p EnvironmentFile=/etc/lightek/site.env /usr/bin/lightek-site check
sudo systemd-run --wait --collect --pipe -p User=lightek -p Group=lightek -p EnvironmentFile=/etc/lightek/site.env /usr/bin/lightek-site migrate
sudo systemctl start lightek-site-web
sudo systemctl status lightek-site-web
sudo journalctl -u lightek-site-web -n 50 --no-pager
```
Only after the site has passed authorization, Vault readiness and synthetic job tests, start the worker and choose whether to enable services on boot. Loopback is intentional; expose through a reviewed TLS reverse proxy, not directly. Test fresh install, reboot, migration, upgrade (stop both services first), rollback including DB compatibility, uninstall preserving data and enrollment/revocation. No deployment, agent installation, or fleet enrollment is implicit. Existing commercial installer and release gates remain separate.

## Error pages
Static Rails public pages for 400/401/403/404/406 browser fallback/422/429/500/503 use the canonical guardian artwork and inline CSS with no DB or JavaScript dependency. Only existing exception routing is assumed: middleware and reverse proxies must be explicitly configured to serve the matching status and page for additional codes. Keep the HTTP error status; never redirect this to a success response.

## CI-built golden disk and per-node setup ISO (development only)
The **Lightek Cloud OS alpha image** Actions job uses the official Ubuntu 24.04 LTS amd64 cloud image, verifies its signed SHA256 manifest against Ubuntu's installed cloud-image keyring, builds the package and new QCOW2, then uploads a checksum and image artifact. Availability requires a successful job; do not treat the artifact as boot-tested or production approved.

In a local checkout on macOS with Python 3 and SSH tools, create a dedicated key if you do not already have a lab-only key (never overwrite an existing key):
```sh
ssh-keygen -t ed25519 -f ~/.ssh/lightek-cloud-lab
script/lightek/build_owned_ubuntu_seed.sh lightek-lab-001 ~/.ssh/lightek-cloud-lab.pub lightek-lab-001.iso
```
Import the branded QCOW2 in UTM as the boot disk of a new Intel x86_64 VM, attach the small NoCloud ISO as a second drive (not the OS installer), use shared networking and start. Cloud-init creates `lightek-admin` with SSH-key access and no password; use `ssh -i ~/.ssh/lightek-cloud-lab lightek-admin@GUEST_IP` after verifying the host key and IP. Allow initialization to finish with `cloud-init status --wait`. Each new VM must have its own unbooted copy of the golden disk and unique seed; never clone a booted or enrolled disk. The seed includes public key only, but keep it private to your lab. This workflow and seed require first-boot testing before release.


## Alpha 2 owned-node agent (development candidate)

The image builder now installs `lightek-gatekeeper-agent` offline, with no instance credentials or enabled timer. Fresh VM checklist:

1. Boot a unique golden disk copy with a unique seed and wait for cloud-init. Register the owned server in the development Cloud Fleet dashboard. Keep the issued identifier/token private.
2. From the guest run `sudo lightek-enroll` and enter the HTTPS endpoint (including /gatekeeper/device), identifier and token when prompted. For a lab CA, install its independently verified public certificate into the guest OS trust store first; do not disable TLS verification.
3. Confirm `systemctl status lightek-agent.timer` and look for fresh agent-reported telemetry in Cloud Fleet. The oneshot service is normally inactive between runs. Reboot and verify fresh evidence again. The registration creates the node/agent association; no separate link should be needed for a newly registered node.
4. Ask Nevaeh "Prepare cloud inventory on node #ID"; approve on the Cloud Fleet page, then refresh to inspect the actual endpoint receipt. Try patch-check the same way. Missing, expired, warning and unavailable evidence are not success.
5. On an idle owned lab node, ask "Prepare cloud deploy-patch on node #ID target package=version" with an independently selected exact version. Review the exact target and confirmation phrase. The existing endpoint consent page must still approve that exact action; scheduled execution uses a short window. The regular timer cannot elevate privileges. Alpha 2 now includes the separate, disabled-by-default exact-target APT worker described below. Never remove NoNewPrivileges or grant general sudo as a shortcut. A successful native patch report requires dpkg readback of the exact approved version.

Existing Alpha 1 manual configurations under /etc/systemd/system override packaged units. Do not re-enroll an already enrolled VM with the new command or overwrite credentials. Review migration of the manual files separately. Normal package removal stops the timer but preserves enrollment configuration for explicit recovery/revocation. Do not clone an enrolled disk.

CI package assertions check inactive credential-free packaging and Python/shell syntax. Image boot, enrollment, reboot, consent, execution, readback and recovery still require runtime acceptance. No production release or deployment is implied.

### Opt-in Linux exact-target patch worker

This is a lab acceptance candidate, not a general remote root shell or a complete
fleet maintenance workflow. Use a disposable idle DEV-02 guest and take a
recoverable VM snapshot using the host before enabling it. Keep DEV-01 intact.
The golden image has no pin, no credentials, and neither timer is auto-enabled.
After successful enrollment, the normal agent continues as the unprivileged
service account and skips APT deployment claims. The root service directly polls
the same authenticated HTTPS Gatekeeper endpoint, claims only a consented,
unexpired APT action, and checks the claim's exact target against a root-owned
local pin. It rechecks the pin and deadline before calling dpkg. The existing
installer simulates the upgrade, rejects changes to other packages or removals,
and checks the installed target. The broker does not receive arbitrary commands
from the unprivileged agent and no sudoers rule is installed.

For the first controlled acceptance, select an exact available package/version
from the **guest's** reviewed APT inventory; the illustrative version below
was observed on DEV-01 and must not be assumed available on a new guest.
Set the local pin only after verifying the snapshot and target:

```sh
sudo install -d -o root -g root -m 0755 /etc/lightek
sudoedit /etc/lightek/endpoint-patch-target
sudo chown root:root /etc/lightek/endpoint-patch-target
sudo chmod 0600 /etc/lightek/endpoint-patch-target
sudo systemctl enable --now lightek-apt-worker.timer
```

The file must contain one exact `package=version` line; for example, only if
applicable, `patch=2.7.6-7ubuntu0.24.04.2`. In Nevaeh prepare the same target
on the correct owned node; approve the Cloud Fleet operation and separately
record consent at the existing endpoint maintenance page before the action
window opens. Do not prepare a different target while the local pin is active.

```sh
sudo systemctl status lightek-apt-worker.timer --no-pager
sudo journalctl -u lightek-apt-worker.service -n 30 --no-pager
```

Inspect the server-side maintenance receipt and verify actual installed version
and service health. An expired/missing receipt or lost network response means
reconcile the outcome; never simply retry. Once dpkg starts it is not forcibly
timed out by the unit, because interruption may leave dpkg inconsistent. A
long-running installation can outlast the server-side report window. The
worker intentionally does not implement an automatic downgrade, snapshot,
reboot, advisory correlation, dependency upgrade or rollback. A verified
package database receipt is not service-health or backup verification.

When finished, disable the APT timer and remove the local pin if no further
approved patch is planned. Do not stop a dpkg operation in progress. Package
upgrade/removal stops the APT timer and refuses to proceed if its worker is
active; review before resuming the timer after package upgrades. The regular
heartbeat remains independent.

Local package extraction/syntax tests and mocked worker tests run with
`bash packages/lightek-linux/test-agent.sh`. They perform no real package
changes. Actual systemd boot, TLS enrollment, consent, APT installation and
recovery validation still need a fresh VM.
