"""A place said in words becomes rectangles on the floor (vacuum_area.py), and those the robot's own (vacuum_align.py) (#8832)."""
import importlib

import pytest

from test_objects import ob   # loads the component without Home Assistant

al, ar = importlib.import_module("dm_objects.vacuum_align"), importlib.import_module("dm_objects.vacuum_area")
tg = importlib.import_module("dm_objects.object_targets")

# 10 x 8 m. Living and dining are one open space; a wall with no way through parts them from the kitchen, another from the office.
CONFIG = {"canvas": {"w": 1000, "h": 800}, "metres_per_unit": 0.01,
          "walls": [{"points": [[60, 0], [60, 50]], "thickness": 10}, {"points": [[0, 50], [100, 50]], "thickness": 10}]}


def box(name, x0, y0, x1, y1):
    return {"id": f"r_{name}", "name": name, "polygon": [[x * 10, y * 12.5] for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]}


ROOMS = [box("Living room", 0, 0, 3, 4), box("Dining room", 3, 0, 6, 4), box("Kitchen", 6, 0, 10, 4), box("Office", 0, 4, 5, 8), box("Bedroom", 5, 4, 10, 8)]


def thing(oid, kind, x, y, w, d, turn=0):
    """In metres."""
    return {"id": oid, "name": oid.capitalize(), "kind": kind, "position": [x * 10, y * 12.5], "scaleX": w / 0.24, "scaleY": d / 0.24, "rotation": turn, "config": {}}


THINGS = [thing("table", "dining_table", 4, 2, 1.6, 1), thing("couch", "sofa", 1.5, 1, 2, 1), thing("daybed", "sofa", 2, 7, 2, 1),
          thing("telly", "tv_unit", 1.5, 3.7, 1.6, 0.4, 180), thing("steps", "stairs", 7, 1, 1, 2), thing("shelf", "shelf", 5.6, 2, 0.4, 0.4, 90)]


def floor(*things, number=1):
    return ob.Floor(number, list(things or THINGS), ROOMS, CONFIG)


def area(*things, **said):
    return ar.find_area(tg.Targets([floor(*things)]), **said)


def covers(found, x, y):
    return any(x0 <= x <= x1 and y0 <= y <= y1 for x0, y0, x1, y1 in found.rects)


# --- the area ---------------------------------------------------------------------------

def test_around_a_thing_goes_into_the_open_room_next_door():
    found = area(near="table")
    assert found.said == "around the table" and found.rects == [[2.5, 0.8, 5.5, 3.2]]


def test_no_wall_is_crossed():
    found = area(near="shelf")
    assert covers(found, 5, 2) and not any(x1 > 5.96 for _, _, x1, _ in found.rects)


def test_moving_the_thing_moves_the_area():
    there = area(near="couch").rects
    assert area(thing("couch", "sofa", 4, 2, 2, 1), near="couch").rects != there and covers(area(thing("couch", "sofa", 4, 2, 2, 1), near="couch"), 5.3, 2)


def test_two_of_a_kind_are_a_question_and_the_room_answers_it():
    with pytest.raises(tg.Several) as err:
        area(near="sofa")
    assert err.value.each == [("Couch", "Living room"), ("Daybed", "Office")]
    assert area(near="sofa", room="office").said == "around the daybed"


@pytest.mark.parametrize("where, inside, outside", [("front", (1.5, 2), (1.5, 0.2)), ("behind", (1.5, 0.2), (1.5, 2)), ("right", (3, 1), (0.2, 1)), ("left", (0.2, 1), (3, 1))])
def test_one_side_of_a_thing(where, inside, outside):
    found = area(near="couch", where=where)
    assert covers(found, *inside) and not covers(found, *outside) and not covers(found, 1.5, 1)


def test_a_turned_things_front_turns_with_it():
    found = area(thing("couch", "sofa", 3, 2, 2, 1, 90), near="couch", where="front")
    assert covers(found, 2, 2) and not covers(found, 4, 2)


def test_under_and_between():
    assert area(near="table", where="under").rects == [[3.1, 1.4, 4.9, 2.6]]
    assert area(near="couch", other="telly").rects == [[0.7, 1.5, 2.3, 3.5]]


def test_a_whole_room_its_side_and_its_corner():
    assert area(room="Dining Room").rects == [[3, 0, 5.95, 3.95]]
    assert area(room="living room", where="side", near="telly").rects == [[0, 2, 3, 3.95]]
    assert area(room="living room", where="side", near="dining room").rects == [[1.5, 0, 3, 3.95]]
    assert area(room="living room", where="side", near="telly", reach=1).rects == [[0, 3, 3, 3.95]]
    assert covers(area(room="office", where="corner", near="daybed"), 0.1, 7.9)
    with pytest.raises(ob.ObjectError, match="which corner of the office"):
        area(room="office", where="corner")


