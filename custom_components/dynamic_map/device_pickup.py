"""Hears of new devices in Home Assistant and brings them to the map (#7746): new_devices.py decides, this connects it.

dynamic_map.new_devices       what is waiting for an answer, and the things on the map without a device
dynamic_map.answer_device     answer for one: an object's id, new, none; ok or undo after a link

Phones in `dynamic_map: ask:` get the messages; an answer counts from an admin or one of `house_writers`.
"""
from __future__ import annotations

import asyncio
import logging
import os

import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall, SupportsResponse, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import config_validation as cv, device_registry as dr, entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.storage import Store

from . import storage
from .const import DATA_DIR, DOMAIN
from .data_feed import SIGNAL
from .device_match import Device
from .house_link import HouseError
from .house_service import check_writer, named, writer
from .new_devices import NewDevices, not_connected
from .objects import ObjectError
from .pickup_picture import draw

_LOGGER = logging.getLogger(__name__)

SETTLE = (180, 900)      # seconds after it was added: named and given a room by then; the second look for slow ones
AGAIN = 20               # after its room or name changed
AFTER_START = 120
PRESSED = "mobile_app_notification_action"
SKIP = {"mobile_app", "browser_mod", "bermuda", "hacs", "hassio", "bluetooth"}   # phones, browsers and Home Assistant itself
ANSWER = vol.Schema({vol.Required("device_id"): cv.string, vol.Required("answer"): cv.string, vol.Optional("by"): cv.string})


