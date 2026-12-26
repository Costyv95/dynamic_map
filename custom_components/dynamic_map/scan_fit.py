"""Where a scanned room lies on the map (#7749): the scan is lined up with the house before they are compared (rescan.py).

A scan has its own zero point and direction, and true metres. The map has the house's, and its scale may be a
guess. fit() turns the scanned walls onto a room by quarter turns, lays the two outlines over each other, and
lets the doors and windows decide which way round is right.

    fit(floors, walls, openings, room=None) -> Fit
        walls      [[x, y], [x, y]] each, in metres, seen from above: x to the right, y down (ARKit's x and z)
        openings   {"kind": "door" or "window", "ends": [[x, y], [x, y]]}
        room       its name or id; without it every room is tried

    Fit.at(x, y)       a scanned point in the house's metres, as the map has them now
    Fit.turn(degrees)  a scanned direction on the map
    Fit.stretch        how many of the map's metres one real metre is: 1 on a map with a true scale
    Fit.off            metres between the scanned openings and the map's, on the average
    Fit.sure           False when another room or way round fits nearly as well: ask, don't guess

Free of Home Assistant imports, so it can be tested.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

from .objects import ObjectError, room_named, rotate
from .placing import outline

DOORS = ("door", "double_door")
LOST = 1.0          # metres: how far off an opening counts that the map does not have
ALIKE = 0.15        # metres: a second way that is no worse than this could be the right one too
NICHE = 0.3         # metres: a wall this little further in or out is still the same side of the room
TRUE = 0.03         # a map this close to real sizes has a true scale


@dataclass
class Fit:
    floor: object
    room: dict
    turned: float                 # degrees from the scan's directions to the map's
    stretch: float
    skew: float                   # how much more one side is stretched than the other: 0 when only the scale is off
    off: float
    cost: float
    middle: tuple                 # the scanned room's middle, turned
    goal: tuple                   # the same point on the map
    sure: bool = True

    def at(self, x, y):
        x, y = rotate(x, y, 0, 0, self.turned)
        return self.goal[0] + (x - self.middle[0]) * self.stretch, self.goal[1] + (y - self.middle[1]) * self.stretch

    def turn(self, degrees):
        return (degrees + self.turned) % 360

    @property
    def true_scale(self):
        """Whether the map's metres are real ones."""
        return abs(self.stretch - 1) <= TRUE

    @property
    def metres_per_unit(self):
        """The floor's scale as the scan measured it."""
        return self.floor.scale / self.stretch


def _direction(lines):
    """The direction most of the length runs in, 0 to 90 degrees."""
    x = y = 0.0
    for (ax, ay), (bx, by) in lines:
        a, length = 4 * math.atan2(by - ay, bx - ax), math.hypot(bx - ax, by - ay)
        x, y = x + length * math.cos(a), y + length * math.sin(a)
    return math.degrees(math.atan2(y, x)) / 4


def _side(lines, axis, end):
    """Where the wall on one side runs: the mean of its pieces, so that a niche or a door's recess counts for no more than its length."""
    edge = end(p[axis] for line in lines for p in line)
    pieces = [(abs(b[1 - axis] - a[1 - axis]), (a[axis] + b[axis]) / 2) for a, b in lines if max(abs(a[axis] - edge), abs(b[axis] - edge)) < NICHE]
    length = sum(n for n, _ in pieces)
    return sum(n * at for n, at in pieces) / length if length else edge


def _extent(lines):
    """(middle x, middle y, width, depth) of what the walls enclose."""
    left, right, top, bottom = (_side(lines, axis, end) for axis in (0, 1) for end in (min, max))
    return (left + right) / 2, (top + bottom) / 2, right - left, bottom - top


def _half(ends):
    return (ends[0][0] + ends[1][0]) / 2, (ends[0][1] + ends[1][1]) / 2


def _openings(floor):
    """(whether it is a door, where it may sit in the wall): a door's drawing is as deep as its swing, and one of its sides is the wall."""
    out = []
    for o in floor.items:
        kind = floor.kind(o)
        if kind in DOORS or kind == "window":
            (x, y), depth, turn = floor.at(o), (floor.size(o) or [0, 0])[1], floor.turn_of(o)
            sides = [rotate(x, y + d, x, y, turn) for d in ((-depth / 2, depth / 2) if kind in DOORS else (0,))]
            out.append((kind in DOORS, sides))
    return out


def _tries(floor, room, walls, openings):
    lines = outline(floor, room)
    edges = list(zip(lines, lines[1:] + lines[:1]))
    x, y, width, height = _extent(edges)
    straight, known = _direction(edges) - _direction(walls), _openings(floor)
    for quarter in range(4):
        turned = straight + 90 * quarter
        cx, cy, w, h = _extent([[rotate(*p, 0, 0, turned) for p in line] for line in walls])
        if min(w, h) < 0.5:
            raise ObjectError("The scan has no whole room: it needs walls on all sides")
        stretch, skew = math.sqrt(width * height / (w * h)), abs(math.log(width * h / (height * w)))
        found = Fit(floor, room, turned % 360, stretch, skew, 0.0, 0.0, (cx, cy), (x, y))
        misses = []
        for o in openings:
            px, py = found.at(*_half(o["ends"]))
            near = [min(math.hypot(px - a, py - b) for a, b in sides) for door, sides in known if door == (o["kind"] in DOORS)]
            misses.append(min([d / stretch for d in near] + [LOST]))
        found.off = sum(misses) / len(misses) if misses else 0.0
        found.cost = found.off + skew * math.sqrt(w * h)
        yield found


def fit(floors, walls, openings=(), room=None):
    """The Fit that costs least. Without a room given, one that needs the same scale as the map has costs less."""
    if len(walls) < 3:
        raise ObjectError("The scan has no whole room: it needs walls on all sides")
    rooms = [room_named(floors, room)] if room else [(f, r) for f in floors for r in f.rooms if len(r.get("polygon") or ()) > 2]
    every = [found for floor, one in rooms for found in _tries(floor, one, walls, list(openings))]
    if not every:
        raise ObjectError("The map has no room to line the scan up with")
    if not room:
        for found in every:
            found.cost += abs(math.log(found.stretch))
    best, *others = sorted(every, key=lambda f: f.cost)
    best.sure = not others or others[0].cost - best.cost > ALIKE
    return best