def window(oid, x, y):
    return thing(oid, "window", x, y, 1, 0.2)


def test_a_window_is_found_from_the_rooms_whose_wall_it_is_in():
    glass = window("glass", 1.5, -0.1), window("pane", 9, -0.1), window("skylight", 2, 8.1)
    side = area(*glass, room="living room", where="side", near="window")
    assert side.said == "the side of the living room by the glass" and side.rects == [[0, 0, 3, 2]]
    hatch = thing("hatch", "door", 3, 2, 0.8, 0.1)          # between two rooms: in both
    assert area(hatch, room="living room", where="side", near="door").rects == area(hatch, room="living room", where="side", near="dining room").rects
    named = {**hatch, "name": "Kitchen door"}               # the room itself comes before what is named after it
    assert area(named, room="dining room", where="side", near="kitchen").rects == area(room="dining room", where="side", near="kitchen").rects
    assert area(hatch, room="dining room", where="side", near="door").rects == [[3, 0, 4.5, 3.95]]


def test_several_at_one_side_mean_that_side_and_at_two_they_are_a_question():
    row = window("one", 0.7, -0.1), window("two", 2.3, -0.1), window("far", 9, -0.1)
    assert area(*row, room="living room", where="side", near="windows").rects == [[0, 0, 3, 2]]
    with pytest.raises(tg.Several) as err:
        area(*row, window("west", -0.1, 3), room="living room", where="side", near="windows")
    assert [name for name, _ in err.value.each] == ["One", "Two", "West"]


@pytest.mark.parametrize("many", ["couches", "Couchs", "sofas"])
def test_a_plural_finds_the_thing(many):
    assert area(near=many, room="living room").said == "around the couch"


def test_stairs_are_never_part_of_it():
    assert not covers(area(room="kitchen"), 7, 1) and area(room="kitchen").square_metres > 10


def test_what_makes_no_area_says_so():
    for said, why in (({}, "a thing, or a room"), ({"near": "piano"}, "No object 'piano'"), ({"near": "steps", "where": "under"}, "no floor to clean")):
        with pytest.raises(ob.ObjectError, match=why):
            area(**said)


# --- the robot's map ----------------------------------------------------------------------

def robots(way, off=(30, 25), stretch=1.0, jitter=0.04):
    """The rooms as a robot that started in direction `way` has them, each side a little off."""
    true, out = al.Align(1, way, stretch, off, 0, 0, 0), {}
    for i, r in enumerate(ROOMS):
        a, b = (true.point(*(v * k for v, k in zip(r["polygon"][j], (0.1, 0.08)))) for j in (0, 2))
        (x0, x1), (y0, y1) = sorted((a[0], b[0])), sorted((a[1], b[1]))
        e = 1000 * jitter * (-1) ** i
        out[str(i + 1)] = {"name": r["name"], "x0": x0 + e, "y0": y0 - e, "x1": x1 + e, "y1": y1 - e}
    return out


@pytest.mark.parametrize("way", range(4))
def test_every_way_round_is_found(way):
    found = al.fit(robots(way), [floor()])
    assert found.way == way and found.agree == 20 and found.error < 0.06
    true = al.Align(1, way, 1.0, (30, 25), 0, 0, 0)
    assert found.moved(true, floor()) < 0.1
    assert al.Align.from_dict(found.as_dict()) == found


def test_a_room_that_differs_does_not_pull_the_rest():
    rooms = robots(2)
    del rooms["2"]                       # the robot's living room holds the dining room, and its kitchen ends at a counter
    rooms["1"]["x0"] -= 3000
    rooms["3"]["y1"] -= 600
    assert al.fit(rooms, [floor()]).moved(al.Align(1, 2, 1.0, (30, 25), 0, 0, 0), floor()) < 0.12


def test_the_right_floor_and_scale():
    other = ob.Floor(2, [], [box("Bath", 0, 0, 3, 3)], CONFIG)
    found = al.fit(robots(1, stretch=0.9), [other, floor()])
    assert found.floor == 1 and found.stretch == pytest.approx(0.9, abs=0.02)


def test_maps_that_do_not_fit_are_refused():
    rooms = robots(2)
    with pytest.raises(ob.ObjectError, match="too few rooms"):
        al.fit({k: rooms[k] for k in ("1", "2")}, [floor()])
    for i, r in enumerate(rooms.values()):
        for k in ("x0", "x1", "y0", "y1"):
            r[k] += 900 * (i * 7 % 5) * (1 if k[0] == "x" else -1)
    with pytest.raises(ob.ObjectError):
        al.fit(rooms, [floor()])


def test_a_narrow_strip_is_widened_for_the_robot():
    x0, y0, x1, y1 = al.Align(1, 0, 1.0, (0, 0), 0, 0, 0).zone([1, 1, 1.3, 3])
    assert (x1 - x0, y1 - y0) == (500, 2000) and (x0 + x1) / 2 == 1150
