#!/usr/bin/env bash
set -euo pipefail
[[ $# == 2 ]] || { echo "Usage: $0 VERSION OUTPUT.deb" >&2; exit 2; }
version=$1 output=$2
dpkg --validate-version "$version"
[[ ! -e "$output" && ! -L "$output" ]] || exit 1
root=$(cd "$(dirname "$0")/../.." && pwd)
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
install -d -m 755 "$d/DEBIAN" "$d/opt/lightek-agent" "$d/usr/bin" "$d/lib/systemd/system"
cat > "$d/DEBIAN/control" <<EOF
Package: lightek-gatekeeper-agent
Version: $version
Architecture: all
Maintainer: Lightek Media & Communications Group
Depends: python3, systemd, passwd, ca-certificates
Section: admin
Priority: optional
Description: Lightek Gatekeeper owned-node agent
 Installs the native reporting agent and opt-in enrollment command.
EOF
for name in lightek_device_agent lightek_backup_restore lightek_live_restore lightek_native_patch; do
  install -m 644 "$root/scripts/$name.py" "$d/opt/lightek-agent/"
done
install -m 755 "$root/packages/lightek-linux/lightek-enroll.py" "$d/usr/bin/lightek-enroll"
cat > "$d/opt/lightek-agent/run-agent" <<'EOF'
#!/bin/sh
set -eu
export LIGHTEK_DEVICE_IDENTIFIER="$(cat "$CREDENTIALS_DIRECTORY/identifier")"
export LIGHTEK_DEVICE_TOKEN="$(cat "$CREDENTIALS_DIRECTORY/token")"
exec /usr/bin/python3 /opt/lightek-agent/lightek_device_agent.py
EOF
cat > "$d/lib/systemd/system/lightek-agent.service" <<'EOF'
[Unit]
Description=Lightek Gatekeeper Infrastructure Agent
Wants=network-online.target
After=network-online.target
ConditionPathExists=/etc/lightek-agent/identifier
ConditionPathExists=/etc/lightek-agent/token

[Service]
Type=oneshot
User=lightek-agent
Group=lightek-agent
WorkingDirectory=/opt/lightek-agent
LoadCredential=identifier:/etc/lightek-agent/identifier
LoadCredential=token:/etc/lightek-agent/token
EnvironmentFile=/etc/lightek-agent/endpoint.env
ExecStart=/opt/lightek-agent/run-agent
NoNewPrivileges=true
PrivateTmp=true
UMask=0077
TimeoutStartSec=180s
EOF
cat > "$d/lib/systemd/system/lightek-agent.timer" <<'EOF'
[Unit]
Description=Lightek Gatekeeper Infrastructure Heartbeat
[Timer]
OnActiveSec=1s
OnUnitInactiveSec=30s
AccuracySec=1s
Unit=lightek-agent.service
[Install]
WantedBy=timers.target
EOF
cat > "$d/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -eu
if [ "$1" = configure ]; then
  if ! id lightek-agent >/dev/null 2>&1; then
    useradd --system --user-group --create-home --home-dir /var/lib/lightek-agent --shell /usr/sbin/nologin lightek-agent
  fi
  test "$(id -u lightek-agent)" -ne 0
  if [ -d /run/systemd/system ]; then systemctl daemon-reload; fi
fi
EOF
cat > "$d/DEBIAN/prerm" <<'EOF'
#!/bin/sh
set -eu
if [ "$1" = remove ] && [ -d /run/systemd/system ]; then
  systemctl disable --now lightek-agent.timer
  systemctl stop lightek-agent.service
fi
EOF
chmod 755 "$d/DEBIAN/postinst" "$d/DEBIAN/prerm" "$d/opt/lightek-agent/run-agent"
dpkg-deb --root-owner-group --build "$d" "$output"
