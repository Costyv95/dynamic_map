"""The things in the house, for every agent (#7744): objects.py and object_ops.py as Home Assistant services.

dynamic_map.list_objects            what is where, in metres; open to any signed-in user, like the files
dynamic_map.change_objects          a list of operations, saved together or not at all
dynamic_map.object_history          who changed what, newest first
dynamic_map.undo_object_change      takes one save back, for all its objects or for one
dynamic_map.house_scale             whether the map's metres are real ones, told by its things; corrects them when asked

Writing needs an admin or a user of `dynamic_map: shortcut_writers:` (house_service.check_writer).
"""
from __future__ import annotations

import hashlib
import json
import logging
import os

import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall, SupportsResponse
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv, entity_registry as er

from . import house_scale, storage
from .const import DATA_DIR, DOMAIN
from .house_link import HouseConflict, HouseError
from .house_service import check_writer
from .object_ops import Change
from .objects import Floor, ObjectError, load_kinds, search
from .placing import beside

_LOGGER = logging.getLogger(__name__)
NEIGHBOURS_FOR = 12   # a list of up to this many objects also says what stands beside each

LIST = vol.Schema({vol.Optional("floor"): vol.Coerce(int), **{vol.Optional(k): cv.string for k in ("room", "kind", "name", "entity_id", "id")}})
CHANGE = vol.Schema({vol.Required("changes"): vol.All(cv.ensure_list, [dict], vol.Length(min=1, max=200)),
                     vol.Optional("how", default="agent"): vol.In(["agent", "scan", "hand"]), vol.Optional("by"): cv.string,
                     vol.Optional("own_only", default=False): cv.boolean})
HISTORY = vol.Schema({vol.Optional("id"): cv.string, vol.Optional("limit", default=20): vol.All(vol.Coerce(int), vol.Range(min=1, max=500))})
UNDO = vol.Schema({vol.Required("revision"): vol.Coerce(int), vol.Optional("id"): cv.string, vol.Optional("by"): cv.string})


SCALE = vol.Schema({vol.Optional("correct", default=False): cv.boolean, vol.Optional("by"): cv.string,
                    vol.Optional("measured"): vol.All(vol.Coerce(float), vol.Range(min=0.2, max=5))})


def _read(data_dir, name):
    """(a file's content, its sha256), or (None, None) without that file."""
    try:
        with open(os.path.join(data_dir, name), "rb") as fh:
            data = fh.read()
    except FileNotFoundError:
        return None, None
    return json.loads(data), hashlib.sha256(data).hexdigest()


def read_floors(data_dir, kinds):
    """(the floors, {shortcuts file: sha256 as read, or None when there is none})."""
    floors, base = [], {}
    for n in storage.discover_floors(data_dir):
        items, base[f"shortcuts_floor{n}.json"] = _read(data_dir, f"shortcuts_floor{n}.json")
        floors.append(Floor(n, items or [], _read(data_dir, f"rooms_floor{n}.json")[0], _read(data_dir, f"config_floor{n}.json")[0], kinds))
    return floors, base


def read_configs(data_dir):
    """({config file: content}, {config file: sha256 as read})"""
    every = {(name := f"config_floor{n}.json"): _read(data_dir, name) for n in storage.discover_floors(data_dir)}
    return {n: c for n, (c, _) in every.items() if c}, {n: sha for n, (_, sha) in every.items()}


def with_neighbours(floors, described, ids):
    """`described` with what stands next to each of `ids`, so that places can be told in words."""
    on = {f.number: f for f in floors}
    for d in described:
        if d["id"] in ids:
            d["beside"] = beside(on[d["floor"]], on[d["floor"]].find(d["id"]))
    return described


