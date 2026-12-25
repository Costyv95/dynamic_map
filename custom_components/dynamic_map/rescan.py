"""The house is scanned again: what changed, without losing anything (#7749).

A scan is compared with the house as it is and never written over it. compare() answers with a Plan:

    ops        what is clear, as operations of object_ops.py: saved together, taken back together
    questions  what is not, to be asked in one go: {text, about, spots, answers: [{says, ops}]}, the likeliest answer first;
               a question about several things has `each`, so that some of them can be ticked
    changes    every clear change with its reason
    kept       what the scan did not see and why it stays all the same
    left_out   how many scanned things only lay about (`lasting: false` in object_kinds.json)

The rules:
- A thing that is recognized (scan_match.py) keeps its id, name, devices, parts and settings; only its place and size are measured.
- What a person placed or agreed to is moved or taken away only with a yes. All sure moves of such things are one question.
- Not seen is not gone. A thing is gone only if the scan had a clear view of its place and can see such a thing at all;
  what has a device is asked about even then. The parts of a thing that is gone stay.
- What is new gets the "?" of everything no person placed.
- The scan covers the house, or only a floor, a room, one object or one part (Scope). Nothing else can change: checked() refuses it.

Free of Home Assistant imports, so it can be tested.
"""
from __future__ import annotations

import copy
from dataclasses import dataclass, field

from .object_ops import Change
from .object_targets import Targets
from .objects import ObjectError, _inside, room_named
from .rescan_ask import Questions
from .rescan_ops import Placing
from .scan_match import HERE, SURE, Known, Thing, area, away, covers, pairs
from .placing import overlap

BEHIND = 0.15     # metres from a thing where a sensor or a plug may be fixed to it
DOUBTED = 0.5     # a scan less sure than this that a thing is there asks


class Scope:
    """What the scan may change: {} the house, {floor}, {room} or {id}: an object with its parts, or one part."""

    def __init__(self, floors, wanted=None):
        wanted = {k: v for k, v in (wanted or {}).items() if v is not None}
        if len(wanted) > 1 or set(wanted) - {"floor", "room", "id"}:
            raise ObjectError("A scan is of the house, or of one floor, room or id")
        self.targets, self.what = Targets(floors), next(iter(wanted), "house")
        self.floor = self.room = self.one = None
        if self.what == "house":
            self.ids = {o["id"] for f in floors for o in f.items}
        elif self.what == "floor":
            self.floor = self.targets.floor(wanted["floor"])
            self.ids = {o["id"] for o in self.floor.items}
        elif self.what == "room":
            self.floor, self.room = room_named(floors, wanted["room"])
            inside = [o["id"] for o in self.floor.items if (r := self.floor.room_of(o)) and r["id"] == self.room["id"]]
            self.ids = set(self.floor.with_parts(inside))
        else:
            self.floor, self.one = self.targets.one(wanted["id"])
            self.ids = set(self.floor.with_parts([self.one["id"]]))

    def takes(self, thing, boxes):
        """Whether something new here is in it. For one object: a smaller thing on it, so a part of it; `boxes`: where that stood and stands."""
        if self.floor and thing.storey != self.floor.number:
            return False
        if self.room:
            return _inside(thing.x / self.floor.width * 100, thing.y / self.floor.height * 100, self.room["polygon"])
        return not self.one or any(covers(b, thing.x, thing.y) and area(thing.box) < area(b) for b in boxes)


@dataclass
class Plan:
    scan: str
    may_change: set
    ops: list = field(default_factory=list)
    questions: list = field(default_factory=list)
    changes: list = field(default_factory=list)
    kept: list = field(default_factory=list)
    left_out: int = 0

    def answered(self, answers):
        """The operations for {question's number: answer's number, or the ids ticked in `each`}; wholes before their parts."""
        found = []
        for number, answer in sorted(answers.items()):
            q = self.questions[number]
            found += q["answers"][answer]["ops"] if isinstance(answer, int) else [op for e in q["each"] if e["id"] in answer for op in e["ops"]]
        return found


def checked(floors, ops, plan, entity_exists=lambda _id: True):
    """`ops` of the plan done to `floors`, all or none; refused if anything outside what was scanned would change."""
    before = {o["id"]: (f.number, o) for f in copy.deepcopy(floors) for o in f.items if o["id"] not in plan.may_change}
    change = Change(floors, "scan", entity_exists)
    for op in ops:
        change.run(op)
    after = {o["id"]: (f.number, o) for f in floors for o in f.items}
    if other := [o.get("name") or i for i, (_, o) in before.items() if after.get(i) != before[i]]:
        raise ObjectError(f"Outside of what was scanned: {', '.join(other)}. Nothing was changed")
    plan.may_change |= {i for i in after if i in change.touched}      # what it added is its own to change in the next step
    return change


