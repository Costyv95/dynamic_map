"""scratch/portal_vendor_status.py flags a stale or edited Portal vendor copy (#1701)."""
import hashlib
import importlib.util
import json
import os
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location(
    "portal_vendor_status", os.path.join(ROOT, "scratch", "portal_vendor_status.py"))
pvs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pvs)


def run(repo, *args):
    return subprocess.run(["git", "-C", str(repo), *args], check=True,
                          capture_output=True, text=True).stdout.strip()


def commit(repo, files, msg):
    for name, text in files.items():
        path = repo / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
    run(repo, "add", "-A")
    run(repo, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", msg)
    run(repo, "update-ref", "refs/remotes/origin/main", "HEAD")
    return run(repo, "rev-parse", "HEAD")


def repos(tmp_path, editor=False):
    dm, portal = tmp_path / "dm", tmp_path / "portal"
    for repo in (dm, portal):
        repo.mkdir()
        run(repo, "init", "-q")
    src = pvs.SRC_PATH
    pinned = commit(dm, {f"{src}/card/a.js": "a1", f"{src}/editor/e.js": "e1"}, "base")
    names, sha = [pvs.CARD_FILE, *([pvs.EDITOR_FILE] if editor else [])], hashlib.sha256(b"built").hexdigest()
    source = {"commit": pinned, **({"files": dict.fromkeys(names, sha)} if editor else {"sha256": sha})}
    commit(portal, {**{f"{pvs.VENDOR_PATH}/{name}": "built" for name in names},
                    f"{pvs.VENDOR_PATH}/SOURCE.json": json.dumps(source)}, "vendor")
    return dm, portal, pinned


def test_current_copy_reports_nothing(tmp_path):
    dm, portal, pinned = repos(tmp_path)
    commit(dm, {f"{pvs.SRC_PATH}/editor/e.js": "e2"}, "editor only")
    assert pvs.status(str(dm), str(portal), fetch=False) == (pinned, [], [])


def test_card_commit_after_pin_is_behind(tmp_path):
    dm, portal, _ = repos(tmp_path)
    commit(dm, {f"{pvs.SRC_PATH}/card/a.js": "a2"}, "card fix")
    _, modified, behind = pvs.status(str(dm), str(portal), fetch=False)
    assert not modified and [b.split(" ", 1)[1] for b in behind] == ["card fix"]


def test_the_editor_counts_once_portal_has_it(tmp_path):
    dm, portal, pinned = repos(tmp_path, editor=True)
    commit(dm, {f"{pvs.SRC_PATH}/editor/e.js": "e2"}, "editor fix")
    commit(portal, {f"{pvs.VENDOR_PATH}/{pvs.EDITOR_FILE}": "patched"}, "local edit")
    _, modified, behind = pvs.status(str(dm), str(portal), fetch=False)
    assert modified == [pvs.EDITOR_FILE] and [b.split(" ", 1)[1] for b in behind] == ["editor fix"]


def test_edited_vendor_file_is_modified(tmp_path):
    dm, portal, _ = repos(tmp_path)
    commit(portal, {f"{pvs.VENDOR_PATH}/{pvs.CARD_FILE}": "patched in portal"}, "local edit")
    _, modified, behind = pvs.status(str(dm), str(portal), fetch=False)
    assert modified == [pvs.CARD_FILE] and behind == []
