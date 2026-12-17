#!/bin/sh
# Intended only for virt-customize on a fresh official Ubuntu cloud image.
set -eu
. /etc/os-release
[ "$ID" = ubuntu ] || { echo "Refusing non-Ubuntu guest" >&2; exit 1; }
share=/usr/share/lightek/branding
test -s "$share/guardian.png"
test -s "$share/boot.png"
test -s "$share/icon.png"
test -s "$share/guardian.txt"
chmod 0644 "$share"/*
mkdir -p /etc/issue.d /etc/update-motd.d /etc/default/grub.d
printf '%s\n' 'LIGHTEK CLOUD / GATEKEEPER' "It's Lightek or it's nothing" 'Ubuntu-based owned-node image' > /etc/issue.d/90-lightek.issue
cat > /etc/update-motd.d/05-lightek <<'MOTD'
#!/bin/sh
cat /usr/share/lightek/branding/guardian.txt
printf '%s\n' 'LIGHTEK CLOUD / GATEKEEPER' "It's Lightek or it's nothing" 'Owned-node branding; enrollment and readiness are verified separately.'
MOTD
chmod 0755 /etc/update-motd.d/05-lightek
# Do not change the serial console, kernel command line, security updates or boot order.
# Graphics-capable GRUB guests can show the artwork; serial consoles retain text.
cat > /etc/default/grub.d/90-lightek-brand.cfg <<'GRUB'
GRUB_BACKGROUND="/usr/share/lightek/branding/boot.png"
GRUB_COLOR_NORMAL="light-gray/black"
GRUB_COLOR_HIGHLIGHT="white/blue"
GRUB
if command -v update-grub >/dev/null 2>&1; then
  update-grub
fi
# Preserve the Ubuntu distribution ID, apt sources, SSH configuration and cloud-init.
printf '%s\n' 'Lightek Cloud branding v1; Ubuntu base retained' > "$share/edition"
