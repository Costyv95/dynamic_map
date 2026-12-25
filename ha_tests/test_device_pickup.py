"""device_pickup.py: a device added to Home Assistant's registry reaches the map and somebody's phone (#7746)."""
import json
import os
import sys
from datetime import timedelta

import pytest
from homeassistant.core import Context
from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import MockConfigEntry, async_fire_time_changed, async_mock_service

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from custom_components.dynamic_map.const import DATA_DIR, DOMAIN  # noqa: E402
from custom_components.dynamic_map.device_pickup import PRESSED, DevicePickup  # noqa: E402
from custom_components.dynamic_map.house_link import HouseLink  # noqa: E402
from custom_components.dynamic_map.object_services import ObjectServices  # noqa: E402

LAMP = {"id": "lamp", "name": "Lamp", "kind": "floor_lamp", "position": [50, 50], "config": {}}


@pytest.fixture
async def home(hass, tmp_path, hass_admin_user):
    hass.config.config_dir = str(tmp_path)
    hass.config.media_dirs = {"local": str(tmp_path / "media")}
    data = tmp_path / DATA_DIR
    data.mkdir()
    office = ar.async_get(hass).async_create("Office")
    write = lambda name, what: (data / name).write_text(json.dumps(what))
    write("config_floor1.json", {"canvas": {"w": 1000, "h": 500}, "metres_per_unit": 0.01})
    write("rooms_floor1.json", [{"id": "r", "name": "Office", "area_id": office.id, "polygon": [[0, 0], [100, 0], [100, 100], [0, 100]]}])
    write("shortcuts_floor1.json", [LAMP])
    write("above_floor1_lights.json", {"box": {"x": 0, "y": 0, "w": 1000, "h": 500}})
    from PIL import Image
    Image.new("RGBA", (1000, 500), "red").save(data / "above_floor1_color.webp")
    hass.data[DOMAIN] = {"house": HouseLink(hass, None, None)}
    hass.phone, hass.data_dir, hass.office, hass.admin = async_mock_service(hass, "notify", "phone"), data, office, hass_admin_user
    objects = ObjectServices(hass, [])
    objects.async_start()
    await bulb(hass, name="Old one")   # there before the first start: known, never asked about
    DevicePickup(hass, objects, ["notify.phone"], []).async_start()
    await later(hass, 130)
    return hass


async def later(hass, seconds):
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=seconds))
    await hass.async_block_till_done(wait_background_tasks=True)


async def bulb(hass, area=True, name="Bulb"):
    entry = MockConfigEntry(domain="mqtt")
    entry.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(config_entry_id=entry.entry_id, identifiers={("mqtt", name)}, name=name, model="TRADFRI bulb E27", manufacturer="IKEA")
    er.async_get(hass).async_get_or_create("light", "mqtt", name, device_id=device.id, config_entry=entry, suggested_object_id=name.lower())
    if area:
        dr.async_get(hass).async_update_device(device.id, area_id=hass.office.id)
    await hass.async_block_till_done()
    return device


def things(hass):
    return json.loads((hass.data_dir / "shortcuts_floor1.json").read_text())


async def press(hass, answer, user=None):
    hass.bus.async_fire(PRESSED, {"action": answer}, context=Context(user_id=(user or hass.admin).id))
    await hass.async_block_till_done(wait_background_tasks=True)


async def test_a_new_bulb_is_linked_told_with_a_picture_and_undone_from_the_phone(home):
    device = await bulb(home)
    assert not home.phone
    await later(home, 200)
    assert things(home)[0]["entity_id"] == "light.bulb" and things(home)[0]["matched"]["unconfirmed"]
    told = home.phone[-1].data
    assert told["title"] == "New on the map: Bulb" and told["data"]["image"] == f"/media/local/{DOMAIN}/{device.id}.jpg"
    assert os.path.getsize(os.path.join(home.config.media_dirs["local"], DOMAIN, f"{device.id}.jpg")) > 1000
    await press(home, told["data"]["actions"][1]["action"])
    assert "entity_id" not in things(home)[0] and home.phone[-1].data["title"] == "New device: Bulb"
    await press(home, f"{DOMAIN}|{device.id}|lamp")
    assert things(home)[0]["entity_id"] == "light.bulb" and "matched" not in things(home)[0]
    assert home.phone[-1].data["message"] == "clear_notification"


async def test_what_was_there_before_the_first_start_is_known(home, hass_storage):
    await later(home, 1000)
    old, = dr.async_get(home).devices
    assert not home.phone and hass_storage[f"{DOMAIN}.new_devices"]["data"] == {"known": [old.id], "waiting": {}}


async def test_only_somebody_who_may_write_answers(home, hass_read_only_user):
    device = await bulb(home)
    await later(home, 200)
    await press(home, f"{DOMAIN}|{device.id}|undo", hass_read_only_user)
    assert things(home)[0]["entity_id"] == "light.bulb"


async def test_a_room_given_later_changes_the_question(home):
    device = await bulb(home, area=False)
    await later(home, 200)
    assert "It has no room" in home.phone[-1].data["message"] and "entity_id" not in things(home)[0]
    dr.async_get(home).async_update_device(device.id, area_id=home.office.id)
    await home.async_block_till_done()
    await later(home, 30)
    assert things(home)[0]["entity_id"] == "light.bulb"


async def test_the_services_list_and_answer(home):
    device = await bulb(home, area=False)
    await later(home, 200)
    ask = lambda name, data, **k: home.services.async_call(DOMAIN, name, data, blocking=True, context=Context(user_id=home.admin.id), **k)
    left = await ask("new_devices", {}, return_response=True)
    assert [w["device_id"] for w in left["waiting"]] == [device.id] and [o["id"] for o in left["not_connected"]] == ["lamp"]
    await ask("answer_device", {"device_id": device.id, "answer": "none", "by": "Costi"})
    assert not (await ask("new_devices", {}, return_response=True))["waiting"]


async def test_agreeing_on_the_map_takes_the_message_off_the_phone(home):
    await bulb(home)
    await later(home, 200)
    await home.services.async_call(DOMAIN, "change_objects", {"changes": [{"do": "confirm", "id": "lamp"}]}, blocking=True, context=Context(user_id=home.admin.id))
    await home.async_block_till_done(wait_background_tasks=True)
    assert home.phone[-1].data["message"] == "clear_notification"


async def test_a_removed_device_leaves_its_thing(home):
    device = await bulb(home)
    await later(home, 200)
    dr.async_get(home).async_remove_device(device.id)
    await home.async_block_till_done(wait_background_tasks=True)
    assert things(home)[0]["entity_id"] == "light.bulb" and home.phone[-1].data["message"] == "clear_notification"
    await bulb(home, name="Second")
    await later(home, 200)
    assert things(home)[0]["entity_id"] == "light.second" and "entities" not in things(home)[0]
