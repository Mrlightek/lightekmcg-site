#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
"$root/packages/lightek-linux/build-brand-deb.sh" '0.1.0~alpha1' "$tmp/brand.deb"
[[ $(dpkg-deb -f "$tmp/brand.deb" Package) == lightek-cloud-brand ]]
[[ $(dpkg-deb -f "$tmp/brand.deb" Architecture) == all ]]
dpkg-deb -x "$tmp/brand.deb" "$tmp/extracted"
dpkg-deb -e "$tmp/brand.deb" "$tmp/control"
cmp "$root/public/lightek/brand/gatekeeper-master.png" "$tmp/extracted/usr/share/lightek/branding/guardian.png"
cmp "$root/public/lightek/brand/gatekeeper-boot.png" "$tmp/extracted/usr/share/lightek/branding/boot.png"
test -x "$tmp/extracted/etc/update-motd.d/05-lightek"
grep -Fxq "It's Lightek or it's nothing" "$tmp/extracted/etc/issue.d/90-lightek.issue"
grep -Fq "It's Lightek or it's nothing" "$tmp/extracted/etc/update-motd.d/05-lightek"
for script in "$tmp/control/preinst" "$tmp/control/postinst" "$tmp/control/postrm" "$tmp/extracted/etc/update-motd.d/05-lightek"; do sh -n "$script"; done
for code in 400 401 403 404 406-unsupported-browser 422 429 500 503; do
  grep -q 'name="robots" content="noindex, nofollow"' "$root/public/$code.html"
  grep -q 'src="/lightek/brand/gatekeeper-master.png"' "$root/public/$code.html"
  grep -q '<h1>' "$root/public/$code.html"
  ! grep -qi '<script' "$root/public/$code.html"
done
echo "Brand package and nine static error pages checked (no guest install executed)."
