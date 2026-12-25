"""A new Home Assistant device finds its thing on the map: the rule (device_match.py), what follows (new_devices.py), the picture (#7746)."""
import asyncio
import importlib
import io
import json

import pytest

from test_objects import CONFIG, ROOMS, ob, ops, run   # loads the component without Home Assistant

dm, nd = importlib.import_module("dm_objects.device_match"), importlib.import_module("dm_objects.new_devices")
picture = importlib.import_module("dm_objects.pickup_picture")
AREAS = [{**ROOMS[0], "area_id": "living_room"}, {**ROOMS[1], "area_id": "office"}]


def thing(oid, kind, at, entity=None, **more):
    return {"id": oid, "name": oid.replace("_", " ").capitalize(), "kind": kind, "position": at, "config": {}, **({"entity_id": entity} if entity else {}), **more}


def house(*items, upstairs=()):
    """Two rooms on floor 1; floor 2 has a room with the same id, as the live house does."""
    return [ob.Floor(1, list(items), AREAS, CONFIG),
            ob.Floor(2, list(upstairs), [{"id": "r_off", "name": "Attic", "area_id": "attic", "polygon": [[0, 0], [100, 0], [100, 100], [0, 100]]}], CONFIG)]


def bulb(name="Bulb", area="office", entity="light.bulb", **more):
    return dm.Device("dev1", name, [{"entity_id": entity, "main": True}], "IKEA of Sweden", "TRADFRI bulb E27", area, **more)


# --- the rule ---------------------------------------------------------------------------

def test_the_only_free_lamp_in_the_room_is_linked_and_says_why():
    v = dm.match(bulb(), house(thing("lamp", "floor_lamp", [70, 50]), thing("far", "floor_lamp", [20, 50]), thing("desk", "desk", [80, 50])))
    assert (v.do, v.candidates[0]["id"], v.entities) == ("link", "lamp", ["light.bulb"])
    assert "both are in Office" in v.why


def test_two_free_lamps_are_a_question_and_a_shared_name_settles_it():
    two = house(thing("reading_lamp", "floor_lamp", [70, 50]), thing("corner_lamp", "floor_lamp", [90, 50]))
    v = dm.match(bulb(), two)
    assert v.do == "ask" and {c["id"] for c in v.candidates} == {"reading_lamp", "corner_lamp"}
    v = dm.match(bulb("Reading light"), two)
    assert (v.do, v.candidates[0]["id"]) == ("link", "reading_lamp")


def test_a_thing_with_a_living_device_is_never_linked_by_itself():
    taken = house(thing("lamp", "floor_lamp", [70, 50], "light.old"))
    v = dm.match(bulb(), taken)
    assert v.do == "ask" and v.candidates[0]["taken"]
    assert dm.match(bulb(), taken, alive=lambda e: e != "light.old").do == "link"   # the old bulb was removed


def test_rooms_with_the_same_id_on_two_floors_stay_apart():
    v = dm.match(bulb(), house(upstairs=[thing("lamp", "floor_lamp", [50, 50])]))
    assert v.do == "ask" and not v.candidates and v.room == "Office"


def test_without_a_room_only_a_name_or_being_the_only_one_is_enough():
    assert dm.match(bulb(area=None), house(thing("a", "floor_lamp", [70, 50]), thing("b", "floor_lamp", [20, 50]))).do == "ask"
    tv = dm.Device("d", "OLED83G29LA", [{"entity_id": "media_player.lg", "device_class": "tv", "main": True}], "LG")
    v = dm.match(tv, house(thing("screen", "tv", [20, 50]), thing("radio", "sofa", [70, 50])))
    assert (v.do, v.candidates[0]["id"]) == ("link", "screen")


def test_where_its_bluetooth_is_heard_ranks_but_does_not_link():
    v = dm.match(bulb(area=None, heard="office"), house(thing("a", "floor_lamp", [70, 50]), thing("b", "floor_lamp", [20, 50])))
    assert v.do == "ask" and [c["id"] for c in v.candidates] == ["a"] and "Bluetooth" in v.candidates[0]["why"]


@pytest.mark.parametrize("entities", [
    [{"entity_id": "event.button"}],
    [{"entity_id": "switch.bridge_permit_join"}],                                    # a setting, not a plug
    [{"entity_id": "sensor.uptime", "device_class": "timestamp"}], []])
