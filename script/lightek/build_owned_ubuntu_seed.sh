#!/usr/bin/env bash
# Create a unique NoCloud ISO per node. Never ship a seed inside the golden image.
set -euo pipefail
[[ $# == 3 ]] || { echo "Usage: $0 NODE_HOSTNAME SSH_PUBLIC_KEY OUTPUT.iso" >&2; exit 2; }
host=$1 key=$2 out=$3
[[ "$host" =~ ^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$ && "$out" == *.iso && ! -e "$out" && ! -L "$out" ]] || { echo "Invalid hostname or output exists" >&2; exit 2; }
ssh-keygen -lf "$key" >/dev/null
work=$(mktemp -d "$(dirname "$out")/.lightek-seed.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir "$work/seed"
python3 - "$host" "$key" "$work/seed" <<'PY'
import json, sys, uuid
from pathlib import Path
host,key,work=sys.argv[1:]
p=Path(work)
public=Path(key).read_text().strip()
if len(public.splitlines()) != 1 or not public.startswith(("ssh-ed25519 ","ssh-rsa ","ecdsa-sha2-")):
    sys.exit("A single supported SSH public key is required")
(p/"meta-data").write_text(json.dumps({"instance-id":"lightek-"+str(uuid.uuid4()),"local-hostname":host})+"\n")
(p/"user-data").write_text("#cloud-config\n"+json.dumps({"users":[{"name":"lightek-admin","groups":["sudo"],"shell":"/bin/bash","sudo":"ALL=(ALL) NOPASSWD:ALL","lock_passwd":True,"ssh_authorized_keys":[public]}],"ssh_pwauth":False,"disable_root":True})+"\n")
PY
if command -v hdiutil >/dev/null; then
  hdiutil makehybrid -iso -joliet -default-volume-name cidata -o "$work/seed.iso" "$work/seed"
elif command -v genisoimage >/dev/null; then
  genisoimage -quiet -output "$work/seed.iso" -volid cidata -joliet -rock "$work/seed"
else
  echo "Install genisoimage on Linux, or use macOS hdiutil." >&2; exit 1
fi
chmod 0600 "$work/seed.iso"
ln "$work/seed.iso" "$out"
echo "Created unique seed $out for SSH account lightek-admin. No password or private key included."
