"""The editor's services (#7665).

dynamic_map.save: the one way an editor saves the house.

The same call from every host: Home Assistant's panel, the house app's page and
Portal. It names the version each file was read at, so two edits at once never
overwrite each other. An admin may call it, or a user id listed in
`dynamic_map: house_writers:` (the house app's and Portal's, which check the person first).

dynamic_map.list_entities: what the editor offers to pick from, for a host whose
page is shown only some entities (Portal). Names and areas, no states; same callers.

dynamic_map.scan_pass: lets a phone send one recording of the house (#7842); same callers.
"""
from __future__ import annotations

import logging

import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall, SupportsResponse
from homeassistant.exceptions import ServiceValidationError, Unauthorized
from homeassistant.helpers import area_registry as ar, config_validation as cv, device_registry as dr, entity_registry as er

from . import storage
from .const import DOMAIN
from .house_link import HouseError

_LOGGER = logging.getLogger(__name__)

SCHEMA = vol.Schema({
    vol.Required("files"): dict,            # {name: content, or None to delete}
    vol.Required("base"): dict,             # {name: sha256 as read, or None when there was no file}
    vol.Optional("by"): cv.string,          # who, when the caller speaks for a person
})


SCAN_PASS = vol.Schema({
    vol.Required("floor"): vol.All(vol.Coerce(int), vol.Range(min=0, max=20)),
    vol.Optional("by"): cv.string,
})


def entity_list(hass: HomeAssistant) -> dict:
    """Every entity with a state (the area is its own, else its device's), and every area; by id and by name."""
    entities, devices = er.async_get(hass), dr.async_get(hass)

    def area(entity_id):
        entry = entities.async_get(entity_id)
        if entry is None or entry.area_id or not entry.device_id:
            return entry and entry.area_id
        device = devices.async_get(entry.device_id)
        return device and device.area_id

    return {
        "entities": [{"id": s.entity_id, "name": s.name, "area": area(s.entity_id)}
                     for s in sorted(hass.states.async_all(), key=lambda s: s.entity_id)],
        "areas": sorted(({"id": a.id, "name": a.name} for a in ar.async_get(hass).async_list_areas()), key=lambda a: a["name"]),
    }


async def writer(hass: HomeAssistant, uid, writers) -> str | None:
    """The name of user `uid` when they may write: an admin, or one of `writers` (user ids)."""
    user = await hass.auth.async_get_user(uid) if uid else None
    return (user.name or uid) if user and (user.is_admin or uid in writers) else None


async def check_writer(hass: HomeAssistant, call: ServiceCall, writers) -> str:
    """The writer's name, or Unauthorized."""
    uid = call.context.user_id
    name = await writer(hass, uid, writers)
    if name is None:
        _LOGGER.warning("%s.%s refused for user %s", DOMAIN, call.service, uid or "(none)")
        raise Unauthorized(context=call.context)
    return name


def named(call: ServiceCall, user: str) -> str:
    """Who asks: the person the caller speaks for, and the caller."""
    return f"{call.data['by']} ({user})" if "by" in call.data else user


def async_setup(hass: HomeAssistant, writers) -> None:
    writers = frozenset(writers or ())

    async def save(call: ServiceCall):
        user = await check_writer(hass, call, writers)
        files, base = call.data["files"], call.data["base"]
        for name, content in files.items():
            if name not in base:
                raise ServiceValidationError(f"Say which version of {name} this edit is based on")
            if not storage.is_data_file(name) or (content is not None and not storage.validate_save_content(name, content)):
                raise ServiceValidationError(f"{name} is not a house file, or its content has the wrong shape")
        by = named(call, user)
        try:
            return {"files": await hass.data[DOMAIN]["house"].async_save(files, by=by, base=base)}
        except HouseError as err:
            raise ServiceValidationError(str(err)) from err

    hass.services.async_register(DOMAIN, "save", save, SCHEMA, supports_response=SupportsResponse.OPTIONAL)

    async def list_entities(call: ServiceCall):
        await check_writer(hass, call, writers)
        return entity_list(hass)

    hass.services.async_register(DOMAIN, "list_entities", list_entities, vol.Schema({}), supports_response=SupportsResponse.ONLY)

    async def scan_pass(call: ServiceCall):
        user = await check_writer(hass, call, writers)
        try:
            return await hass.data[DOMAIN]["house"].async_scan_pass(call.data["floor"], named(call, user))
        except HouseError as err:
            raise ServiceValidationError(str(err)) from err

    hass.services.async_register(DOMAIN, "scan_pass", scan_pass, SCAN_PASS, supports_response=SupportsResponse.ONLY)
