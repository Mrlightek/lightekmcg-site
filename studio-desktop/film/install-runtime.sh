#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
# Intel Studio has one authoritative self-repairing runtime. Do not install
# OpenImageIO into a second venv that the actual native worker will not use.
if [[ "$(uname -s)" == Darwin && "$(uname -m)" == x86_64 ]]; then
  exec "${LIGHTEK_FILM_INSTALL_PYTHON:-python3}" -B install_intel.py --operation startup --strict
fi
# An explicit local installation; no cloud processing. Use a compatible Python 3.12.
# Big Sur compatibility of the pinned wheels is not yet approved.
PYTHON="${LIGHTEK_FILM_INSTALL_PYTHON:-python3}"
RUNTIME="$HOME/.lightek-studio/film-runtime"
"$PYTHON" -c 'import sys; assert sys.version_info[:2] == (3,12), "Use a compatible Python 3.12 installation."'
"$PYTHON" -m venv "$RUNTIME"
PROFILE=requirements.txt
if [[ "$(uname -s)" == "Darwin" && "$(uname -m)" == "x86_64" ]]; then PROFILE=requirements-macos-intel.txt; fi
"$RUNTIME/bin/python" -m pip install -r "$PROFILE"
# Optional bindings for the tested native geometry/physics operations.
if [[ "${1:-}" == "--geometry" ]]; then
  "$RUNTIME/bin/python" -m pip install cmake pybullet==3.2.7 openmesh==1.2.1
fi
# OIDN 0.2.1 is the verified Linux wrapper; its macOS wrapper does not target Intel.
if [[ "$(uname -s)" == "Linux" ]]; then "$RUNTIME/bin/python" -m pip install oidn==0.2.1; fi
"$RUNTIME/bin/python" native_worker.py --inventory
# An inventory listing is not installation success. Use the existing real
# pixel read/write probe in this exact interpreter and fail the installer if it fails.
"$RUNTIME/bin/python" -c 'from verify_runtime import verify; r=verify(engines=("OpenImageIO",)); raise SystemExit(0 if r["OpenImageIO"]["verified"] else 1)'
