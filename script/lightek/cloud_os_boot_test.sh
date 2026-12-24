#!/bin/bash
# Verify an untouched golden disk using a disposable overlay and NoCloud seed.
set -euo pipefail
[[ $# == 2 && ! -e "$2" ]] || { echo "Usage: $0 IMAGE.qcow2 NEW_RECEIPT.json" >&2; exit 2; }
root=$(cd "$(dirname "$0")/../.." && pwd)
image=$(realpath "$1"); receipt=$(realpath -m "$2")
work=$(mktemp -d)
cleanup() { if [[ -f "$work/qemu.pid" ]]; then kill "$(cat "$work/qemu.pid")" 2>/dev/null || true; fi; rm -rf "$work"; }
trap cleanup EXIT
before=$(sha256sum < "$image"); before=${before%% *}
qemu-img check "$image"
qemu-img create -f qcow2 -F qcow2 -b "$image" "$work/overlay.qcow2"
ssh-keygen -q -t ed25519 -N '' -f "$work/key"
"$root/script/lightek/build_owned_ubuntu_seed.sh" lightek-boot-test "$work/key.pub" "$work/seed.iso"
accel=(-accel tcg -cpu max)
if [[ -r /dev/kvm && -w /dev/kvm ]]; then accel=(-accel kvm -cpu host); fi
qemu-system-x86_64 "${accel[@]}" -m 3072 -smp 2 -display none -monitor none -serial file:"$work/serial.log" -daemonize -pidfile "$work/qemu.pid" \
  -drive file="$work/overlay.qcow2",if=virtio,format=qcow2 -drive file="$work/seed.iso",media=cdrom,readonly=on \
  -netdev user,id=net0,hostfwd=tcp:127.0.0.1:2222-:22 -device virtio-net-pci,netdev=net0
ssh_cmd=(ssh -i "$work/key" -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile="$work/known_hosts" -o ConnectTimeout=5 -p 2222 lightek-admin@127.0.0.1)
for ((i=0;i<180;i++)); do
  if "${ssh_cmd[@]}" 'true' 2>/dev/null; then break; fi
  sleep 5
done
"${ssh_cmd[@]}" 'cloud-init status --wait'
# Wait on systemd, and never publish a ready claim on a timed-out initialization.
if ! "${ssh_cmd[@]}" 'sudo systemctl start lightek-cloud-firstboot'; then
  "${ssh_cmd[@]}" 'sudo systemctl status lightek-cloud-firstboot --no-pager' || true
  exit 1
fi
"${ssh_cmd[@]}" 'sudo bash -se' <<'GUEST'
set -euo pipefail
test -s /var/lib/lightek/cloud-os/ready.json
for service in postgresql redis-server docker lightek-site-web lightek-site-studio-ingest lightek-minio nginx; do systemctl is-active --quiet "$service"; done
if systemctl is-active --quiet lightek-site-worker; then echo "Ordinary worker active" >&2; exit 1; fi
if systemctl is-enabled --quiet lightek-site-worker; then echo "Ordinary worker enabled" >&2; exit 1; fi
if systemctl is-enabled --quiet lightek-agent.timer; then echo "Gatekeeper enrollment timer enabled" >&2; exit 1; fi
grep -qx 'STUDIO_CLOUD_HOST_MODE=mac_vm' /etc/lightek/site.env
grep -qx 'STUDIO_CLOUD_BACKBONE=0' /etc/lightek/site.env
grep -qx 'STUDIO_CPU_RENDER_SLOTS=1' /etc/lightek/site.env
grep -qx 'LLM_ENABLED=false' /etc/lightek/site.env
test "$(stat -c %a /etc/lightek/site.env)" = 600
if grep -q '^MINIO_ROOT_' /etc/lightek/site.env; then echo 'Root storage credentials exposed to Rails' >&2; exit 1; fi
if id -nG lightek | tr ' ' '\n' | grep -qx docker; then echo 'Rails has privileged Docker access' >&2; exit 1; fi
pg_isready -h 127.0.0.1
redis-cli ping | grep -qx PONG
curl -fsS --cacert /etc/lightek/lab-tls.crt https://localhost:8443/up >/dev/null
curl -fsS http://127.0.0.1:9000/minio/health/live >/dev/null
source /etc/lightek/cloud-images.env
source /etc/lightek/site.env
export MC_HOST_studio="http://${MINIO_STUDIO_ACCESS_KEY}:${MINIO_STUDIO_SECRET_KEY}@127.0.0.1:9000"
mc() { docker run --rm -i --pull never --network host --memory 192m --memory-swap 192m --cpus 0.5 --pids-limit 64 --env MC_HOST_studio "$MC_IMAGE" "$@"; }
# Actual scoped object write/read/delete, no private or approved asset.
printf 'lightek-cloud-os-boot-fixture' | mc pipe studio/studio-private/boot-fixture >/dev/null
test "$(mc cat studio/studio-private/boot-fixture)" = lightek-cloud-os-boot-fixture
status=$(curl -sS -o /dev/null -w "%{http_code}" http://127.0.0.1:9000/studio-private/boot-fixture)
[[ "$status" == 403 ]] || { echo "Anonymous object access did not return 403: $status" >&2; exit 1; }
mc rm studio/studio-private/boot-fixture >/dev/null
unset MC_HOST_studio
docker image inspect "$STUDIO_MEDIA_IMAGE" >/dev/null
# Not a heavy/provider job; only inspect cgroup enforcement with no network.
docker run --rm --pull never --network none --memory 128m --memory-swap 128m --cpus 0.5 --pids-limit 64 --cap-drop ALL --security-opt no-new-privileges "$STUDIO_MEDIA_IMAGE" --receipt
# All application/storage/database listeners must be loopback only.
ss -H -lnt | awk '$4 ~ /:(3000|5432|6379|9000|9001|8443)$/ && $4 !~ /^(127\.0\.0\.1|\[::1\]):/ { bad=1 } END { exit bad }'
GUEST
guest_revision=$("${ssh_cmd[@]}" 'cat /usr/share/lightek/cloud-os/source-revision')
[[ "$guest_revision" == "$(git -C "$root" rev-parse HEAD)" ]]
after=$(sha256sum < "$image"); after=${after%% *}
[[ "$before" == "$after" ]]
python3 - "$receipt" "$before" "$guest_revision" "${accel[1]}" <<'PY'
import datetime,json,sys
from pathlib import Path
path,digest,revision,accelerator=sys.argv[1:]
with Path(path).open("x") as f:
    json.dump({"status":"VERIFIED_QEMU_BOOT","image_sha256":digest,"source_revision":revision,"accelerator":accelerator,"ram_mib":3072,"vcpus":2,"verified_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"checks":["ssh","cloud-init","rails_https_up","postgres","redis","docker","sidekiq_idle","minio_scoped_roundtrip","private_bucket","loopback_listeners","worker_cgroup_limits","golden_disk_unchanged"],"utm_big_sur":"UNVERIFIED_ON_MAC","heavy_dispatch":False,"provider_execution":"NOT_TESTED"},f,indent=2)
    f.write("\n")
PY
