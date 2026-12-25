"""HTTP API views for the Dynamic Map integration.

All views require authentication; generate_texture additionally requires an
admin user. Saving is the service dynamic_map.save (house_service.py). Responses keep the legacy ``{"success": bool, ...}`` body shape
the frontend expects, but now also carry meaningful HTTP status codes.
"""
import logging

from aiohttp import web

from homeassistant.helpers import device_registry, entity_registry

from .const import DOMAIN, URL_BASE_DATA
from . import storage
from .panel_entry import PANEL_ENTRY_URL, panel_entry_js

_LOGGER = logging.getLogger(__name__)

from .views_base import DynamicMapView  # noqa: F401  (re-exported)
from .views_tools import (
    DynamicMapGenerateTextureView,
    DynamicMapRoborockRoomsView,
)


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
            with open(path, "rb") as f:
                return f.read()

        try:
            source = await self.hass.async_add_executor_job(read)
        except OSError:
            source = b""
        return web.Response(text=panel_entry_js(source), content_type="application/javascript",
                            headers={"Cache-Control": "no-cache"})


ALL_VIEWS = (
    DynamicMapFilesView,
    DynamicMapFloorsView,
    DynamicMapRoborockRoomsView,
    DynamicMapGenerateTextureView,
    DynamicMapFingerprintsView,
    DynamicMapPanelEntryView,
    DynamicMapDataView,
)
