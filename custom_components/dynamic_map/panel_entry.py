"""The Map Editor panel's never-cached entry module (HA-free, so it is testable).

The UI files are served with long cache headers; only this one-line module is
revalidated. It names the panel by a hash of its content, so a frontend-only
deploy reaches the editor without restarting HA.
"""
import hashlib

URL_BASE_UI = "/dynamic_map_ui"
PANEL_ENTRY_URL = "/dynamic_map_panel_entry.js"


def panel_entry_js(panel_source: bytes):
    """Import the panel at the version its content has."""
    stamp = hashlib.sha256(panel_source).hexdigest()[:12]
    return f"import '{URL_BASE_UI}/dynamic-map-panel.js?v={stamp}';\n"
