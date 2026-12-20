#!/bin/bash
set -eu
cd "$(dirname "$0")"
source_app="../Lightek Studio.app"
if [[ ! -d "$source_app" ]]; then source_app="./Lightek Studio.app"; fi
resources="$source_app/Contents/Resources"
if [[ ! -x "$source_app/Contents/MacOS/LightekStudio" || ! -f "$resources/web/granny-review.mjs" ]]; then
  echo "Build Studio first with macos/Build-Lightek-Studio.command --build-only from studio-desktop." >&2
  exit 1
fi
if [[ ! -f "$resources/local-productions/88da52aad167b72391a4f80c49cf341966e1cf5d4a172c1a78c0011c58bf9add.gz" ]]; then
  echo "The built app is missing the Granny source project. Check local-productions before rebuilding." >&2
  exit 1
fi
umask 077
base="$HOME/Library/Application Support/Lightek Studio/Reviews"
mkdir -p "$base"
dir="$(mktemp -d "$base/Granny.XXXXXXXX")"
export LIGHTEK_GRANNY_REVIEW="$dir"
export LIGHTEK_OBJECT_DB="$dir/review.sqlite" LIGHTEK_WORKFLOW_STORE="$dir/workflows.sqlite"
export LIGHTEK_RENDER_QUEUE="$dir/queue" LIGHTEK_CHUNK_DIR="$dir/chunks" PYTHONDONTWRITEBYTECODE=1
app="$dir/Lightek Studio.app"
echo "Review files stay in $dir"
ditto "$source_app" "$app"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
"$app/Contents/MacOS/LightekStudio" >"$dir/studio.log" 2>&1 &
pid=$!
echo "Capturing only the Studio review window. Allow Screen Recording for Terminal if prompted."
for step in before edit render; do
  deadline=$((SECONDS+300))
  until [[ -f "$dir/$step.ready" ]]; do
    if ! kill -0 "$pid" 2>/dev/null || (( SECONDS >= deadline )); then
      echo "Missing $step. Check $dir/studio.log"; exit 1
    fi
    sleep 0.15
  done
  wid=$(osascript -l JavaScript window-id.js "$pid")
  [[ "$wid" =~ ^[1-9][0-9]*$ ]] || { echo "Studio window unavailable"; exit 1; }
  /usr/sbin/screencapture -x -l "$wid" "$dir/$step.png"
  test -s "$dir/$step.png"
done
open "$dir"
wait "$pid"
