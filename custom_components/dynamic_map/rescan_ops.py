"""The operations of object_ops.py that bring the map to what a scan measured (rescan.py)."""
from __future__ import annotations

from .placing import overlap, rotate
from .scan_match import HERE, away, between

EXACT = (0.05, 5, 0.05)     # metres, degrees and share of the size under which nothing changed: a scan is no better
DRAWN = (0.3, 15, 0.2)      # and what a person who draws by eye may be off, so it did not move in the house


class Placing:
    """`at`: {id: the Thing it was recognized as}. `gone`: ids the scan surely misses, taken away without a question.
    `whole`: the id of what everything new is a part of, when only one object was scanned."""

    def __init__(self, known, at, origins, scan):
        self.known, self.at, self.origins, self.scan, self.gone, self.whole = known, at, origins, scan, set(), None
        self.kinds = next(iter(known.values())).floor.kinds if known else {}

    def persons(self, k):
        """Whether a person placed it or agreed to where it is, or did so with a part of it, which would go along."""
        return (not (k.obj.get("unconfirmed") and k.obj.get("source") in ("agent", "scan"))
                or self.origins.get(k.id, {}).get("place", {}).get("how") == "hand"
                or any(self.persons(p) for p in self.known.values() if p.obj.get("part_of") == k.id))

    def wholes(self, k):
        """What it is a part of, and that of, the closest first."""
        out = []
        while (k := self.known.get(k.obj.get("part_of"))) and k not in out:
            out.append(k)
        return out

    def asked_whole(self, k):
        """The closest thing it belongs to whose move waits for an answer: a part only moves after that."""
        return next((w for w in self.wholes(k) if isinstance(getattr(w, "home", None), list)), None)

    def carrier(self, k):
        """The thing it is a part of that was moved, so that its own old place says nothing."""
        return next((w for w in self.wholes(k) if w.id in self.at and self.measure(w, self.at[w.id], EXACT)[1]), None)

    @staticmethod
    def measure(k, t, limits):
        """(the size and turn it was seen with, what is different by more than the limits)."""
        size, turn = t.as_turned(k.turn)
        off = max(abs(a / b - 1) if abs(a - b) > EXACT[0] else 0 for a, b in zip(size, k.size))
        different = [] if k.roams else [what for what, by, limit in (
            ("place", away(k, t), limits[0]), ("turn", between(turn, k.turn) if k.floor.turns(k.obj) else 0, limits[1]),
            ("size", off if k.measured else 0, limits[2])) if by > limit]
        return (size, turn), different

    def change(self, k, t):
        """(moved, adjusted or None; what is different in words; the operations for that)."""
        whole = self.carrier(k)
        (size, turn), different = self.measure(k, t, (0, 0, EXACT[2]) if whole else EXACT)
        if whole and "place" not in different and not k.roams:
            different.append("place")        # it was carried along: put it back where it was seen
        ops = self._ops(k, t, size, turn, different)
        if not different:
            return None, "", ops
        said = {"place": f"moved {away(k, t):.1f} m" if t.storey == k.storey else f"is on {self._floor(t)} now",
                "turn": f"turned by {between(turn, k.turn):.0f}°", "size": f"measures {size[0]:.2f} by {size[1]:.2f} m"}
        big = self.measure(k, t, DRAWN)[1] if self.persons(k) else different
        return ("moved" if big else "adjusted"), ", ".join(said[d] for d in different), ops

    def _floor(self, t):
        return next((k.floor.name for k in self.known.values() if k.storey == t.storey), f"floor {t.storey}")

    def _ops(self, k, t, size, turn, different):
        ops = []
        if "place" in different:
            whole = self.known.get(k.obj.get("part_of"))
            if whole and self._left(k, whole, t):
                ops.append({"do": "attach", "id": k.id, "part_of": None})
            ops.append({"do": "move", "id": k.id, "to": [round(t.x, 3), round(t.y, 3)], **({"to_floor": t.storey} if t.storey != k.storey else {})})
        if "turn" in different or ("place" in different and self.carrier(k) and k.floor.turns(k.obj)):
            ops.append({"do": "turn", "id": k.id, "to": round(turn, 1)})
        if "size" in different:
            ops.append({"do": "resize", "id": k.id, "size": [round(s, 3) for s in size]})
        return ops

    def facts(self, k, t):
        """What nobody knew yet and the scan measured: no person's word stands against it. And that it was seen."""
        up = 0 if t.above is None or k.obj.get("above") is not None else t.above
        tall = None if t.tall is None or k.obj.get("tall") is not None else round(t.tall, 3)
        size = None if k.measured else [round(s, 3) for s in t.as_turned(k.turn)[0]]
        return [*([{"do": "move", "id": k.id, "up": round(up, 3)}] if up > EXACT[0] and not k.roams else []),
                *([{"do": "resize", "id": k.id, **({"size": size} if size else {}), **({"tall": tall} if tall else {})}] if size or tall else []),
                {"do": "seen", "id": k.id, "scan": self.scan}]

    def _left(self, k, whole, t):
        """Whether a part no longer stands with what it was a part of."""
        now = self.at.get(whole.id) or whole
        if t.storey != now.storey:
            return True
        x, y = self.taken_along(whole, now, k)
        return ((x - t.x) ** 2 + (y - t.y) ** 2) ** 0.5 > HERE and not overlap(now.box, t.box)

    @staticmethod
    def taken_along(k, now, other):
        """Where `other` would stand, had it gone along with `k`."""
        turn = now.as_turned(k.turn)[1] if hasattr(now, "as_turned") else now.turn
        x, y = rotate(other.x, other.y, k.x, k.y, turn - k.turn)
        return x + now.x - k.x, y + now.y - k.y

    def settle(self, k, t):
        """It is that thing: everything as measured."""
        return [*self.change(k, t)[2], *self.facts(k, t)]

    def remove(self, k):
        """Without what belongs to it: that stays where it is."""
        going = {k.id, *self.gone}
        stay = [p for p in self.known.values() if p.id not in going and p.obj.get("part_of") in going and any(w is k for w in self.wholes(p))]
        return [*({"do": "attach", "id": p.id, "part_of": None} for p in stay), {"do": "remove", "id": k.id}]

    def add(self, t):
        about = self.kinds[t.kind]
        return {"do": "add", "kind": t.kind, "floor": t.storey, "at": [round(t.x, 3), round(t.y, 3)], "size": [round(s, 3) for s in t.size], "scan": self.scan,
                **({"turn": round(t.turn, 1)} if about["group"] in ("furniture", "opening") else {}), **({"name": t.name} if t.name else {}),
                **{key: round(getattr(t, key), 3) for key in ("above", "tall") if getattr(t, key) is not None},
                **({"part_of": self.whole} if self.whole else {})}
