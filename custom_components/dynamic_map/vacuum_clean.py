"""dynamic_map.clean_area (#8832): a robot vacuum cleans the part of the floor somebody described.

vacuum_area.py finds the place on the house map as it is now, vacuum_align.py says where that is for the robot.
The robot's map is read fresh each time. What it looked like at the last clean is kept: when its rooms or its
zero point changed since, nothing is cleaned, the two maps are lined up anew and the answer says so. When they
do not line up, or the place is not on the robot's map or is a no-go zone, nothing is cleaned either.
With dry_run the robot stays where it is and the answer has the area and a picture of it.
"""
from __future__ import annotations

import asyncio
import logging
import os

import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall, SupportsResponse
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import config_validation as cv, entity_registry as er
from homeassistant.helpers.storage import Store

from . import roborock_maps, storage
from .const import DATA_DIR, DOMAIN
from .object_targets import Several, Targets
from .objects import ObjectError
from .pickup_picture import draw_area
from .vacuum_align import Align, fit
from .vacuum_area import WHERE, find_area

_LOGGER = logging.getLogger(__name__)
RUNNING, OFFLINE = ("cleaning", "returning", "paused"), ("unavailable", "unknown")
MOVED = 0.25             # metres: a robot's map that shifted more than this is another map
KNOWN, CLOSED = 0.5, 0.7  # the share of the area that must be on the robot's map, and that may be in no-go zones
READ, STOP, START = 25, 10, 8   # seconds
CLEAN = vol.Schema({
    vol.Required("entity_id"): cv.entity_id, **{vol.Optional(k): cv.string for k in ("near", "other", "room")},
    vol.Optional("where"): vol.In(WHERE), vol.Optional("reach"): vol.All(vol.Coerce(float), vol.Range(min=0.2, max=3)),
    vol.Optional("repeat", default=1): vol.All(vol.Coerce(int), vol.Range(min=1, max=3)), vol.Optional("dry_run", default=False): cv.boolean})


