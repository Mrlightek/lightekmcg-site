#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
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
