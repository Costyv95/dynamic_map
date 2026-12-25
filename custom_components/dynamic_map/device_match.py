"""Which thing on the map a new Home Assistant device is (#7746). A rule in code; device_pickup.py acts on it.

What counts, for each object of a kind that can be this device:
    kind     the device's words (name, model, maker) against the kind's `words` in object_kinds.json,
             and what it does (light, media_player, ...) against what the kind `takes`
    room     the area the device was given; without one, where its Bluetooth is heard the strongest
    name     words the device's and the object's names share
    device   an object with a device that is still there is taken: it is only asked about, never linked by itself

One free object well ahead of all others is linked; anything else is asked, with a new object as one of the answers.
Every verdict says why. Free of Home Assistant imports, so it can be tested.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

# What a device is for, the most telling first. Buttons, events and settings are no reason to be on the map.
DOMAINS = ("vacuum", "climate", "lock", "cover", "valve", "fan", "media_player", "light", "camera", "switch",
           "humidifier", "water_heater", "lawn_mower", "siren", "binary_sensor", "sensor")
USUAL = {"light": "ceiling_light", "switch": "plug", "media_player": "speaker", "cover": "window", "binary_sensor": "sensor", "climate": "air_conditioner"}
MEASURES = ("temperature", "humidity", "moisture", "motion", "occupancy", "presence", "door", "window", "opening", "illuminance",
            "carbon_dioxide", "pm25", "smoke", "gas", "vibration")
OPENINGS = ("door", "window", "opening", "garage_door")
SAME_WORD = {"light", "lights", "lamp", "sensor", "smart", "device", "new", "the", "object", "room", "of", "sweden", "home"}   # in many names, so no sign
SURE, AHEAD, MOST = 6, 3, 5   # points one object needs, its lead on the next, and how many are asked about


@dataclass
class Device:
    id: str
    name: str
    entities: list            # [{"entity_id", "device_class"?, "main"?}], without settings, diagnostics and hidden ones
    maker: str = ""
    model: str = ""
    area: str | None = None   # area id
    heard: str | None = None  # the area whose Bluetooth receiver hears it the strongest


@dataclass
class Verdict:
    do: str                   # link, ask or nothing
    why: str
    entities: list = field(default_factory=list)   # what an object would show, the main one first
    candidates: list = field(default_factory=list)  # [{"id", "name", "kind", "floor", "room", "taken", "points", "why"}]
    kind: str | None = None   # the kind a new object would have
    room: str | None = None   # and the name of its room


def words(text):
    return re.findall(r"[^\W_]+", str(text or "").casefold())


def _says(text, word):
    """Whether the words of `text` say `word`; its last one may go on as a number or a plural (OLED83G2, lightstrips)."""
    said, want = words(text), words(word)
    same = lambda a, b: re.fullmatch(re.escape(b) + r"(s|\d.*)?", a)
    return any(all(same(a, b) for a, b in zip(said[i:], want)) for i in range(len(said) - len(want) + 1))


def shown(device):
    """(its domain, the entities an object of it shows), or (None, []) for a device that is no thing in the house."""
    by = {}
    for e in device.entities:
        by.setdefault(e["entity_id"].split(".")[0], []).append(e)
    for domain in DOMAINS:
        found = by.get(domain, [])
        if domain in ("sensor", "binary_sensor"):
            found = sorted((e for e in found if e.get("device_class") in MEASURES), key=lambda e: MEASURES.index(e["device_class"]))
            if found:
                more = [e for e in by.get("sensor", []) if e.get("device_class") in MEASURES[:3] and e not in found]
                return domain, [e["entity_id"] for e in (found + more)[:3]]
        elif domain == "switch" and not any(e.get("main") for e in found):
            continue   # settings of something else: "permit join", "alarm sound"
        elif found:
            return domain, [min(found, key=lambda e: (not e.get("main"), len(e["entity_id"])))["entity_id"]]
    return None, []


def kind_points(device, domain, kinds):
    """{kind: (points, why)} for the kinds this device can be."""
    text, out = f"{device.name} {device.model} {device.maker}", {}
    classes = {e.get("device_class") for e in device.entities}
    said = {k for k, about in kinds.items() if domain in about.get("takes", ()) and any(_says(text, w) for w in about.get("words", ()))}
    if domain == "binary_sensor" and classes & set(OPENINGS):
        said |= {"door", "double_door"} if "door" in classes else {"window"} if "window" in classes else {"door", "double_door", "window"}
    for kind, about in kinds.items():
        takes = about.get("takes", ())
        if domain not in takes:
            continue
        if kind in said:
            out[kind] = 4, f"its name or model fits a {about['label'].lower()}"
        elif about["group"] == "device" and takes[0] == domain or (domain == "binary_sensor" and kind == "sensor"):
            out[kind] = (1 if said else 2), f"a {about['label'].lower()} can be a {domain.replace('_', ' ')}"
        elif about["group"] == "device" and domain == "switch":
            out[kind] = 1, f"a {about['label'].lower()} can be on a switch"
    return out


def match(device, floors, alive=lambda _entity: True):
    """The Verdict for one device. `floors`: objects.Floor; `alive`: whether an entity is still in Home Assistant."""
    domain, entities = shown(device)
    if not entities:
        return Verdict("nothing", "It has nothing to show on the map")
    own = {e["entity_id"] for e in device.entities}
    if holder := next((o for f in floors for o in f.items if own & set(f.entities(o))), None):
        return Verdict("nothing", f"It is already {holder.get('name') or holder['id']}")
    kinds = floors[0].kinds if floors else {}
    fits, area = kind_points(device, domain, kinds), device.area or device.heard
    rooms = [r for f in floors for r in f.rooms]
    room = next((r for r in rooms if area and r.get("area_id") == area), None)
    place = {w for r in rooms for w in words(r.get("name"))}
    called = set(words(device.name)) - SAME_WORD - place
    found = []
    for f in floors:
        for o in f.items:
            if f.kind(o) not in fits:
                continue
            points, why = fits[f.kind(o)]
            why, here, same = [why], f.room_of(o), called & set(words(o.get("name")))
            if room and here is not room:
                if not same:
                    continue
                points -= 3
                why.append(f"but it stands in {here.get('name') if here else 'no room'}")
            elif room:
                points += 3 if device.area else 1
                why.append(f"both are in {room.get('name')}" if device.area else f"its Bluetooth is the strongest in {room.get('name')}")
            if same or words(o.get("name")) == words(device.name):
                points += 3 * min(2, len(same) or 1)
                why.append(f"both are called {' '.join(sorted(same)) or device.name}")
            taken = any(alive(e) for e in f.entities(o))
            found.append({"id": o["id"], "name": o.get("name") or kinds[f.kind(o)]["label"], "kind": f.kind(o), "floor": f.number,
                          "room": here.get("name") if here else None, "taken": taken, "points": points - (3 if taken else 0), "why": ", ".join(why)})
    found.sort(key=lambda c: (-c["points"], c["taken"], c["id"]))
    free = [c for c in found if not c["taken"]]
    if len(found) == 1 and free and not room and [k for k in fits if fits[k][0] == 4] == [free[0]["kind"]]:
        free[0]["points"] += 2
        free[0]["why"] += ", and it is the only one in the house"
    best = max(fits, key=lambda k: (fits[k][0], k == USUAL.get(domain), -list(kinds).index(k)), default=None)
    verdict = dict(entities=entities, candidates=found[:MOST], kind=best, room=room.get("name") if room else None)
    if free and free[0] is found[0] and free[0]["points"] >= SURE and (len(found) == 1 or free[0]["points"] - found[1]["points"] >= AHEAD):
        return Verdict("link", free[0]["why"], **verdict)
    if best is None:
        return Verdict("nothing", "No kind of thing on the map fits it")
    return Verdict("ask", f"{len(free)} things on the map could be it" if len(free) > 1 else "One thing on the map may be it" if free
                   else f"Nothing free on the map{' in ' + room['name'] if room else ''} could be it", **verdict)
