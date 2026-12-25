"""The things in the house: reading them in metres and changing them (objects.py, object_ops.py; #7744)."""
import importlib
import json
import os
import sys
import types

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COMPONENT = os.path.join(ROOT, "custom_components", "dynamic_map")
package = types.ModuleType("dm_objects")
package.__path__ = [COMPONENT]
sys.modules["dm_objects"] = package
ob, ops = importlib.import_module("dm_objects.objects"), importlib.import_module("dm_objects.object_ops")
with open(os.path.join(COMPONENT, "frontend", "tests", "fixtures", "object_ops.json"), encoding="utf-8") as fh:
    SHARED = json.load(fh)

CONFIG = {"canvas": {"w": 1000, "h": 500}, "metres_per_unit": 0.01}   # 10 x 5 m
ROOMS = [{"id": "r_liv", "name": "Living Room", "polygon": [[0, 0], [50, 0], [50, 100], [0, 100]]},
         {"id": "r_off", "name": "Office", "polygon": [[50, 0], [100, 0], [100, 100], [50, 100]]}]
DRAWN = {"decor": True, "autoRotate": True, "proportional": False, "shape": "rect"}


def items():
    return [
        {"id": "sofa", "name": "Sofa", "kind": "sofa", "position": [20, 40], "scaleX": 8, "scaleY": 4, "rotation": 90, "config": dict(DRAWN)},
        {"id": "unit", "name": "TV unit", "kind": "tv_unit", "position": [40, 40], "scaleX": 5, "scaleY": 2, "config": dict(DRAWN)},
        {"id": "tv", "name": "TV", "kind": "tv", "part_of": "unit", "entity_id": "media_player.tv", "parent": "r_liv",
         "position": {"horizontal": [40, 40], "vertical": [41, 40]}, "scale": 5, "config": {"image": "/tv.svg"}},
    ]


def house(*more):
    return [ob.Floor(1, items(), ROOMS, CONFIG), ob.Floor(2, list(more), [{"id": "r_bed", "name": "Bedroom", "polygon": [[0, 0], [100, 0], [100, 100], [0, 100]]}],
                                                          {"canvas": {"w": 1000, "h": 500}, "metres_per_unit": 0.02})]


def run(floors, *operations, how="agent", exists=lambda _eid: True):
    change = ops.Change(floors, how, exists)
    for op in operations:
        change.run(op)
    return change


def where(floor, oid):
    d = floor.describe(floor.find(oid))
    return [*d["at"], d["turn"]]


@pytest.mark.parametrize("case", SHARED["cases"], ids=lambda c: c["what"])
def test_does_what_the_editor_does(case):
    floor = ob.Floor(1, SHARED["objects"], [], {"canvas": SHARED["canvas"], "metres_per_unit": 0.01})
    if "with_parts" in case:
        assert floor.with_parts(case["with_parts"]) == case["are"]
        return
    run([floor], {"do": "turn", "ids": case["turn"], "by": case["by"]})
    assert {o: where(floor, o) for o in case["turn"]} == {o: [x / 100, y / 100, t] for o, (x, y, t) in case["at"].items()}


def test_describes_in_metres():
    floors = house()
    sofa, _, tv = ob.search(floors)
    assert sofa == {"id": "sofa", "name": "Sofa", "kind": "sofa", "is": "Sofa", "floor": 1, "room": "Living Room", "room_id": "r_liv",
                    "at": [2.0, 2.0], "turn": 90.0, "size": [1.92, 0.96], "entities": [], "parts": []}
    assert tv["size"] is None and tv["entities"] == ["media_player.tv"] and tv["part_of"] == "unit"


def test_reads_files_from_before_the_list():
    old = {"id": "f", "name": "Bed", "position": [10, 10], "config": {"decor": True, "furniture": "bed"}}
    assert house(old)[1].describe(old)["kind"] == "bed"


def test_search():
    floors = house()
    ids = lambda **k: [d["id"] for d in ob.search(floors, **k)]
    assert ids(room="living room") == ["sofa", "unit", "tv"]
    assert ids(name="tv") == ["unit", "tv"]
    assert ids(entity_id="media_player.tv") == ["tv"]
    assert ids(kind="sofa", floor=2) == []
    with pytest.raises(ob.ObjectError, match="Rooms: Bedroom, Living Room, Office"):
        ids(room="cellar")


def test_a_part_goes_along_and_keeps_its_two_places():
    floors = house()
    run(floors, {"do": "move", "id": "unit", "by": [3, 0.5]})
    tv = floors[0].find("tv")
    assert tv["position"] == {"horizontal": [70, 50], "vertical": [71, 50]}
    assert tv["parent"] == "r_off"   # it stands in the other room now
    assert where(floors[0], "sofa") == [2, 2, 90]


def test_a_small_change_touches_one_thing():
    floors, before = house(), items()
    run(floors, {"do": "move", "id": "tv", "up": 1.2}, {"do": "move", "id": "tv", "up": -0.05})
    assert floors[0].find("tv")["above"] == 1.15
    assert floors[0].items[:2] == before[:2]


def test_a_whole_room_turns_round_its_middle():
    floors = house()
    run(floors, {"do": "turn", "room": "Living Room", "by": 180})
    assert where(floors[0], "sofa") == [4, 2, 270] and where(floors[0], "unit") == [2, 2, 180]


