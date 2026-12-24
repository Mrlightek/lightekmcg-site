#!/bin/bash
# Provisioned by the Mac build, independently of the film runtime.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
root="$HOME/.lightek-studio/lii"
revision=$(python3 -c 'from film.lii_setup import REVISION; print(REVISION)')
if [[ $# == 1 && $1 == --download-sd15 ]]; then
  expected=$(python3 -c 'from film.lii import DEFAULT_MODEL;print(DEFAULT_MODEL)')
elif [[ $# == 2 && $1 == /*.safetensors && -f $1 && $2 =~ ^[a-f0-9]{64}$ ]]; then
  expected=$2
else
  echo 'Usage: bash film/install-lii.sh /absolute/model.safetensors SHA256  or  --download-sd15 (review model license first)' >&2
  exit 2
fi
mkdir -p "$root"
if ! command -v cmake >/dev/null; then
  export PATH="$PATH:$HOME/.lightek-studio/film-managed/current/bin:$root/tools/cmake/data/bin"
fi
if ! command -v cmake >/dev/null && [[ "$(uname)" == Darwin ]]; then
  grep '^cmake==' film/wheels-intel.lock > "$root/cmake.lock"
  python3 -m pip install --target "$root/tools" --no-deps --only-binary=:all: --require-hashes -r "$root/cmake.lock"
fi
for cmd in cmake curl tar python3; do command -v "$cmd" >/dev/null || { echo "Missing $cmd" >&2; exit 1; }; done
candidate=$(mktemp -d "$root/runtime.XXXXXXXX")
cleanup(){
  if [[ "$(readlink "$root/current" || true)" != "$candidate" ]]; then
    # The candidate is never activated on failure. Retain its synthetic-only
    # diagnostic so the printed log does not disappear with temporary files.
    if [[ -f "$candidate/probe-worker.log" ]]; then
      log=$(mktemp "$root/failed-probe.XXXXXXXX.log")
      cp "$candidate/probe-worker.log" "$log"
      echo "LII failed synthetic probe log retained: $log" >&2
    fi
    rm -rf "$candidate"
  fi
}
trap cleanup EXIT
if [[ $1 == --download-sd15 ]]; then
  cache="$root/sd15.safetensors"
  if [[ ! -f "$cache" ]] || ! python3 -c 'from film.lii import digest,Path,DEFAULT_MODEL; import sys;sys.exit(digest(Path(sys.argv[1]))!=DEFAULT_MODEL)' "$cache"; then
    rm -f "$cache"
    weights=https://huggingface.co/stable-diffusion-v1-5/stable-diffusion-v1-5/resolve/main/v1-5-pruned-emaonly.safetensors
    if ! curl --fail --location --retry 2 --proto '=https' --continue-at - --output "$cache.part" "$weights"; then
      echo "Could not resume the model transfer. Retrying from the beginning."
      curl --fail --location --retry 2 --proto '=https' --output "$candidate/weights" "$weights"
      mv "$candidate/weights" "$cache.part"
    fi
    mv "$cache.part" "$cache"
  fi
  ln "$cache" "$candidate/model.safetensors"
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
# The checksum-pinned CLI target contains this exact main signature. Fail
# closed on upstream drift rather than building an unguarded executable.
python3 - "$candidate/src/examples/cli" <<'GUARD'
from pathlib import Path
import shutil, sys
folder = Path(sys.argv[1])
source = folder / "main.cpp"
text = source.read_text()
entry = "int main(int argc, const char* argv[]) {"
if text.count(entry) != 1:
    raise SystemExit("BLOCKED_RUNTIME: unexpected pinned sd-cli entry point")
shutil.copyfile("film/lii_cpu_guard.h", folder / "lightek_cpu_guard.h")
source.write_text('#include "lightek_cpu_guard.h"\n' + text.replace(
    entry, entry + "\n    const int guard = ltk_cpu_guard(argc, argv);"
    "\n    if (guard >= 0) return guard;", 1))
GUARD
cmake -S "$candidate/src" -B "$candidate/build" -DCMAKE_BUILD_TYPE=Release -DSD_BUILD_PCH=OFF -DSD_METAL=OFF -DGGML_METAL=OFF -DSD_OPENSSL=OFF -DSD_WEBM=OFF -DSD_WEBP=OFF -DSD_SERVER_BUILD_FRONTEND=OFF -DSD_BUILD_SHARED_LIBS=OFF -DBUILD_SHARED_LIBS=OFF
cmake --build "$candidate/build" --target sd-cli --parallel 1
cp "$candidate/build/bin/sd-cli" "$candidate/"
rm -rf "$candidate/src" "$candidate/build"
python3 - "$candidate" "$expected" "$revision" <<'PY'
from film.lii import Path,digest,ROOT
from film.lii_setup import probe
import sys,json,os
p=Path(sys.argv[1])
from film.lii import native_guard_fingerprint
config=dict(engine=digest(p/'sd-cli'),model=sys.argv[2],revision=sys.argv[3],cpuGuard=native_guard_fingerprint())
(p/'install.json').write_text(json.dumps(config))
probe(p)
link=ROOT/(p.name+'.link')
link.symlink_to(p)
os.replace(link,ROOT/'current')
print("Local image engine activated after two PNG probes.")
PY