def share(zones, boxes, step=100):
    """How much of the zones lies in the boxes, both [x0, y0, x1, y1] in millimetres."""
    spots = [(x, y) for x0, y0, x1, y1 in zones for x in range(x0 + step // 2, x1, step) for y in range(y0 + step // 2, y1, step)]
    inside = sum(any(a <= x <= c and b <= y <= d for a, b, c, d in boxes) for x, y in spots)
    return inside / len(spots) if spots else 0.0


def which(err: Several):
    names = [f"the {name} in the {where}" for name, where in err.each[:6]]
    return f"Which one: {', '.join(names[:-1])} or {names[-1]}?"


class VacuumCleaner:
    def __init__(self, hass: HomeAssistant, objects):
        self.hass, self.objects = hass, objects
        self.store, self.kept, self.busy = Store(hass, 1, f"{DOMAIN}.vacuum_align"), None, asyncio.Lock()

    def async_start(self):
        self.hass.services.async_register(DOMAIN, "clean_area", self.async_clean, CLEAN, supports_response=SupportsResponse.OPTIONAL)

    async def async_clean(self, call: ServiceCall):
        async with self.busy:
            try:
                return await self._clean(call)
            except Several as err:
                raise ServiceValidationError(which(err)) from err
            except ObjectError as err:
                text = str(err)
                raise ServiceValidationError(f"{text[0].upper()}{text[1:]}") from err

    async def _clean(self, call):
        asked, vacuum, dry = call.data, call.data["entity_id"], call.data["dry_run"]
        name = self._ready(vacuum)
        robot, seen = await self._read(vacuum, name, dry)
        floors, _ = await self.objects.async_floors()
        run = self.hass.async_add_executor_job
        align = await run(fit, seen.rooms, floors)
        floor = next(f for f in floors if f.number == align.floor)
        wanted = {k: asked.get(k) for k in ("near", "other", "room", "where", "reach")}
        try:
            area = await run(lambda: find_area(Targets([floor]), **wanted))
        except Several:
            raise
        except ObjectError as err:
            raise await self._elsewhere(floors, floor, wanted, name, err) from err
        zones = [align.zone(r) for r in area.rects]
        wrong = await self._changed(robot.key, align, floor, seen.rooms, keep=not dry) or self._refused(zones, seen, area, name)
        out = {"area": area.said, "square_metres": round(area.square_metres, 1), "rects": area.rects, "zones": zones, "fit_error": align.error}
        if dry:
            return {**out, "started": False, "ready": not wrong, **({"why_not": wrong} if wrong else {}), "picture": await self._picture(robot.key, floor, area)}
        if wrong:
            raise ServiceValidationError(wrong)
        return {**out, **await self._send(vacuum, name, [[*z, asked["repeat"]] for z in zones], call.context)}

    # --- the robot ------------------------------------------------------------------

    def _ready(self, vacuum):
        state = self.hass.states.get(vacuum)
        if state is None or state.state in OFFLINE:
            raise ObjectError(f"{state.name if state else vacuum} is offline right now")
        return state.name

    async def _read(self, vacuum, name, dry):
        """(the robot's map, what is on it), read from the robot now; a dry run may do with the last one."""
        entry = er.async_get(self.hass).async_get(vacuum)
        find = lambda: roborock_maps.active(self.hass, entry.unique_id) if entry else None
        if robot := find():
            try:
                async with asyncio.timeout(READ):
                    await robot.coordinator.update_map()
            except (HomeAssistantError, TimeoutError, AttributeError) as err:
                _LOGGER.warning("The map of %s could not be read: %s", vacuum, err)
                robot = robot if dry else None
            else:
                robot = find()
        seen = await self.hass.async_add_executor_job(roborock_maps.snapshot, robot) if robot else None
        if seen is None:
            raise ObjectError(f"I can't read {name}'s map right now")
        return robot, seen

    async def _changed(self, key, align, floor, rooms, keep):
        """Why the robot's map is not the one of the last clean, or None; the new one is kept, so the next request may go."""
        if self.kept is None:
            self.kept = await self.store.async_load() or {}
        names, was = {k: r.get("name") for k, r in rooms.items()}, self.kept.get(key)
        why = None
        if was and was["rooms"] != names:
            why = "its rooms are not the same"
        elif was and (moved := align.moved(Align.from_dict(was["align"]), floor)) > MOVED:
            why = "it is on another floor" if align.floor != was["align"]["floor"] else f"it shifted by {moved:.1f} metres"
        if keep and (why or not was):
            self.kept[key] = {"rooms": names, "align": align.as_dict()}
            await self.store.async_save(self.kept)
        return why and (f"The robot's map changed since the last time: {why}. I did not start. "
                        f"The two maps are lined up again, to within {max(1, round(align.error * 100))} centimetres, so ask again if that is right")

    def _refused(self, zones, seen, area, name):
        if share(zones, [(r["x0"] - 100, r["y0"] - 100, r["x1"] + 100, r["y1"] + 100) for r in seen.rooms.values()]) < KNOWN:
            return f"{name}'s map has no floor there ({area.said})"
        if share(zones, seen.closed) > CLOSED:
            return f"There is a no-go zone in {name}'s app where you want it cleaned ({area.said})"
        return None

    async def _elsewhere(self, floors, floor, wanted, name, err):
        """A better reason when what was asked for is on a floor the robot is not on."""
        try:
            there = (await self.hass.async_add_executor_job(lambda: find_area(Targets([f for f in floors if f is not floor]), **wanted))).floor
        except ObjectError:
            return err
        return ObjectError(f"that is on {there.name}, and {name} is on {floor.name}")

    async def _send(self, vacuum, name, zones, context):
        """End what it is doing, start the zones, and say whether it was seen to start."""
        running = self.hass.states.get(vacuum).state in RUNNING
        if running:
            await self._call(vacuum, "stop", {}, context)
            if not await self._until(vacuum, lambda s: s not in RUNNING, STOP):
                raise ObjectError(f"{name} did not stop its current run, so I did not start")
        await self._call(vacuum, "send_command", {"command": "app_zoned_clean", "params": zones}, context)
        started = await self._until(vacuum, lambda s: s == "cleaning", START)
        _LOGGER.info("%s cleans the zones %s", vacuum, zones)
        return {"started": started, "stopped_first": running}

    async def _call(self, vacuum, service, data, context):
        await self.hass.services.async_call("vacuum", service, {"entity_id": vacuum, **data}, blocking=True, context=context)

    async def _until(self, vacuum, fits, seconds):
        for _ in range(seconds * 2):
            state = self.hass.states.get(vacuum)
            if state and fits(state.state):
                return True
            await asyncio.sleep(0.5)
        return False

    # --- the picture ----------------------------------------------------------------

    async def _picture(self, key, floor, area):
        """Where a signed-in browser or phone finds the picture of the area; None without one."""
        media, run = self.hass.config.media_dirs.get("local"), self.hass.async_add_executor_job
        drawn = await run(draw_area, self.hass.config.path(DATA_DIR), floor, area.rects) if media else None
        return await run(storage.write_media, os.path.join(media, DOMAIN), f"area_{key}.jpg", drawn) if drawn else None