class DevicePickup:
    def __init__(self, hass: HomeAssistant, objects, phones, writers):
        self.hass, self.objects, self.phones, self.writers = hass, objects, list(phones or ()), frozenset(writers or ())
        self.store, self.timers, self.devices = Store(hass, 1, f"{DOMAIN}.new_devices"), {}, None
        self.busy = asyncio.Lock()   # one look or answer at a time

    @callback
    def async_start(self):
        @callback
        def started(_hass):
            async_call_later(self.hass, AFTER_START, self._begin)

        if self.phones:
            async_at_started(self.hass, started)

    async def _begin(self, _now):
        self.devices = NewDevices(self, await self.store.async_load())
        for device_id in await self.devices.present(d.id for d in dr.async_get(self.hass).devices):
            self._look_in(device_id, 0)
        self.hass.bus.async_listen(dr.EVENT_DEVICE_REGISTRY_UPDATED, self._registry)
        self.hass.bus.async_listen(PRESSED, self._pressed)
        async_dispatcher_connect(self.hass, SIGNAL, self._saved)
        reg = self.hass.services.async_register
        reg(DOMAIN, "new_devices", self._list, vol.Schema({}), supports_response=SupportsResponse.ONLY)
        reg(DOMAIN, "answer_device", self._answer, ANSWER)

    # --- hearing of devices -------------------------------------------------------

    async def _registry(self, event):
        device_id, action = event.data["device_id"], event.data["action"]
        if action == "remove":
            self._stop(device_id)
            async with self.busy:
                await self.devices.removed(device_id)
        elif action == "create":
            self._look_in(device_id, SETTLE[0])
        elif {"area_id", "name_by_user"} & set(event.data.get("changes", ())) and self.devices.undecided(device_id):
            self._look_in(device_id, AGAIN)

    async def _saved(self, _revision, filename):
        if filename.startswith("shortcuts_floor"):
            async with self.busy:
                await self.devices.checked()

    def _stop(self, device_id):
        if stop := self.timers.pop(device_id, None):
            stop()

    def _look_in(self, device_id, seconds, last=False):
        async def look(_now):
            self.timers.pop(device_id, None)
            try:
                async with self.busy:
                    await self.devices.look(device_id, last)
            except (HomeAssistantError, HouseError, ObjectError) as err:
                _LOGGER.warning("New device %s is not on the map: %s", device_id, err)
            if not last and device_id not in self.devices.known:
                self._look_in(device_id, SETTLE[1], last=True)

        self._stop(device_id)
        self.timers[device_id] = async_call_later(self.hass, seconds, look)

    # --- what new_devices.py asks for ------------------------------------------------

    def device(self, device_id):
        entry = dr.async_get(self.hass).async_get(device_id)
        found = [e for e in er.async_entries_for_device(er.async_get(self.hass), device_id)] if entry else []
        if entry is None or entry.entry_type is dr.DeviceEntryType.SERVICE or (found and all(e.platform in SKIP for e in found)):
            return None
        return Device(device_id, entry.name_by_user or entry.name or "New device",
                      [{"entity_id": e.entity_id, "device_class": e.device_class or e.original_device_class, "main": e.original_name is None}
                       for e in found if e.entity_category is None and e.hidden_by is None],
                      entry.manufacturer or "", entry.model or "", entry.area_id, None if entry.area_id else self._heard(entry))

    def _heard(self, entry):
        """The area of the Bluetooth receiver that hears it the strongest."""
        address = next((a for kind, a in entry.connections if kind == dr.CONNECTION_BLUETOOTH), None)
        if address is None or "bluetooth" not in self.hass.config.components:
            return None
        from homeassistant.components import bluetooth

        heard = bluetooth.async_scanner_devices_by_address(self.hass, address.upper(), connectable=False)
        for by in sorted(heard, key=lambda h: h.advertisement.rssi, reverse=True):
            receiver = dr.async_get(self.hass).async_get_device(connections={(dr.CONNECTION_BLUETOOTH, by.scanner.source)})
            if receiver and receiver.area_id:
                return receiver.area_id
        return None

    async def floors(self):
        return (await self.objects.async_floors())[0]

    def alive(self, entity_id):
        return self.objects.exists(entity_id)

    async def apply(self, changes, by):
        return (await self.objects.async_apply(changes, by))["objects"]

    async def keep(self, data):
        await self.store.async_save(data)

    async def quiet(self, device_id):
        await self._send({"message": "clear_notification", "data": {"tag": self._tag(device_id)}})

    async def tell(self, device_id, title, text, buttons, marks):
        data = {"tag": self._tag(device_id), "actions": [{"action": f"{DOMAIN}|{device_id}|{answer}", "title": label} for answer, label in buttons]}
        if picture := await self._picture(device_id, marks):
            data["image"] = picture
        await self._send({"title": title, "message": text, "data": data})

    @staticmethod
    def _tag(device_id):
        return f"{DOMAIN}_{device_id}"

    async def _picture(self, device_id, marks):
        """Where the phone's app fetches the picture, signed in as its user; None without one."""
        media, run = self.hass.config.media_dirs.get("local"), self.hass.async_add_executor_job
        drawn = await run(draw, self.hass.config.path(DATA_DIR), await self.floors(), marks) if media else None
        if not drawn:
            return None
        folder = os.path.join(media, DOMAIN)
        try:
            await run(lambda: os.makedirs(folder, exist_ok=True))
            await run(storage.write_bytes_atomic, os.path.join(folder, f"{device_id}.jpg"), drawn)
        except OSError as err:
            _LOGGER.warning("No picture with the question about %s: %s", device_id, err)
            return None
        return f"/media/local/{DOMAIN}/{device_id}.jpg"

    async def _send(self, message):
        for phone in self.phones:
            domain, _, name = phone.partition(".")
            try:
                await self.hass.services.async_call(domain, name, message, blocking=True)
            except HomeAssistantError as err:
                _LOGGER.warning("%s was not told about a new device: %s", phone, err)

    # --- answers ----------------------------------------------------------------

    async def _pressed(self, event):
        what, _, rest = str(event.data.get("action", "")).partition("|")
        device_id, _, choice = rest.partition("|")
        if what != DOMAIN:
            return
        by = await writer(self.hass, event.context.user_id, self.writers)
        if by is None:
            return _LOGGER.warning("Answer about device %s refused for user %s", device_id, event.context.user_id or "(none)")
        try:
            await self._say(device_id, choice, by)
        except ServiceValidationError as err:
            await self._send({"title": "Not saved", "message": str(err), "data": {"tag": self._tag(device_id)}})

    async def _say(self, device_id, choice, by):
        try:
            async with self.busy:
                await self.devices.answer(device_id, choice, by)
        except KeyError as err:
            raise ServiceValidationError("This device is not waiting for an answer any more") from err
        except (ValueError, HouseError) as err:   # ObjectError is a ValueError
            raise ServiceValidationError(str(err)) from err

    async def _answer(self, call: ServiceCall):
        await self._say(call.data["device_id"], call.data["answer"], named(call, await check_writer(self.hass, call, self.writers)))

    async def _list(self, _call: ServiceCall):
        waiting = [{"device_id": i, **e, "answers": dict(self.devices.buttons(e)) if "linked" not in e else {"ok": "Right", "undo": "Undo"}}
                   for i, e in self.devices.waiting.items()]
        return {"waiting": waiting, "not_connected": not_connected(await self.floors(), self.alive)}
