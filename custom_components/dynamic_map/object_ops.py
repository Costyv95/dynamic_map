"""The few operations that change the things in the house (#7744).

Every agent and the scan call these through dynamic_map.change_objects; the editor's do the same
(frontend/shared/ObjectParts.js, held to the same cases). One operation is a dict with `do` and
what it is done to: `id`, `ids`, `room` or `floor`, big or small. Parts always come along.

    add      kind, and at: [x, y] on a floor, or place (placing.py), or room (the free place closest to its middle);
             name, size, turn, above, tall, entity_id, part_of
    move     by: [dx, dy] metres, or to: [x, y] (the middle of what moves), or place (one object); up: metres; to_floor
    turn     by: degrees clockwise, around their common middle; to: degrees, one object
    resize   size: [width, depth], tall
    rename   name        replace  kind (keep_size: false takes the new kind's usual size)
    link     entity_id   unlink   entity_id, or all
    attach   part_of (null: stands on its own)
    copy     by: [dx, dy]         confirm           remove

An id may also be a name or a kind that only one object has; `room` beside it says where to look.
"""
from __future__ import annotations

import copy

from .object_targets import TARGETS, Targets, degrees, number, pair
from .objects import ObjectError, middle, new_id, rotate
from .placing import find_place, size_of

NOT_SHARED = ("id", "entity_id", "entities")   # what a copy does not take along


