#!/bin/bash
# Explicit opt-in, separate from the 14 required film engines.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
root="$HOME/.lightek-studio/lii"
revision=addada676a2a1f23b49c69ad416185b72b74084d
if [[ $# == 1 && $1 == --download-sd15 ]]; then
  expected=$(python3 -c 'from film.lii import DEFAULT_MODEL;print(DEFAULT_MODEL)')
elif [[ $# == 2 && $1 == /*.safetensors && -f $1 && $2 =~ ^[a-f0-9]{64}$ ]]; then
  expected=$2
else
  echo 'Usage: bash film/install-lii.sh /absolute/model.safetensors SHA256  or  --download-sd15 (review model license first)' >&2
  exit 2
fi
for cmd in cmake curl tar python3; do command -v "$cmd" >/dev/null || { echo "Missing $cmd" >&2; exit 1; }; done
mkdir -p "$root"
candidate=$(mktemp -d "$root/runtime.XXXXXXXX")
trap 'if [[ "$(readlink "$root/current" || true)" != "$candidate" ]]; then rm -rf "$candidate"; fi' EXIT
if [[ $1 == --download-sd15 ]]; then
  curl --fail --location --retry 2 --proto '=https' --output "$candidate/model.safetensors" https://huggingface.co/stable-diffusion-v1-5/stable-diffusion-v1-5/resolve/main/v1-5-pruned-emaonly.safetensors
else
  cp "$1" "$candidate/model.safetensors"
fi
python3 - "$candidate" "$expected" <<'PY'
from film.lii import digest,Path
import sys
if digest(Path(sys.argv[1])/'model.safetensors')!=sys.argv[2]:
    raise SystemExit('Incorrect model SHA-256')
PY
fetch_source(){
  local repo=$1 commit=$2 checksum=$3 target=$4
  mkdir -p "$target"
  curl --fail --location --retry 2 --proto '=https' --output "$candidate/source.tgz" "https://codeload.github.com/leejet/$repo/tar.gz/$commit"
  python3 - "$candidate/source.tgz" "$checksum" <<'PYTHON'
from film.lii import digest,Path
import sys
if digest(Path(sys.argv[1]))!=sys.argv[2]:
    raise SystemExit('Source archive checksum changed. Review the pinned release before updating.')
PYTHON
  tar -xzf "$candidate/source.tgz" --strip-components=1 -C "$target"
  rm "$candidate/source.tgz"
}
fetch_source stable-diffusion.cpp "$revision" 4a57ef8cf6a2b6b445cd4562656ecf0986b8988bc4305225406ef3eb760ea18b "$candidate/src"
fetch_source ggml a40bdf1511f543cf722e34be2378e80351c90835 a2dd7a59a488168662acd72bfdf9538e391ec72d037813797d4aa3421a199a33 "$candidate/src/ggml"
cmake -S "$candidate/src" -B "$candidate/build" -DCMAKE_BUILD_TYPE=Release -DSD_BUILD_PCH=OFF -DSD_METAL=OFF -DGGML_METAL=OFF -DSD_OPENSSL=OFF -DSD_WEBM=OFF -DSD_WEBP=OFF -DSD_SERVER_BUILD_FRONTEND=OFF -DSD_BUILD_SHARED_LIBS=OFF -DBUILD_SHARED_LIBS=OFF
cmake --build "$candidate/build" --target sd-cli --parallel 1
cp "$candidate/build/bin/sd-cli" "$candidate/"
rm -rf "$candidate/src" "$candidate/build"
python3 - "$candidate" "$expected" "$revision" <<'PY'
from film.lii import Path,digest,generate,ROOT
import sys,json,os
p=Path(sys.argv[1])
config=dict(engine=digest(p/'sd-cli'),model=sys.argv[2],revision=sys.argv[3])
(p/'install.json').write_text(json.dumps(config))
request=dict(prompt="a blue ceramic bowl on a wooden table",size="256x320",steps=4,seed=42)
first=generate(request,p)
second=generate(dict(request,reference=first['art']),p)
(p/'probe.json').write_text(json.dumps([first['receipt'],second['receipt']]))
link=ROOT/(p.name+'.link')
link.symlink_to(p)
os.replace(link,ROOT/'current')
print("Local image engine activated after two PNG probes.")
PY
