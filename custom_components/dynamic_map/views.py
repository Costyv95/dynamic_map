"""HTTP API views for the Dynamic Map integration.

All views require authentication; mutating endpoints additionally require an
admin user. Responses keep the legacy ``{"success": bool, ...}`` body shape
the frontend expects, but now also carry meaningful HTTP status codes.
"""
import logging
import os

import aiohttp
from aiohttp import web

from homeassistant.components.http import HomeAssistantView
from homeassistant.helpers import area_registry, device_registry, entity_registry, floor_registry
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .const import (
    CONF_ANTHROPIC_API_KEY,
    CONF_SIDECAR_URL,
    CONF_TEXTURE_MODEL,
    CONF_TEXTURE_SIDECAR_URL,
    DATA_DIR,
    DOMAIN,
    URL_BASE_DATA,
)
from . import data_feed, storage, texture_gen
from .panel_entry import PANEL_ENTRY_URL, panel_entry_js

_LOGGER = logging.getLogger(__name__)

TEXTURE_TIMEOUT = aiohttp.ClientTimeout(total=240)

from .views_base import DynamicMapView  # noqa: F401  (re-exported)
from .views_tools import (
    DynamicMapDeleteFloorView,
    DynamicMapGenerateTextureView,
    DynamicMapRegistryView,
    DynamicMapRoborockRoomsView,
)


class DynamicMapSaveView(DynamicMapView):
    """Save per-floor map data (rooms/shortcuts/config JSON) and the global lists."""

    url = "/api/dynamic_map/save"
    name = "api:dynamic_map:save"

    async def post(self, request):
        if (denied := self.forbidden_unless_admin(request)) is not None:
            return denied
        try:
            data = await request.json()
        except ValueError:
            return self.error("Invalid JSON body.")

        filename = data.get("filename")
        if not storage.is_allowed_data_filename(filename):
            return self.error(
                "Invalid filename. Expected rooms_floorN.json, shortcuts_floorN.json, "
                "config_floorN.json, outside.json or quick_actions.json."
            )

        save_path = os.path.join(self.data_dir, filename)

        content = data.get("content")
        if content is None:
            return self.error("Missing content.")
        if not storage.validate_save_content(filename, content):
            return self.error(f"Content has the wrong shape for {filename}.")

        try:
            await self.hass.async_add_executor_job(storage.write_json_atomic, save_path, content)
        except OSError as err:
            _LOGGER.error("Failed to save %s: %s", filename, err)
            return self.error(str(err), status=500)
        data_feed.changed(self.hass, filename)
        return self.json({"success": True})


class DynamicMapStateView(DynamicMapView):
    """Fetch state and attributes of a single entity."""

    url = "/api/dynamic_map/state"
    name = "api:dynamic_map:state"

    async def get(self, request):
        entity_id = request.query.get("entity_id")
        if not entity_id:
            return self.error("Missing entity_id parameter.")

        state = self.hass.states.get(entity_id)
        if state is None:
            return self.error("Entity not found.", status=404)

        return self.json(
            {"success": True, "state": state.state, "attributes": dict(state.attributes)}
        )


class DynamicMapEntitiesView(DynamicMapView):
    """List all entity IDs with friendly names (editor autocomplete)."""

    url = "/api/dynamic_map/entities"
    name = "api:dynamic_map:entities"

    async def get(self, request):
        entities = [
            {
                "id": state.entity_id,
                "name": state.attributes.get("friendly_name") or state.entity_id,
            }
            for state in self.hass.states.async_all()
        ]
        return self.json({"success": True, "entities": entities})


class DynamicMapFilesView(DynamicMapView):
    """List the custom icons in the data dir."""

    url = "/api/dynamic_map/files"
    name = "api:dynamic_map:files"

    async def get(self, request):
        data_dir = self.data_dir

        def get_files():
            return {"icons": storage.list_icons(data_dir, URL_BASE_DATA)}

        data = await self.hass.async_add_executor_job(get_files)
        return self.json({"success": True, **data})