def worth_filming(floors, scope=None):
    """What the next scan should look at closely: [{id, name, floor, room, at, why}]."""
    ids, out = Scope(floors, scope).ids, []
    for f in floors:
        every = [Known(f, o) for o in f.items]
        for k in every:
            seen = k.obj.get("scanned")
            last = max((o.obj["scanned"] for o in every if o.room is k.room and o.obj.get("scanned")), default=None)
            if k.id in ids and k.visible() and (not seen or seen != last):
                out.append({"id": k.id, "name": k.name, "floor": f.number, "room": k.room.get("name") if k.room else None, "at": [round(k.x, 2), round(k.y, 2)],
                            "why": "the last scan did not see it" if seen else "no scan has seen it yet"})
    return out


def compare(floors, found, clear, scan, scope=None, origins=None):
    """The Plan for what a scan `found`: dicts as Thing.read takes them, lined up with the house.

    clear(floor, box, low, high): the share of that place the scan saw well, 0 to 1; high None: up to the ceiling.
    scan: its time as a text; origins: who said what last, by object (object_log.py)."""
    return _Rescan(floors, found, clear, scan, Scope(floors, scope), origins or {}).plan()


def depth(known):
    """0 for what stands on its own, 1 for its parts, 2 for theirs."""
    n, obj = 0, known.obj
    while (obj := known.floor.find(obj.get("part_of"))) and n < 20:
        n += 1
    return n


