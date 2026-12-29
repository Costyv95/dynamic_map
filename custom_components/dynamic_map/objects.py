"""The things in the house: one list, read and changed one object at a time (#7744).

A floor's objects are the items of shortcuts_floorN.json: furniture, doors, lamps, devices.
Each has a lasting `id`, a `kind` (frontend/object_kinds.json) and a name, and optionally:

    entity_id    the Home Assistant entity whose state it shows
    entities     more entities that belong to it
    part_of      the object it is a part of; it moves, turns and goes with that
    above, tall  metres from the floor to its underside, and its own height, once known
    size         [width, depth] in metres of what is drawn as a badge, once known
    source       "agent" or "scan" when no person put it there
    unconfirmed  true until a person agreed that it is there
    scanned      the last scan that saw it, by its time; without one no scan ever did, and none takes it away (rescan.py)
    matched      {entity_id, why, unconfirmed?}: device_match.py linked that entity, for this reason; unconfirmed until a person agreed

Places and drawn sizes are kept in the drawing's units, like the walls and rooms: a better scale
then moves all of them together. This module speaks metres, from the drawing's top left corner:
x to the right, y down. Who changed what, and when, is the house app's to know
(house_app/object_log.py).

Free of Home Assistant imports, so it can be tested; object_services.py does the files and the auth.
"""
from __future__ import annotations

import copy
import json
import math
import os
import random
import time

KINDS_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "frontend", "object_kinds.json")
UNIT = 24                 # a scale of 1 is this many map units (frontend/shared/ShortcutGeometry.js)
LEGS = ("horizontal", "vertical")
IN_WALL = 0.3             # metres from a room's side: in its wall
NO_SCALE = 0.01           # metres per map unit of a floor that never got its scale


class ObjectError(ValueError):
    """The change is refused; the message says why."""


def load_kinds(path=KINDS_FILE):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def _legs(value, default):
    """A stored value for both ways the map is held: plain, or {horizontal, vertical}."""
    if isinstance(value, dict):
        first = value.get("horizontal", value.get("vertical", default))
        return {leg: value.get(leg, first) for leg in LEGS}
    return dict.fromkeys(LEGS, default if value is None else value)


