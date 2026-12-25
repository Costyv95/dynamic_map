"""dynamic_map.save: the one way an editor saves the house (#7665).

The same call from every host: Home Assistant's panel, the house app's page and
Portal. It names the version each file was read at, so two edits at once never
overwrite each other. An admin may call it, or a user id listed in
`dynamic_map: house_writers:` (the house app's and Portal's, which check the person first).
"""
from __future__ import annotations

import logging

import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall, SupportsResponse
from homeassistant.exceptions import ServiceValidationError, Unauthorized
from homeassistant.helpers import config_validation as cv

from . import storage
from .const import DOMAIN
from .house_link import HouseError

_LOGGER = logging.getLogger(__name__)

SCHEMA = vol.Schema({
    vol.Required("files"): dict,            # {name: content, or None to delete}
    vol.Required("base"): dict,             # {name: sha256 as read, or None when there was no file}
    vol.Optional("by"): cv.string,          # who, when the caller speaks for a person
})


async def check_writer(hass: HomeAssistant, call: ServiceCall, writers) -> str:
    """The writer's name; Unauthorized unless an admin or one of `writers` (user ids)."""
    uid = call.context.user_id
    user = await hass.auth.async_get_user(uid) if uid else None
    if user is None or not (user.is_admin or uid in writers):
        _LOGGER.warning("%s.%s refused for user %s", DOMAIN, call.service, uid or "(none)")
        raise Unauthorized(context=call.context)
    return user.name or uid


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
        by = f"{call.data['by']} ({user})" if "by" in call.data else user
        try:
            return {"files": await hass.data[DOMAIN]["house"].async_save(files, by=by, base=base)}
        except HouseError as err:
            raise ServiceValidationError(str(err)) from err

    hass.services.async_register(DOMAIN, "save", save, SCHEMA, supports_response=SupportsResponse.OPTIONAL)
