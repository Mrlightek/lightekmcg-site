#!/bin/bash
set -euo pipefail

if [[ "$(uname -s)" != Darwin || "$(uname -m)" != x86_64 || "$#" != 1 ]]; then
  printf 'Usage on Intel macOS: %s OUTPUT_DIRECTORY\n' "$0" >&2
  exit 2
fi
mkdir -p "$1"
out="$(cd "$1" && pwd -P)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
version=1.23.2
# The Qualcomm and pykeio mirrors both expose this upstream release commit.
source_commit=a83fc4d58cb48eb68890dd689f94f28288cf2278
git init -q "$work/source"
git -C "$work/source" fetch --depth=1 https://github.com/qualcomm/onnxruntime.git "$source_commit"
git -C "$work/source" checkout -q --detach FETCH_HEAD
test "$(git -C "$work/source" rev-parse HEAD)" = "$source_commit"
git -C "$work/source" rev-parse HEAD > "$work/onnxruntime-source.txt"
cd "$work/source"
# Sherpa's Intel wheel references this legacy entry point even when it generates speech on CPU.
# Export the normal ABI with an explicit unsupported status, without linking CoreML.
# The symbol generator includes the CPU provider header when CoreML is disabled.
printf '\n#include "core/providers/coreml/coreml_provider_factory.h"\n' \
  >> include/onnxruntime/core/providers/cpu/cpu_provider_factory.h
cat >> onnxruntime/core/providers/cpu/cpu_provider_factory.cc <<'CPP'

ORT_API_STATUS_IMPL(OrtSessionOptionsAppendExecutionProvider_CoreML, OrtSessionOptions*, uint32_t) {
  return OrtApis::CreateStatus(ORT_NOT_IMPLEMENTED, "The Lightek Studio Pocket TTS runtime uses the CPU provider.");
}
CPP
printf '\n%s\n' OrtSessionOptionsAppendExecutionProvider_CoreML >> onnxruntime/core/providers/cpu/symbols.txt
MACOSX_DEPLOYMENT_TARGET=11.0 python3 tools/ci_build/build.py \
  --build_dir "$work/build" --config Release --cmake_generator Ninja --parallel 4 \
  --build_shared_lib --skip_tests --skip_submodule_sync --compile_no_warning_as_error \
  --cmake_extra_defines CMAKE_OSX_ARCHITECTURES=x86_64 CMAKE_OSX_DEPLOYMENT_TARGET=11.0 \
  CMAKE_POLICY_VERSION_MINIMUM=3.5 onnxruntime_BUILD_UNIT_TESTS=OFF

lib="$work/build/Release/libonnxruntime.$version.dylib"
test -f "$lib"
test "$(xcrun lipo -archs "$lib")" = x86_64
xcrun vtool -show-build "$lib" | awk '$1=="minos" {seen=1; if ($2!="11.0") exit 1} END {if (!seen) exit 1}'
if xcrun otool -L "$lib" | grep -q CoreML; then
  printf 'The Big Sur Pocket runtime must use the CPU provider.\n' >&2
  exit 1
fi
xcrun strip -x "$lib"
codesign --force --sign - "$lib"
codesign --verify --strict "$lib"
python3 - "$lib" <<'PY'
import ctypes
import sys

library = ctypes.CDLL(sys.argv[1])
class ApiBase(ctypes.Structure):
    _fields_ = [("get_api", ctypes.CFUNCTYPE(ctypes.c_void_p, ctypes.c_uint32)),
                ("version", ctypes.CFUNCTYPE(ctypes.c_char_p))]
library.OrtGetApiBase.restype = ctypes.POINTER(ApiBase)
api = library.OrtGetApiBase().contents
assert api.version() == b"1.23.2" and api.get_api(23)
assert library.OrtSessionOptionsAppendExecutionProvider_CoreML
PY
mkdir "$work/package"
cp "$lib" LICENSE ThirdPartyNotices.txt "$work/onnxruntime-source.txt" "$work/package/"
archive="$out/onnxruntime-1.23.2-macos11-x86_64.tar.gz"
tar -czf "$archive" -C "$work/package" .
shasum -a 256 "$archive" | awk '{print $1}' | tee "$archive.sha256"
