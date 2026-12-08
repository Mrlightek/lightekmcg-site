#!/bin/bash
set -e
cd -- "$(dirname -- "$0")"
if [ "$#" -ne 1 ] || ! [[ "$1" =~ ^[a-f0-9]{64}$ ]]; then
    echo "Usage: ./rollback.command <snapshot-id>" >&2
    exit 2
fi
exec python3 -m lightek_intelligence rollback "$1"
