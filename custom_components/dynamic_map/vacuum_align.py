"""Where the house lies on a robot vacuum's own map (#8832): the rooms both maps have by name are laid over each other.

    fit(rooms, floors) -> Align         rooms: {segment: {name, x0, y0, x1, y1}} in the robot's millimetres (roborock_maps.py)

    Align.zone(rect)       a rectangle of the house, in metres, as the robot's [x0, y0, x1, y1]
    Align.error            metres between the two maps where they agree, on the average
    Align.moved(other, floor)   how far another Align puts the same places, in metres

The robot's y points up and the house's down, and the robot may have started in any direction, so there are four
ways round. A room's sides are not all the same on both: a counter ends the robot's kitchen early, and its living
room can hold our dining room. So the way round, scale and offset that make the most sides agree win, and the rest
is ignored. Nothing is guessed: when too few sides agree there is no Align.

Free of Home Assistant imports, so it can be tested; vacuum_clean.py uses it.
"""
from __future__ import annotations

import math
from dataclasses import asdict, dataclass

from .objects import ObjectError
from .placing import outline

SAME = 0.15            # metres: two sides this close are the same wall
GOOD = 0.10            # the most an Align may be off on the average
SHARE = 0.5            # of the sides must agree
STRETCH = 1.4          # the most the house's metres may be wrong
CLEARER = 2            # sides more than the second best way round
SHORTEST = 500         # millimetres: a narrower zone is widened, the robot itself is 350 wide
WAYS = (((0, 1), (1, -1)), ((1, 1), (0, 1)), ((0, -1), (1, 1)), ((1, -1), (0, -1)))   # per way round: (house axis, sign) of the robot's x and y


@dataclass(frozen=True)
class Align:
    floor: int
    way: int                # index into WAYS
    stretch: float          # robot metres per house metre
    offset: tuple           # metres, for the robot's x and y
    error: float
    agree: int              # sides that agree, of
    sides: int

    def point(self, x, y):
        """A place in the house, in the robot's millimetres."""
        return tuple(1000 * (sign * (x, y)[axis] * self.stretch + off) for (axis, sign), off in zip(WAYS[self.way], self.offset))

    def zone(self, rect):
        (ax, ay), (bx, by) = self.point(*rect[:2]), self.point(*rect[2:])
        (x0, x1), (y0, y1) = (_widened(*sorted(pair)) for pair in ((ax, bx), (ay, by)))
        return [x0, y0, x1, y1]

    def moved(self, other, floor):
        if other.floor != self.floor:
            return math.inf
        return max(math.dist(self.point(x, y), other.point(x, y)) for x in (0, floor.width) for y in (0, floor.height)) / 1000

    def as_dict(self):
        return asdict(self)

    @classmethod
    def from_dict(cls, kept):
        return cls(**{**kept, "offset": tuple(kept["offset"])})


def _widened(low, high):
    more = max(0.0, SHORTEST - (high - low)) / 2
    return round(low - more), round(high + more)


def plain(name):
    return "".join(c for c in str(name).casefold().removeprefix("the ") if c.isalnum())


def _sides(rooms, floor, way):
    """[(house metres, robot metres)] of the same sides, for the robot's x and for its y."""
    ours = {plain(r.get("name")): outline(floor, r) for r in floor.rooms if len(r.get("polygon") or ()) > 2}
    pairs = ([], [])
    for room in rooms.values():
        if (walls := ours.get(plain(room.get("name") or ""))) is None:
            continue
        for (axis, sign), low, high, out in zip(WAYS[way], ("x0", "y0"), ("x1", "y1"), pairs):
            along = sorted(sign * p[axis] for p in walls)
            out += [(along[0], room[low] / 1000), (along[-1], room[high] / 1000)]
    return pairs


def _agreeing(pairs, stretch):
    """(offset, the pairs that agree on it) for one direction."""
    found = [[(u, v) for u, v in pairs if abs(v - stretch * u - (b - stretch * a)) <= SAME] for a, b in pairs]
    best = max(found, key=lambda same: (len(same), -_spread(same, stretch)))
    return sum(v - stretch * u for u, v in best) / len(best), best


def _spread(pairs, stretch):
    offs = [v - stretch * u for u, v in pairs]
    return max(offs) - min(offs)


def _slope(groups):
    """The one stretch that fits both directions best."""
    up = down = 0.0
    for pairs in groups:
        mu, mv = (sum(p[i] for p in pairs) / len(pairs) for i in (0, 1))
        up, down = up + sum((u - mu) * (v - mv) for u, v in pairs), down + sum((u - mu) ** 2 for u, _ in pairs)
    return up / down if down else 1.0


def _try(rooms, floor, way):
    pairs = _sides(rooms, floor, way)
    if len(pairs[0]) < 6:
        return None                      # fewer than three rooms by the same name
    slopes = {1.0} | {(d - b) / (c - a) for side in pairs for a, b in side for c, d in side if c - a > 2}
    slopes = [s for s in slopes if 1 / STRETCH <= s <= STRETCH]
    score = lambda s: sum(len(_agreeing(side, s)[1]) for side in pairs) - 10 * abs(math.log(s))
    stretch = _slope([_agreeing(side, max(slopes, key=score))[1] for side in pairs])
    (dx, xs), (dy, ys) = (_agreeing(side, stretch) for side in pairs)
    if min(len(xs), len(ys)) < 3:
        return None                      # one direction hangs on two sides or less
    off = [v - stretch * u - d for d, same in ((dx, xs), (dy, ys)) for u, v in same]
    return Align(floor.number, way, round(stretch, 5), (round(dx, 4), round(dy, 4)), round(math.sqrt(sum(o * o for o in off) / len(off)), 3),
                 len(off), len(pairs[0]) + len(pairs[1]))


def fit(rooms, floors):
    """The Align of the robot's map with the floor it lies on, or an ObjectError that says why there is none."""
    every = sorted((a for f in floors for way in range(4) if (a := _try(rooms, f, way))), key=lambda a: (-a.agree, a.error))
    if not every:
        raise ObjectError("the robot's map and the house map share too few rooms by name to line them up")
    best = every[0]
    if best.agree < SHARE * best.sides or best.error > GOOD:
        raise ObjectError(f"the robot's map does not fit the house map: only {best.agree} of {best.sides} sides of the rooms agree")
    if len(every) > 1 and best.agree - every[1].agree < CLEARER:
        raise ObjectError("the robot's map fits the house map in two ways")
    return best
