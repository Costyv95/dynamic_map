#!/usr/bin/env bash
# Draw what changed in the live house (flows/map-pictures.yaml). Low priority: nobody waits for it.
set -euo pipefail
cd "$(dirname "$0")"
if ! cmp -s package-lock.json node_modules/.lock-installed; then
    npm ci --silent --no-audit --no-fund
    cp package-lock.json node_modules/.lock-installed
fi
exec nice -n 15 "$HOME/.local/bin/yale" run house -- node render.mjs --house "${HOUSE_URL:-http://192.168.1.202:8160}"
