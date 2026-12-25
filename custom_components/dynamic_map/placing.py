"""Where a thing goes when somebody says it in words (#7745): `place` of add and move in object_ops.py.

    {near: thing, side?}     beside it; side: left, right, front, behind, as seen by somebody who looks at its front
    {on: thing}              on top of it, and from then on a part of it
    {between: [a, b]}        between two things
    {room, spot?}            spot: middle (default), wall (its back to it) or corner; with near: the wall or corner closest to that

A thing is named by its id, or by its name or kind (`room` then says where to look). Each way of
saying it gives many places, the best first; the first free one is taken. Free: the whole thing is
inside the room and on nobody else's floor space; `tight: true` lets it overlap the others when the
room is full and the thing is there all the same. What needs no floor space (a sensor, a ceiling
light) only keeps its badge off the other badges.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

from .objects import Floor, ObjectError, _inside, middle, room_named, rotate
from .object_targets import degrees

GAP, STEP, REACH = 0.05, 0.1, 1.0     # metres: beside a thing, between two tries, and still "beside" it
BADGES = 0.3                          # between the middles of two badges
HANGS = 0.5                           # above this there is room underneath
SIDES = {"left": (-1, 0), "right": (1, 0), "front": (0, 1), "behind": (0, -1)}
UNSAID = {"left": 0.0, "right": 0.01, "behind": 1.0, "front": 2.0}   # "next to the sofa" rarely means in front of it
SPOTS = ("middle", "wall", "corner")
SEATS = ("chair", "office_chair", "armchair")


@dataclass
class Spot:
    floor: Floor
    room: dict | None
    x: float
    y: float
    turn: float
    on: dict | None = None


def needs_floor(floor, kind):
    about = floor.kinds.get(kind, {})
    return about.get("needs_floor", about.get("group") == "furniture")


def size_of(floor, obj):
    return floor.size(obj) or [cm / 100 for cm in floor.kinds.get(floor.kind(obj), {}).get("size", (40, 40))]


def corners(x, y, size, turn):
    w, d = size[0] / 2, size[1] / 2
    return [rotate(x + a, y + b, x, y, turn) for a, b in ((-w, -d), (w, -d), (w, d), (-w, d))]


def _apart(a, b):
    """Whether a side of `a` has all of `b` on its other side."""
    for i, (x, y) in enumerate(a):
        nx, ny = a[(i + 1) % 4][1] - y, x - a[(i + 1) % 4][0]
        if min(nx * (p - x) + ny * (q - y) for p, q in b) >= -1e-6:
            return True
    return False


def overlap(a, b):
    return not (_apart(a, b) or _apart(b, a))


def _cross(p, q, a, b):
    side = lambda u, v, w: (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0])
    return side(p, q, a) * side(p, q, b) < -1e-9 and side(a, b, p) * side(a, b, q) < -1e-9


def outline(floor, room):
    """The room's polygon in metres; the whole floor where there is no room."""
    points = room["polygon"] if room else [[0, 0], [100, 0], [100, 100], [0, 100]]
    return [(x / 100 * floor.width, y / 100 * floor.height) for x, y in points]


def fits(box, walls):
    edges = list(zip(walls, walls[1:] + walls[:1]))
    return all(_inside(x, y, walls) for x, y in box) and not any(
        _cross(p, q, a, b) for p, q in zip(box, box[1:] + box[:1]) for a, b in edges)


def _nearest_room(floor, thing):
    """A door or a window stands in the wall, so in no room: the one it is closest to."""
    away = lambda r: min(_distance(floor.at(thing), a, b) for w in [outline(floor, r)] for a, b in zip(w, w[1:] + w[:1]))
    return min((r for r in floor.rooms if len(r.get("polygon") or ()) > 2), key=away, default=None)


