"""The part of the floor somebody means in words, as rectangles a robot vacuum can clean (#8832).

    find_area(targets, near=None, other=None, room=None, where=None, reach=None) -> Area

    near, where     around (default), under, front, behind, left or right of a thing; sides as in placing.py
    near, other     the floor between two things
    room            the whole room, also one the robot does not know by name
    room, near, where: side or corner     the side or corner of the room that is closest to near: a thing, several at the
                    same side ("the windows"), or a room next to it. A side is the half of the room unless reach says less

What is asked for is laid over the floor in small squares. Those that count are inside a room, not on stairs, and
reached from the thing without crossing a wall: so an area goes on into the open room next door and never through
a wall. Things are read as they stand now, and nothing about them is kept.

Free of Home Assistant imports, so it can be tested; vacuum_clean.py uses it.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

from .objects import ObjectError, _inside, from_line, middle, room_named, rotate
from .object_targets import Several
from .placing import SIDES, _nearest_room, corners, outline, size_of

CELL = 0.05                      # metres
AT = 0.15                        # this close to a thing is at it
MOST = 5                         # rectangles
SLIVER = 0.25                    # metres: what is narrower is left out
REACH = {"around": 0.7, "under": 0.1, "corner": 1.5, **dict.fromkeys(SIDES, 1.0)}
SAID = {"front": "in front of", "left": "left of", "right": "right of"}
WHERE = (*REACH, "side")


@dataclass
class Area:
    floor: object
    rects: list                  # [x0, y0, x1, y1] in the house's metres
    said: str                    # "around the dining table"

    @property
    def square_metres(self):
        return sum((x1 - x0) * (y1 - y0) for x0, y0, x1, y1 in self.rects)


def called(floor, thing):
    return (thing.get("name") or floor.kinds.get(floor.kind(thing), {}).get("label") or thing["id"]).strip().lower()


def _walls(floor):
    """[(from, to, half as thick)] in metres."""
    at = lambda p: (p[0] / 100 * floor.width, p[1] / 100 * floor.height)
    return [(at(a), at(b), max(CELL, float(w.get("thickness") or 0) * floor.scale / 2))
            for w in floor.walls for a, b in zip(w["points"], w["points"][1:])]


class Grid:
    """The squares of `box` that `shape` holds and a robot can drive to."""

    def __init__(self, floor, box, shape, room=None):
        self.x0, self.y0 = max(0.0, box[0]), max(0.0, box[1])
        self.w, self.h = (max(0, math.ceil((min(high, most) - low) / CELL - 1e-6)) for low, high, most in ((self.x0, box[2], floor.width), (self.y0, box[3], floor.height)))
        rooms = [outline(floor, r) for r in ([room] if room else floor.rooms) if len(r.get("polygon") or ()) > 2]
        stairs = [corners(*floor.at(o), size_of(floor, o), floor.turn_of(o)) for o in floor.items if floor.kind(o) == "stairs"]
        walls = _walls(floor)

        def free(x, y):
            return (shape(x, y) and any(_inside(x, y, r) for r in rooms) and not any(_inside(x, y, s) for s in stairs)
                    and all(from_line((x, y), a, b) > half for a, b, half in walls))

        self.cells = {(i, j) for i in range(self.w) for j in range(self.h) if free(*self.at(i, j))}

    def at(self, i, j):
        return self.x0 + (i + 0.5) * CELL, self.y0 + (j + 0.5) * CELL

    def reached_from(self, start):
        """Keep only what is connected with the squares for which start(x, y) holds."""
        todo = [c for c in self.cells if start(*self.at(*c))]
        seen = set(todo)
        while todo:
            i, j = todo.pop()
            for c in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):
                if c in self.cells and c not in seen:
                    seen.add(c)
                    todo.append(c)
        self.cells = seen
        return self

    def only(self, shape):
        self.cells = {c for c in self.cells if shape(*self.at(*c))}
        return self

    def rects(self):
        """The largest rectangle, then the largest of what is left, at most MOST."""
        left, out = set(self.cells), []
        while left and len(out) < MOST:
            i0, j0, i1, j1 = _largest(left, self.w, self.h)
            if min(i1 - i0, j1 - j0) * CELL < SLIVER:
                break
            left -= {(i, j) for i in range(i0, i1) for j in range(j0, j1)}
            out.append([round(v, 2) for v in (self.x0 + i0 * CELL, self.y0 + j0 * CELL, self.x0 + i1 * CELL, self.y0 + j1 * CELL)])
        return out


def _largest(cells, w, h):
    """(i0, j0, i1, j1) of the largest full rectangle; per row, the largest one under the heights so far."""
    best, found, height = 0, (0, 0, 0, 0), [0] * (w + 1)
    for j in range(h):
        stack = []
        for i in range(w + 1):
            height[i] = height[i] + 1 if (i, j) in cells else 0
            start = i
            while stack and stack[-1][1] >= height[i]:
                start, tall = stack.pop()
                if tall * (i - start) > best:
                    best, found = tall * (i - start), (start, j + 1 - tall, i, j + 1)
            stack.append((start, height[i]))
    return found


def _bounds(points, more=0.0):
    xs, ys = [p[0] for p in points], [p[1] for p in points]
    return min(xs) - more, min(ys) - more, max(xs) + more, max(ys) + more


def _by_thing(floor, thing, where, reach):
    """At one side of a thing, on all of them, or under it."""
    if where in SIDES and not floor.drawn(thing):
        raise ObjectError(f"the map does not know which way the {called(floor, thing)} faces: say around it")
    (cx, cy), (w, d), turn, home = floor.at(thing), size_of(floor, thing), floor.turn_of(thing), floor.room_of(thing) or _nearest_room(floor, thing)
    own, (sx, sy) = outline(floor, home), SIDES.get(where, (0, 0))

    def local(x, y):
        x, y = rotate(x, y, cx, cy, -turn)
        return x - cx, y - cy

    def at_it(x, y):
        lx, ly = local(x, y)
        return abs(lx) <= w / 2 + AT and abs(ly) <= d / 2 + AT

    def shape(x, y):
        lx, ly = local(x, y)
        if not sx and not sy:
            return abs(lx) <= w / 2 + reach and abs(ly) <= d / 2 + reach
        out, along, half = (sx * lx - w / 2, ly, d / 2) if sx else (sy * ly - d / 2, lx, w / 2)
        return 0 <= out <= reach and abs(along) <= half + AT

    grid = Grid(floor, _bounds(corners(cx, cy, (w, d), turn), max(reach, AT)), lambda x, y: shape(x, y) or at_it(x, y))
    grid.reached_from(lambda x, y: at_it(x, y) and _inside(x, y, own))
    return grid.only(shape), f"{SAID.get(where, where)} the {called(floor, thing)}"


def _between(floor, a, b):
    one, two = (_bounds(corners(*floor.at(o), size_of(floor, o), floor.turn_of(o))) for o in (a, b))
    gaps = [max(one[i], two[i]) - min(one[i + 2], two[i + 2]) for i in (0, 1)]
    axis = 0 if gaps[0] >= gaps[1] else 1
    if gaps[axis] < SLIVER:
        raise ObjectError(f"there is no floor between the {called(floor, a)} and the {called(floor, b)}")
    box, other = [0.0] * 4, 1 - axis
    box[axis], box[axis + 2] = min(one[axis + 2], two[axis + 2]), max(one[axis], two[axis])
    low, high = max(one[other], two[other]), min(one[other + 2], two[other + 2])
    if high - low < 2 * SLIVER:         # they stand at an angle: all of both
        low, high = min(one[other], two[other]), max(one[other + 2], two[other + 2])
    box[other], box[other + 2] = low, high
    grid = Grid(floor, box, lambda _x, _y: True)
    beside = lambda x, y: (x, y)[axis] - box[axis] <= AT
    return grid.reached_from(beside), f"between the {called(floor, a)} and the {called(floor, b)}"


def _of_room(floor, room, where, reach, near):
    """The whole room, or its side or corner closest to `near`: what _spots gives."""
    walls, name = outline(floor, room), str(room.get("name")).strip().lower()
    if where is None:
        return Grid(floor, _bounds(walls), lambda _x, _y: True, room), f"the {name}"
    if near is None:
        raise ObjectError(f"which {where} of the {name}: say what is there")
    points, by, which = near
    if where == "corner":
        ends = {min(walls, key=lambda q: math.dist(p, q)) for p in points}
    else:
        long = [(a, b) for a, b in zip(walls, walls[1:] + walls[:1]) if math.dist(a, b) > 2 * SLIVER]
        ends = {min(long, key=lambda e: from_line(p, *e)) for p in points}
    if len(ends) > 1:
        raise which
    end, = ends
    if where == "corner":
        reach = reach or REACH["corner"]
        shape = lambda x, y: abs(x - end[0]) <= reach and abs(y - end[1]) <= reach
    else:
        (ax, ay), (bx, b_y) = end
        deep = lambda x, y: abs((bx - ax) * (y - ay) - (b_y - ay) * (x - ax)) / math.dist(*end)   # from the line the wall is on
        reach = reach or max(deep(*q) for q in walls) / 2
        shape = lambda x, y: deep(x, y) <= reach
    return Grid(floor, _bounds(walls), shape, room), f"the {where} of the {name} by the {by}"


def find_area(targets, near=None, other=None, room=None, where=None, reach=None):
    """`targets` (object_targets.py) knows the floors and names; ObjectError says what is not clear or not there."""
    if where is not None and where not in WHERE:
        raise ObjectError(f"where must be one of {', '.join(WHERE)}")
    if where in ("side", "corner"):
        if not room:
            raise ObjectError(f"which room's {where}?")
        floor, inside = room_named(targets.floors, room)
        grid, said = _of_room(floor, inside, where, reach, near and _spots(targets, floor, near, room))
    elif near:
        floor, thing = targets.one(near, room)
        if other:
            also, second = targets.one(other, room)
            if also is not floor or second is thing:
                raise ObjectError("between needs two things on the same floor")
            grid, said = _between(floor, thing, second)
        else:
            grid, said = _by_thing(floor, thing, where or "around", reach or REACH[where or "around"])
    elif room and where is None:
        floor, inside = room_named(targets.floors, room)
        grid, said = _of_room(floor, inside, None, None, None)
    else:
        raise ObjectError("say what to clean at: a thing, or a room")
    if not (rects := grid.rects()):
        raise ObjectError(f"there is no floor to clean {said}")
    return Area(floor, rects, said)


def _spots(targets, floor, near, room):
    """Where `near` is, as (points, name, the question to ask if they differ): the room next door of that name, things in
    this room, or one elsewhere on the floor."""
    try:
        _, next_door = room_named([floor], near)
        return [middle(outline(floor, next_door))], str(next_door["name"]).strip().lower(), None
    except ObjectError:
        pass
    try:
        _, thing = targets.one(near, room)
    except Several as which:
        return [floor.at(o) for _, o in which.found], near, which
    except ObjectError:
        on, thing = targets.one(near)
        if on is not floor:
            raise
    return [floor.at(thing)], called(floor, thing), None
