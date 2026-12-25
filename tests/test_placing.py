"""Places said in words: beside, on, between, in a room (placing.py; #7745)."""
import sys

import pytest

from test_objects import ob, ops   # loads the component without Home Assistant

pl = sys.modules["dm_objects.placing"]
CONFIG = {"canvas": {"w": 1000, "h": 500}, "metres_per_unit": 0.01}   # 10 x 5 m
ROOMS = [{"id": "r_liv", "name": "Living Room", "polygon": [[0, 0], [50, 0], [50, 100], [0, 100]]},
         {"id": "r_off", "name": "Office", "polygon": [[50, 0], [100, 0], [100, 100], [50, 100]]}]


def thing(oid, kind, at, drawn=None, turn=0, **more):
    obj = {"id": oid, "name": more.pop("name", oid.title()), "kind": kind, "position": [at[0] * 10, at[1] * 20], "rotation": turn, "config": {}, **more}
    if drawn:
        obj["scaleX"], obj["scaleY"] = drawn[0] / 0.24, drawn[1] / 0.24
    return obj


def house(*more):
    """A 2 x 0.9 m sofa with its back to the top wall, a rug before it, a TV unit with a TV at the bottom wall."""
    return [ob.Floor(1, [thing("sofa", "sofa", [2.5, 0.5], [2, 0.9]), thing("rug", "rug", [2.5, 2], [3, 2]),
                         thing("unit", "tv_unit", [2.5, 4.7], [1.6, 0.45], 180, tall=0.5, name="TV unit"), thing("tv", "tv", [2.5, 4.7], part_of="unit", name="TV", size=[0.9, 0.1]),
                         thing("desk", "desk", [7.5, 0.4], [1.4, 0.7]), *more], ROOMS, CONFIG)]


def add(floors, kind, place, how="agent", **more):
    change = ops.Change(floors, how)
    change.run({"do": "add", "kind": kind, "place": place, **more})
    floor = floors[0]
    obj = floor.find(change.touched[0])
    return obj, floor.describe(obj), pl.beside(floor, obj)


def free(floor, obj):
    """Inside its room and on nobody's floor space."""
    mine, room = pl.corners(*floor.at(obj), pl.size_of(floor, obj), floor.turn_of(obj)), floor.room_of(obj)
    search = pl.Search(floor, room, floor.kind(obj), pl.size_of(floor, obj), [obj["id"]])
    return pl.fits(mine, search.walls) and not any(pl.overlap(mine, b) for b in search.boxes)


def test_a_lamp_next_to_the_sofa():
    floors = house()
    lamp, told, near = add(floors, "floor_lamp", {"near": "sofa"}, name="Floor lamp")
    assert told["room"] == "Living Room" and told["unconfirmed"] and free(floors[0], lamp)
    assert near[0]["name"] == "Sofa" and near[0]["side"] == "left" and near[0]["away"] <= 0.06
    assert told["at"][1] < 0.5   # at the sofa's back, not in the way


@pytest.mark.parametrize("turn", [0, 90, 215])
@pytest.mark.parametrize("side", ["left", "right", "front", "behind"])
def test_a_side_is_the_side_whichever_way_it_stands(side, turn):
    floors = [ob.Floor(1, [thing("sofa", "sofa", [2.5, 2.5], [2, 0.9], turn)], ROOMS, CONFIG)]
    lamp, _, near = add(floors, "floor_lamp", {"near": "Sofa", "side": side})
    assert near[0]["side"] == side and free(floors[0], lamp)


def test_a_taken_side_gives_the_other_and_a_named_one_the_next_place_along():
    floors = house(thing("plant", "plant", [1.2, 0.5], [0.6, 0.9]))
    _, _, near = add(floors, "floor_lamp", {"near": "sofa"})
    assert next(n for n in near if n["id"] == "sofa")["side"] == "right"
    lamp, told, _ = add(floors, "floor_lamp", {"near": "sofa", "side": "left"})
    assert free(floors[0], lamp) and told["at"][0] < 1.5


def test_a_chair_before_a_desk_looks_at_it():
    chair, told, _ = add(house(), "office_chair", {"near": "desk", "side": "front"})
    assert told["turn"] == 180 and told["room"] == "Office"


def test_on_it_is_a_part_of_it_at_its_height():
    floors = house()
    speaker, told, _ = add(floors, "speaker", {"on": "TV unit"})
    assert told["part_of"] == "unit" and told["above"] == 0.5
    assert not pl.overlap(*[pl.corners(*floors[0].at(o), pl.size_of(floors[0], o), 180) for o in (speaker, floors[0].find("tv"))])