class DynamicMapFloorsView(DynamicMapView):
    """List floors discovered from data files, plus the integration version."""

    url = "/api/dynamic_map/floors"
    name = "api:dynamic_map:floors"

    async def get(self, request):
        floors = await self.hass.async_add_executor_job(
            storage.discover_floors, self.data_dir
        )
        names = await self.hass.async_add_executor_job(storage.floor_names, self.data_dir)
        return self.json(
            {
                "success": True,
                "floors": floors,
                "names": {str(k): v for k, v in names.items()},
                "version": self.hass.data.get(DOMAIN, {}).get("version"),
            }
        )


class DynamicMapFingerprintsView(DynamicMapView):
    """Calibration spots for the card's calibrate mode, and the phones it can record (#1354)."""

    url = "/api/dynamic_map/fingerprints"
    name = "api:dynamic_map:fingerprints"

    async def get(self, request):
        manager = self.hass.data.get(DOMAIN, {}).get("position")
        if manager is None:
            return self.json({"success": True, "fingerprints": [], "trackers": []})
        ent_reg = entity_registry.async_get(self.hass)
        trackers = []
        for t in manager.trackers.values():
            entity_id = ent_reg.async_get_entity_id("sensor", DOMAIN, f"map_position_{t.device_id}")
            trackers.append({"entity_id": entity_id, "name": t.name, "proxies": len(t.distance_entities)})
        return self.json({"success": True, "fingerprints": manager.public_fingerprints(), "trackers": trackers,
                          "proxies": self.proxies(manager, ent_reg)})

    def proxies(self, manager, ent_reg):
        """Every Bermuda proxy a tracked phone has a distance sensor for, for the editor's Proxies layer.

        Keyed like the fingerprints' features (the proxy's MAC), named from
        Bermuda's "Distance to <proxy>" sensor; online while any of them is.
        """
        dev_reg = device_registry.async_get(self.hass)
        out = {}
        for t in manager.trackers.values():
            for mac, entity_id in t.distance_entities.items():
                entry = ent_reg.async_get(entity_id)
                name = (entry.original_name or "").removeprefix("Distance to ").strip() if entry else ""
                st = self.hass.states.get(entity_id)
                if mac not in out:
                    # The proxy's own device area: the editor shows an unplaced proxy in that room to drag from.
                    dev = dev_reg.async_get_device(connections={(device_registry.CONNECTION_NETWORK_MAC, mac)})
                    out[mac] = {"id": mac, "name": name or mac, "online": False, "area": dev.area_id if dev else None}
                p = out[mac]
                p["online"] = p["online"] or (st is not None and st.state != "unavailable")
        return sorted(out.values(), key=lambda p: p["name"].lower())


class DynamicMapDataView(DynamicMapView):
    """GET /dynamic_map_data/<file>: the data dir, for a logged-in user only (#1646).

    Floor pictures, icons and the rooms/shortcuts JSON (entity ids) used to
    be a static path anyone on the LAN could read. The card reads them with
    hass.fetchWithAuth; Portal's driver with its own token.
    """

    url = URL_BASE_DATA + "/{path:.+}"
    name = "dynamic_map:data"

    async def get(self, request, path):
        file_path = await self.hass.async_add_executor_job(storage.resolve_data_file, self.data_dir, path)
        if file_path is None:
            return web.Response(status=404)
        return web.FileResponse(file_path, headers={"Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff"})


class DynamicMapPanelEntryView(DynamicMapView):
    """GET /dynamic_map_panel_entry.js: the Map Editor panel's module_url."""

    url = PANEL_ENTRY_URL
    name = "dynamic_map:panel_entry"
    requires_auth = False

    async def get(self, request):
        path = self.hass.config.path("custom_components", DOMAIN, "frontend", "dynamic-map-panel.js")

        def read():
            with open(path, encoding="utf-8") as f:
                return f.read(4096)

        try:
            source = await self.hass.async_add_executor_job(read)
        except OSError:
            source = ""
        return web.Response(text=panel_entry_js(source), content_type="application/javascript",
                            headers={"Cache-Control": "no-cache"})


ALL_VIEWS = (
    DynamicMapSaveView,
    DynamicMapStateView,
    DynamicMapEntitiesView,
    DynamicMapFilesView,
    DynamicMapFloorsView,
    DynamicMapDeleteFloorView,
    DynamicMapRegistryView,
    DynamicMapRoborockRoomsView,
    DynamicMapGenerateTextureView,
    DynamicMapFingerprintsView,
    DynamicMapPanelEntryView,
    DynamicMapDataView,
)
