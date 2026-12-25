"""Which known object each scanned thing is (#7749). rescan.py decides what to do about it.

Every pair gets a doubt, 0 for the same thing in the same place; the pairs with the smallest sum of
doubts win, so two chairs that stand close never both claim the same one. In a doubt count:

    kind    another kind is another thing, unless a scan easily takes one for the other (`like` in object_kinds.json)
    size    how much bigger or smaller, less when the known size was only a guess
    place   the way it would have moved, another room, another floor
    left    whether the scan saw that its old place is empty: without that nothing says that it moved

A rectangle turned by half looks the same, so unless the scan knows a thing's front, the turn closest to the
known one is taken. All in metres on the house's own coordinates: the scan was lined up with it before.
Free of Home Assistant imports, so it can be tested.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

from .objects import Floor, ObjectError
from .object_targets import degrees, number, pair
from .placing import corners, needs_floor, overlap

SURE, NEVER = 2.0, 3.5     # below SURE it is that thing; from NEVER on it is another one; between them somebody is asked
HERE = 0.5                 # metres: still in its place
IN_VIEW = 0.8              # the share of a place a scan must have seen to say that something is not there
THIN = 0.1                 # metres added before sizes are compared: twice as thick means little for a TV
IMPOSSIBLE = 1e6


@dataclass
class Thing:
    """What a scan found, where it stands in the house."""
    kind: str
    storey: int                 # the number of its floor
    x: float
    y: float
    size: list                  # [width, depth], measured
    turn: float = 0.0
    front: bool = False         # whether the scan knows which side is its front
    above: float | None = None
    tall: float | None = None
    name: str | None = None
    sure: float = 1.0           # how sure the scan is that there is such a thing

    @classmethod
    def read(cls, said, kinds):
        if said.get("kind") not in kinds:
            raise ObjectError(f"The scan found a {said.get('kind')!r}, which is no kind of thing (object_kinds.json)")
        x, y = pair(said.get("at"), "at")
        height = {k: number(said[k], k, 0) for k in ("above", "tall") if said.get(k) is not None}
        return cls(said["kind"], int(said["floor"]), x, y, pair(said.get("size"), "size", 0.01), degrees(said.get("turn") or 0) % 360,
                   bool(said.get("front")), name=said.get("name"), sure=float(said.get("sure", 1)), **height)

    @property
    def box(self):
        return corners(self.x, self.y, self.size, self.turn)

    def as_turned(self, turn):
        """(size, turn) of the same rectangle, said the way that is closest to `turn`."""
        same = [(self.size, self.turn)]
        if not self.front:
            same += [(self.size, self.turn + 180), (self.size[::-1], self.turn + 90), (self.size[::-1], self.turn + 270)]
        size, best = min(same, key=lambda s: round(between(s[1], turn), 3))
        return size, best % 360


@dataclass
class Known:
    """An object of the house as it is."""
    floor: Floor
    obj: dict
    id: str = field(init=False)

    def __post_init__(self):
        self.id, self.kind, self.about = self.obj["id"], self.floor.kind(self.obj), self.floor.kinds.get(self.floor.kind(self.obj), {})
        self.x, self.y = self.floor.at(self.obj)
        self.turn, self.room, self.measured = self.floor.turn_of(self.obj), self.floor.room_of(self.obj), self.floor.size(self.obj)
        self.size = self.measured or [cm / 100 for cm in self.about.get("size", (40, 40))]
        self.box = corners(self.x, self.y, self.size, self.turn)
        self.name = self.obj.get("name") or self.about.get("label") or self.id
        self.storey = self.floor.number
        self.roams = "vacuum" in self.about.get("takes", ())     # it drives around: where it was filmed says nothing

    @property
    def special(self):
        """Whether it matters which of several like it this is."""
        return bool(self.floor.entities(self.obj) or self.obj.get("description") or any(o.get("part_of") == self.id for o in self.floor.items)
                    or self.name.casefold() != str(self.about.get("label", "")).casefold())

    def visible(self):
        """Whether a scan can see such a thing at all: not a plug, a sensor or a strip of light, unless one did before."""
        return not self.roams and (bool(self.obj.get("scanned")) or (max(self.size) >= 0.35 and min(self.size) >= 0.08))

    def in_view(self, clear):
        """Whether the scan had a clear view of its place. A height nobody knows needs the view from the floor to the ceiling."""
        above, tall = self.obj.get("above"), self.obj.get("tall")
        if above is None and not needs_floor(self.floor, self.kind):
            low, high = 0.0, None
        else:
            low = float(above or 0)
            high = low + float(tall or 0.4)
        return clear(self.storey, self.box, low, high) >= IN_VIEW


def between(a, b):
    """Degrees between two directions."""
    return abs((a - b + 180) % 360 - 180)


def away(known, thing):
    return math.hypot(known.x - thing.x, known.y - thing.y) if known.storey == thing.storey else math.inf


def doubt(known, thing, left, may_move=True):
    """How little this looks like the same object; None: it can't be. `left(known)`: whether its place was seen without it."""
    kinds, far = known.floor.kinds, away(known, thing)
    about = kinds[thing.kind]
    if known.kind == thing.kind:
        out = 0.0
    elif known.about.get("like") and known.about["like"] == about.get("like"):
        out = 0.8
    elif known.kind == "other":
        out = 1.0
    else:
        return None
    if known.roams:
        return out
    if far > HERE and (not may_move or known.about.get("group") == "opening" and far > 2 * HERE):
        return None                          # a door doesn't walk: that is another one
    size, turn = thing.as_turned(known.turn)
    out += min(2.5, (1.5 if known.measured else 0.8) * sum(abs(math.log((a + THIN) / (b + THIN))) for a, b in zip(known.size, size)))
    if known.floor.turns(known.obj):
        out += between(turn, known.turn) / 180 * 0.3
    if far <= HERE:
        return out + 0.3 * far
    if far == math.inf:
        out += 1.5
    else:
        room = known.floor.room_of({"position": [thing.x / known.floor.width * 100, thing.y / known.floor.height * 100]})
        out += min(3.0, 0.35 * far) + (0 if room is known.room else 0.5)
    return out + (0 if left(known) else SURE)


