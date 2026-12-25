#!/usr/bin/env python3
"""Is Portal's built copy of the card current and unmodified? (#1701)

Portal keeps the card and the editor built (programs/map/tools/sync_dynamic_map.sh)
and SOURCE.json beside them: the dynamic_map commit they were built from and the
files' sha256 (only the card's before the editor came, #7665). This compares both repos' origin/main through git, so neither
working tree has to be clean:

- modified: a file is not the one that was built;
- behind:   dynamic_map commits since that commit that touch what they are built from.

Exit 0 when current, 1 when behind or modified, 2 when a repo can't be read.
Paths: DYNAMIC_MAP_REPO, PORTAL_REPO (default ~/workspace/<name>).
"""
import hashlib
import json
import os
import subprocess
import sys

SRC_PATH = "custom_components/dynamic_map/frontend"
CARD = ("card", "core", "shared", "shortcuts", "custom-svg-map.js")
VENDOR_PATH = "programs/map/components/map/vendor/dynamic_map"
CARD_FILE = "custom-svg-map.min.js"
EDITOR = ("editor", "editor.js", "editor.css", "dynamic-map-panel.js")
EDITOR_FILE = "dynamic-map-panel.min.js"


def git(repo, *args):
    return subprocess.run(
        ["git", "-C", repo, *args], check=True, capture_output=True
    ).stdout


def status(dm_repo, portal_repo, fetch=True):
    """(pinned commit, [modified files], [commits since])"""
    if fetch:
        for repo in (dm_repo, portal_repo):
            subprocess.run(["git", "-C", repo, "fetch", "-q", "origin"], check=False)
    source = json.loads(git(portal_repo, "show", f"origin/main:{VENDOR_PATH}/SOURCE.json"))
    files = source.get("files") or {CARD_FILE: source["sha256"]}
    modified = [name for name, sha in files.items()
                if hashlib.sha256(git(portal_repo, "show", f"origin/main:{VENDOR_PATH}/{name}")).hexdigest() != sha]
    parts = CARD + (EDITOR if EDITOR_FILE in files else ())
    behind = git(dm_repo, "log", "--format=%h %s", f"{source['commit']}..origin/main", "--",
                 *(f"{SRC_PATH}/{part}" for part in parts)).decode().splitlines()
    return source["commit"], modified, behind


def main():
    home = os.path.expanduser("~/workspace")
    dm_repo = os.environ.get("DYNAMIC_MAP_REPO", os.path.join(home, "dynamic_map"))
    portal_repo = os.environ.get("PORTAL_REPO", os.path.join(home, "portal"))
    try:
        pinned, modified, behind = status(dm_repo, portal_repo)
    except (subprocess.CalledProcessError, OSError, ValueError, KeyError) as err:
        print(f"portal vendor: cannot read the repos ({err})")
        return 2
    print(f"portal vendor: built from {pinned[:7]}")
    for name in modified:
        print(f"  modified: {name}")
    for line in behind:
        print(f"  behind:   {line}")
    if not modified and not behind:
        print("  current")
        return 0
    print("  Portal needs programs/map/tools/sync_dynamic_map.sh")
    return 1


if __name__ == "__main__":
    sys.exit(main())
