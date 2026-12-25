#!/usr/bin/env bash
# Deploy the house app to the docker host. Run from a clean checkout of origin/main.
set -euo pipefail
cd "$(dirname "$0")"
HOST=root@192.168.1.202 DEST=/opt/stacks/house
SSH=(ssh -F "$HOME/.ssh/config" -o BatchMode=yes)
if [ -n "$(git status --porcelain -- . ..)" ] || ! git merge-base --is-ancestor HEAD origin/main; then
    echo "house_app: deploy only what is committed and landed on origin/main" >&2; exit 1
fi
BUILD=$(mktemp -d); trap 'rm -rf "$BUILD"' EXIT
FRONTEND=../custom_components/dynamic_map/frontend
[ -e $FRONTEND/node_modules/home-assistant-js-websocket ] || (cd $FRONTEND && npm ci --silent --no-audit --no-fund)
node $FRONTEND/build.mjs "$BUILD/web" "$(git log -1 --format=%h)" --page
cp -r tailscale "$BUILD/"
cp ./*.py Dockerfile docker-compose.yml ../custom_components/dynamic_map/storage.py "$BUILD/"
"${SSH[@]}" "$HOST" "mkdir -p $DEST /opt/data/house /opt/data/house-scans && chown 1000:1000 /opt/data/house /opt/data/house-scans && chmod 700 /opt/data/house-scans"
rsync -rlp --delete --chmod=D755,F644 -e "${SSH[*]}" "$BUILD/" "$HOST:$DEST/"
"${SSH[@]}" "$HOST" "cd $DEST && flock -w 600 . docker compose up -d --build --quiet-pull 2>&1 | tail -5"
for _ in $(seq 15); do
    curl -sf --max-time 4 http://192.168.1.202:8160/health && echo && exit 0
    sleep 2
done
echo "house_app: /health did not answer" >&2; exit 1