def cheapest(costs):
    """The column of each row, so that the sum is the smallest there is (the Hungarian method). At least as many columns as rows."""
    rows, columns = len(costs), len(costs[0]) if costs else 0
    u, v, row_of, came = [0.0] * (rows + 1), [0.0] * (columns + 1), [0] * (columns + 1), [0] * (columns + 1)
    for i in range(1, rows + 1):
        row_of[0], j0 = i, 0
        least, used = [math.inf] * (columns + 1), [False] * (columns + 1)
        while row_of[j0]:
            used[j0], i0, step, j1 = True, row_of[j0], math.inf, 0
            row, lift = costs[i0 - 1], u[i0]
            for j in range(1, columns + 1):
                if used[j]:
                    continue
                cost = row[j - 1] - lift - v[j]
                if cost < least[j]:
                    least[j], came[j] = cost, j0
                if least[j] < step:
                    step, j1 = least[j], j
            for j in range(columns + 1):
                if used[j]:
                    u[row_of[j]] += step
                    v[j] -= step
                else:
                    least[j] -= step
            j0 = j1
        while j0:
            row_of[j0] = row_of[came[j0]]
            j0 = came[j0]
    out = [0] * rows
    for j in range(1, columns + 1):
        if row_of[j]:
            out[row_of[j] - 1] = j - 1
    return out


def pairs(known, things, left, may_move):
    """({index of known: index of thing}, {(known, thing): doubt}) for the best fit of all together."""
    doubts = {}
    for i, k in enumerate(known):
        for j, t in enumerate(things):
            d = doubt(k, t, left, may_move(k))
            if d is not None and d < NEVER:
                doubts[i, j] = d
    rows, cols = sorted({i for i, _ in doubts}), sorted({j for _, j in doubts})
    if not rows:
        return {}, doubts
    table = [[doubts.get((i, j), IMPOSSIBLE) for j in cols] + [NEVER] * len(rows) for i in rows]
    return {rows[r]: cols[c] for r, c in enumerate(cheapest(table)) if c < len(cols)}, doubts


def covers(box, x, y, reach=0.005):
    """Whether a point is on this box, or within `reach` metres of it."""
    return overlap(box, corners(x, y, [2 * reach, 2 * reach], 0))


def area(box):
    (ax, ay), (bx, by), _, (dx, dy) = box
    return math.hypot(bx - ax, by - ay) * math.hypot(dx - ax, dy - ay)