def test_two_rooms_swap_in_one_call():
    floors = house()
    run(floors, {"do": "add", "kind": "desk", "room": "Office", "name": "Desk"})
    desk = floors[0].items[-1]["id"]
    run(floors, {"do": "move", "id": desk, "by": [-5, 0]}, {"do": "move", "ids": ["sofa", "unit"], "by": [5, 0]})
    assert {d["name"]: d["room"] for d in ob.search(floors, floor=1)} == {"Sofa": "Office", "TV unit": "Office", "TV": "Office", "Desk": "Living Room"}


def test_to_another_floor_at_its_true_size():
    floors = house()
    run(floors, {"do": "move", "id": "unit", "to_floor": 2, "to": [4, 3]})
    assert [o["id"] for o in floors[0].items] == ["sofa"]
    unit, tv = ob.search(floors, floor=2)
    assert unit["size"] == [1.2, 0.48] and unit["at"] == [4, 3] and tv["room"] == "Bedroom"


def test_add_is_unconfirmed_until_somebody_agrees():
    floors = house()
    change = run(floors, {"do": "add", "kind": "floor_lamp", "floor": 1, "at": [1, 1], "name": "New lamp", "entity_id": "light.new"})
    (lamp,) = ob.search(floors, name="new lamp")
    assert lamp["unconfirmed"] and lamp["source"] == "agent" and lamp["entities"] == ["light.new"] and change.touched == [lamp["id"]]
    run(floors, {"do": "confirm", "id": lamp["id"]})
    assert "unconfirmed" not in ob.search(floors, name="new lamp")[0]


def test_add_takes_the_kinds_size_and_the_rooms_middle():
    floors = house()
    run(floors, {"do": "add", "kind": "bed", "room": "Bedroom"}, how="hand")
    (bed,) = ob.search(floors, floor=2)
    assert bed["size"] == [1.6, 2.0] and bed["at"] == [10, 5] and "source" not in bed


def test_replace_keeps_the_place_the_name_and_the_device():
    floors = house()
    run(floors, {"do": "link", "id": "sofa", "entity_id": "binary_sensor.seat"}, {"do": "replace", "id": "sofa", "kind": "armchair", "keep_size": False})
    sofa = floors[0].describe(floors[0].find("sofa"))
    assert [sofa["kind"], sofa["size"], sofa["at"], sofa["entities"]] == ["armchair", [0.8, 0.8], [2, 2], ["binary_sensor.seat"]]


def test_a_badge_becomes_a_drawing_of_true_size():
    floors = house()
    run(floors, {"do": "replace", "id": "tv", "kind": "fridge"})
    assert floors[0].describe(floors[0].find("tv"))["size"] == [0.65, 0.65]


def test_an_entity_belongs_to_one_object():
    floors = house()
    with pytest.raises(ob.ObjectError, match="already belongs to TV"):
        run(floors, {"do": "link", "id": "sofa", "entity_id": "media_player.tv"})
    run(floors, {"do": "link", "id": "tv", "entity_id": "remote.tv"}, {"do": "unlink", "id": "tv", "entity_id": "media_player.tv"},
        {"do": "link", "id": "sofa", "entity_id": "media_player.tv"})
    assert floors[0].find("tv")["entity_id"] == "remote.tv" and floors[0].find("sofa")["entity_id"] == "media_player.tv"


def test_a_copy_is_whole_and_has_no_device():
    floors = house()
    run(floors, {"do": "copy", "id": "unit", "by": [0, 1]})
    unit, tv = floors[0].items[3:]
    assert tv["part_of"] == unit["id"] != "unit" and "entity_id" not in tv and where(floors[0], unit["id"]) == [4, 3, 0]


def test_remove_takes_the_parts():
    floors = house()
    assert run(floors, {"do": "remove", "id": "unit"}).touched == ["unit", "tv"]
    assert [o["id"] for o in floors[0].items] == ["sofa"]


@pytest.mark.parametrize("op, says", [
    ({"do": "explode", "id": "sofa"}, "do must be one of"),
    ({"do": "move", "id": "sofa"}, "move needs"),
    ({"do": "move", "id": "nope", "by": [1, 1]}, "No object"),
    ({"do": "move", "id": "sofa", "floor": 1, "by": [1, 1]}, "one of id, ids, room or floor"),
    ({"do": "move", "id": "sofa", "room": "Office", "by": [1, 1]}, "No object .sofa. in Office"),
    ({"do": "move", "id": "sofa", "by": [float("nan"), 1]}, "must be a number"),
    ({"do": "remove"}, "one of id, ids, room or floor"),
    ({"do": "remove", "room": "Office"}, "nothing there"),
    ({"do": "add", "kind": "dragon", "floor": 1, "at": [1, 1]}, "No kind"),
    ({"do": "add", "kind": "sofa", "floor": 1, "at": [11, 1]}, "outside the floor"),
    ({"do": "add", "kind": "sofa", "floor": 1}, "needs a place"),
    ({"do": "resize", "room": "Living Room", "size": [1, 1]}, "one object at a time"),
    ({"do": "attach", "id": "unit", "part_of": "tv"}, "part of itself"),
    ({"do": "link", "id": "sofa", "entity_id": "light.gone"}, "No entity"),
])
def test_refuses(op, says):
    with pytest.raises(ob.ObjectError, match=says):
        run(house(), op, exists=lambda eid: eid != "light.gone")
