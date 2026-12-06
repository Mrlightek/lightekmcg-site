#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
ltk_destination="$PWD/Lightek Studio.app"
if [ -e "$ltk_destination" ]; then
  printf '%s\n' "Move the previous Lightek Studio.app before rebuilding."
  exit 1
fi
ltk_scratch="$(mktemp -d)"
trap 'rm -rf "$ltk_scratch"' EXIT
ltk_app="$ltk_scratch/Lightek Studio.app"
mkdir -p "$ltk_app/Contents/MacOS" "$ltk_app/Contents/Resources"
cp studio.py blend_import.py "$ltk_app/Contents/Resources/"
cp -R web "$ltk_app/Contents/Resources/"
cp macos/AppIcon.icns "$ltk_app/Contents/Resources/"
mkdir -p "$ltk_app/Contents/Resources/dependencies"
cp ../public/lightek/studio-music-core.js ../docker/studio-media/voice/clone.py "$ltk_app/Contents/Resources/dependencies/"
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
<key>CFBundleVersion</key><string>2</string>
<key>LSMinimumSystemVersion</key><string>11.0</string>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PLIST
ltk_arch="$(uname -m)"
xcrun swiftc -O -target "$ltk_arch-apple-macos11.0" macos/Studio.swift \
  -o "$ltk_app/Contents/MacOS/LightekStudio"
codesign --force --sign - "$ltk_app"
mv "$ltk_app" "$ltk_destination"
open "$ltk_destination"
