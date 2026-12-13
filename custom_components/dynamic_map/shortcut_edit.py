"""Edit one map shortcut at a time, for callers that are not the editor (#4873).

The editor saves a whole shortcuts_floorN.json. An agent such as Niffty Core
should change one item and leave the other 60-odd alone, so these functions
take the floor's list and return a new one. Free of Home Assistant imports so
it can be unit-tested; shortcut_services.py does the file I/O and the auth.
"""
from __future__ import annotations

import random
import re
import time

ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
REQUIRED = ("id", "name", "type", "position")
SCALES = ("scale", "scaleX", "scaleY")
ORIENTATIONS = ("horizontal", "vertical")
SUMMARY_KEYS = ("id", "name", "type", "entity_id", "parent", "description")


class ShortcutError(ValueError):
    """The edit is refused; the message says why."""


def strip_runtime(value):
    """Drop every '_'-prefixed key at any depth, as the editor does on save."""
    if isinstance(value, dict):
        return {k: strip_runtime(v) for k, v in value.items()
                if not (isinstance(k, str) and k.startswith("_"))}
    if isinstance(value, list):
        return [strip_runtime(v) for v in value]
    return value


def summarize(items: list[dict]) -> list[dict]:
    """One short line per item: what it is and what it stands for."""
    return [{k: item[k] for k in SUMMARY_KEYS if item.get(k) not in (None, "")} for item in items]


def find(items: list[dict], sid: str) -> dict:
    for item in items:
        if item.get("id") == sid:
            return item
    raise ShortcutError(f"No shortcut {sid}")


def new_id() -> str:
    """The editor's id format: sc_<epoch ms>_<0-9999>."""
    return f"sc_{int(time.time() * 1000)}_{random.randrange(10000)}"


def _point(value, what):
    if (not isinstance(value, (list, tuple)) or len(value) != 2
            or not all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in value)):
        raise ShortcutError(f"{what} must be [x, y]")
    if not all(0 <= v <= 100 for v in value):
        raise ShortcutError(f"{what} must be inside the map (0-100 %)")
    return [float(value[0]), float(value[1])]


def normalize_position(value):
    """[x, y] (both orientations) or {horizontal: [x, y], vertical: [x, y]}."""
    if isinstance(value, dict):
        if set(value) - set(ORIENTATIONS) or not value:
            raise ShortcutError("position takes only horizontal and vertical")
        out = {k: _point(value[k], f"position.{k}") for k in ORIENTATIONS if k in value}
        for k in ORIENTATIONS:   # one given: the other orientation shares it
            out.setdefault(k, list(next(iter(out.values()))))
        return out
    point = _point(value, "position")
    return {k: list(point) for k in ORIENTATIONS}


def _check_scale(key, value):
    nums = value.values() if isinstance(value, dict) else [value]
    if not nums or not all(isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0
                           for v in nums):
        raise ShortcutError(f"{key} must be a number above 0")


def _merge(old: dict, patch: dict) -> dict:
    """Top-level merge; config merges one level; None deletes a key."""
    out = dict(old)
    for key, value in patch.items():
        if key == "config" and isinstance(value, dict) and isinstance(old.get("config"), dict):
            cfg = dict(old["config"])
            for ck, cv in value.items():
                if cv is None:
                    cfg.pop(ck, None)
                else:
                    cfg[ck] = cv
            out["config"] = cfg
        elif value is None:
            if key in REQUIRED:
                raise ShortcutError(f"{key} can't be removed")
            out.pop(key, None)
        else:
            out[key] = value
    return out


def validate(item: dict, keys, room_ids: set[str], entity_exists) -> dict:
    """Check the keys a call set on one merged item; position comes back normalized.

    Only the keys given are checked, so an old item whose entity has since
    gone can still be renamed or moved.
    """
    for key in REQUIRED[1:]:
        if key not in item:
            raise ShortcutError(f"A new shortcut needs {key}")
    for key in ("name", "type"):
        if key in keys and (not isinstance(item[key], str) or not item[key].strip()):
            raise ShortcutError(f"{key} must be a non-empty string")
    if "position" in keys:
        item["position"] = normalize_position(item["position"])
    for key in SCALES:
        if key in keys and key in item:
            _check_scale(key, item[key])
    if "rotation" in keys and "rotation" in item and not isinstance(item["rotation"], (int, float, dict)):
        raise ShortcutError("rotation must be degrees or {horizontal, vertical}")
    if "config" in keys and not isinstance(item.get("config", {}), dict):
        raise ShortcutError("config must be an object")
    if "entity_id" in keys and (eid := item.get("entity_id")) is not None:
        if not isinstance(eid, str) or not entity_exists(eid):
            raise ShortcutError(f"No entity {eid} in Home Assistant")
    if "parent" in keys and (parent := item.get("parent")) is not None and parent not in room_ids:
        raise ShortcutError(f"No room {parent} on this floor")
    if "description" in keys and "description" in item and not isinstance(item["description"], str):
        raise ShortcutError("description must be a string")
    return item


def upsert(items: list[dict], patch: dict, room_ids: set[str], entity_exists):
    """Add or change one item. Returns (new list, saved item, created)."""
    if not isinstance(patch, dict):
        raise ShortcutError("shortcut must be an object")
    patch = strip_runtime(patch)
    sid = patch.get("id")
    if sid is not None and (not isinstance(sid, str) or not ID_RE.match(sid)):
        raise ShortcutError("id must be 1-64 letters, digits, '_' or '-'")
    index = next((i for i, x in enumerate(items) if sid is not None and x.get("id") == sid), None)
    if index is None:
        base = {"id": sid or new_id(), "scaleX": 1, "scaleY": 1,
                "config": {"actions": [], "states": []}}
        given = {k: v for k, v in patch.items() if v is not None}
        item = validate(_merge(base, given), set(base) | set(given), room_ids, entity_exists)
        return [*items, item], item, True
    item = validate(_merge(items[index], patch), set(patch), room_ids, entity_exists)
    return [*items[:index], item, *items[index + 1:]], item, False


def delete(items: list[dict], sid: str):
    """Remove one item. Returns (new list, removed item)."""
    removed = find(items, sid)
    return [x for x in items if x is not removed], removed
