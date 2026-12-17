#!/usr/bin/env bash
# Build a new owned-node image; never customize a running host or upstream disk.
set -euo pipefail
usage() {
  echo "Usage: $0 UPSTREAM.qcow2 VERIFIED_SHA256 OUTPUT.qcow2" >&2
  echo "Run on an Ubuntu/Linux build host with qemu-utils, libguestfs-tools and python3 installed." >&2
}
[[ $# == 3 ]] || { usage; exit 2; }
input=$1 expected=$2 output=$3
[[ -f "$input" && "$expected" =~ ^[[:xdigit:]]{64}$ && "$output" == *.qcow2 ]] || { usage; exit 2; }
[[ ! -e "$output" && ! -L "$output" ]] || { echo "Refusing to overwrite $output" >&2; exit 1; }
for tool in qemu-img virt-customize sha256sum python3; do
  command -v "$tool" >/dev/null || { echo "Missing build tool: $tool" >&2; exit 1; }
done
actual=$(sha256sum < "$input"); actual=${actual%% *}
[[ "$actual" == "${expected,,}" ]] || { echo "Upstream image checksum mismatch" >&2; exit 1; }
qemu-img info --output=json "$input" | python3 -c 'import sys,json; i=json.load(sys.stdin); assert i["format"]=="qcow2" and not i.get("backing-filename"), "Use a standalone qcow2 image"'
root=$(cd "$(dirname "$0")/../.." && pwd)
brand="$root/public/lightek/brand"
art="$root/lib/lightek/brand"
work=$(mktemp -d "$(dirname "$output")/.lightek-image.XXXXXX")
trap 'rm -rf "$work"' EXIT
qemu-img convert -f qcow2 -O qcow2 "$input" "$work/image.qcow2"
# Run the installer only inside the new offline disk. No network, keys or tokens.
virt-customize --no-network -a "$work/image.qcow2" \
  --mkdir /usr/share/lightek/branding \
  --upload "$brand/gatekeeper-master.png:/usr/share/lightek/branding/guardian.png" \
  --upload "$brand/gatekeeper-boot.png:/usr/share/lightek/branding/boot.png" \
  --upload "$brand/gatekeeper-icon-256.png:/usr/share/lightek/branding/icon.png" \
  --upload "$art/guardian-compact.txt:/usr/share/lightek/branding/guardian.txt" \
  --run "$root/script/lightek/owned_ubuntu_brand_install.sh"
qemu-img check "$work/image.qcow2"
chmod 0600 "$work/image.qcow2"
# Same-filesystem atomic publish, and fail rather than overwriting an existing path.
ln "$work/image.qcow2" "$output"
printf 'Built %s\nSHA256: ' "$output"
sha256sum < "$output"
printf '%s\n' "Image built; boot and enrollment acceptance still required."
