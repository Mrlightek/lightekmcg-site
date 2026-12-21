#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PYTHONPATH=.
folder="$(mktemp -d)"
trap 'rm -rf "$folder"' EXIT
python3 test/label-stage.py
node test/label-stage.mjs
python3 test/lmmi-schema.py
python3 test/lmmi-granny.py
python3 test/lmmi-production.py "$folder"
node test/lmmi-processors.mjs "$folder/input.json"
node test/lmmi-voice.mjs "$folder/input.json"
python3 test/lmmi-delivery.py "$folder/input.json"
node test/lmmi-lips.mjs "$folder/input.json"
python3 test/lmmi-cadence.py
python3 test/lmmi-encoding.py
python3 test/lmmi-render.py "$folder"
python3 test/lmmi-render.py "$folder/refrain" --refrain
python3 test/intelligence-registry.py "$folder/refrain/review.sqlite" --encoded
