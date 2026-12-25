"""The questions a rescan leaves (rescan.py), each with answers that say what is then done. The likeliest answer is the first."""
from __future__ import annotations


NAMED = 6     # things a question names in its text; all of them are in `each`


def _answer(says, *ops):
    return {"says": says, "ops": [op for part in ops for op in part]}


def _low(label):
    """As it is written inside a sentence: a floor lamp, a TV."""
    return label if label[:2].isupper() else label[:1].lower() + label[1:]


def _a(label):
    return f"{'an' if label[:1].lower() in 'aeio' else 'a'} {_low(label)}"


class Questions:
    def __init__(self, ops, known, depth):
        self.ops, self.known, self.depth, self.asked, self.about = ops, known, depth, [], set()

    def add(self, text, about, spots, answers, **more):
        """`spots`: {letter: a Thing or a Known}, for the picture. Their answers take in the parts that ride along."""
        self.about |= {k.id for k in about}
        for k in about:
            k.home = answers
        places = {letter: {"floor": s.storey, "at": [round(s.x, 2), round(s.y, 2)]} for letter, s in spots.items()}
        self.asked.append({"text": text, "about": [k.id for k in about], "spots": places, "answers": answers, "depth": min(map(self.depth, about), default=0), **more})

    def _where(self, k):
        return f" in {k.room['name']}" if k.room and k.room.get("name") else ""

    def label(self, t):
        return t.name or self.ops.kinds[t.kind]["label"]

    def same_or_another(self, k, t, left):
        same = _answer("The same one, now at B", self.ops.settle(k, t))
        new = _answer("Another one; the old one is gone", self.ops.remove(k), [self.ops.add(t)])
        both = _answer("Another one; the old one is still there", [self.ops.add(t)])
        text = f"{k.name}{self._where(k)} stood at A. Is the {_low(self.label(t))} at B the same one?"
        self.add(text, [k], {"A": k, "B": t}, [same, new, both] if left else [both, same, new])

    def which(self, k, mine, other, theirs):
        """`k` was recognized at `mine`, but could as well be at `theirs`, or `other` could be at `mine`."""
        def way(a, b):     # a: what stands at `mine`, b: at `theirs`
            ops = [self.ops.settle(a, mine) if a else [self.ops.add(mine)]]
            if theirs:
                ops.append(self.ops.settle(b, theirs) if b else [self.ops.add(theirs)])
            return ops
        spots = {"A": mine, **({"B": theirs} if theirs else {})}
        if other and theirs:
            says = f"{k.name} at A, {other.name} at B", f"{other.name} at A, {k.name} at B"
            text = f"{k.name} and {other.name} both moved. Which one stands where?"
        elif other:
            says = f"{k.name}", f"{other.name}"
            text = f"{k.name} and {other.name} both left their places, and only one was seen again, at A. Which one is it? The other stays on the map where it was."
        else:
            says = "At A; the one at B is new", "At B; the one at A is new"
            text = f"{k.name} moved. Where does it stand now?"
        self.add(text, [k, *([other] if other else [])], spots, [_answer(says[0], *way(k, other)), _answer(says[1], *way(other, k))])

    def gone(self, k, instead):
        still = _answer("It is still there")
        if not instead:
            text = f"{k.name}{self._where(k)} was not seen, though its place was in clear view. What happened to it?"
            self.add(text, [k], {"A": k}, [_answer("It is gone", self.ops.remove(k)), still, _answer("It was moved: I will put it in its place on the map")])
            return
        new, label = [self.ops.add(instead)], self.label(instead)
        became = [{"do": "replace", "id": k.id, "kind": instead.kind}, *self.ops.settle(k, instead)]
        self.add(f"There is {_a(label)} where {k.name} was{self._where(k)}. Did it take its place?", [k], {"A": instead},
                 [_answer(f"Yes; its name and devices go to the {_low(label)}", became),
                  _answer(f"{k.name} is gone, and the {_low(label)} is a new thing", self.ops.remove(k), new),
                  _answer("Both are there", new)])

    def along(self, k, now, things):
        ops = []
        for o in things:
            x, y = self.ops.taken_along(k, now, o)
            ops.append({"do": "move", "id": o.id, "to": [round(x, 3), round(y, 3)]})
        one, names = len(things) == 1, ", ".join(o.name for o in things)
        self.add(f"{k.name} moved. Did what was on it go along: {names}?", things, {"A": k, "B": now},
                 [_answer("Yes, it went along" if one else "Yes, all went along", ops), _answer("No, it stayed" if one else "No, they stayed")],
                 **({} if one else {"each": [{"id": o.id, "says": o.name, "ops": [op]} for o, op in zip(things, ops)]}))

    def really(self, t, label, op):
        self.add(f"The scan is not sure: is there {_a(label)} at A?", [], {"A": t}, [_answer("Yes", [op]), _answer("No")])

    def several(self, items, what, ask):
        """One question for all sure moves of what a person placed."""
        if not items:
            return
        said = "; ".join(i["says"] for i in items[:NAMED]) + (f"; and {len(items) - NAMED} more" if len(items) > NAMED else "")
        text = (f"{len(items)} things you placed {what}. {ask} {said}" if len(items) > 1
                else f"Something you placed {what.replace('stand ', 'stands ', 1)}. {ask.replace('them', 'it').replace('places', 'place')} {said}")
        spots = {str(n): self.ops.at[i["id"]] for n, i in enumerate(items, 1)}
        self.add(text, [self.known[i["id"]] for i in items], spots, [_answer("Yes", *(i["ops"] for i in items)), _answer("No, leave the map as it is")], each=items)
        self.asked[-1]["depth"] = -1     # their parts may be in other questions