class ObjectServices:
    def __init__(self, hass: HomeAssistant, writers):
        self.hass, self.writers, self.kinds = hass, frozenset(writers or ()), None

    def async_start(self):
        reg = self.hass.services.async_register
        reg(DOMAIN, "list_objects", self.async_list, LIST, supports_response=SupportsResponse.ONLY)
        reg(DOMAIN, "change_objects", self.async_change, CHANGE, supports_response=SupportsResponse.OPTIONAL)
        reg(DOMAIN, "object_history", self.async_history, HISTORY, supports_response=SupportsResponse.ONLY)
        reg(DOMAIN, "house_scale", self.async_scale, SCALE, supports_response=SupportsResponse.OPTIONAL)
        reg(DOMAIN, "undo_object_change", self.async_undo, UNDO, supports_response=SupportsResponse.OPTIONAL)

    @property
    def house(self):
        return self.hass.data[DOMAIN]["house"]

    async def async_floors(self):
        run = self.hass.async_add_executor_job
        try:
            self.kinds = self.kinds or await run(load_kinds)
            return await run(read_floors, self.hass.config.path(DATA_DIR), self.kinds)
        except (OSError, ValueError) as err:
            raise ServiceValidationError(f"The house's files can't be read: {err}") from err

    async def _who(self, call):
        user = await check_writer(self.hass, call, self.writers)
        return f"{call.data['by']} ({user})" if "by" in call.data else user

    async def async_list(self, call: ServiceCall):
        floors, _ = await self.async_floors()
        asked = {k: v for k, v in call.data.items() if k != "id"}
        try:
            found = search(floors, oid=call.data.get("id"), **asked)
        except ObjectError as err:
            raise ServiceValidationError(str(err)) from err
        if len(found) <= NEIGHBOURS_FOR:
            with_neighbours(floors, found, [d["id"] for d in found])
        return {"objects": found, "floors": [{"floor": f.number, "name": f.name, "size": [round(f.width, 1), round(f.height, 1)],
                                              "rooms": [r.get("name") for r in f.rooms]} for f in floors]}

    def exists(self, eid):
        """A disabled entity has no state and is there all the same."""
        return self.hass.states.get(eid) is not None or er.async_get(self.hass).async_get(eid) is not None

    async def async_change(self, call: ServiceCall):
        try:
            return await self.async_apply(call.data["changes"], await self._who(call), call.data["how"], call.data.get("own_only", False))
        except (ObjectError, HouseError) as err:
            raise ServiceValidationError(str(err)) from err

    async def async_apply(self, changes, by, how="agent", own_only=False):
        """Run the operations and save them together; ObjectError or HouseError when nothing was changed."""
        for last in (False, True):   # once more on the fresh files when somebody saved in between
            floors, base = await self.async_floors()
            was = {f.number: json.dumps(f.items) for f in floors}
            change = Change(floors, how, self.exists, own_only)
            for op in changes:
                change.run(op)
            files = {f"shortcuts_floor{f.number}.json": f.items for f in floors if json.dumps(f.items) != was[f.number]}
            try:
                if files:
                    await self.house.async_save(files, by=by, base={n: base[n] for n in files}, how=how)
                break
            except HouseConflict:
                if last:
                    raise
        _LOGGER.info("%s changed %s", by, ", ".join(change.touched) if files else "nothing")
        left = {d["id"]: d for d in with_neighbours(floors, search(floors), change.touched)}
        return {"objects": [left[i] for i in change.touched if i in left], "removed": [i for i in change.touched if i not in left],
                "revision": self.house.revision}

    async def async_history(self, call: ServiceCall):
        try:
            return await self.house.async_object_changes(call.data.get("id"), call.data["limit"])
        except HouseError as err:
            raise ServiceValidationError(str(err)) from err

    async def async_undo(self, call: ServiceCall):
        by = await self._who(call)
        try:
            return await self.house.async_undo(call.data["revision"], call.data.get("id"), by)
        except HouseError as err:
            raise ServiceValidationError(str(err)) from err

    async def async_scale(self, call: ServiceCall):
        """What the things say of the map's scale, and with `correct` all floors' scale put right in one save: things keep their place on the drawing."""
        who = await self._who(call) if call.data["correct"] else None
        floors, _ = await self.async_floors()
        found, measured = house_scale.of_house(floors), call.data.get("measured")
        out = {"stretch": round(found.stretch, 4), "give": round(found.give, 4), "true": found.true_scale, "told_by": found.by, "odd": found.odd} if found else {"told_by": []}
        if not who:
            return out
        try:
            factor = 1 / house_scale.best(found, measured)
            configs, base = await self.hass.async_add_executor_job(read_configs, self.hass.config.path(DATA_DIR))
            files = {name: {**config, "metres_per_unit": round(config["metres_per_unit"] * factor, 6)} for name, config in configs.items() if config.get("metres_per_unit")}
            await self.house.async_save(files, by=who, base={n: base[n] for n in files}, how="scan" if measured else "agent")
        except (ValueError, HouseError) as err:
            raise ServiceValidationError(str(err)) from err
        return {**out, "corrected_by": round(factor, 4), "revision": self.house.revision}
