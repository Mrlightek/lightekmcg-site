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
for name in lightek_device_agent lightek_backup_restore lightek_live_restore lightek_native_patch lightek_apt_patch lightek_apt_worker; do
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
Environment=LIGHTEK_APT_PATCH_MODE=separate_worker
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
cat > "$d/opt/lightek-agent/run-apt-worker" <<'EOF'
#!/bin/sh
set -eu
export LIGHTEK_DEVICE_IDENTIFIER="$(cat "$CREDENTIALS_DIRECTORY/identifier")"
export LIGHTEK_DEVICE_TOKEN="$(cat "$CREDENTIALS_DIRECTORY/token")"
exec /usr/bin/python3 -I -B /opt/lightek-agent/lightek_apt_worker.py
EOF
cat > "$d/lib/systemd/system/lightek-apt-worker.service" <<'EOF'
[Unit]
Description=Lightek Gatekeeper exact-target APT worker
Wants=network-online.target
After=network-online.target
ConditionPathExists=/etc/lightek-agent/identifier
ConditionPathExists=/etc/lightek-agent/token
ConditionPathExists=/etc/lightek/endpoint-patch-target

[Service]
Type=oneshot
User=root
Group=root
WorkingDirectory=/opt/lightek-agent
LoadCredential=identifier:/etc/lightek-agent/identifier
LoadCredential=token:/etc/lightek-agent/token
EnvironmentFile=/etc/lightek-agent/endpoint.env
ExecStart=/opt/lightek-agent/run-apt-worker
NoNewPrivileges=true
PrivateTmp=true
UMask=0077
# Do not interrupt dpkg while it is modifying package state.
TimeoutStartSec=infinity
EOF
cat > "$d/lib/systemd/system/lightek-apt-worker.timer" <<'EOF'
[Unit]
Description=Lightek Gatekeeper opt-in APT maintenance polling
[Timer]
OnActiveSec=1s
OnUnitInactiveSec=30s
AccuracySec=1s
Unit=lightek-apt-worker.service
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
if [ -d /run/systemd/system ]; then
  # Do not replace/remove worker code while an APT operation may be running.
  # "activating" is also a running oneshot.
  if [ "$1" = remove ] || [ "$1" = upgrade ]; then
    systemctl stop lightek-apt-worker.timer
    state=$(systemctl show -p ActiveState --value lightek-apt-worker.service)
    case "$state" in
      active|activating|deactivating|reloading)
        echo "APT worker active; reconcile and wait for completion before package lifecycle changes" >&2
        exit 1 ;;
    esac
  fi
  if [ "$1" = remove ]; then
    systemctl disable --now lightek-agent.timer lightek-apt-worker.timer
    systemctl stop lightek-agent.service
  fi
fi
EOF
chmod 755 "$d/DEBIAN/postinst" "$d/DEBIAN/prerm" "$d/opt/lightek-agent/run-agent" "$d/opt/lightek-agent/run-apt-worker"
dpkg-deb --root-owner-group --build "$d" "$output"
