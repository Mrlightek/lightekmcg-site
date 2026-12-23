#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
python3 -B runtime/package.py "$stage/worker.pyz"
cp runtime/Dockerfile "$stage/"
docker build --tag lightek/runtime:1 "$stage"