def test_what_shows_nothing_is_left_alone(entities):
    assert dm.match(dm.Device("d", "Thing", entities), house(thing("p", "plug", [70, 50]))).do == "nothing"


def test_a_device_whose_entity_is_on_the_map_is_known():
    assert dm.match(bulb(), house(thing("lamp", "floor_lamp", [20, 50], "light.bulb"))).do == "nothing"


def test_words_do_not_match_inside_other_words():
    plug = dm.Device("d", "Heater", [{"entity_id": "switch.x", "main": True}], "IKEA", "GRILLPLATS plug", "office")
    assert dm.match(plug, house()).kind == "plug"


def test_a_climate_sensor_brings_its_humidity():
    s = dm.Device("d", "Air", [{"entity_id": "sensor.h", "device_class": "humidity"}, {"entity_id": "sensor.t", "device_class": "temperature"}, {"entity_id": "sensor.b", "device_class": "battery"}])
    assert dm.shown(s) == ("sensor", ["sensor.t", "sensor.h"])


# --- linking ----------------------------------------------------------------------------

def test_a_link_by_the_rule_is_marked_until_a_person_agrees():
    floors = house(thing("lamp", "floor_lamp", [70, 50], "light.gone"))
    run(floors, {"do": "link", "id": "lamp", "entity_id": "light.bulb", "why": "same room"}, exists=lambda e: e != "light.gone")
    lamp = floors[0].find("lamp")
    assert lamp["entity_id"] == "light.bulb" and "entities" not in lamp
    assert lamp["matched"] == {"entity_id": "light.bulb", "why": "same room", "unconfirmed": True}
    run(floors, {"do": "confirm", "id": "lamp"})
    assert lamp["matched"] == {"entity_id": "light.bulb", "why": "same room"}
    run(floors, {"do": "unlink", "id": "lamp", "entity_id": "light.bulb"})
    assert "matched" not in lamp and "entity_id" not in lamp


def test_looking_in_a_room_stays_on_its_floor():
    floors = house(thing("a", "plant", [70, 50]), upstairs=[thing("b", "plant", [50, 50])])
    assert [d["id"] for d in ob.search(floors, room="Attic")] == ["b"]
    assert ops.Change(floors).one("plant", "Office")[1]["id"] == "a"


# --- what follows --------------------------------------------------------------------------

class House:
    """The live house for NewDevices: real floors and operations; what the phone got is kept in `told`."""

    def __init__(self, floors, *devices):
        self.all, self.devices, self.told, self.kept = floors, {d.id: d for d in devices}, [], None

    def device(self, i): return self.devices.get(i)
    def alive(self, _entity): return True
    async def floors(self): return self.all
    async def keep(self, data): self.kept = json.loads(json.dumps(data))
    async def quiet(self, i): self.told.append((i, None))
    async def tell(self, i, title, text, buttons, marks): self.told.append((i, title, text, dict(buttons)))

    async def apply(self, changes, by):
        change = run(self.all, *changes)
        return [{"id": i} for i in change.touched]


def go(coro):
    return asyncio.run(coro)


def test_the_first_start_asks_nothing_and_a_later_one_only_about_what_came():
    home = House(house())
    assert go(nd.NewDevices(home).present(["a", "b"])) == []
    assert go(nd.NewDevices(home, home.kept).present(["b", "c"])) == ["c"] and home.kept["known"] == ["b"]


def test_linked_told_and_undone_becomes_a_question():
    home = House(house(thing("lamp", "floor_lamp", [70, 50])), bulb())
    new = nd.NewDevices(home)
    go(new.look("dev1"))
    lamp = home.all[0].find("lamp")
    assert lamp["matched"]["unconfirmed"] and list(home.told[-1][3]) == ["ok", "undo"]
    new = nd.NewDevices(home, home.kept)                      # Home Assistant restarted in between
    go(new.answer("dev1", "undo", "Costi"))
    assert "entity_id" not in lamp and list(home.told[-1][3]) == ["lamp", "new", "none"]
    go(new.answer("dev1", "lamp", "Costi"))
    assert lamp["entity_id"] == "light.bulb" and "matched" not in lamp and not new.waiting and home.told[-1] == ("dev1", None)


