#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
ltk_universal=false
ltk_verify=false
ltk_build_only=false
ltk_engine_cache=()
ltk_opening_master=""
for option in "$@"; do
  case "$option" in
    --universal) ltk_universal=true ;;
    --verify-metal) ltk_verify=true ;;
    --build-only) ltk_build_only=true ;;
    --opening-master=*) ltk_opening_master="${option#*=}" ;;
    --engine-cache=*) ltk_engine_cache=(--cache "${option#*=}") ;;
    *) printf 'Usage: %s [--universal] [--verify-metal] [--build-only] [--engine-cache=/absolute/path] [--opening-master=/absolute/path/to/Opening-Master]\n' "$0" >&2; exit 2 ;;
  esac
done
# Normal source builds include the signed-off repository ident. Optional
# explicit overrides remain available for development/private distributions.
if [[ -z "$ltk_opening_master" ]]; then
  ltk_opening_master="$PWD/web/assets/production"
fi
python3 scripts/lmmi-opening-master.py "$ltk_opening_master"
python3 scripts/verify-production-audio.py
ltk_destination="$PWD/Lightek Studio.app"
ltk_scratch="$(mktemp -d "$PWD/.lightek-mac-build.XXXXXX")"
trap 'rm -rf "$ltk_scratch"' EXIT
ltk_app="$ltk_scratch/Lightek Studio.app"
mkdir -p "$ltk_app/Contents/MacOS" "$ltk_app/Contents/Resources"
python3 engine_packages.py stage "$ltk_app/Contents/Resources/" ${ltk_engine_cache[@]+"${ltk_engine_cache[@]}"}
python3 engine_packages.py stage-host-assets "$ltk_app/Contents/Resources/"
python3 scripts/verify-production-audio.py "$ltk_app/Contents/Resources/web/assets"
cp studio.py character_tools.py character_worker.py venture_incubator.py engine_packages.py intelligence_service.py studio_benchmark.py benchmark_process.py chunk_queue.py chunk_blender.py chunk_blender_fx.py chunk_proxy.py chunk_physics.py local_setup.py blender_setup.py blender_setup_files.py blender_setup_probe.py blend_import.py nevaeh_director.py portrait_trace.py "$ltk_app/Contents/Resources/"
mkdir -p "$ltk_app/Contents/Resources/schemas"
cp -R schemas/audio_voice "$ltk_app/Contents/Resources/schemas/"
cp schemas/lci_schema_v1.0.0.json schemas/granny-darling.kaiso schemas/granny-spoken.kaiso schemas/granny-score.kaiso schemas/granny-production.kaiso schemas/lmmi_multimedia.json schemas/lom_realism_schema.json schemas/character_styles.json schemas/production_styles.json "$ltk_app/Contents/Resources/schemas/"
cp lci_service.py lci_engines.py lom_lci.py lci_policy.py lom_multimedia.py lom_realism.py lom_styles.py "$ltk_app/Contents/Resources/"
cp schemas/granny-cadence.kaiso "$ltk_app/Contents/Resources/schemas/"
cp lom_delivery.py lom_intelligence.py lom_site_brain.py "$ltk_app/Contents/Resources/"
cp production_shelf.py lom_stage_song.py "$ltk_app/Contents/Resources/"
if [[ -d local-productions ]]; then
  cp -R local-productions "$ltk_app/Contents/Resources/local-productions"
