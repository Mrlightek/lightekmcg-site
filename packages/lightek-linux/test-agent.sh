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
grep -Fxq 'OnUnitInactiveSec=30s' "$tmp/extracted/lib/systemd/system/lightek-agent.timer"
! grep -Eq 'enable|start ' "$tmp/control/postinst"
for script in "$tmp/control/postinst" "$tmp/control/prerm" "$tmp/extracted/opt/lightek-agent/run-agent"; do sh -n "$script"; done
python3 -m py_compile "$tmp/extracted/usr/bin/lightek-enroll" "$tmp/extracted/opt/lightek-agent/"*.py
echo "Agent package assertions passed (no installation or enrollment performed)."
