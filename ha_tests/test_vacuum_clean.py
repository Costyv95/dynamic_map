"""dynamic_map.clean_area in a real Home Assistant with a robot that only writes down what it is told (#8832)."""
import json
import os
import sys
from types import SimpleNamespace

import pytest
from homeassistant.core import Context
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import entity_registry as er

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from custom_components.dynamic_map import roborock_maps, vacuum_clean  # noqa: E402
from custom_components.dynamic_map.const import DATA_DIR, DOMAIN  # noqa: E402
from custom_components.dynamic_map.house_link import HouseLink  # noqa: E402
from custom_components.dynamic_map.object_services import ObjectServices  # noqa: E402

ROBOT = "vacuum.silvester"
ROOMS = {"Living room": (0, 0, 50, 50), "Kitchen": (50, 0, 100, 50), "Office": (0, 50, 50, 100), "Bedroom": (50, 50, 100, 100)}   # 10 x 10 m
SOFA = {"id": "s1", "name": "Sofa", "kind": "sofa", "position": [25, 25], "scaleX": 2 / 0.24, "scaleY": 1 / 0.24, "config": {}}


def rooms(shift=0, **more):
    """As a robot turned by half has them: its x runs the other way."""
    return {str(i): {"name": n, "x0": 30000 - x1 * 100 + shift, "x1": 30000 - x0 * 100 + shift, "y0": 20000 + y0 * 100, "y1": 20000 + y1 * 100}
            for i, (n, (x0, y0, x1, y1)) in enumerate({**ROOMS, **more}.items(), 1)}


@pytest.fixture
async def robot(hass, tmp_path, monkeypatch):
    hass.config.config_dir = str(tmp_path)
    data = tmp_path / DATA_DIR
    data.mkdir()
    write = lambda name, what: (data / name).write_text(json.dumps(what))
    config = {"canvas": {"w": 1000, "h": 1000}, "metres_per_unit": 0.01, "name": "First floor"}
    write("config_floor1.json", config)
    write("rooms_floor1.json", [{"id": n, "name": n, "polygon": [[a, b], [c, b], [c, d], [a, d]]} for n, (a, b, c, d) in ROOMS.items()])
    write("config_floor2.json", {**config, "name": "Attic"})
    write("rooms_floor2.json", [{"id": "loft", "name": "Loft", "polygon": [[0, 0], [100, 0], [100, 100], [0, 100]]}])
    write("shortcuts_floor2.json", [{**SOFA, "id": "bed", "name": "Guest bed", "kind": "bed"}])
    here = SimpleNamespace(sent=[], seen=roborock_maps.Snapshot(b"", [], rooms()), reads=0, broken=False, hass=hass,
                           put=lambda *things: write("shortcuts_floor1.json", things))
    here.put(SOFA)

    async def update_map():
        here.reads += 1
        if here.broken:
            raise HomeAssistantError("offline")

    coordinator = SimpleNamespace(update_map=update_map)
    er.async_get(hass).async_get_or_create("vacuum", "roborock", "silvester", suggested_object_id="silvester")
    hass.states.async_set(ROBOT, "docked", {"friendly_name": "Silvester"})
    monkeypatch.setattr(roborock_maps, "active", lambda _hass, slug: roborock_maps.RobotMap("d1", 0, "S", "Home", coordinator) if slug == "silvester" else None)
    monkeypatch.setattr(roborock_maps, "snapshot", lambda _robot: here.seen)

    async def told(call):
        here.sent.append((call.service, call.data.get("command"), call.data.get("params")))
        hass.states.async_set(ROBOT, "idle" if call.service == "stop" else "cleaning", {"friendly_name": "Silvester"})

    for service in ("stop", "send_command"):
        hass.services.async_register("vacuum", service, told)
    hass.data[DOMAIN] = {"house": HouseLink(hass, None, None)}
    vacuum_clean.VacuumCleaner(hass, ObjectServices(hass, [])).async_start()

    async def clean(**said):
        return await hass.services.async_call(DOMAIN, "clean_area", {"entity_id": ROBOT, **said}, blocking=True, return_response=True, context=Context())

    here.clean = clean
    return here


