"""Filesystem naming rules and helpers for Dynamic Map data files.

Free of Home Assistant imports: the house app (house_app/) runs on it too.
"""
import json
import logging
import os
import re
import shutil
import tempfile
import threading

_LOGGER = logging.getLogger(__name__)

# Floors are drawn (config_floorN.json carries the canvas, walls and plate);
# a bg_floorN.png left from a scanned floor is still found, shown and deleted
# with its floor, but never written.
# Managed data files: per-floor sets plus the global outside-dashboard and quick-actions configs.
# The save endpoint only accepts these names so the HTTP API can never be
# used to write arbitrary files into the config dir.
ALLOWED_SAVE_RE = re.compile(r"^(?:(?:rooms|shortcuts|config)_floor\d+\.json|outside\.json|quick_actions\.json)$")
FLOOR_NUM_RE = re.compile(r"^(?:rooms|shortcuts|config|bg)_floor(\d+)\.(?:json|png)$")

# What render/ draws from a floor (frontend/shared/Above.js). The `_lights.json` that describes the
# other two sorts last, so a copy made in name order is never announced before it is complete.
PICTURE_RE = re.compile(r"^above_floor(\d+)_(?:color\.webp|light\.webp|lights\.json)$")

ICON_EXTENSIONS = (".png", ".jpg", ".jpeg", ".svg", ".webp")
ICON_RE = re.compile(r"^icons/[A-Za-z0-9_-][A-Za-z0-9._-]*$")

# Global list files the card asks for on every load. They are optional, so a
# fresh install has none and every load logs a 404 in the browser console.
# Creating them empty keeps the console clean and changes nothing else.
GLOBAL_LIST_FILES = ("outside.json", "quick_actions.json")


def is_allowed_data_filename(filename):
    """Return True if filename is one of the per-floor data files we manage."""
    return bool(filename) and bool(ALLOWED_SAVE_RE.match(filename))


def is_icon_name(filename):
    """Return True for a custom icon, named as its path in the data dir."""
    return bool(ICON_RE.match(filename or "")) and filename.lower().endswith(ICON_EXTENSIONS)


def picture_floor(filename):
    """The number of the floor a drawn picture belongs to, or None for any other file."""
    match = PICTURE_RE.match(filename or "")
    return int(match.group(1)) if match else None


def is_data_file(filename):
    """Return True for every file that is part of the house: what the editor saves, floor pictures, icons, drawn pictures."""
    return (is_allowed_data_filename(filename) or bool(FLOOR_NUM_RE.match(filename or "")) or is_icon_name(filename)
            or picture_floor(filename) is not None)


def list_data_files(data_dir):
    """Names of the house's files in data_dir; backups and leftovers are not part of it."""
    names = os.listdir(data_dir) if os.path.isdir(data_dir) else []
    icons = os.path.join(data_dir, "icons")
    names += [f"icons/{n}" for n in os.listdir(icons)] if os.path.isdir(icons) else []
    return sorted(n for n in names if is_data_file(n) and os.path.isfile(os.path.join(data_dir, n)))


def resolve_data_file(data_dir, rel):
    """Absolute path of the file `rel` names inside data_dir, or None.

    The data view serves only files under data_dir: no absolute path, no
    `.`/`..` or hidden segment, and no symlink that leads outside it.
    """
    if not isinstance(rel, str) or not rel or rel.startswith("/") or "\\" in rel or "\0" in rel:
        return None
    if any(not part or part.startswith(".") for part in rel.split("/")):
        return None
    root = os.path.realpath(data_dir)
    path = os.path.realpath(os.path.join(root, rel))
    if not path.startswith(root + os.sep) or not os.path.isfile(path):
        return None
    return path


def floor_filenames(floor_num):
    """All data files that make up one floor; [] unless floor_num is a number."""
    if not str(floor_num).isdigit():
        return []
    return [
        f"rooms_floor{floor_num}.json",
        f"shortcuts_floor{floor_num}.json",
        f"config_floor{floor_num}.json",
        f"bg_floor{floor_num}.png",
    ]


