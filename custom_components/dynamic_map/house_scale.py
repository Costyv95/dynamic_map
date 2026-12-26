"""Whether the map's metres are real ones, told by the things in the house (#7749).

A kitchen counter is 60 cm deep, a bathtub 1.70 m long, whoever made them (`standard` in object_kinds.json). So every
such thing says how much too large or too small it is drawn. One of them proves little, all of them together a lot:

    told(sizes, kinds) -> Told, or None when too few things have a standard size
        sizes       {"id", "name", "kind", "size": [width, depth]} each, in metres: of the map, or of what a scan found
    Told.stretch    how many of these metres one real metre is, as Fit.stretch of scan_fit.py
    Told.give       how far off that may be, as a share
    Told.odd        the things that do not fit the rest, so drawn wrong or unusual: {id, name, side, is, usual}, true metres

    agree(told, measured)   whether a scanned room (Fit.stretch) says the same
    best(told, measured)    the stretch to correct the map by; refused when the two contradict each other: ask, don't correct

Free of Home Assistant imports, so it can be tested.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

LEAST = 4           # things it takes: a single odd bathtub must not resize a house
ODD = 0.16          # a thing this much larger or smaller than the others say is left out
SCAN_GIVE = 0.01    # what a phone's depth camera is off over a room


@dataclass
class Told:
    stretch: float
    give: float
    by: list                                    # the names of the things that say so
    odd: list = field(default_factory=list)

    @property
    def true_scale(self):
        return abs(math.log(self.stretch)) <= max(0.03, 2 * self.give)


def _votes(things, kinds):
    """[(thing, side, how much too large as a logarithm, how far that may be off)]"""
    out = []
    for t in things:
        width, depth, give = kinds.get(t["kind"], {}).get("standard") or (None, None, 0)
        size = t.get("size")
        for side, usual in enumerate((width, depth)):
            if usual and size and size[side] > 0:
                out.append((t, side, math.log(size[side] / (usual / 100)), give / 100))
    return out


def _middle(votes):
    """The value with as much weight on either side: a few wrong ones do not move it."""
    votes = sorted(votes, key=lambda v: v[2])
    half, so_far = sum(1 / v[3] for v in votes) / 2, 0.0
    for v in votes:
        so_far += 1 / v[3]
        if so_far >= half:
            return v[2]
    return 0.0


def told(things, kinds):
    votes = _votes(things, kinds)
    if not votes:
        return None
    middle = _middle(votes)
    good = [v for v in votes if abs(v[2] - middle) <= ODD]
    names = list(dict.fromkeys(v[0]["id"] for v in good))
    if len(names) < LEAST:
        return None
    weight = sum(v[3] ** -2 for v in good)
    mean = sum(v[2] * v[3] ** -2 for v in good) / weight
    spread = math.sqrt(sum((v[2] - mean) ** 2 * v[3] ** -2 for v in good) / weight)
    by = {v[0]["id"]: v[0].get("name") or v[0]["kind"] for v in good}
    odd = [{"id": t["id"], "name": t.get("name") or t["kind"], "side": ("width", "depth")[side],
            "is": round(t["size"][side] / math.exp(mean), 2), "usual": round(t["size"][side] / math.exp(off), 2)}
           for t, side, off, _ in votes if abs(off - middle) > ODD]
    return Told(math.exp(mean), max(spread, 0.02) / math.sqrt(len(names)), list(by.values()), odd)


def of_house(floors):
    """What all floors together say: they stand on each other, so one scale is wrong for all alike."""
    return told([{"id": o["id"], "name": o.get("name"), "kind": f.kind(o), "size": f.size(o)} for f in floors for o in f.items if f.drawn(o)], floors[0].kinds) if floors else None


def agree(by_things, measured):
    return abs(math.log(by_things.stretch / measured)) <= max(0.03, 3 * math.hypot(by_things.give, SCAN_GIVE))


def best(by_things, measured=None):
    """The stretch to correct the map by: a scanned room's when there is one, the things check it. ValueError when they contradict each other."""
    if by_things and measured and not agree(by_things, measured):
        raise ValueError(f"The scan says {measured:.2f}, the things in the house {by_things.stretch:.2f}")
    if not (by_things or measured):
        raise ValueError("Too few things of a standard size, and no scanned room")
    return measured or by_things.stretch
