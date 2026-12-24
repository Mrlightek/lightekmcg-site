#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
bash "$root/packages/lightek-linux/build-agent-deb.sh" '0.1.0~alpha2' "$tmp/agent.deb"
dpkg-deb -x "$tmp/agent.deb" "$tmp/extracted"
dpkg-deb -e "$tmp/agent.deb" "$tmp/control"
test ! -e "$tmp/extracted/etc/lightek-agent"
test ! -e "$tmp/extracted/etc/sudoers.d"
test ! -e "$tmp/extracted/etc/systemd/system/timers.target.wants"
test -x "$tmp/extracted/usr/bin/lightek-enroll"
grep -Fxq 'NoNewPrivileges=true' "$tmp/extracted/lib/systemd/system/lightek-agent.service"
grep -Fxq 'User=lightek-agent' "$tmp/extracted/lib/systemd/system/lightek-agent.service"
grep -Fxq 'Environment=LIGHTEK_APT_PATCH_MODE=separate_worker' "$tmp/extracted/lib/systemd/system/lightek-agent.service"
grep -Fxq 'User=root' "$tmp/extracted/lib/systemd/system/lightek-apt-worker.service"
grep -Fxq 'ConditionPathExists=/etc/lightek/endpoint-patch-target' "$tmp/extracted/lib/systemd/system/lightek-apt-worker.service"
test ! -e "$tmp/extracted/etc/lightek/endpoint-patch-target"
test -x "$tmp/extracted/opt/lightek-agent/run-apt-worker"
grep -Fxq 'OnUnitInactiveSec=30s' "$tmp/extracted/lib/systemd/system/lightek-agent.timer"
! grep -Eq 'enable|start ' "$tmp/control/postinst"
for script in "$tmp/control/postinst" "$tmp/control/prerm" "$tmp/extracted/opt/lightek-agent/run-agent" "$tmp/extracted/opt/lightek-agent/run-apt-worker"; do sh -n "$script"; done
python3 -m py_compile "$tmp/extracted/usr/bin/lightek-enroll" "$tmp/extracted/opt/lightek-agent/"*.py
python3 "$root/packages/lightek-linux/test-apt-worker.py"
for name in lightek_device_agent lightek_backup_restore lightek_live_restore lightek_native_patch lightek_apt_patch lightek_apt_worker; do
  cmp "$root/scripts/$name.py" "$tmp/extracted/opt/lightek-agent/$name.py"
done
sha256sum "$tmp/agent.deb"
wc -c "$tmp/agent.deb"
echo "Agent package assertions passed (no installation or enrollment performed)."
