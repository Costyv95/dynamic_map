"""The house's files, and every version they had.

`files/` holds the current floors, lists and icons under the names dynamic_map
gives them (storage.py, shared with the Home Assistant integration). A save
writes all its files or none, adds one line to `history.jsonl` and keeps each
new version under `history/<revision>/`. The last KEEP revisions stay. Pictures
drawn from a floor (render/) are kept in one version: they can be drawn again.
What happened to each object of a floor is in object_log.py.
"""
import base64
import binascii
import hashlib
import json
import os
import shutil
import threading
import time

import storage
from object_log import ObjectLog, floor_of

KEEP = 500


class Conflict(Exception):
    """The save is based on a version that is no longer current."""

    def __init__(self, names):
        super().__init__(f"changed since you loaded it: {', '.join(names)}")
        self.names = names


class Invalid(ValueError):
    """The save is refused as a whole; the message says why."""


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def encode(name, content) -> bytes:
    """The bytes to store for one file of a save, or Invalid."""
    if storage.is_icon_name(name):
        if not isinstance(content, str) or "<svg" not in content or not name.endswith(".svg"):
            raise Invalid(f"{name} must be an SVG drawing")
        return content.encode()
    if not storage.is_allowed_data_filename(name):
        raise Invalid(f"{name} is not a house file")
    if not storage.validate_save_content(name, content):
        raise Invalid(f"{name} has the wrong shape")
    return storage.json_bytes(content)


def picture(name, floor, text) -> bytes:
    """The bytes of one drawn picture of `floor`, sent as base64, or Invalid."""
    if storage.picture_floor(name) != floor:
        raise Invalid(f"{name} is not a picture of floor {floor}")
    try:
        data = base64.b64decode(text, validate=True)
        if name.endswith(".json"):
            json.loads(data)
        elif data[:4] != b"RIFF" or data[8:12] != b"WEBP":
            raise ValueError("not a WebP picture")
    except (TypeError, ValueError, binascii.Error) as err:
        raise Invalid(f"{name}: {err}") from err
    return data


class Store:
    def __init__(self, root):
        self.root = root
        self.files_dir = os.path.join(root, "files")
        self.history_dir = os.path.join(root, "history")
        self.log = os.path.join(root, "history.jsonl")
        self.objects = ObjectLog(os.path.join(root, "objects.jsonl"))
        self._lock = threading.Lock()
        os.makedirs(self.files_dir, exist_ok=True)
        os.makedirs(self.history_dir, exist_ok=True)
        self.revision = self._last_revision()
        self.shas = {name: sha(self.read(name)) for name in storage.list_data_files(self.files_dir)}

    def _last_revision(self):
        try:
            with open(self.log, encoding="utf-8") as fh:
                lines = fh.read().splitlines()
        except FileNotFoundError:
            return 0
        return json.loads(lines[-1])["revision"] if lines else 0

    def path(self, name):
        return os.path.join(self.files_dir, name)

    def read(self, name):
        with open(self.path(name), "rb") as fh:
            return fh.read()

    def manifest(self):
        with self._lock:
            return {"revision": self.revision, "files": dict(self.shas)}

    def save(self, files, by, base=None, how="hand"):
        """Write {name: content, or None to delete}; returns the names that changed.

        `base` is {name: sha256 the edit started from}: Conflict when one moved on.
        `how` says whose work it is (object_log.HOW).
        """
        if not isinstance(files, dict) or not files:
            raise Invalid("a save needs files")
        new = {}
        for name, content in files.items():
            if content is None:
                if not storage.is_data_file(name):
                    raise Invalid(f"{name} is not a house file")
                new[name] = None
            else:
                new[name] = encode(name, content)
        return self._write(new, by, base, how)

    def save_pictures(self, floor, files, by):
        """Write the pictures drawn of one floor ({name: base64}); returns the names that changed."""
        if not isinstance(files, dict) or not files:
            raise Invalid("a save needs files")
        return self._write({name: picture(name, floor, text) for name, text in files.items()}, by)

    def undo(self, revision, oid, by):
        """Take back what one save did to the objects (or to object `oid` only); returns the names that changed."""
        with self._lock:
            now = {name: json.loads(self.read(name)) for name in self.shas if floor_of(name) is not None}
            files = self.objects.undone(revision, oid, now)
            base = {name: self.shas[name] for name in files}
        return self.save(files, by, base, "undo")

    def _write(self, new, by, base=None, how="system"):
        with self._lock:
            moved = sorted(n for n, seen in (base or {}).items() if self.shas.get(n) != seen)
            if moved:
                raise Conflict(moved)
            changed = {n: d for n, d in new.items() if self.shas.get(n) != (sha(d) if d is not None else None)}
            if changed:
                self._commit(changed, by, how)
            return sorted(changed)

    def _commit(self, changed, by, how):
        revision = self.revision + 1
        before = {name: self.read(name) for name in changed if floor_of(name) is not None and name in self.shas}
        kept = os.path.join(self.history_dir, str(revision))
        for name, data in changed.items():
            if data is not None and storage.picture_floor(name) is None:   # the version kept first: a full disk then changes nothing current
                storage.write_bytes_atomic(os.path.join(kept, name), data)
        for name, data in changed.items():
            if data is None:
                os.remove(self.path(name))
                self.shas.pop(name)
            else:
                storage.write_bytes_atomic(self.path(name), data)
                self.shas[name] = sha(data)
        with open(self.log, "a", encoding="utf-8") as fh:
            fh.write(json.dumps({"revision": revision, "at": int(time.time()), "by": by,
                                 "files": {n: self.shas.get(n) for n in changed}}) + "\n")
        self.objects.saved(revision, by, how, before, changed)
        self.revision = revision
        shutil.rmtree(os.path.join(self.history_dir, str(revision - KEEP)), ignore_errors=True)
