"""Tell open map cards that a data file changed, so they read it again (#4873).

    dynamic_map/data/subscribe  ->  {revision: "<boot>-<n>", filename}

The first message comes at once with filename null; then one per save, from
the editor or the shortcut services. The revision starts from the boot time,
so a card that reconnects after a restart sees a new one and reloads once.
"""
from __future__ import annotations

import time

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect, async_dispatcher_send

from .const import DOMAIN

SIGNAL = f"{DOMAIN}_data_changed"
_KEY = "data_feed"


def _state(hass: HomeAssistant) -> dict:
    return hass.data[DOMAIN].setdefault(_KEY, {"boot": int(time.time()), "n": 0})


def revision(hass: HomeAssistant) -> str:
    s = _state(hass)
    return f"{s['boot']}-{s['n']}"


@callback
def changed(hass: HomeAssistant, filename: str):
    _state(hass)["n"] += 1
    async_dispatcher_send(hass, SIGNAL, revision(hass), filename)


@websocket_api.websocket_command({vol.Required("type"): "dynamic_map/data/subscribe"})
@callback
def ws_subscribe(hass: HomeAssistant, connection, msg):
    @callback
    def forward(rev, filename):
        connection.send_message(websocket_api.event_message(
            msg["id"], {"revision": rev, "filename": filename}))

    connection.subscriptions[msg["id"]] = async_dispatcher_connect(hass, SIGNAL, forward)
    connection.send_result(msg["id"])
    forward(revision(hass), None)


def async_setup(hass: HomeAssistant):
    _state(hass)
    websocket_api.async_register_command(hass, ws_subscribe)
