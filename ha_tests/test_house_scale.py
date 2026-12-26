"""dynamic_map.house_scale: an agent asks whether the map's metres are real, and puts all floors right (#7749)."""
import json
import os
import sys

import pytest
from homeassistant.core import Context
from homeassistant.exceptions import ServiceValidationError

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from custom_components.dynamic_map.const import DATA_DIR, DOMAIN  # noqa: E402
from custom_components.dynamic_map.house_link import HouseLink  # noqa: E402
from custom_components.dynamic_map.object_services import ObjectServices  # noqa: E402

REAL = {1: [("counter", 2.4, 0.61), ("fridge", 0.6, 0.65), ("washer", 0.6, 0.6)], 2: [("bathtub", 1.7, 0.75), ("bed", 1.8, 2.1), ("door", 0.88, 0.88)]}


@pytest.fixture
async def home(hass, tmp_path):
    hass.config.config_dir, hass.data_dir = str(tmp_path), tmp_path / DATA_DIR
    hass.data_dir.mkdir()
    for floor, things in REAL.items():      # drawn 1.25 times too large
        write = lambda name, what: (hass.data_dir / f"{name}_floor{floor}.json").write_text(json.dumps(what))
        write("config", {"canvas": {"w": 1000, "h": 500}, "metres_per_unit": 0.0125, "walls": [], "model": {"up": floor}})
        write("rooms", [])
        write("shortcuts", [{"id": k, "name": k, "kind": k, "position": [50, 50], "config": {}, "scaleX": w / 0.24, "scaleY": d / 0.24} for k, w, d in things])
    hass.data[DOMAIN] = {"house": HouseLink(hass, None, None)}
    ObjectServices(hass, []).async_start()
    return hass


async def scale(hass, user, **data):
    return await hass.services.async_call(DOMAIN, "house_scale", data, blocking=True, return_response=True, context=Context(user_id=user.id))


def read(hass, name):
    return [json.loads((hass.data_dir / f"{name}_floor{n}.json").read_text()) for n in REAL]


async def test_it_tells_and_changes_nothing_until_asked(home, hass_admin_user):
    before = read(home, "config")
    said = await scale(home, hass_admin_user)
    assert said["stretch"] == pytest.approx(1.25, rel=0.03) and not said["true"] and len(said["told_by"]) == 6
    assert read(home, "config") == before


async def test_it_puts_all_floors_right_and_leaves_the_rest_alone(home, hass_admin_user):
    before, things = read(home, "config"), read(home, "shortcuts")
    assert (await scale(home, hass_admin_user, correct=True, measured=1.25))["corrected_by"] == 0.8
    assert read(home, "config") == [{**c, "metres_per_unit": 0.01} for c in before] and read(home, "shortcuts") == things
    assert (await scale(home, hass_admin_user))["true"]


async def test_a_scan_that_contradicts_the_things_is_refused(home, hass_admin_user):
    before = read(home, "config")
    with pytest.raises(ServiceValidationError, match="The scan says 0.90"):
        await scale(home, hass_admin_user, correct=True, measured=0.9)
    assert read(home, "config") == before
