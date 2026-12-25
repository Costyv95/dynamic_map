"""Constants for the Dynamic Map integration."""

DOMAIN = "dynamic_map"

# Folder (inside the HA config dir) holding user map data: backgrounds, rooms, shortcuts.
DATA_DIR = f"{DOMAIN}_data"

# URL bases: the UI is a static path; the data dir an authenticated view (#1646).
URL_BASE_UI = "/dynamic_map_ui"
URL_BASE_DATA = "/dynamic_map_data"

# configuration.yaml options
# The house app that owns the map's files (house_link.py); absent: DATA_DIR itself is the house.
CONF_HOUSE_URL = "house_url"
CONF_HOUSE_TOKEN = "house_token"
# Obsolete (DXF scan import, removed); accepted and ignored.
CONF_SIDECAR_URL = "sidecar_url"
# Anthropic key for editor-triggered texture generation. Reference a !secret in
# configuration.yaml; the value stays in hass.data and is never logged.
CONF_ANTHROPIC_API_KEY = "anthropic_api_key"
CONF_TEXTURE_MODEL = "texture_model"
# Preferred texture backend: a claude-agent instance (headless Claude Code on
# the operator's subscription) - e.g. http://192.168.1.202:8098
CONF_TEXTURE_SIDECAR_URL = "texture_sidecar_url"
# Bearer token claude-agent checks on POST /run. Reference a !secret; never logged.
CONF_TEXTURE_SIDECAR_TOKEN = "texture_sidecar_token"
# Aligned vacuum maps: republish each robot map trimmed, padded and
# calibrated for a map card. `vacuum_maps: false` turns it off;
# `vacuum_map_aspect` sets the shape it is padded to (false keeps it tight).
CONF_VACUUM_MAPS = "vacuum_maps"
CONF_VACUUM_MAP_ASPECT = "vacuum_map_aspect"
# User ids (besides admins) that may call change_objects/undo_object_change (#4873),
# e.g. the non-admin Niffty Core user.
CONF_SHORTCUT_WRITERS = "shortcut_writers"
# Phones that are told about a new device on the map, or asked which thing it is (device_pickup.py):
# notify services, e.g. notify.mobile_app_my_phone. Empty: nothing is linked or asked by itself.
CONF_ASK = "ask"
# User ids (besides admins) that may call dynamic_map.save: Portal's, whose core checks the person (#7665).
CONF_HOUSE_WRITERS = "house_writers"