class Search:
    """The free places for one thing: `kind` of this `size`; `skip`: ids that move along and are not in the way.
    `turn` is wanted whatever the place; without it `now` is kept where the place asks for none."""

    def __init__(self, floor, room, kind, size, skip=(), turn=None, now=0.0, tight=False):
        self.floor, self.room, self.size, self.kind = floor, room, size, kind
        self.turn, self.now, self.tight = None if turn is None else degrees(turn), now, tight
        self.walls, self.solid = outline(floor, room), needs_floor(floor, kind)
        self.others = [o for o in floor.items if o["id"] not in skip]
        self.boxes = [corners(*floor.at(o), size_of(floor, o), floor.turn_of(o)) for o in self.others
                      if needs_floor(floor, floor.kind(o)) and not o.get("part_of") and float(o.get("above") or 0) < HANGS]
        self.badges = [floor.at(o) for o in self.others if not floor.drawn(o)]

    def free(self, x, y, turn):
        if not self.solid:
            return _inside(x, y, self.walls) and all(math.hypot(x - a, y - b) >= BADGES for a, b in self.badges)
        box = corners(x, y, self.size, turn)
        return fits(box, self.walls) and not any(overlap(box, other) for other in self.boxes)

    def best(self, tries, where):
        tries = [(x, y, asks if self.turn is None else self.turn) for _, x, y, asks in sorted(tries)]
        found = next((t for t in tries if self.free(*t)), None)
        if not found and self.tight:
            found = next((t for t in tries if fits(corners(*t[:2], self.size, t[2]), self.walls)), None)
        if found:
            return Spot(self.floor, self.room, *found)
        raise ObjectError(f"No free place {where} for something of {self.size[0]:g} by {self.size[1]:g} m. Say another place, move or remove what is in the way, or give tight: true to let them overlap")

    # --- the tries: (how far from ideal, x, y, turn) ------------------------------------

    def around(self, cx, cy, reach=None):
        """From a point outwards."""
        xs, ys = zip(*self.walls)
        reach = reach or max(max(xs) - min(xs), max(ys) - min(ys))
        n = int(reach / STEP)
        for i in range(-n, n + 1):
            for j in range(-n, n + 1):
                yield math.hypot(i, j) * STEP, cx + i * STEP, cy + j * STEP, self.now

    def beside(self, thing, side=None):
        floor, (cx, cy), (w, d) = self.floor, self.floor.at(thing), size_of(self.floor, thing)
        turn, (mine_w, mine_d) = floor.turn_of(thing), self.size
        has_front = floor.drawn(thing) and floor.kinds.get(floor.kind(thing), {}).get("group") == "furniture"
        for name in [side] if side else SIDES:
            sx, sy = SIDES[name]
            faces = turn + 180 if name == "front" and self.kind in SEATS else turn
            along = (d + mine_d if sx else w + mine_w) / 2 - STEP
            ideal = min(0.0, mine_d / 2 - d / 2) if sx and has_front else 0.0   # beside a sofa: at its back
            for i in range(int(along / STEP) * -1, int(along / STEP) + 1):
                for out in range(int(REACH / STEP)):
                    gap, slide = GAP + out * STEP, ideal + i * STEP
                    lx = sx * (w / 2 + gap + mine_w / 2) if sx else slide
                    ly = sy * (d / 2 + gap + mine_d / 2) if sy else slide
                    cost = 2 * out * STEP + abs(i * STEP) + (UNSAID[name] if has_front and not side else 0)
                    yield (cost, *rotate(cx + lx, cy + ly, cx, cy, turn), faces % 360)

    def walls_and_corners(self, spot, near=None):
        """Its back to a wall: the middle of the longest one, or an end of one."""
        w, d = self.size
        ends = self.walls[1:] + self.walls[:1]
        for (ax, ay), (bx, by) in zip(self.walls, ends):
            length = math.hypot(bx - ax, by - ay)
            if length < w:
                continue
            ux, uy = (bx - ax) / length, (by - ay) / length
            nx, ny = -uy, ux
            if not _inside((ax + bx) / 2 + nx * 0.02, (ay + by) / 2 + ny * 0.02, self.walls):
                nx, ny = -nx, -ny
            turn, room = math.degrees(math.atan2(-nx, ny)) % 360, length - w - 2 * GAP
            for i in range(max(0, int(room / STEP)) + 1):
                s = w / 2 + GAP + min(i * STEP, max(0.0, room))
                to_end = min(s, length - s) - w / 2
                x, y = ax + ux * s + nx * (d / 2 + GAP), ay + uy * s + ny * (d / 2 + GAP)
                cost = 3 * to_end if spot == "corner" else 0.0 if near else -to_end
                yield cost + (math.hypot(x - near[0], y - near[1]) if near else 0), x, y, turn


def _on(floor, whole, size, skip, own_turn):
    """The free place closest to the middle of what it stands on; the middle when that is full or small."""
    (cx, cy), (w, d), turn = floor.at(whole), size_of(floor, whole), floor.turn_of(whole)
    taken = [corners(*floor.at(o), size_of(floor, o), floor.turn_of(o)) for o in floor.items if o.get("part_of") == whole["id"] and o["id"] not in skip]
    nx, ny = (max(0, int((a - b) / 2 / STEP)) for a, b in ((w, size[0]), (d, size[1])))
    tries = sorted((math.hypot(i, j), i, j) for i in range(-nx, nx + 1) for j in range(-ny, ny + 1))
    for _, i, j in tries:
        x, y = rotate(cx + i * STEP, cy + j * STEP, cx, cy, turn)
        if not any(overlap(corners(x, y, size, turn), box) for box in taken):
            break
    else:
        x, y = cx, cy
    return Spot(floor, floor.room_of(whole), x, y, turn if own_turn is None else degrees(own_turn), whole)


