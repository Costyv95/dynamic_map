"""Dynamic Floorplan Map — native SVG map card + sidebar editor for Home Assistant."""
import logging
import os

import voluptuous as vol

import homeassistant.helpers.config_validation as cv
from homeassistant.components.frontend import async_register_built_in_panel
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant
from homeassistant.helpers import discovery
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.start import async_at_started
from homeassistant.loader import async_get_integration

from . import data_feed, house_service, roborock_maps, storage
from .device_pickup import DevicePickup
from .house_link import HouseLink
from .object_services import ObjectServices
from .position import PositionManager
from .vacuum_clean import VacuumCleaner
from .vacuum_schedules import VacuumScheduler
from .const import (
    CONF_ASK,
    CONF_ANTHROPIC_API_KEY,
    CONF_HOUSE_TOKEN,
    CONF_HOUSE_URL,
    CONF_HOUSE_WRITERS,
    CONF_SHORTCUT_WRITERS,
    CONF_SIDECAR_URL,
    CONF_TEXTURE_MODEL,
    CONF_TEXTURE_SIDECAR_TOKEN,
    CONF_TEXTURE_SIDECAR_URL,
    CONF_VACUUM_MAP_ASPECT,
    CONF_VACUUM_MAPS,
    DATA_DIR,
    DOMAIN,
    URL_BASE_UI,
)
from .panel_entry import PANEL_ENTRY_URL
from .views import ALL_VIEWS

_LOGGER = logging.getLogger(__name__)

CONFIG_SCHEMA = vol.Schema(
    {
        DOMAIN: vol.Schema(
            {
                # Scan import was removed; still accepted so an old
                # configuration.yaml keeps validating. Ignored.
                vol.Optional(CONF_SIDECAR_URL): cv.url,
                vol.Optional(CONF_ANTHROPIC_API_KEY): cv.string,
                vol.Inclusive(CONF_HOUSE_URL, "house"): cv.url,
                vol.Inclusive(CONF_HOUSE_TOKEN, "house"): cv.string,
                vol.Optional(CONF_TEXTURE_MODEL): cv.string,
                vol.Optional(CONF_TEXTURE_SIDECAR_URL): cv.url,
                vol.Optional(CONF_TEXTURE_SIDECAR_TOKEN): cv.string,
                vol.Optional(CONF_VACUUM_MAPS): cv.boolean,
                vol.Optional(CONF_SHORTCUT_WRITERS, default=[]): vol.All(cv.ensure_list, [cv.string]),
                vol.Optional(CONF_ASK, default=[]): vol.All(cv.ensure_list, [cv.service]),
                vol.Optional(CONF_HOUSE_WRITERS, default=[]): vol.All(cv.ensure_list, [cv.string]),
                vol.Optional(CONF_VACUUM_MAP_ASPECT): vol.Any(
                    vol.All(vol.Coerce(float), vol.Range(min=0.2, max=5)), False
                ),
            },
        )
    },
    extra=vol.ALLOW_EXTRA,
)


async def async_setup(hass: HomeAssistant, config: dict):
    """Set up the Dynamic Map component."""
    conf = config.get(DOMAIN) or {}
    integration = await async_get_integration(hass, DOMAIN)

    hass.data[DOMAIN] = {
        "version": integration.version,
        CONF_HOUSE_WRITERS: conf.get(CONF_HOUSE_WRITERS) or [],
        CONF_ANTHROPIC_API_KEY: conf.get(CONF_ANTHROPIC_API_KEY),
        CONF_TEXTURE_MODEL: conf.get(CONF_TEXTURE_MODEL),
        CONF_TEXTURE_SIDECAR_URL: conf.get(CONF_TEXTURE_SIDECAR_URL),
        CONF_TEXTURE_SIDECAR_TOKEN: conf.get(CONF_TEXTURE_SIDECAR_TOKEN),
    }

    house = hass.data[DOMAIN]["house"] = HouseLink(hass, conf.get(CONF_HOUSE_URL), conf.get(CONF_HOUSE_TOKEN))

    # Open cards reload when a data file changes; agents change one object at a time.
    data_feed.async_setup(hass)
    objects = ObjectServices(hass, conf.get(CONF_SHORTCUT_WRITERS))
    objects.async_start()
    VacuumCleaner(hass, objects).async_start()
    DevicePickup(hass, objects, conf.get(CONF_ASK), conf.get(CONF_HOUSE_WRITERS)).async_start()
    house_service.async_setup(hass, conf.get(CONF_HOUSE_WRITERS))

    for view_cls in ALL_VIEWS:
        hass.http.register_view(view_cls(hass))

    frontend_dir = hass.config.path("custom_components", DOMAIN, "frontend")
    data_dir = hass.config.path(DATA_DIR)
    if not await hass.async_add_executor_job(os.path.exists, data_dir):
        await hass.async_add_executor_job(os.makedirs, data_dir)
    if created := await hass.async_add_executor_job(storage.ensure_global_lists, data_dir):
        _LOGGER.debug("Dynamic Map: created empty %s", ", ".join(created))
    house.async_start()

    await hass.http.async_register_static_paths(
        [
            # The card's and the panel's URLs carry a version, so the browser may keep them.
            StaticPathConfig(URL_BASE_UI, frontend_dir, cache_headers=True),
        ]
    )

    # Native custom panel: the editor element receives `hass` directly, so it
    # needs no iframe and no token hand-off. The module is a never-cached
    # entry that imports the panel's current file (panel_entry.py).
    module_url = PANEL_ENTRY_URL
    async_register_built_in_panel(
        hass,
        component_name="custom",
        sidebar_title="Map Editor",
        sidebar_icon="mdi:map-search-outline",
        frontend_url_path="dynamic_map_editor",
        config={
            "_panel_custom": {
                "name": "dynamic-map-panel",
                "module_url": module_url,
                "embed_iframe": False,
                "trust_external": False,
            }
        },
        require_admin=True,
    )

    # Bermuda rooms made into spots on the map (#1354).
    manager = hass.data[DOMAIN]["position"] = PositionManager(hass)
    await manager.async_start()
    # Cleaning schedules run from HA, not from the robot's app.
    scheduler = hass.data[DOMAIN]["vacuum_schedules"] = VacuumScheduler(hass)
    await scheduler.async_start()
    hass.async_create_task(discovery.async_load_platform(hass, "sensor", DOMAIN, {}, config))
    hass.async_create_task(discovery.async_load_platform(hass, "binary_sensor", DOMAIN, {}, config))

    if conf.get(CONF_VACUUM_MAPS, True):
        _serve_aligned_maps(hass, config, conf.get(CONF_VACUUM_MAP_ASPECT, 1.5) or None)

    _LOGGER.info("Dynamic Map %s loaded", integration.version)
    return True


def _serve_aligned_maps(hass: HomeAssistant, config: dict, aspect):
    """Publish an aligned image entity for every robot map we can find.

    Roborock discovers its maps a while after start-up, so look again a few
    times before giving up. Nothing is created when there is no robot.
    """
    tries = 0

    async def look(_now=None):
        nonlocal tries
        tries += 1
        if maps := roborock_maps.discover(hass):
            hass.async_create_task(
                discovery.async_load_platform(
                    hass, "image", DOMAIN, {"maps": maps, "aspect": aspect}, config
                )
            )
            return
        if tries < 5:
            async_call_later(hass, 20, look)

    async_at_started(hass, look)