class Change(Targets):
    """Operations applied one after the other to the same floors; `touched` collects the ids they changed.
    `own_only` refuses to change what a person placed or agreed to: only what an agent added and nobody confirmed."""

    def __init__(self, floors, how="agent", entity_exists=lambda _id: True, own_only=False):
        super().__init__(floors)
        self.how, self.entity_exists, self.own_only, self.touched = how, entity_exists, own_only, []
        self.theirs = {o["id"]: o.get("name") or o["id"] for f in floors for o in f.items
                       if not (o.get("unconfirmed") and o.get("source") == "agent")} if own_only else {}

    def run(self, op):
        what = {"add": self.add, "move": self.move, "turn": self.turn, "resize": self.resize, "rename": self.rename, "replace": self.replace,
                "link": self.link, "unlink": self.unlink, "attach": self.attach, "copy": self.copy, "confirm": self.confirm, "remove": self.remove}
        if not isinstance(op, dict) or op.get("do") not in what:
            raise ObjectError(f"do must be one of {', '.join(what)}")
        what[op["do"]](op)

    def touch(self, objs):
        if theirs := [self.theirs[o["id"]] for o in objs if o["id"] in self.theirs]:
            raise ObjectError(f"Placed or confirmed by a person: {', '.join(theirs)}. Nothing was changed; ask first")
        self.touched += [o["id"] for o in objs if o["id"] not in self.touched]

    # --- operations -----------------------------------------------------------------

    def _kind(self, kind):
        kinds = self.floors[0].kinds
        if kind not in kinds:
            raise ObjectError(f"No kind {kind!r}. Kinds: {', '.join(kinds)}")
        return kinds[kind]

    def _entity(self, eid):
        if not isinstance(eid, str) or not self.entity_exists(eid):
            raise ObjectError(f"No entity {eid} in Home Assistant")
        return eid

    def add(self, op):
        about = self._kind(op.get("kind"))
        place = op.get("place") or ({"room": op["room"]} if op.get("room") else None)
        if place is None and op.get("at") is None:
            raise ObjectError("add needs a place, a room, or a floor and at: [x, y]")
        usual = [cm / 100 for cm in about["size"]]
        size = pair(op["size"], "size", 0.01) if op.get("size") else None
        spot = find_place(self, place, op["kind"], size or usual, turn=op.get("turn")) if op.get("at") is None else None
        floor = spot.floor if spot else self.floor(op.get("floor"))
        drawn = about["group"] in ("furniture", "opening")
        obj = {"id": new_id(), "name": str(op.get("name") or about["label"]), "kind": op["kind"], "type": "generic", "position": [0, 0], "scaleX": 1, "scaleY": 1,
               "config": {"shape": "rect", "transparent": True, "decor": True, "autoRotate": True, "proportional": False, "actions": [], "states": []}
               if drawn else {"shape": "circle", "color": "#0ea5e9", "actions": [], "states": []}}
        if not drawn:
            obj["scaleX"] = obj["scaleY"] = 3
        at = [spot.x, spot.y] if spot else pair(op["at"], "at")
        if not (0 <= at[0] <= floor.width and 0 <= at[1] <= floor.height):
            raise ObjectError(f"at is outside the floor, which is {floor.width:.1f} by {floor.height:.1f} m")
        floor.shift(obj, *at)
        if spot and spot.room:
            obj["parent"] = spot.room["id"]
        if size or drawn:
            floor.set_size(obj, *(size or usual))
        if drawn or op.get("turn"):
            floor.set_turn(obj, degrees(spot.turn if spot else op.get("turn") or 0))
        if spot and spot.on:
            self._stand_on(obj, spot.on)
        for key in ("above", "tall"):
            if op.get(key) is not None:
                obj[key] = number(op[key], key, 0)
        if self.how != "hand":
            obj["source"], obj["unconfirmed"] = self.how, True
        floor.items.append(obj)
        self.touch([obj])
        if op.get("entity_id"):
            self.link({"do": "link", "id": obj["id"], "entity_id": op["entity_id"]})
        if op.get("part_of"):
            self.attach({"do": "attach", "id": obj["id"], "part_of": op["part_of"]})

    @staticmethod
    def _stand_on(obj, whole):
        obj["part_of"] = whole["id"]
        if whole.get("tall"):
            obj["above"] = round(float(whole.get("above") or 0) + float(whole["tall"]), 3)

    def _move_to_place(self, op):
        """To where words say, turned as it should stand there."""
        floor, obj = self.single(op)
        parts = floor.with_parts([obj["id"]])
        spot = find_place(self, op["place"], floor.kind(obj), size_of(floor, obj), parts, op.get("turn"), floor.turn_of(obj))
        objs = [floor.find(i) for i in parts]
        self.move({"ids": parts, "to_floor": spot.floor.number})
        if spot.floor.turns(obj):
            self.turn({"do": "turn", "id": obj["id"], "to": spot.turn})
        x, y = spot.floor.at(obj)
        for o in objs:
            spot.floor.shift(o, spot.x - x, spot.y - y)
            if spot.room and (o is obj or o.get("parent")):
                o["parent"] = spot.room["id"]
        if spot.on:
            self._stand_on(obj, spot.on)
        elif obj.pop("part_of", None):
            obj.pop("above", None)      # it no longer stands on that

    def move(self, op):
        if op.get("place") is not None:
            return self._move_to_place(op)
        floor, objs = self.moving(op)
        if op.get("by") is None and op.get("to") is None and op.get("up") is None and op.get("to_floor") is None:
            raise ObjectError("move needs by, to, place, up or to_floor")
        goal = self.floor(op["to_floor"]) if op.get("to_floor") is not None else floor
        if goal is not floor:
            floor.carry(objs, goal)
        if op.get("to") is not None:
            named = self.chosen({k: op.get(k) for k in TARGETS})[1]
            cx, cy = middle([goal.at(o) for o in named])
            x, y = pair(op["to"], "to")
            dx, dy = x - cx, y - cy
        else:
            dx, dy = pair(op["by"], "by") if op.get("by") is not None else (0, 0)
        for obj in objs:
            before = goal.room_of(obj)
            goal.shift(obj, dx, dy)
            if op.get("up") is not None:
                obj["above"] = round(max(0.0, float(obj.get("above") or 0) + number(op["up"], "up")), 3)
            self._keep_room(goal, obj, before)
        self.touch(objs)

    @staticmethod
    def _keep_room(floor, obj, before):
        """An object that named its room names the one it stands in now."""
        if before is None or obj.get("parent") != before["id"]:
            return
        obj.pop("parent")
        now = floor.room_of(obj)
        obj["parent"] = (now or before)["id"]

    def turn(self, op):
        floor, objs = self.moving(op)
        if op.get("to") is not None:
            _, first = self.single(op)
            by, (cx, cy) = degrees(op["to"]) - floor.turn_of(first), floor.at(first)
        else:
            by = degrees(op.get("by"))
            named = self.chosen(op)[1]
            cx, cy = middle([floor.at(o) for o in (named if len(named) == 1 else objs)])
        for obj in objs:
            before, (x, y) = floor.room_of(obj), floor.at(obj)
            nx, ny = rotate(x, y, cx, cy, by)
            floor.shift(obj, nx - x, ny - y)
            if floor.turns(obj):
                floor.set_turn(obj, floor.turn_of(obj) + by)
            self._keep_room(floor, obj, before)
        self.touch(objs)

    def resize(self, op):
        floor, obj = self.single(op)
        if op.get("size") is None and op.get("tall") is None:
            raise ObjectError("resize needs size or tall")
        if op.get("size") is not None:
            floor.set_size(obj, *pair(op["size"], "size", 0.01))
        if op.get("tall") is not None:
            obj["tall"] = number(op["tall"], "tall", 0)
        self.touch([obj])

    def rename(self, op):
        _, obj = self.single(op)
        if not isinstance(op.get("name"), str) or not op["name"].strip():
            raise ObjectError("rename needs a name")
        obj["name"] = op["name"].strip()
        self.touch([obj])

    def replace(self, op):
        """Another kind in the same place; name and device stay, a drawing keeps its size unless told not to."""
        floor, obj = self.single(op)
        about, was, size = self._kind(op.get("kind")), floor.drawn(obj), floor.size(obj)
        cfg = obj.setdefault("config", {})
        cfg.pop("furniture", None)
        cfg.pop("furniture_opts", None)
        cfg.pop("image", None)
        obj["kind"] = op["kind"]
        if drawn := floor.drawn(obj):
            cfg.update(shape="rect", transparent=True, decor=True, autoRotate=True, proportional=False)
        elif was:
            for key in ("decor", "transparent", "autoRotate", "proportional"):
                cfg.pop(key, None)
            cfg["shape"], obj["scaleX"], obj["scaleY"] = "circle", 3, 3
        if drawn and (not (was and size) or op.get("keep_size") is False):
            size = [cm / 100 for cm in about["size"]]
        if size:
            floor.set_size(obj, *size)
        self.touch([obj])

    def link(self, op):
        floor, obj = self.single(op)
        eid = self._entity(op.get("entity_id"))
        for f in self.floors:
            for other in f.items:
                if other is not obj and eid in f.entities(other):
                    raise ObjectError(f"{eid} already belongs to {other.get('name') or other['id']} ({other['id']}): unlink it there first")
        if eid in floor.entities(obj):
            return
        if obj.get("entity_id"):
            obj["entities"] = [*(obj.get("entities") or ()), eid]
        else:
            obj["entity_id"] = eid
        self.touch([obj])

    def unlink(self, op):
        _, obj = self.single(op)
        eid, more = op.get("entity_id"), obj.get("entities") or []
        if eid and eid != obj.get("entity_id") and eid not in more:
            raise ObjectError(f"{eid} is not linked to {obj.get('name') or obj['id']}")
        left = [e for e in [obj.get("entity_id"), *more] if e and eid and e != eid]
        obj.pop("entity_id", None)
        obj.pop("entities", None)
        if left:
            obj["entity_id"] = left[0]
        if left[1:]:
            obj["entities"] = left[1:]
        self.touch([obj])

    def attach(self, op):
        floor, obj = self.single(op)
        whole = op.get("part_of")
        if whole is None:
            obj.pop("part_of", None)
        else:
            where, whole = self.one(whole)
            if where is not floor:
                raise ObjectError(f"No object {op['part_of']!r} on the same floor")
            if whole["id"] in floor.with_parts([obj["id"]]):
                raise ObjectError("An object can't be a part of itself or of its own part")
            obj["part_of"] = whole["id"]
        self.touch([obj])

    def copy(self, op):
        floor, objs = self.moving(op)
        dx, dy = pair(op.get("by") or [0.3, 0.3], "by")
        ids = {o["id"]: new_id() for o in objs}
        while len(set(ids.values())) < len(ids):
            ids = {old: new_id() for old in ids}
        made = []
        for obj in objs:
            twin = copy.deepcopy({k: v for k, v in obj.items() if k not in NOT_SHARED})
            twin["id"] = ids[obj["id"]]
            if twin.get("part_of") in ids:
                twin["part_of"] = ids[twin["part_of"]]
            floor.shift(twin, dx, dy)
            if self.how != "hand":
                twin["source"], twin["unconfirmed"] = self.how, True
            made.append(twin)
        floor.items += made
        self.touch(made)

    def confirm(self, op):
        if self.own_only:
            raise ObjectError("Only a person can say that it is there: they tap the ? on the map")
        _, objs = self.chosen(op)
        for obj in objs:
            obj.pop("unconfirmed", None)
        self.touch(objs)

    def remove(self, op):
        floor, objs = self.moving(op)
        gone = {o["id"] for o in objs}
        floor.items[:] = [o for o in floor.items if o["id"] not in gone]
        self.touch(objs)