def find_place(targets, place, kind, size, skip=(), turn=None, now=0.0):
    """The Spot `place` means for a thing of this kind and size; `targets` (object_targets.py) knows the floors and names."""
    if not isinstance(place, dict) or not any(place.get(k) for k in ("near", "on", "between", "room")):
        raise ObjectError("place needs near, on, between or room")
    side, spot, within = place.get("side"), place.get("spot") or "middle", place.get("room")
    if side is not None and side not in SIDES:
        raise ObjectError(f"side must be one of {', '.join(SIDES)}")
    if spot not in SPOTS:
        raise ObjectError(f"spot must be one of {', '.join(SPOTS)}")
    if turn is None and targets.floors[0].kinds.get(kind, {}).get("group") not in ("furniture", "opening"):
        turn = now   # a badge stands upright, wherever it is
    search_in = lambda floor, room: Search(floor, room, kind, size, skip, turn, now, bool(place.get("tight")))
    called = lambda o, floor: o.get("name") or floor.kinds.get(floor.kind(o), {}).get("label", o["id"])
    if place.get("on"):
        floor, whole = targets.one(place["on"], within)
        if whole["id"] in skip:
            raise ObjectError("A thing can't stand on itself")
        return _on(floor, whole, size, skip, turn)
    if place.get("between"):
        if not isinstance(place["between"], (list, tuple)) or len(place["between"]) != 2:
            raise ObjectError("between needs two things")
        (floor, a), (other, b) = (targets.one(o, within) for o in place["between"])
        if other is not floor:
            raise ObjectError("These two are on different floors")
        x, y = middle([floor.at(a), floor.at(b)])
        room = next((r for r in floor.rooms if _inside(x / floor.width * 100, y / floor.height * 100, r["polygon"])), None)
        apart = math.dist(floor.at(a), floor.at(b))
        search = search_in(floor, room)
        return search.best(search.around(x, y, max(STEP, apart / 2)), f"between {called(a, floor)} and {called(b, floor)}")
    if place.get("near"):
        floor, thing = targets.one(place["near"], within)
        room = room_named([floor], within)[1] if within else floor.room_of(thing) or _nearest_room(floor, thing)
        search, where = search_in(floor, room), f"beside {called(thing, floor)}"
        if spot != "middle":
            return search.best(search.walls_and_corners(spot, floor.at(thing)), f"at a {spot} near {called(thing, floor)}")
        return search.best(search.beside(thing, side), f"{where} ({side})" if side else where)
    floor, room = room_named(targets.floors, within)
    search, where = search_in(floor, room), f"in {room.get('name')}"
    if spot != "middle":
        return search.best(search.walls_and_corners(spot), f"at a {spot} {where}")
    return search.best(search.around(*middle(search.walls)), where)


def beside(floor, obj, most=3, within=1.5):
    """What stands closest to it in its room: [{id, name, away, side?}], `side` as in `place`."""
    room, mine, (x, y), out = floor.room_of(obj), corners(*floor.at(obj), size_of(floor, obj), floor.turn_of(obj)), floor.at(obj), []
    for o in floor.items:
        if o is obj or o.get("part_of") == obj["id"] or o["id"] == obj.get("part_of") or (floor.room_of(o) or {}).get("id") != (room or {}).get("id"):
            continue
        (cx, cy), (w, d) = floor.at(o), size_of(floor, o)
        box = corners(cx, cy, (w, d), floor.turn_of(o))
        away = 0.0 if overlap(mine, box) else min(_distance(p, q, r) for one, two in ((mine, box), (box, mine)) for p in one for q, r in zip(two, two[1:] + two[:1]))
        if away > within:
            continue
        near = {"id": o["id"], "name": o.get("name") or "", "away": round(away, 2)}
        if away and floor.drawn(o):
            lx, ly = rotate(x, y, cx, cy, -floor.turn_of(o))
            ex, ey = abs(lx - cx) - w / 2, abs(ly - cy) - d / 2
            near["side"] = ("left" if lx < cx else "right") if ex > ey else "front" if ly > cy else "behind"
        out.append(near)
    return sorted(out, key=lambda n: n["away"])[:most]


def _distance(p, a, b):
    """From a point to a piece of line."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / ((dx * dx + dy * dy) or 1)))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
