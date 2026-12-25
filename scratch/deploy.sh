#!/bin/bash
# deploy.sh — Deploys custom_components/dynamic_map to a remote HAOS box. Restarts
# core only when something outside frontend/ changed (scratch/deploy_plan.py);
# DYNAMIC_MAP_FORCE_RESTART=1 forces it. DYNAMIC_MAP_FRONTEND_ONLY=1 ships frontend/
# alone and leaves changed Python for a later deploy, so HA stays up; use it only
# when the new frontend does not need that Python.
#
# The frontend is built into two files (frontend/build.mjs) in a temporary
# directory; the sources stay in the repository.
#
# Overridable via env:
#   DYNAMIC_MAP_REMOTE       (default ghemo_smoto@192.168.1.55)
#   DYNAMIC_MAP_REMOTE_PATH  (default /homeassistant/custom_components/dynamic_map/)

set -e

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$REPO_ROOT/custom_components/dynamic_map"
REMOTE_HOST="${DYNAMIC_MAP_REMOTE:-ghemo_smoto@192.168.1.55}"
REMOTE_PATH="${DYNAMIC_MAP_REMOTE_PATH:-/homeassistant/custom_components/dynamic_map/}"

# Read only the user's ssh config: in the agent sandbox /etc/ssh is owned by
# nobody, and ssh refuses it ("Bad owner or permissions"). RSYNC_RSH wins if set.
SSH=(ssh)
[ -f "$HOME/.ssh/config" ] && SSH=(ssh -F "$HOME/.ssh/config")
export RSYNC_RSH="${RSYNC_RSH:-${SSH[*]}}"

# 0. Build: the integration as it is, the frontend as two built files
BUILD_DIR="$(mktemp -d)"
trap 'rm -rf "$BUILD_DIR"' EXIT

VERSION_STR="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' "$SRC/manifest.json")-$(git -C "$REPO_ROOT" log -1 --format=%h)"
# Uncommitted edits: the time, so a second try reaches the browser too.
[ -z "$(git -C "$REPO_ROOT" status --porcelain)" ] || VERSION_STR="$VERSION_STR-dev-$(date +%H%M%S)"

echo "Building deploy copy in $BUILD_DIR..."
rsync -a --exclude="__pycache__" --exclude="/frontend" "$SRC/" "$BUILD_DIR/dynamic_map/"
[ -e "$SRC/frontend/node_modules" ] || (cd "$SRC/frontend" && npm ci --silent)
node "$SRC/frontend/build.mjs" "$BUILD_DIR/dynamic_map/frontend" "$VERSION_STR"
echo "Resolved version string: $VERSION_STR"
echo ""

# 1. Sync build to remote (sudo rsync overrides root permission barriers)
echo "Syncing code files to $REMOTE_HOST..."
ONLY=()
[ -n "$DYNAMIC_MAP_FRONTEND_ONLY" ] && ONLY=(--include='/frontend/' --include='/frontend/**' --exclude='*')
# Checksums, not mtimes: every clone has fresh mtimes, so all files look changed.
PLAN=$(rsync -anc --delete --itemize-changes "${ONLY[@]}" \
      --rsync-path="sudo rsync" \
      "$BUILD_DIR/dynamic_map/" "$REMOTE_HOST:$REMOTE_PATH" | python3 "$REPO_ROOT/scratch/deploy_plan.py")
[ -n "$DYNAMIC_MAP_FORCE_RESTART" ] && PLAN=restart
echo "Deploy plan: $PLAN"
rsync -avzc --delete "${ONLY[@]}" \
      --rsync-path="sudo rsync" \
      "$BUILD_DIR/dynamic_map/" "$REMOTE_HOST:$REMOTE_PATH"

# 2a. Frontend-only: bump the card resource over the websocket and keep HA up.
if [ "$PLAN" = frontend ] && python3 "$REPO_ROOT/scratch/bump_resource.py" "$VERSION_STR"; then
    echo ""
    echo "=== Deployment Completed (frontend only, HA not restarted) ==="
    python3 "$(dirname "$0")/portal_vendor_status.py" || true
    exit 0
fi

# 2. Update Lovelace resource version & restart HA core
echo "Connecting to remote HAOS to update Lovelace resource & restart core..."
REMOTE_COMMANDS=$(cat << EOF
set -e

echo "Updating Lovelace resource version to $VERSION_STR..."
sudo python3 -c '
import json
path = "/homeassistant/.storage/lovelace_resources"
with open(path, "r") as f:
    data = json.load(f)

updated = False
for item in data["data"]["items"]:
    if item["url"].startswith("/dynamic_map_ui/custom-svg-map.js"):
        item["url"] = "/dynamic_map_ui/custom-svg-map.js?v=$VERSION_STR"
        updated = True

if updated:
    with open(path, "w") as f:
        json.dump(data, f, indent=2)
    print("Lovelace resource successfully updated to $VERSION_STR!")
else:
    print("Warning: /dynamic_map_ui/custom-svg-map.js not found in lovelace_resources.")
'

echo "Triggering Home Assistant restart..."
if command -v docker &> /dev/null; then
    echo "Using Docker: sudo docker restart homeassistant"
    sudo docker restart homeassistant
elif command -v ha &> /dev/null; then
    echo "Using HA CLI: ha core restart"
    ha core restart || sudo ha core restart
else
    if systemctl is-active --quiet home-assistant@homeassistant; then
        echo "Using Systemd: restarting home-assistant service"
        sudo systemctl restart home-assistant@homeassistant
    else
        echo "Warning: No restart helper found. Restart Home Assistant manually from the UI."
    fi
fi
EOF
)

"${SSH[@]}" -o ConnectTimeout=5 "$REMOTE_HOST" "$REMOTE_COMMANDS"

echo ""
echo "=== Deployment & Restart Completed Successfully ==="

# Portal vendors the card; say when its copy is behind what just shipped (#1701).
python3 "$(dirname "$0")/portal_vendor_status.py" || true