def discover_floors(data_dir):
    """Scan the data dir and return sorted floor numbers that have any data file."""
    floors = set()
    if not os.path.isdir(data_dir):
        return []
    for name in os.listdir(data_dir):
        match = FLOOR_NUM_RE.match(name)
        if match:
            floors.add(int(match.group(1)))
    return sorted(floors)


def list_icons(data_dir, url_base):
    """List custom icon URLs under the data dir's icons/ folder."""
    icons_dir = os.path.join(data_dir, "icons")
    if not os.path.isdir(icons_dir):
        return []
    return sorted(
        f"{url_base}/icons/{f}"
        for f in os.listdir(icons_dir)
        if f.lower().endswith(ICON_EXTENSIONS)
    )


def validate_save_content(filename, content):
    """Light structural validation of JSON payloads before they hit disk.

    Rooms, shortcuts and outside items are lists of objects; per-floor
    config is an object. Kept intentionally lenient so schema evolution
    doesn't require a lockstep backend change.
    """
    if filename.startswith(("rooms_", "shortcuts_")) or filename in ("outside.json", "quick_actions.json"):
        return isinstance(content, list) and all(isinstance(item, dict) for item in content)
    if filename.startswith("config_"):
        return isinstance(content, dict)
    return False


_path_locks = {}
_path_locks_guard = threading.Lock()


def _lock_for(path):
    with _path_locks_guard:
        return _path_locks.setdefault(os.path.abspath(path), threading.Lock())


def json_bytes(content):
    """The bytes a JSON data file is stored as."""
    return json.dumps(content, ensure_ascii=False, indent=2).encode()


def file_bytes(content):
    """The bytes of a saved file: a drawing (SVG text) as it is, anything else as JSON."""
    return content.encode() if isinstance(content, str) else json_bytes(content)


def write_bytes_atomic(path, data, keep_previous=False):
    """Write data to path without ever leaving it half-written.

    The bytes go to a temp file of its own in the same directory, are fsynced,
    and then os.replace() the old file, so a crash or full disk mid-write
    leaves the previous version in place. keep_previous keeps that version as
    ``<name>.bak``, one save deep. Saves of one path run one at a time
    (#1739): two editor tabs saving together each finish whole, the later one wins.
    """
    with _lock_for(path):
        folder = os.path.dirname(path) or "."
        os.makedirs(folder, exist_ok=True)
        fd, tmp_path = tempfile.mkstemp(dir=folder, prefix=os.path.basename(path) + ".", suffix=".tmp")
        try:
            with os.fdopen(fd, "wb") as handle:
                handle.write(data)
                handle.flush()
                os.fsync(handle.fileno())
            os.chmod(tmp_path, 0o644)   # mkstemp makes 0600; the data dir is served read-only
            if keep_previous and os.path.exists(path):
                shutil.copy2(path, f"{path}.bak")
            os.replace(tmp_path, path)
        finally:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)


def ensure_global_lists(data_dir):
    """Create any missing global list file as an empty list.

    Returns the names created, so start-up can say what it did.
    """
    created = []
    for name in GLOBAL_LIST_FILES:
        path = os.path.join(data_dir, name)
        if os.path.exists(path):
            continue
        try:
            with open(path, "w", encoding="utf-8") as handle:
                json.dump([], handle)
        except OSError:
            continue
        created.append(name)
    return created


def floor_names(data_dir):
    """Map floor number -> name from each config_floorN.json that has one."""
    names = {}
    for floor in discover_floors(data_dir):
        path = os.path.join(data_dir, f"config_floor{floor}.json")
        try:
            with open(path, encoding="utf-8") as fh:
                name = json.load(fh).get("name")
        except (OSError, ValueError, AttributeError):
            continue
        if isinstance(name, str) and name.strip():
            names[floor] = name.strip()
    return names


def write_media(folder, name, data):
    """Keep a picture where the phones' app and the browsers fetch it, signed in as their user; its address, or None."""
    try:
        write_bytes_atomic(os.path.join(folder, name), data)
    except OSError as err:
        _LOGGER.warning("The picture %s could not be kept: %s", name, err)
        return None
    return f"/media/local/{os.path.basename(folder)}/{name}"