async def test_the_robot_is_sent_around_the_sofa(robot):
    out = await robot.clean(near="sofa", repeat=2)
    assert out["area"] == "around the sofa" and out["started"] and not out["stopped_first"]
    (service, command, [zone]), = robot.sent
    assert (service, command, zone[4]) == ("send_command", "app_zoned_clean", 2)
    assert zone[:4] == pytest.approx([25800, 21300, 29200, 23700], abs=60) and robot.reads == 1


async def test_a_moved_sofa_moves_the_zone(robot):
    before = (await robot.clean(near="sofa"))["zones"]
    robot.put({**SOFA, "position": [75, 75]})
    assert (await robot.clean(near="sofa"))["zones"] != before


async def test_a_dry_run_moves_nothing_and_keeps_nothing(robot):
    out = await robot.clean(near="sofa", dry_run=True)
    assert out["ready"] and not out["started"] and out["zones"] and robot.sent == []
    robot.seen.rooms = rooms(shift=800)
    assert (await robot.clean(near="sofa"))["started"]       # nothing was kept to compare with


async def test_a_changed_map_blocks_once_and_is_lined_up_again(robot):
    await robot.clean(near="sofa")
    robot.sent.clear()
    robot.seen.rooms = rooms(shift=800)
    assert "shifted by 0.8" in (await robot.clean(near="sofa", dry_run=True))["why_not"]
    with pytest.raises(ServiceValidationError, match="shifted by 0.8 metres. I did not start"):
        await robot.clean(near="sofa")
    assert robot.sent == []
    zone = (await robot.clean(near="sofa"))["zones"][0]
    assert zone[0] == pytest.approx(26600, abs=60) and robot.sent[-1][0] == "send_command"


async def test_renumbered_rooms_are_a_changed_map(robot):
    await robot.clean(near="sofa")
    robot.seen.rooms = {f"1{k}": r for k, r in rooms().items()}
    with pytest.raises(ServiceValidationError, match="rooms are not the same"):
        await robot.clean(near="sofa")


async def test_what_is_not_safe_or_not_clear_is_refused(robot):
    async def no(why, **said):
        with pytest.raises(ServiceValidationError, match=why):
            await robot.clean(**said)

    await no("No object 'piano'", near="piano")
    await no("That is on Attic, and Silvester is on First floor", near="guest bed")
    robot.seen.closed = [(0, 0, 99999, 99999)]
    await no("no-go zone", near="sofa")
    robot.seen.closed = []
    robot.broken = True
    await no("can't read Silvester's map", near="sofa")
    robot.broken = False
    robot.seen.rooms = rooms(**{"Kitchen": (0, 0, 9, 9), "Bedroom": (0, 0, 7, 20), "Office": (3, 3, 30, 9)})
    await no("map", near="sofa")
    robot.hass.states.async_set(ROBOT, "unavailable", {"friendly_name": "Silvester"})
    await no("Silvester is offline", near="sofa")
    assert robot.sent == []


async def test_two_sofas_are_a_question(robot):
    robot.put({**SOFA, "name": "Couch"}, {**SOFA, "id": "s2", "name": "Daybed", "position": [25, 75]})
    with pytest.raises(ServiceValidationError, match="Which one: the Couch in the Living room or the Daybed in the Office"):
        await robot.clean(near="sofa")
    assert (await robot.clean(near="sofa", room="office"))["area"] == "around the daybed"


async def test_a_run_in_progress_is_ended_first(robot):
    robot.hass.states.async_set(ROBOT, "cleaning", {"friendly_name": "Silvester"})
    assert (await robot.clean(room="kitchen"))["stopped_first"]
    assert [s for s, *_ in robot.sent] == ["stop", "send_command"]
