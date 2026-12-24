#!/bin/bash
set -euo pipefail
[[ $# == 4 ]] || { echo "Usage: $0 UPSTREAM.qcow2 VERIFIED_SHA256 PAYLOAD_DIRECTORY OUTPUT.qcow2" >&2; exit 2; }
root=$(cd "$(dirname "$0")/../.." && pwd)
input=$(realpath "$1"); upstream_sha=$2; payload=$(realpath "$3"); output=$4
[[ "$output" == *.qcow2 && ! -e "$output" && ! -L "$output" ]]
for tool in qemu-img virt-customize virt-resize virt-filesystems; do command -v "$tool" >/dev/null; done
(cd "$payload"; sha256sum -c payload.sha256)
[[ "$(cat "$payload/source-revision")" == "$(git -C "$root" rev-parse HEAD)" ]]
work=$(mktemp -d "$(dirname "$output")/.lightek-full.XXXXXX")
trap 'rm -rf "$work"' EXIT
"$root/script/lightek/build_owned_ubuntu_image.sh" "$input" "$upstream_sha" "$work/alpha.qcow2"
virt-filesystems -a "$work/alpha.qcow2" --partitions | grep -qx /dev/sda1
qemu-img create -f qcow2 "$work/full.qcow2" 40G
virt-resize --expand /dev/sda1 "$work/alpha.qcow2" "$work/full.qcow2"
rm "$work/alpha.qcow2"
mkdir "$work/cloud-os"
cp "$root"/packages/lightek-linux/cloud-os/{firstboot.sh,provision_secrets.py,firstboot.service,minio.service,nginx-lab.conf,studio-policy.json,cloud-admin} "$work/cloud-os/"
cp "$payload"/{images.tar.gz,cloud-images.env,source-revision,payload.sha256} "$work/cloud-os/"
printf '%s\n' "$upstream_sha" > "$work/cloud-os/upstream-sha256"
# Never include live secrets, a cloud-init seed, or a VM-specific identity.
virt-customize -a "$work/full.qcow2" --network \
  --upload "$payload/site.deb:/tmp/site.deb" \
  --upload "$payload/agent.deb:/tmp/agent.deb" \
  --upload "$payload/ruby-runtime.tar.gz:/tmp/ruby-runtime.tar.gz" \
  --copy-in "$work/cloud-os:/usr/share/lightek" \
  --run-command 'set -eu; test ! -e /usr/sbin/policy-rc.d; printf "#!/bin/sh\nexit 101\n" > /usr/sbin/policy-rc.d; chmod 755 /usr/sbin/policy-rc.d; apt-get update; DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends postgresql-16 redis-server docker.io nginx openssh-server curl openssl ffmpeg imagemagick libvips42t64 libssl3t64 libyaml-0-2 libreadline8t64 libgmp10 libffi8 zlib1g libpq5 libxml2 libxslt1.1 libjemalloc2 /tmp/site.deb /tmp/agent.deb; rm /usr/sbin/policy-rc.d; mkdir -p /opt/lightek; tar -xzf /tmp/ruby-runtime.tar.gz -C /opt/lightek; chown -R root:root /opt/lightek/ruby; rm /tmp/site.deb /tmp/agent.deb /tmp/ruby-runtime.tar.gz; rm -f /etc/nginx/sites-enabled/default; install -m 0755 /usr/share/lightek/cloud-os/cloud-admin /usr/bin/lightek-cloud-admin; install -m 0644 /usr/share/lightek/cloud-os/nginx-lab.conf /etc/nginx/conf.d/lightek-lab.conf; install -m 0644 /usr/share/lightek/cloud-os/minio.service /etc/systemd/system/lightek-minio.service; install -m 0644 /usr/share/lightek/cloud-os/firstboot.service /etc/systemd/system/lightek-cloud-firstboot.service; install -m 0644 /usr/share/lightek/cloud-os/cloud-images.env /etc/lightek/cloud-images.env; systemctl disable nginx lightek-site-web lightek-site-worker lightek-site-studio-ingest lightek-agent.timer; systemctl enable postgresql redis-server docker ssh lightek-cloud-firstboot; apt-get clean; rm -rf /var/lib/apt/lists/*; cloud-init clean --logs --machine-id; rm -f /etc/ssh/ssh_host_* /var/lib/systemd/random-seed; test ! -e /etc/lightek/site.env; test ! -e /etc/lightek/minio.env; test ! -e /etc/lightek-agent/token'
qemu-img convert -c -O qcow2 "$work/full.qcow2" "$work/publish.qcow2"
qemu-img check "$work/publish.qcow2"
chmod 0600 "$work/publish.qcow2"
ln "$work/publish.qcow2" "$output"
echo "Built image candidate; boot verification required."
sha256sum "$output"