class _Rescan:
    def __init__(self, floors, found, clear, scan, scope, origins):
        kinds = floors[0].kinds
        every = [Thing.read(t, kinds) for t in found]
        self.things = [t for t in every if kinds[t.kind].get("lasting", True)]
        self.scope, self.result = scope, Plan(scan, scope.ids, left_out=len(every) - len(self.things))
        self.known = sorted((Known(f, o) for f in floors for o in f.items), key=depth)   # wholes before their parts
        self.by_id, self.seen_empty = {k.id: k for k in self.known}, {k.id: k.in_view(clear) for k in self.known}
        matched, doubts = pairs(self.known, self.things, self.left, lambda k: k.id in scope.ids)
        self.at = {self.known[i].id: self.things[j] for i, j in matched.items() if self.known[i].id in scope.ids}
        self.doubts = {(self.known[i].id, id(self.things[j])): d for (i, j), d in doubts.items()}
        used, one = {id(self.things[j]) for j in matched.values()}, self.by_id[scope.one["id"]] if scope.one else None
        boxes = [one.box, *([self.at[one.id].box] if one.id in self.at else [])] if one else []
        self.extra = [t for t in self.things if id(t) not in used and scope.takes(t, boxes)]
        self.missing = [k for k in self.known if k.id in scope.ids and k.id not in self.at]
        self.outside = [k for i, k in enumerate(self.known) if k.id not in scope.ids and i not in matched]
        self.ops = Placing(self.by_id, self.at, origins, scan)
        self.ask = Questions(self.ops, self.by_id, depth)
        if one:       # what is on it is its part, unless it may be gone or another one itself
            self.ops.whole = one.id if self.recognized(one) else one.obj.get("part_of")
        self.ops.gone = {k.id for k in self.missing if self.gone(k) and not self.ops.persons(k) and not k.floor.entities(k.obj)}

    def left(self, known):
        return self.seen_empty[known.id]

    def gone(self, known):
        """Whether the scan would have seen it, had it still been there."""
        return known.visible() and self.left(known) and not self.ops.carrier(known)

    def tell(self, what, known, why):
        self.result.changes.append({"what": what, "id": known.id, "name": known.name, "why": why})

    # --- the verdicts --------------------------------------------------------------------

    def plan(self):
        out, moves, fixes = self.result, [], []
        self.swaps()
        for k in self.known:
            if self.recognized(k):
                self.loose(k, self.at[k.id])
        for k in self.known:
            if self.recognized(k):
                self.found(k, self.at[k.id], moves, fixes)
            elif k.id in self.at and k.id not in self.ask.about:
                self.ask.same_or_another(k, self.at[k.id], self.left(k))
            elif k in self.missing:
                self.not_seen(k)
        for t in self.extra:
            self.new(t)
        self.ask.several(moves, "stand elsewhere now", "Move them on the map?")
        self.ask.several(fixes, "stand a little differently than on the map", "Use the measured places?")
        out.questions = sorted(self.ask.asked, key=lambda q: q["depth"])     # so that an answer about a part comes after its whole's
        return out

    def recognized(self, k):
        return k.id in self.at and k.id not in self.ask.about and self.doubts[k.id, id(self.at[k.id])] < SURE

    def found(self, k, t, moves, fixes):
        whole, (how, why, ops) = self.ops.asked_whole(k), self.ops.change(k, t)
        if whole:                                   # it goes where the thing it belongs to goes
            for answer in whole.home:
                answer["ops"] += ops
            k.home, ops = whole.home, []
        elif ops and self.ops.persons(k):
            item = {"id": k.id, "says": f"{k.name}: {why}", "ops": ops}
            (moves if how == "moved" else fixes).append(item)
            k.home, ops = [item], []
        elif ops:
            self.tell(how, k, why)
        self.result.ops += [*ops, *self.ops.facts(k, t)]

    def swaps(self):
        """Things that moved and could as well be each other: ask, where it matters which is which."""
        moved = [k for k in self.known if k.id in self.at and not k.roams and away(k, self.at[k.id]) > HERE]
        gone = [k for k in self.missing if self.gone(k)]
        for k in moved:
            others = [(o, self.at[o.id]) for o in moved if o is not k] + [(o, None) for o in gone] + [(None, t) for t in self.extra]
            best = min((s for o, t in others if (s := self._swap(k, o, t))), key=lambda s: s[0], default=None)
            if best and k.id not in self.ask.about:
                self.ask.which(k, self.at[k.id], *best[1:])
                self.missing = [m for m in self.missing if m is not best[1]]
                self.extra = [t for t in self.extra if t is not best[2]]

    def _swap(self, k, other, t):
        """(how much more doubt the other way round has, other, t) when that is little."""
        if not (k.special or other and other.special) or other and other.id in self.ask.about:
            return None
        d, mine = lambda o, thing: self.doubts.get((o.id, id(thing))), self.at[k.id]
        now = [d(k, mine), d(other, t) if other and t else 0]
        then = [d(k, t) if t else 0, d(other, mine) if other else 0]
        if None in then or sum(then) - sum(now) >= 0.5 or max(now) >= SURE:
            return None
        return sum(then) - sum(now), other, t

    def loose(self, k, t):
        """What lay on a thing that moved or hung behind it, belongs to nothing and is too small for a scan: did it go along?"""
        on_it = [o for o in self.missing if not o.obj.get("part_of") and not o.visible() and not o.roams and o.floor is k.floor
                 and float(o.obj.get("above") or 0) < 1.5 and covers(k.box, o.x, o.y, BEHIND) and not covers(t.box, o.x, o.y)]
        if on_it and away(k, t) > 0.3:
            self.ask.along(k, t, on_it)
            self.missing = [o for o in self.missing if o not in on_it]

    def not_seen(self, k):
        whole = self.ops.carrier(k)
        why = (f"it goes along with {whole.name}" if whole else "it drives around" if k.roams else "a scan can't see such a small thing" if not k.visible()
               else "its place was not in view" if not self.left(k) else None)
        if why:
            self.result.kept.append({"id": k.id, "name": k.name, "why": why})
        elif k.id in self.ops.gone:
            self.tell("gone", k, "its place was in clear view and empty")
            if k.obj.get("part_of") not in self.ops.gone:     # else it goes with that
                self.result.ops += self.ops.remove(k)
        else:
            instead = next((t for t in self.extra if t.storey == k.storey and overlap(k.box, t.box) and k.floor.drawn(k.obj)
                            and k.floor.kinds[t.kind]["group"] == k.about.get("group")), None)
            self.extra = [t for t in self.extra if t is not instead]
            self.ask.gone(k, instead)

    def new(self, t):
        label, op = self.ask.label(t), self.ops.add(t)
        if t.sure < DOUBTED:
            return self.ask.really(t, label, op)
        near = [k for k in self.outside if k.kind == t.kind]
        why = f"it may be {near[0].name}, which stands outside of what was scanned" if near else "nothing on the map fits it"
        self.result.ops.append(op)
        self.result.changes.append({"what": "new", "id": None, "name": label, "why": why})
        return None