def _inside(x, y, polygon):
    yes, j = False, len(polygon) - 1
    for i, (xi, yi) in enumerate(polygon):
        xj, yj = polygon[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            yes = not yes
        j = i
    return yes


class Floor:
    """One floor's objects, with its rooms and scale. Changes are made on a copy of the items."""

    def __init__(self, number, items, rooms=(), config=None, kinds=None):
        self.number, self.items, self.rooms = number, copy.deepcopy(items), list(rooms or ())
        config, canvas = config or {}, (config or {}).get("canvas") or {}
        self.scale = float(config.get("metres_per_unit") or 0) or NO_SCALE
        self.width, self.height = (float(canvas.get(k) or 1000) * self.scale for k in ("w", "h"))
        self.name, self.walls = config.get("name") or f"Floor {number}", config.get("walls") or []
        self.kinds = kinds or load_kinds()

    # --- reading ----------------------------------------------------------------

    def find(self, oid):
        return next((o for o in self.items if o.get("id") == oid), None)

    def kind(self, obj):
        return obj.get("kind") or (obj.get("config") or {}).get("furniture") or "other"

    def drawn(self, obj):
        """Whether its drawing is its true size (shared/ObjectKinds.js, drawnKind)."""
        return (not (obj.get("config") or {}).get("image")
                and self.kinds.get(self.kind(obj), {}).get("group") in ("furniture", "opening"))

    def at(self, obj, leg="horizontal"):
        x, y = _legs(obj.get("position"), [50, 50])[leg]
        return x / 100 * self.width, y / 100 * self.height

    def turn_of(self, obj):
        return float(_legs(obj.get("rotation"), 0)["horizontal"] or 0) % 360

    def size(self, obj):
        """[width, depth] in metres; None while nobody measured what is only a badge."""
        if not self.drawn(obj):
            return obj.get("size")
        scale = _legs(obj.get("scale"), 1)["horizontal"]
        return [round(float(_legs(obj.get(k), scale)["horizontal"]) * UNIT * self.scale, 3) for k in ("scaleX", "scaleY")]

    def room_of(self, obj):
        """The room it says it belongs to, else the one it stands in."""
        named = next((r for r in self.rooms if r.get("id") == obj.get("parent")), None)
        x, y = _legs(obj.get("position"), [50, 50])["horizontal"]
        return named or next((r for r in self.rooms if _inside(x, y, r.get("polygon") or [])), None)

    def stands_in(self, obj, room):
        """A door or a window belongs to every room whose wall it is in; anything else to its one room."""
        if self.room_of(obj) is room:
            return True
        walls = [(x / 100 * self.width, y / 100 * self.height) for x, y in room.get("polygon") or ()]
        return (self.kinds.get(self.kind(obj), {}).get("group") == "opening"
                and any(from_line(self.at(obj), a, b) <= IN_WALL for a, b in zip(walls, walls[1:] + walls[:1])))

    def entities(self, obj):
        cfg = obj.get("config") or {}
        every = [obj.get("entity_id"), *(obj.get("entities") or ()), cfg.get("temperature_entity"), cfg.get("humidity_entity")]
        return list(dict.fromkeys(e for e in every if e))

    def with_parts(self, ids):
        """`ids` with all their parts, and the parts' parts, in the list's order."""
        every, before = set(ids), -1
        while before != len(every):
            before = len(every)
            every |= {o["id"] for o in self.items if o.get("part_of") in every}
        return [o["id"] for o in self.items if o["id"] in every]

    def describe(self, obj):
        kind, room, (x, y) = self.kind(obj), self.room_of(obj), self.at(obj)
        out = {
            "id": obj["id"], "name": obj.get("name") or "", "kind": kind, "is": self.kinds.get(kind, {}).get("label", kind),
            "floor": self.number, "room": room.get("name") if room else None, "room_id": room.get("id") if room else None,
            "at": [round(x, 2), round(y, 2)], "turn": round(self.turn_of(obj), 1), "size": self.size(obj),
            "entities": self.entities(obj), "parts": [o["id"] for o in self.items if o.get("part_of") == obj["id"]],
            **{k: obj[k] for k in ("part_of", "above", "tall", "source", "description", "matched") if obj.get(k) not in (None, "")},
        }
        return {**out, "unconfirmed": True} if obj.get("unconfirmed") else out

    # --- writing (object_ops.py decides, these write the drawing's units) -----------

    def shift(self, obj, dx, dy):
        """Move by metres. The two ways the map is held keep their difference."""
        legs = {}
        for leg, (x, y) in _legs(obj.get("position"), [50, 50]).items():
            legs[leg] = [round(min(100.0, max(0.0, x + dx / self.width * 100)), 4), round(min(100.0, max(0.0, y + dy / self.height * 100)), 4)]
        obj["position"] = legs

    def carry(self, objs, goal):
        """Onto another floor, at the same metres and with the same size."""
        for obj in objs:
            size, (x, y) = self.size(obj) if self.drawn(obj) else None, self.at(obj)
            self.items.remove(obj)
            goal.items.append(obj)
            obj["position"] = [0, 0]
            goal.shift(obj, x, y)
            obj.pop("parent", None)
            if size:
                goal.set_size(obj, *size)

    def set_turn(self, obj, degrees):
        obj["rotation"] = dict.fromkeys(LEGS, round(degrees % 360, 2))

    def turns(self, obj):
        """Whether it turns with what it stands on; other badges stay upright."""
        return self.drawn(obj) or bool((obj.get("config") or {}).get("autoRotate"))

    def set_size(self, obj, width, depth):
        if not self.drawn(obj):
            obj["size"] = [round(width, 3), round(depth, 3)]
            return
        for key, metres in (("scaleX", width), ("scaleY", depth)):
            obj[key] = dict.fromkeys(LEGS, round(metres / self.scale / UNIT, 4))
        obj.pop("scale", None)


def new_id():
    return f"obj_{int(time.time() * 1000)}_{random.randrange(10000)}"


def room_named(floors, wanted):
    """(floor, room) for a room's id or name."""
    said = str(wanted).strip().casefold()
    for floor in floors:
        for room in floor.rooms:
            if said in (str(room.get("id")).casefold(), str(room.get("name") or "").strip().casefold()):
                return floor, room
    names = sorted(r["name"] for f in floors for r in f.rooms if r.get("name"))
    raise ObjectError(f"No room {wanted!r}. Rooms: {', '.join(names)}")


def search(floors, floor=None, room=None, kind=None, name=None, entity_id=None, oid=None):
    """Descriptions of the objects that fit every condition given; `name` fits any part of the name or the kind's."""
    where, in_room = room_named(floors, room) if room else (None, None)   # a room's id is only its own on its floor
    out = []
    for f in floors:
        if (floor is not None and f.number != floor) or (where and f is not where):
            continue
        for obj in f.items:
            d = f.describe(obj)
            if ((oid and d["id"] != oid) or (in_room and d["room_id"] != in_room["id"]) or (kind and d["kind"] != kind)
                    or (entity_id and entity_id not in d["entities"])
                    or (name and name.casefold() not in f"{d['name']} {d['is']}".casefold())):
                continue
            out.append(d)
    return out


def from_line(p, a, b):
    """From a point to a piece of line."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / ((dx * dx + dy * dy) or 1)))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)


def middle(points):
    """The middle of what the points cover."""
    xs, ys = [p[0] for p in points], [p[1] for p in points]
    return (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2


def rotate(x, y, cx, cy, degrees):
    a = math.radians(degrees)
    return cx + (x - cx) * math.cos(a) - (y - cy) * math.sin(a), cy + (x - cx) * math.sin(a) + (y - cy) * math.cos(a)
