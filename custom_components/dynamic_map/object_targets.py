"""What an operation on the house's objects is about (object_ops.py): the objects it names, and checked numbers."""
from __future__ import annotations

from .objects import ObjectError, room_named

TARGETS = ("id", "ids", "room", "floor")


class Several(ObjectError):
    """A name that more than one object has; `found`: (floor, object) of them, `each`: (its name, its room's or floor's)."""

    def __init__(self, message, each, found):
        super().__init__(message)
        self.each, self.found = each, found


def _forms(said):
    """What was said, then what it may be the plural of: windows, couches, shelves."""
    ends = (("ves", "f"), ("es", ""), ("s", ""))
    return [said, *(said[:-len(end)] + one for end, one in ends if said.endswith(end) and len(said) > len(end) + 2)]


def number(value, what, low=None):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value or abs(value) > 1000 or (low is not None and value < low):
        raise ObjectError(f"{what} must be a number{'' if low is None else f' of at least {low}'}, in metres")
    return float(value)


def pair(value, what, low=None):
    if not isinstance(value, (list, tuple)) or len(value) != 2:
        raise ObjectError(f"{what} must be two numbers in metres")
    return [number(v, what, low) for v in value]


def degrees(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or abs(value) > 3600:
        raise ObjectError("turn is in degrees")
    return float(value)


class Targets:
    """The floors, and the objects on them that an operation names."""

    def __init__(self, floors):
        self.floors = floors

    def floor(self, number):
        for f in self.floors:
            if f.number == number:
                return f
        raise ObjectError(f"No floor {number} (floors: {[f.number for f in self.floors]})")

    def one(self, wanted, room=None):
        """(floor, object) for an id, or for a name or kind only one object has; `room` says where to look."""
        where, inside = room_named(self.floors, room) if room else (None, None)
        here = [(f, o) for f in self.floors for o in f.items if inside is None or (f is where and f.stands_in(o, inside))]
        named = lambda f, o: str(o.get("name") or "").strip().casefold()
        kind = lambda f, o: (f.kind(o), f.kinds.get(f.kind(o), {}).get("label", "").casefold())
        ways = (lambda f, o, _: o["id"] == wanted, lambda f, o, said: named(f, o) == said, lambda f, o, said: said in kind(f, o), lambda f, o, said: said in named(f, o))
        for said, same in ((said, same) for said in _forms(str(wanted).strip().casefold()) for same in ways):
            found = [(f, o) for f, o in here if same(f, o, said)] if said else []
            if len(found) == 1:
                return found[0]
            if found:
                names = [(o.get("name") or f.kind(o), (f.room_of(o) or {}).get("name") or f.name) for f, o in found]
                each = ", ".join(f"{name} in {where} ({o['id']})" for (name, where), (_, o) in zip(names[:8], found))
                raise Several(f"Several objects are {wanted!r}: {each}. Say which one by its id", names, found)
        raise ObjectError(f"No object {wanted!r}{f' in {room}' if room else ''}")

    def chosen(self, op):
        """(floor, objects) the operation names, all on one floor."""
        given = [k for k in TARGETS if op.get(k) is not None]
        within = op["room"] if len(given) == 2 and given[0] in ("id", "ids") and given[1] == "room" else None
        if within:   # the room only says where to look for the names
            given.pop()
        if len(given) != 1:
            raise ObjectError("Say what to change with one of id, ids, room or floor")
        if given[0] == "floor":
            f = self.floor(op["floor"])
            return f, list(f.items)
        if given[0] == "room":
            f, room = room_named(self.floors, op["room"])
            objs = [o for o in f.items if (r := f.room_of(o)) and r["id"] == room["id"]]
        else:
            ids = [op["id"]] if given[0] == "id" else op["ids"]
            if not isinstance(ids, list) or not ids:
                raise ObjectError("ids must be a list of object ids")
            found = [self.one(oid, within) for oid in dict.fromkeys(ids)]
            f, objs = found[0][0], [o for _, o in found]
            if any(g is not f for g, _ in found):
                raise ObjectError("These objects are on different floors: change them one floor at a time")
        if not objs:
            raise ObjectError("There is nothing there")
        return f, objs

    def moving(self, op):
        """Like chosen, with the parts that come along."""
        f, objs = self.chosen(op)
        ids = f.with_parts([o["id"] for o in objs])
        return f, [f.find(i) for i in ids]

    def single(self, op):
        f, objs = self.chosen(op)
        if len(objs) != 1:
            raise ObjectError(f"{op['do']} is for one object at a time")
        return f, objs[0]
