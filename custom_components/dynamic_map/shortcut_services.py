"""Services that read and change one map shortcut at a time (#4873).

list_shortcuts and get_shortcut are open to any logged-in user: the files are
already readable through /dynamic_map_data. save_shortcut and delete_shortcut
need an admin, or a user named in `dynamic_map: shortcut_writers:`, so a
non-admin agent (Niffty Core) can edit without an admin token. A call without
a user (automation, system) is refused too: these writes always name a user.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os

import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall, SupportsResponse
from homeassistant.exceptions import ServiceValidationError, Unauthorized
from homeassistant.helpers import config_validation as cv

from . import shortcut_edit as se
from . import storage
from .const import DATA_DIR, DOMAIN
from .house_link import HouseConflict, HouseError

_LOGGER = logging.getLogger(__name__)

FLOOR = vol.All(vol.Coerce(int), vol.Range(min=0))
LIST_SCHEMA = vol.Schema({vol.Required("floor"): FLOOR})
ONE_SCHEMA = vol.Schema({vol.Required("floor"): FLOOR, vol.Required("id"): cv.string})
SAVE_SCHEMA = vol.Schema({vol.Required("floor"): FLOOR, vol.Required("shortcut"): dict})


def _read_list(path):
    """(the file's list, its sha256); ([], None) when there is no file."""
    if not os.path.exists(path):
        return [], None
    with open(path, "rb") as fh:
        data = fh.read()
    content = json.loads(data)
    return content if isinstance(content, list) else [], hashlib.sha256(data).hexdigest()


class ShortcutServices:
    """Registers the four services; one lock per floor around read-modify-write."""

    def __init__(self, hass: HomeAssistant, writers):
        self.hass = hass
        self.writers = frozenset(writers or ())
        self.locks: dict[int, asyncio.Lock] = {}

    def async_start(self):
        reg = self.hass.services.async_register
        reg(DOMAIN, "list_shortcuts", self.async_list, LIST_SCHEMA,
            supports_response=SupportsResponse.ONLY)
        reg(DOMAIN, "get_shortcut", self.async_get, ONE_SCHEMA,
            supports_response=SupportsResponse.ONLY)
        reg(DOMAIN, "save_shortcut", self.async_save, SAVE_SCHEMA,
            supports_response=SupportsResponse.OPTIONAL)
        reg(DOMAIN, "delete_shortcut", self.async_delete, ONE_SCHEMA,
            supports_response=SupportsResponse.OPTIONAL)

    # --- helpers -------------------------------------------------------------

    @property
    def data_dir(self):
        return self.hass.config.path(DATA_DIR)

    def _path(self, kind: str, floor: int) -> str:
        return os.path.join(self.data_dir, f"{kind}_floor{floor}.json")

    async def _load(self, floor: int) -> tuple[list[dict], str | None]:
        floors = await self.hass.async_add_executor_job(storage.discover_floors, self.data_dir)
        if floor not in floors:
            raise ServiceValidationError(f"No floor {floor} (floors: {floors})")
        try:
            return await self.hass.async_add_executor_job(_read_list, self._path("shortcuts", floor))
        except (OSError, ValueError) as err:
            raise ServiceValidationError(f"Can't read shortcuts for floor {floor}: {err}") from err

    async def _room_ids(self, floor: int) -> set[str]:
        try:
            rooms, _ = await self.hass.async_add_executor_job(_read_list, self._path("rooms", floor))
        except (OSError, ValueError):
            return set()
        return {r["id"] for r in rooms if isinstance(r, dict) and isinstance(r.get("id"), str)}

    async def _check_writer(self, call: ServiceCall, what: str) -> str:
        """The writer's name; Unauthorized for anyone else."""
        uid = call.context.user_id
        user = await self.hass.auth.async_get_user(uid) if uid else None
        if user is None or not (user.is_admin or uid in self.writers):
            _LOGGER.warning("dynamic_map.%s refused for user %s", what, uid or "(none)")
            raise Unauthorized(context=call.context)
        return user.name or uid

    async def _edit(self, floor: int, by: str, change):
        """Save change(items) -> (new items, result) for one floor and return the result.

        Redone once on the fresh list when an editor saved the floor in between.
        """
        name = f"shortcuts_floor{floor}.json"
        async with self.locks.setdefault(floor, asyncio.Lock()):
            for last in (False, True):
                items, sha = await self._load(floor)
                try:
                    items, result = change(items)
                    if not storage.validate_save_content(name, items):
                        raise ServiceValidationError(f"Content has the wrong shape for {name}")
                    await self.hass.data[DOMAIN]["house"].async_save(
                        {name: items}, by=by, base={name: sha} if sha else None)
                    return result
                except HouseConflict as err:
                    if last:
                        raise ServiceValidationError(str(err)) from err
                except (se.ShortcutError, HouseError) as err:
                    raise ServiceValidationError(str(err)) from err

    # --- services --------------------------------------------------------------

    async def async_list(self, call: ServiceCall):
        floor = call.data["floor"]
        return {"floor": floor, "shortcuts": se.summarize((await self._load(floor))[0])}

    async def async_get(self, call: ServiceCall):
        try:
            return {"shortcut": se.find((await self._load(call.data["floor"]))[0], call.data["id"])}
        except se.ShortcutError as err:
            raise ServiceValidationError(str(err)) from err

    async def async_save(self, call: ServiceCall):
        by = await self._check_writer(call, "save_shortcut")
        floor = call.data["floor"]
        rooms = await self._room_ids(floor)

        def change(items):
            items, saved, created = se.upsert(
                items, call.data["shortcut"], rooms, lambda eid: self.hass.states.get(eid) is not None)
            return items, (saved, created)

        saved, created = await self._edit(floor, by, change)
        _LOGGER.info("dynamic_map: %s shortcut %s on floor %s (%s)",
                     "added" if created else "changed", saved["id"], floor, by)
        return {"shortcut": saved, "created": created}

    async def async_delete(self, call: ServiceCall):
        by = await self._check_writer(call, "delete_shortcut")
        floor = call.data["floor"]
        removed = await self._edit(floor, by, lambda items: se.delete(items, call.data["id"]))
        _LOGGER.info("dynamic_map: deleted shortcut %s on floor %s (%s)", removed["id"], floor, by)
        return {"deleted": removed}
