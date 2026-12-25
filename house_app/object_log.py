"""What happened to each thing in the house: who placed, sized, named or linked it, and when (#7744).

Every save of a floor is compared with the floor before it, whoever sent it, so no caller can forget to
tell. `objects.jsonl` gets one line per object that changed:

    {revision, at, by, how, floor, id, name, what: added | removed | changed, before: {...}, after: {...}}

`before` and `after` hold only the fields that differ ("config.x" for one inside `config`; null: not there).
With them a change can be taken back, for a whole save or for one object. The log is small and is kept for good.
"""
import json
import os
import re
import time

HOW = ("hand", "agent", "scan", "system", "undo")
FLOOR = re.compile(r"^shortcuts_floor(\d+)\.json$")
# Which fields say what about an object; `kind` and the drawing settings count as its look.
ASPECTS = {"place": ("position", "rotation", "above", "part_of", "parent"), "size": ("scale", "scaleX", "scaleY", "size", "tall"),
           "name": ("name",), "device": ("entity_id", "entities", "matched")}


class Undone(ValueError):
    """The change can't be taken back; the message says why."""


def floor_of(name):
    match = FLOOR.match(name)
    return int(match.group(1)) if match else None


def flat(obj):
    cfg = obj.get("config")
    out = {k: v for k, v in obj.items() if k != "config"}
    return {**out, **{f"config.{k}": v for k, v in cfg.items()}} if isinstance(cfg, dict) else out


def patch(obj, fields):
    """`obj` with these fields as given; null takes one away."""
    out, cfg = {k: v for k, v in obj.items() if k != "config"}, dict(obj.get("config") or {})
    for key, value in fields.items():
        target, name = (cfg, key[7:]) if key.startswith("config.") else (out, key)
        if value is None:
            target.pop(name, None)
        else:
            target[name] = value
    return {**out, "config": cfg}


def differences(before, after):
    """[(what, id, name, before, after)] between two versions of one floor's list."""
    old, new = ({o["id"]: o for o in items if o.get("id")} for items in (before, after))
    out = [("removed", i, o.get("name"), flat(o), {}) for i, o in old.items() if i not in new]
    for i, obj in new.items():
        if i not in old:
            out.append(("added", i, obj.get("name"), {}, flat(obj)))
        elif obj != old[i]:
            a, b = flat(old[i]), flat(obj)
            keys = [k for k in {**a, **b} if a.get(k) != b.get(k)]
            if keys:
                out.append(("changed", i, obj.get("name"), {k: a.get(k) for k in keys}, {k: b.get(k) for k in keys}))
    return out


class ObjectLog:
    def __init__(self, path):
        self.path, self.entries = path, []
        if os.path.exists(path):
            with open(path, encoding="utf-8") as fh:
                self.entries = [json.loads(line) for line in fh if line.strip()]

    def saved(self, revision, by, how, before, changed):
        """Note a save: `before` and `changed` are {file: bytes}, None for a file that went away."""
        at, new = int(time.time()), []
        for name, data in changed.items():
            floor = floor_of(name)
            if floor is None:
                continue
            for what, oid, title, a, b in differences(json.loads(before.get(name) or b"[]"), json.loads(data or b"[]")):
                new.append({"revision": revision, "at": at, "by": by, "how": how if how in HOW else "hand", "floor": floor,
                            "id": oid, "name": title, "what": what, "before": a, "after": b})
        if new:
            with open(self.path, "a", encoding="utf-8") as fh:
                fh.writelines(json.dumps(entry, ensure_ascii=False) + "\n" for entry in new)
            self.entries += new

    def last(self, oid=None, limit=50):
        """The newest changes first, of one object or of all."""
        return [e for e in reversed(self.entries) if oid is None or e["id"] == oid][:limit]

    def origins(self):
        """{id: {place, size, name, device: {how, by, at}}}: who said each thing last. The program's own rewrites don't count."""
        out = {}
        for e in self.entries:
            if e["how"] == "system":
                continue
            fields = e["after"] if e["what"] == "added" else {**e["before"], **e["after"]}
            for aspect, names in ASPECTS.items():
                if any(n in fields for n in names):
                    out.setdefault(e["id"], {})[aspect] = {k: e[k] for k in ("how", "by", "at")}
        return out

    def undone(self, revision, oid, files):
        """The floor files {name: list} with one save's changes to the objects taken back."""
        entries = [e for e in self.entries if e["revision"] == revision and (oid is None or e["id"] == oid)]
        if not entries:
            raise Undone("There is no such change")
        out = {}
        for e in entries:
            name = f"shortcuts_floor{e['floor']}.json"
            items = out.setdefault(name, list(files.get(name) or []))
            index = next((i for i, o in enumerate(items) if o.get("id") == e["id"]), None)
            if e["what"] == "removed":
                if index is not None:
                    raise Undone(f"{e['name']} is there already")
                items.append(patch({}, e["before"]))
                continue
            now = flat(items[index]) if index is not None else {}
            if index is None or any(now.get(k) != v for k, v in e["after"].items()):
                raise Undone(f"{e['name']} was changed again since: take that back first")
            if e["what"] == "added":
                items.pop(index)
            else:
                items[index] = patch(items[index], e["before"])
        return out