def test_a_new_thing_is_put_in_the_room():
    home = House(house(), bulb())
    new = nd.NewDevices(home)
    go(new.look("dev1"))
    go(new.answer("dev1", "new", "Costi"))
    (made,) = home.all[0].items
    assert (made["kind"], made["entity_id"], made["name"], made["parent"]) == ("ceiling_light", "light.bulb", "Bulb", "r_off")


def test_not_more_than_three_questions_at_a_time():
    home = House(house(), *(dm.Device(f"d{i}", f"Bulb {i}", [{"entity_id": f"light.b{i}"}], area="office") for i in range(5)))
    new = nd.NewDevices(home)
    for i in range(5):
        go(new.look(f"d{i}"))
    asked = lambda: [t[0] for t in home.told if t[1]]
    assert asked() == ["d0", "d1", "d2"]
    go(new.answer("d1", "none", "Costi"))
    assert asked() == ["d0", "d1", "d2", "d3"] and "d4" in new.waiting


def test_what_is_settled_on_the_map_needs_no_answer():
    home = House(house(thing("lamp", "floor_lamp", [70, 50])), bulb(), dm.Device("tv", "TV", [{"entity_id": "media_player.tv"}], area="office"))
    new = nd.NewDevices(home)
    go(new.look("dev1"))
    go(new.look("tv"))
    go(new.checked())
    assert set(new.waiting) == {"dev1", "tv"}                 # nothing said yet
    run(home.all, {"do": "unlink", "id": "lamp", "entity_id": "light.bulb"})
    go(new.checked())
    assert "linked" not in new.waiting["dev1"] and home.told[-1][1] == "New device: Bulb"
    run(home.all, {"do": "link", "id": "lamp", "entity_id": "light.bulb"}, {"do": "add", "kind": "tv", "room": "Office", "entity_id": "media_player.tv"})
    go(new.checked())
    assert not new.waiting


def test_a_wrong_or_late_answer_changes_nothing():
    home = House(house(thing("sofa", "sofa", [20, 50])), bulb())
    new = nd.NewDevices(home)
    go(new.look("dev1"))
    with pytest.raises(ValueError):
        go(new.answer("dev1", "sofa", "Costi"))
    go(new.answer("dev1", "none", "Costi"))
    with pytest.raises(KeyError):
        go(new.answer("dev1", "none", "Costi"))


def test_a_slow_device_is_looked_at_again_and_a_removed_one_forgotten():
    home = House(house(), dm.Device("dev1", "Slow", []))
    new = nd.NewDevices(home)
    go(new.look("dev1", last=False))
    assert "dev1" not in new.known
    home.devices["dev1"] = bulb()
    go(new.look("dev1", last=True))
    assert new.undecided("dev1")
    go(new.removed("dev1"))
    assert not new.waiting and home.told[-1] == ("dev1", None)


def test_things_without_a_device_are_listed_not_guessed():
    floors = house(thing("lamp", "floor_lamp", [70, 50]), thing("on", "floor_lamp", [80, 50], "light.on"), thing("sofa", "sofa", [20, 50]))
    assert [d["id"] for d in nd.not_connected(floors, lambda _e: True)] == ["lamp"]


# --- the picture ------------------------------------------------------------------------------

def test_the_picture_shows_the_candidates(tmp_path):
    Image = pytest.importorskip("PIL.Image")
    floors, near = house(thing("a", "floor_lamp", [70, 50]), thing("b", "floor_lamp", [75, 50])), [{"id": "a", "floor": 1}, {"id": "b", "floor": 1}]
    assert picture.draw(tmp_path, floors, near) is None and picture.draw(tmp_path, floors, []) is None
    (tmp_path / "above_floor1_lights.json").write_text(json.dumps({"box": {"x": -100, "y": 0, "w": 1200, "h": 500}}))
    Image.new("RGBA", (1200, 500), "red").save(tmp_path / "above_floor1_color.webp")
    drawn = Image.open(io.BytesIO(picture.draw(tmp_path, floors, near)))
    assert max(drawn.size) == picture.SIZE
    blue = [x for x in range(drawn.width) if drawn.getpixel((x, drawn.height // 2))[2] > 150]
    assert blue and abs((blue[0] + blue[-1]) / 2 - drawn.width / 2) < 5   # both letters, evenly around the middle
