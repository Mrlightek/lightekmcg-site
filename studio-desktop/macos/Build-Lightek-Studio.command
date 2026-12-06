#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
ltk_destination="$PWD/Lightek Studio.app"
ltk_scratch="$(mktemp -d "$PWD/.lightek-mac-build.XXXXXX")"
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
<key>CFBundleVersion</key><string>3</string>
<key>LSMinimumSystemVersion</key><string>11.0</string>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PLIST
ltk_arch="$(uname -m)"
ltk_executable="$ltk_app/Contents/MacOS/LightekStudio"
xcrun swiftc -O -target "$ltk_arch-apple-macos11.0" macos/Studio.swift -o "$ltk_executable"
chmod 755 "$ltk_executable"

plutil -lint "$ltk_app/Contents/Info.plist"
case " $(xcrun lipo -archs "$ltk_executable") " in
  *" $ltk_arch "*) ;;
  *) printf 'The Studio executable does not contain a %s slice.\n' "$ltk_arch" >&2; exit 1 ;;
esac
codesign --force --sign - "$ltk_app"
codesign --verify --strict "$ltk_app"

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

if ! open -n "$ltk_destination"; then
  printf 'Launch Services could not open the verified app bundle. Starting Studio directly.\n' >&2
  "$ltk_destination/Contents/MacOS/LightekStudio"
fi
