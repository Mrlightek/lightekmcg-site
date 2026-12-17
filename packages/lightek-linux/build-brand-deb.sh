#!/usr/bin/env bash
set -euo pipefail
[[ $# == 2 ]] || { echo "Usage: $0 VERSION OUTPUT.deb" >&2; exit 2; }
version=$1 output=$2
dpkg --validate-version "$version"
[[ "$output" == *.deb && ! -e "$output" && ! -L "$output" ]] || { echo "Choose a new .deb output" >&2; exit 2; }
root=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d "$(dirname "$output")/.lightek-deb.XXXXXX")
trap 'rm -rf "$work"' EXIT
d="$work/root"
install -d "$d/DEBIAN" "$d/usr/share/lightek/branding" "$d/etc/issue.d" "$d/etc/update-motd.d" "$d/etc/default/grub.d"
install -m 0644 "$root/public/lightek/brand/gatekeeper-master.png" "$d/usr/share/lightek/branding/guardian.png"
install -m 0644 "$root/public/lightek/brand/gatekeeper-boot.png" "$d/usr/share/lightek/branding/boot.png"
install -m 0644 "$root/public/lightek/brand/gatekeeper-icon-256.png" "$d/usr/share/lightek/branding/icon.png"
install -m 0644 "$root/lib/lightek/brand/guardian-compact.txt" "$d/usr/share/lightek/branding/guardian.txt"
printf '%s\n' "Lightek Cloud OS $version (Ubuntu base)" > "$d/usr/share/lightek/branding/edition"
cat > "$d/DEBIAN/control" <<EOF
Package: lightek-cloud-brand
Version: $version
Architecture: all
Maintainer: Lightek Media & Communications Group
Section: admin
Priority: optional
Description: Lightek Cloud OS graphical and console identity
 Gatekeeper artwork, login banner and optional GRUB branding.
EOF
printf '%s\n' 'LIGHTEK CLOUD / GATEKEEPER' "It's Lightek or it's nothing" 'Ubuntu-based owned node' > "$d/etc/issue.d/90-lightek.issue"
cat > "$d/etc/update-motd.d/05-lightek" <<'EOF'
#!/bin/sh
cat /usr/share/lightek/branding/guardian.txt
printf '%s\n' 'LIGHTEK CLOUD / GATEKEEPER' "It's Lightek or it's nothing" 'Enrollment and readiness are verified separately.'
EOF
chmod 0755 "$d/etc/update-motd.d/05-lightek"
cat > "$d/etc/default/grub.d/90-lightek-brand.cfg" <<'EOF'
GRUB_BACKGROUND="/usr/share/lightek/branding/boot.png"
GRUB_COLOR_NORMAL="light-gray/black"
GRUB_COLOR_HIGHLIGHT="white/blue"
EOF
printf '%s\n' /etc/issue.d/90-lightek.issue /etc/update-motd.d/05-lightek /etc/default/grub.d/90-lightek-brand.cfg > "$d/DEBIAN/conffiles"
cat > "$d/DEBIAN/preinst" <<'EOF'
#!/bin/sh
set -eu
. /etc/os-release
[ "$ID" = ubuntu ] || { echo "Lightek Cloud brand requires an Ubuntu guest." >&2; exit 1; }
EOF
cat > "$d/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -eu
if [ "$1" = configure ] && command -v update-grub >/dev/null 2>&1; then update-grub; fi
EOF
cat > "$d/DEBIAN/postrm" <<'EOF'
#!/bin/sh
set -eu
if [ "$1" = purge ] && command -v update-grub >/dev/null 2>&1; then update-grub; fi
EOF
chmod 0755 "$d/DEBIAN/preinst" "$d/DEBIAN/postinst" "$d/DEBIAN/postrm"
dpkg-deb --root-owner-group --build "$d" "$work/package.deb"
ln "$work/package.deb" "$output"
sha256sum "$output"