def test_between_two():
    _, told, _ = add(house(), "table", {"between": ["sofa", "unit"]})
    assert told["at"] == [2.5, 2.6]   # the rug is no obstacle


def test_a_wall_and_a_corner():
    floors = house()
    shelf, told, _ = add(floors, "shelf", {"room": "Office", "spot": "wall"})
    assert told["at"] == [pytest.approx(5.22, abs=0.02), pytest.approx(2.5, abs=0.06)] and told["turn"] == 270 and free(floors[0], shelf)
    plant, told, _ = add(floors, "plant", {"near": "desk", "spot": "corner"})
    assert free(floors[0], plant) and told["at"][1] < 0.4 and min(told["at"][0] - 5, 10 - told["at"][0]) < 0.4


def test_the_middle_of_a_room_unless_something_stands_there():
    assert add(house(), "plant", {"room": "Office"})[1]["at"] == [7.5, 2.5]
    floors = house(thing("table", "table", [7.5, 2.5], [1.2, 0.8]))
    plant, told, _ = add(floors, "plant", {"room": "Office"})
    assert free(floors[0], plant) and 0.5 < abs(told["at"][1] - 2.5) < 0.8


def test_a_sensor_needs_no_floor_space_but_its_own_badge():
    floors = house()
    (_, a, _), (_, b, _) = (add(floors, "sensor", {"room": "Office"}) for _ in range(2))
    assert a["at"] == [7.5, 2.5] and 0.25 < abs(a["at"][0] - b["at"][0]) + abs(a["at"][1] - b["at"][1]) < 0.5


def test_move_by_words_takes_the_parts():
    floors = house()
    change = ops.Change(floors)
    change.run({"do": "move", "id": "TV unit", "place": {"room": "Office", "spot": "wall"}})
    unit, tv = (floors[0].describe(floors[0].find(i)) for i in ("unit", "tv"))
    assert unit["room"] == tv["room"] == "Office" and unit["at"] == tv["at"] and sorted(change.touched) == ["tv", "unit"]
    change.run({"do": "move", "id": "tv", "place": {"near": "sofa", "side": "left"}})
    assert "part_of" not in floors[0].find("tv")


def test_a_thing_moved_to_the_middle_keeps_its_direction():
    floors = house()
    ops.Change(floors).run({"do": "move", "id": "unit", "place": {"room": "Office"}})
    assert floors[0].describe(floors[0].find("unit"))["turn"] == 180


@pytest.mark.parametrize("place, says", [
    ({"side": "left"}, "place needs near"),
    ({"near": "piano"}, "No object 'piano'"),
    ({"near": "sofa", "room": "Office"}, "No object 'sofa' in Office"),
    ({"near": "sofa", "side": "above"}, "side must be one of"),
    ({"room": "Office", "spot": "roof"}, "spot must be one of"),
    ({"near": "lamp"}, r"Several objects are 'lamp': Lamp in Living Room \(l1\), Lamp in Office \(l2\)"),
    ({"between": ["sofa"]}, "between needs two"),
])
def test_refuses(place, says):
    floors = house(thing("l1", "floor_lamp", [0.5, 3], name="Lamp"), thing("l2", "floor_lamp", [9, 3], name="Lamp"))
    with pytest.raises(ob.ObjectError, match=says):
        add(floors, "plant", place)


def test_says_when_nothing_is_free():
    with pytest.raises(ob.ObjectError, match="No free place in Office for something of 4.9 by 4.8 m"):
        add(house(), "stairs", {"room": "Office"}, size=[4.9, 4.8])
    assert add(house(), "stairs", {"room": "Office", "tight": True}, size=[4.9, 4.8])[1]["at"] == [7.5, 2.5]


def test_an_agent_changes_only_its_own_unless_allowed():
    floors = house()
    lamp = add(floors, "floor_lamp", {"near": "sofa"}, name="Lamp")[0]
    own = lambda op: ops.Change(floors, "agent", own_only=True).run(op)
    own({"do": "move", "id": "Lamp", "place": {"near": "sofa", "side": "right"}})
    with pytest.raises(ob.ObjectError, match="by a person: Sofa"):
        own({"do": "move", "id": "sofa", "by": [1, 1]})
    with pytest.raises(ob.ObjectError, match="Only a person"):
        own({"do": "confirm", "id": lamp["id"]})
    ops.Change(floors, "hand").run({"do": "confirm", "id": lamp["id"]})
    with pytest.raises(ob.ObjectError, match="by a person: Lamp"):
        own({"do": "remove", "id": lamp["id"]})
