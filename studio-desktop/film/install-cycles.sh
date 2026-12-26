#!/bin/bash
# Separate CPU-only Cycles process. No Blender executable or Python module.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REV=2d4573dbae53f4850f7e35b679556d5d64ad1f3b
SHA=d5fb63f6c613ea829808731eb55d3575cec4dd6703f1b866c04fc2fcbde4956a
ROOT="${LIGHTEK_CYCLES_BUILD_DIR:-$HOME/.lightek-studio/cycles-build}"
PREFIX="${LIGHTEK_CYCLES_PREFIX:-$HOME/.lightek-studio/film-runtime/cycles}"
mkdir -p "$ROOT"
archive="$ROOT/source-$REV.tar.gz"
if [ ! -f "$archive" ]; then
  curl --fail --location --proto '=https' --retry 2 --max-time 1500 "https://codeload.github.com/blender/cycles/tar.gz/$REV" -o "$archive.pending"
  mv "$archive.pending" "$archive"
fi
python3 - "$archive" "$SHA" <<'PY'
import hashlib,sys
if hashlib.sha256(open(sys.argv[1],'rb').read()).hexdigest()!=sys.argv[2]:
    raise SystemExit("Cycles archive failed pinned SHA256 check; remove the corrupt archive and retry")
PY
src="$ROOT/cycles-$REV"
if [ ! -d "$src" ]; then tar -xzf "$archive" -C "$ROOT"; fi
if ! grep -q 'static void xml_read_lightek_volume' "$src/src/app/cycles_xml.cpp"; then
  (cd "$src" && patch -p1 < "$HERE/cpp/cycles/openvdb-xml.patch")
fi
# OIIO 3.2 dropped ustringHash. Use its std::hash specialization.
if [[ "${LIGHTEK_CYCLES_OIIO32:-0}" == 1 ]]; then
  python3 - "$src/src" <<'PYTHON'
import sys
from pathlib import Path
for f in Path(sys.argv[1]).rglob("*"):
    if f.suffix in (".h", ".cpp"):
        data = f.read_bytes()
        updated = data.replace(b"ustringHash", b"std::hash<ustring>").replace(b"TypeDesc::Type", b"OIIO::Type")
        if data != updated:
            f.write_bytes(updated)
PYTHON
fi
# Link a native Session API adapter from the same pinned Cycles SDK, not a second renderer.
cp "$HERE/cpp/cycles/ltk_cycles_core.cpp" "$src/src/app/ltk_cycles_core.cpp"
if ! grep -q 'add_executable(ltk-cycles-core ' "$src/src/app/CMakeLists.txt"; then
  cat >> "$src/src/app/CMakeLists.txt" <<'CMAKE'
if(WITH_CYCLES_STANDALONE)
  add_executable(ltk-cycles-core ltk_cycles_core.cpp cycles_xml.cpp oiio_output_driver.cpp)
  target_link_libraries(ltk-cycles-core PRIVATE ${LIB})
  install(TARGETS ltk-cycles-core DESTINATION ${CMAKE_INSTALL_PREFIX})
endif()
CMAKE
fi
cmake -S "$src" -B "$ROOT/build" -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX="$PREFIX" \
  -DWITH_LIBS_PRECOMPILED=OFF -DWITH_CYCLES_ALEMBIC=OFF -DWITH_CYCLES_OSL=OFF \
  -DWITH_CYCLES_OPENIMAGEDENOISE=OFF -DWITH_CYCLES_OPENSUBDIV=OFF -DWITH_CYCLES_USD=OFF \
  -DWITH_CYCLES_HYDRA_RENDER_DELEGATE=OFF -DWITH_CYCLES_DEVICE_CUDA=OFF -DWITH_CYCLES_DEVICE_OPTIX=OFF \
  -DWITH_CYCLES_DEVICE_HIP=OFF -DWITH_CYCLES_DEVICE_ONEAPI=OFF -DWITH_CYCLES_DEVICE_METAL=OFF \
  -DWITH_CYCLES_NANOVDB=OFF -DWITH_CYCLES_OPENVDB=ON -DWITH_CYCLES_NATIVE_ONLY=OFF \
  -DWITH_CYCLES_STANDALONE_GUI=OFF "$@"
cmake --build "$ROOT/build" --parallel "${LIGHTEK_CYCLES_BUILD_JOBS:-3}"
cmake --install "$ROOT/build"
"$PREFIX/cycles" --version
"$PREFIX/ltk-cycles-core" --version
# Keep copyright/license and source correspondence alongside the installed renderer.
cp "$src/LICENSE" "$PREFIX/LICENSE.cycles"
cp "$HERE/cpp/cycles/openvdb-xml.patch" "$PREFIX/lightek-openvdb-xml.patch"
printf '%s\n' "$REV" > "$PREFIX/upstream-revision.txt"
