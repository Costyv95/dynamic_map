"""What happens with a device that is new in Home Assistant (#7746): linked with a word about it, or asked about.

device_match.py says which thing on the map it is. A clear one is linked at once, marked as unconfirmed,
and a message offers Undo. Anything else is one question with the likely things, a new one, or none as
answers; at most OPEN questions are on somebody's phone at a time, the others wait in line. What nobody
answered stays in `waiting` for the map and the agents. Nothing is written but by this rule and by answers.

Free of Home Assistant imports, so it can be tested; device_pickup.py hears of devices and sends the messages.
"""
from __future__ import annotations

from .device_match import match

OPEN = 3
NEW, NONE, OK, UNDO = "new", "none", "ok", "undo"
RULE = "Dynamic Map's new-device rule"


class NewDevices:
    """`data` is what is kept over restarts: {"known": [device ids], "waiting": {device id: entry}}, or None at first.

    `house` gives: device(id) -> Device or None; await floors(); alive(entity); await apply(changes, by) -> the objects changed;
    await tell(device id, title, text, buttons, marks) and await quiet(device id); await keep(data).
    """

    def __init__(self, house, data=None):
        self.house, self.first = house, not data
        self.known, self.waiting = set((data or {}).get("known", ())), dict((data or {}).get("waiting", {}))

    async def _keep(self):
        await self.house.keep({"known": sorted(self.known), "waiting": self.waiting})

    async def present(self, ids):
        """The devices there are at the start; returns those that came while nobody looked. The first time all are old."""
        ids, first, self.first = set(ids), self.first, False
        new = set() if first else ids - self.known
        self.known = ids if first else self.known & ids
        for gone in set(self.waiting) - ids:
            del self.waiting[gone]
        await self._keep()
        return sorted(new)

    async def removed(self, device_id):
        """Its thing stays on the map, free for another device (objects without a living entity count as free)."""
        self.known.discard(device_id)
        if self.waiting.pop(device_id, None):
            await self.house.quiet(device_id)
        await self._keep()

    def undecided(self, device_id):
        """Whether another look may still change something: it is new, or its question is open."""
        return device_id not in self.known or "linked" not in self.waiting.get(device_id, {"linked": 1})

    async def look(self, device_id, last=True):
        """Decide about one device. `last`: no later look comes, so having nothing to show is final."""
        device = self.house.device(device_id)
        verdict = device and match(device, await self.house.floors(), self.house.alive)
        if not verdict or verdict.do == "nothing":
            if last or not device:
                self.known.add(device_id)
            if self.waiting.pop(device_id, None):
                await self.house.quiet(device_id)
            return await self._next()
        self.known.add(device_id)
        entry = {"name": device.name, "entities": verdict.entities, "kind": verdict.kind, "room": verdict.room, "why": verdict.why, "candidates": verdict.candidates}
        if verdict.do == "link":
            best = verdict.candidates[0]
            await self._link(best["id"], verdict.entities, RULE, verdict.why)
            self.waiting[device_id] = {**entry, "linked": best["id"], "sent": True}
            await self._keep()
            return await self.house.tell(device_id, f"New on the map: {device.name}", f"Linked to {self._called(best)}: {verdict.why}.", [(OK, "Right"), (UNDO, "Undo")], [best])
        self.waiting[device_id] = {**entry, "sent": self.waiting.get(device_id, {}).get("sent", False)}
        await self._next(again=device_id)

    async def checked(self):
        """The map was saved: a device somebody linked or agreed to there needs no answer; one taken off its thing is asked about."""
        if not self.waiting:
            return
        on = {e: o for f in await self.house.floors() for o in f.items for e in f.entities(o)}
        settled = []
        for device_id, entry in list(self.waiting.items()):
            thing = on.get(entry["entities"][0])
            if thing and not ("linked" in entry and (thing.get("matched") or {}).get("unconfirmed")):
                del self.waiting[device_id]
                await self.house.quiet(device_id)
            elif thing or "linked" not in entry:
                continue
            else:
                self._ask_after_all(device_id)
            settled.append(device_id)
        if settled:
            await self._next()

    def _ask_after_all(self, device_id):
        self.waiting[device_id] = {**{k: v for k, v in self.waiting[device_id].items() if k != "linked"}, "sent": False}

    @staticmethod
    def _called(c, within=None):
        """Its name, with its room unless that is `within`, the room everybody knows is meant."""
        return f"{c['name'].strip()} in {c['room']}" if c.get("room") and c["room"] != within else c["name"].strip()

    async def _link(self, oid, entities, by, why=None):
        ops = [{"do": "link", "id": oid, "entity_id": e} for e in entities]
        if why:
            ops[0]["why"] = why
        return await self.house.apply(ops, by)

    # --- asking ----------------------------------------------------------------

    def buttons(self, entry):
        """[(answer, label)]: the free things, a new one, the things that already have a device, not on the map."""
        letter = {c["id"]: chr(65 + i) for i, c in enumerate(entry["candidates"])}
        thing = lambda c: (c["id"], f"{letter[c['id']]}: {'part of ' if c['taken'] else ''}{self._called(c, entry.get('room'))}")
        label = (entry.get("kind") or "thing").replace("_", " ")
        new = [(NEW, f"A new {label} in {entry['room']}" if label != "other" else f"Something new in {entry['room']}")] if entry.get("room") and entry.get("kind") else []
        some = entry["candidates"]
        return [*(thing(c) for c in some if not c["taken"]), *new, *(thing(c) for c in some if c["taken"]), (NONE, "Not on the map")]

    async def _next(self, again=None):
        """Send what may be sent: the oldest first, OPEN at a time; `again` is sent anew when it already was."""
        on_phone = sum(1 for e in self.waiting.values() if e["sent"] and "linked" not in e)
        for device_id, entry in list(self.waiting.items()):
            if "linked" in entry or (entry["sent"] and device_id != again) or (not entry["sent"] and on_phone >= OPEN):
                continue
            on_phone += not entry["sent"]
            entry["sent"] = True
            text = "Which thing on the map is it?" if entry["candidates"] else "It is not on the map yet."
            if not entry.get("room"):
                text += " It has no room: give it one in Home Assistant, or tell Niffty where it is."
            await self.house.tell(device_id, f"New device: {entry['name']}", text, self.buttons(entry), entry["candidates"])
        await self._keep()

    async def answer(self, device_id, choice, by):
        """What a person said; KeyError for a question that is no longer open, ValueError for an answer it does not have."""
        entry = self.waiting[device_id]
        if "linked" in entry:
            if choice not in (OK, UNDO):
                raise ValueError(f"The answer is {OK} or {UNDO}")
            if choice == OK:
                await self.house.apply([{"do": "confirm", "id": entry["linked"]}], by)
            else:
                await self.house.apply([{"do": "unlink", "id": entry["linked"], "entity_id": e} for e in entry["entities"]], by)
                self._ask_after_all(device_id)
                return await self._next()
        elif choice not in (known := dict(self.buttons(entry))):
            raise ValueError(f"The answer is one of {', '.join(known)}")
        elif choice == NEW:
            first, *more = entry["entities"]
            made = await self.house.apply([{"do": "add", "kind": entry["kind"], "name": entry["name"], "place": {"room": entry["room"], "tight": True}, "entity_id": first}], by)
            if more:
                await self._link(made[0]["id"], more, by)
        elif choice != NONE:
            await self._link(choice, entry["entities"], by)
        del self.waiting[device_id]
        await self.house.quiet(device_id)
        await self._next()


def not_connected(floors, alive):
    """Things that look like a device and have none: [description], for a person or an agent to connect."""
    return [f.describe(o) for f in floors for o in f.items
            if f.kinds.get(f.kind(o), {}).get("group") == "device" and not any(alive(e) for e in f.entities(o))]