fi
cp studio_asset_library.py chibirig_bridge.py music_label_library.py lom.py lom_members.py lom_procedure.py lom_granny.py lom_resource_library.py lom_character_library.py lom_music_label.py "$ltk_app/Contents/Resources/"
cp film_scene.py film_jobs.py film_binding.py "$ltk_app/Contents/Resources/"
cp -R film "$ltk_app/Contents/Resources/film"
cp -R artistry "$ltk_app/Contents/Resources/artistry"
mkdir -p "$ltk_app/Contents/Resources/assets"
cp -R assets/film "$ltk_app/Contents/Resources/assets/film"
cp -R chibirig "$ltk_app/Contents/Resources/chibirig"
ltk_chibi="$ltk_app/Contents/Resources/chibi_cpu"
mkdir -p "$ltk_chibi"
cp chibi_cpu/*.py chibi_cpu/*.json chibi_cpu/*.md chibi_cpu/*.sh chibi_cpu/VERSION chibi_cpu/requirements.txt "$ltk_chibi/"
cp -R chibi_cpu/dgl chibi_cpu/patches chibi_cpu/schema "$ltk_chibi/"
mkdir -p "$ltk_app/Contents/Resources/dialogue"
cp dialogue/en_tt_elder.lex dialogue/granny-refrain.json dialogue/*.py dialogue/tt-cadence.json dialogue/en_tt.lex dialogue/granny-take.json dialogue/pose_vision.js "$ltk_app/Contents/Resources/dialogue/"
cp macos/Stage3D.metal macos/AppIcon.icns macos/Gatekeeper-Master.png "$ltk_app/Contents/Resources/"
# Install the same approved, verified master in the app bundle before signing.
python3 scripts/lmmi-opening-master.py "$ltk_opening_master" --stage "$ltk_app/Contents/Resources"
mkdir -p "$ltk_app/Contents/Resources/dependencies"
cp ../public/lightek/studio-music-core.js ../docker/studio-media/voice/clone.py "$ltk_app/Contents/Resources/dependencies/"
cp dependencies/Lightek-Studio-Blender-3.6-v3.4.4.zip ../blender/lightek_workspace_addon/headless.py "$ltk_app/Contents/Resources/dependencies/"
ltk_pocket_runtime=macos/voice-runtime/onnxruntime-1.23.2-macos11-x86_64.tar.gz
if [[ -f "$ltk_pocket_runtime" && -f "$ltk_pocket_runtime.sha256" ]]; then
  cp "$ltk_pocket_runtime" "$ltk_pocket_runtime.sha256" "$ltk_app/Contents/Resources/dependencies/"
fi
cat > "$ltk_app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.lightekmcg.studio.desktop</string>
<key>CFBundleExecutable</key><string>LightekStudio</string>
<key>CFBundleName</key><string>Lightek Studio</string>
<key>CFBundleIconFile</key><string>AppIcon.icns</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>0.1.0</string>
<key>CFBundleVersion</key><string>4</string>
<key>NSMicrophoneUsageDescription</key><string>Record your own vocals and instruments locally in Lightek Studio.</string>
<key>LSMinimumSystemVersion</key><string>11.0</string>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PLIST
ltk_arch="$(uname -m)"
ltk_executable="$ltk_app/Contents/MacOS/LightekStudio"
ltk_sources=(macos/Studio.swift macos/IntelligencePreferences.swift macos/MetalStage.swift macos/MetalMeshRenderer.swift macos/ViewportPerformance.swift macos/AssetReader.swift macos/PortraitFit.swift macos/VoiceRack.swift macos/StoryboardModel.swift macos/CloudOutbox.swift macos/LightekCloudBridge.swift)
ltk_sdk="$(xcrun --sdk macosx --show-sdk-version)"
if [ "${ltk_sdk%%.*}" -ge 12 ]; then
  ltk_sources+=(-D LIGHTEK_PERSON_SEGMENTATION)
fi
if "$ltk_universal"; then
  ltk_arches=(x86_64 arm64)
  ltk_slices=()
  for arch in "${ltk_arches[@]}"; do
    slice="$ltk_scratch/LightekStudio-$arch"
    xcrun swiftc -O -target "$arch-apple-macos11.0" "${ltk_sources[@]}" -o "$slice"
    ltk_slices+=("$slice")
  done
  xcrun lipo -create "${ltk_slices[@]}" -output "$ltk_executable"
else
  ltk_arches=("$ltk_arch")
  xcrun swiftc -O -target "$ltk_arch-apple-macos11.0" "${ltk_sources[@]}" -o "$ltk_executable"
fi
chmod 755 "$ltk_executable"

plutil -lint "$ltk_app/Contents/Info.plist"
ltk_built_arches="$(xcrun lipo -archs "$ltk_executable")"
for arch in "${ltk_arches[@]}"; do
  case " $ltk_built_arches " in
    *" $arch "*) ;;
    *) printf 'The Studio executable does not contain a %s slice.\n' "$arch" >&2; exit 1 ;;
  esac
done
# Launch only the staged runtime, with disposable user state and no source PYTHONPATH.
ltk_home="$ltk_scratch/verify-home"
mkdir -p "$ltk_home"
python3 -c 'import sys
if sys.version_info < (3, 9): sys.exit("Studio requires Python 3.9 or later")
print(sys.executable)' > "$ltk_app/Contents/Resources/build-python.txt"
HOME="$ltk_home" LIGHTEK_RENDER_QUEUE="$ltk_home/queue" LIGHTEK_CHUNK_DIR="$ltk_home/chunks" \
  python3 -I - "$ltk_app/Contents/Resources" <<'PY'
import http.client, os, pathlib, re, select, subprocess, sys

root = pathlib.Path(sys.argv[1])
index = (root / "web/index.html").read_bytes()
if not index:
    sys.exit("Empty Studio workspace")
with subprocess.Popen([sys.executable, "-E", "-B", "studio.py", "--no-browser",
                       "--workflow-store", str(pathlib.Path.home() / "workflow.sqlite3")],
                      cwd=root, stdout=subprocess.PIPE) as worker:
    try:
        if not select.select([worker.stdout], [], [], 60)[0]:
            sys.exit("Studio startup timed out")
        line = os.read(worker.stdout.fileno(), 2048).strip()
        match = re.fullmatch(rb"http://127[.]0[.]0[.]1:([0-9]+)/", line)
        if not match:
            sys.exit("Bundled Studio failed to start. Check the error above.")
        client = http.client.HTTPConnection("127.0.0.1", int(match[1]), timeout=15)
        client.request("GET", "/")
        response = client.getresponse()
        if response.status != 200 or response.read() != index:
            sys.exit("Bundled Studio failed to serve web/index.html")
        client.close()
        print("Verified bundled Studio workspace with", sys.executable)
    finally:
        if worker.poll() is None:
            worker.terminate()
            try:
                worker.wait(timeout=5)
            except subprocess.TimeoutExpired:
                worker.kill()
PY

codesign --force --sign - "$ltk_app"
codesign --verify --strict "$ltk_app"

if "$ltk_verify"; then
  "$ltk_executable" --verify-metal
fi

ltk_backup=""
if [ -e "$ltk_destination" ]; then
  ltk_backup="$(mktemp -d "$PWD/../../lightek-studio-backup.XXXXXX")"
  mv "$ltk_destination" "$ltk_backup/"
  printf 'Previous app saved in %s\n' "$(cd "$ltk_backup" && pwd -P)"
fi

if ! mv "$ltk_app" "$ltk_destination"; then
  if [ -n "$ltk_backup" ]; then
    mv "$ltk_backup/Lightek Studio.app" "$ltk_destination"
  fi
  exit 1
fi

if ! "$ltk_build_only" && ! open -n "$ltk_destination"; then
  printf 'Launch Services could not open the verified app bundle. Starting Studio directly.\n' >&2
  "$ltk_destination/Contents/MacOS/LightekStudio"
fi
