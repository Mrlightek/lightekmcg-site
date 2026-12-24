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

## Opt-in Gatekeeper agent and separate APT worker

The native package ports the archived Cloud OS alpha-2 reporting/maintenance
agent without replacing the current Gatekeeper API. Build and inspect locally:

```sh
bash packages/lightek-linux/test-agent.sh
bash packages/lightek-linux/build-agent-deb.sh '0.1.0~alpha2' ./lightek-gatekeeper-agent.deb
```

The package has no credentials, sudoers grant, local APT pin or enabled timers.
On a separately approved Ubuntu lab, an administrator can enroll interactively
using the existing HTTPS Gatekeeper device endpoint. The normal timer uses an
unprivileged service account. A separate root-only worker may claim a single
unexpired, owner-authorized APT action only when a root-owned exact package
version pin is present. The worker timer is **not enabled by enrollment**.
The installer rechecks the pin and expiry immediately before any dpkg mutation.
The legacy broker remains available for existing deployments, but the packaged
agent never claims APT actions itself. No automated bootstrap or VM provisioning
is enabled. Live enrollment, APT installation, rollback and first-boot acceptance
remain unverified until exercised on an authorized lab node.

## Preinstalled UTM lab (full stack candidate)

Use the private repository's **Lightek Cloud OS preinstalled UTM lab** Actions
workflow, on the `develop` ref. It builds on Ubuntu 24.04 amd64, checks the
signed Ubuntu cloud image, compiles the locked Ruby and Rails dependencies,
installs PostgreSQL 16, Redis 7, Docker Engine, nginx and the existing
Gatekeeper agent, and preloads MinIO and the isolated Studio ingest image.
Only a successful disposable QEMU boot, with a real scoped object-storage
round-trip and cgroup check, permits a QCOW2 artifact upload. It is not a
production release or proof of UTM/Big Sur compatibility. No private
dependency payload is published from a public repository.

Download the `lightek-cloud-os-lab-amd64` artifact from the successful run,
unzip, and run `shasum -a 256 -c SHA256SUMS`. Check that
`boot-receipt.json` identifies the same QCOW2 hash and source revision.
The golden disk has no seeded administrator password, Gatekeeper enrollment,
host key, production database, or model weights. First boot loads the already
bundled Docker images without registry access, generates per-VM secrets, creates a
private scoped storage bucket, prepares the local DB, and starts web and the
dedicated idle ingest worker. The ordinary scheduled Sidekiq worker and
Gatekeeper enrollment stay disabled. Native Mac creation remains unchanged.

1. On the Mac, pull develop, create the unique NoCloud ISO as described above
   with a dedicated SSH key, and make an unbooted copy of the verified QCOW2.
2. In a Big Sur-compatible UTM version create a new x86_64 **Virtualize** VM
   (not ARM/emulation), 2 vCPU, 3,072 MiB guest RAM, shared/NAT network,
   existing QCOW2 as boot drive (40 GiB virtual, sparse), seed ISO as CD-ROM.
   Use the Linux/BIOS boot path for the Ubuntu cloud disk. Do not expose ports.
3. Boot and wait for cloud-init. Verify the SSH host key via the guest console.
   Use `ssh -i ~/.ssh/lightek-cloud-lab lightek-admin@GUEST_IP` and run:

   ```sh
   cloud-init status --wait
   sudo systemctl status lightek-cloud-firstboot --no-pager
   sudo cat /var/lib/lightek/cloud-os/ready.json
   sudo lightek-cloud-admin
   ```

   The last command is an explicit one-time lab administrator bootstrap using
   existing User validation and login/MFA; no automatic super-admin or MFA bypass.
4. On the Mac, retrieve the **public** lab certificate and open the SSH tunnel:

   ```sh
   scp -i ~/.ssh/lightek-cloud-lab lightek-admin@GUEST_IP:/etc/lightek/lab-tls.crt ./lab-tls.crt
   ssh -i ~/.ssh/lightek-cloud-lab -N -L 8443:127.0.0.1:8443 lightek-admin@GUEST_IP
   ```

   Trust the verified lab certificate for localhost in the browser if needed;
   do not disable TLS verification globally. Browse https://localhost:8443.
   The application, storage, PostgreSQL and Redis ports remain loopback-only.

If initialization fails, inspect `sudo journalctl -u lightek-cloud-firstboot -b`
locally (do not share private credentials) and retry with
`sudo systemctl restart lightek-cloud-firstboot`. Credentials are reused, not
overwritten. Do not delete the lab database, secrets, or approved media to retry.
Keep the golden disk unchanged; rollback by stopping the lab VM and starting
a new copy of the last verified disk with a new seed. Back up lab state
separately before replacing a VM.

For manual Linux builds, the workflow is the exact command sequence:
`prepare_cloud_os_payload.sh`, `build_full_cloud_os_image.sh`,
`cloud_os_boot_test.sh`. Use a disposable, adequately sized trusted Linux
host with private dependency access, not the 8 GiB Mac. Ubuntu and OCI package
versions are captured in the signed upstream checksum and image IDs; this is not
a bit-for-bit reproducible source build. MinIO's archived community release is
for the private lab only; reassess its maintenance/security before public service.

**Mac limits:** 3 GiB guest allocation is not the native 5,120 MiB heavy-provider
ceiling and must never be used to justify a second heavy job. Mac VM heavy
dispatch remains off, native LPI CPU-only/one heavy slot/5,120 MiB unchanged.
Pause/shut down the VM before running a large native generation. No inference
model downloads, external AI, production credentials, public playback or
heavy stress testing are included. Dedicated VPS activation still requires
Gatekeeper enrollment and actual storage/provider/queue acceptance.
