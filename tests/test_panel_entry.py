"""The Map Editor's never-cached entry module (panel_entry.py). HA-free; loaded by path."""
import importlib.util
import os

PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "custom_components", "dynamic_map", "panel_entry.py",
)
spec = importlib.util.spec_from_file_location("dynamic_map_panel_entry", PATH)
pe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pe)


def test_entry_names_the_panel_by_its_content():
    one, two = pe.panel_entry_js(b"panel 1"), pe.panel_entry_js(b"panel 2")
    assert one != two and one == pe.panel_entry_js(b"panel 1")
    assert one.startswith("import '/dynamic_map_ui/dynamic-map-panel.js?v=")
