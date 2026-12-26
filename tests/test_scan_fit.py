"""A scanned room is lined up with the map (scan_fit.py; #7749): the right room, the right way round, and the map's scale put to the test."""
import importlib
import os
import random
import sys
import types

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
package = types.ModuleType("dm_scan_fit")
package.__path__ = [os.path.join(ROOT, "custom_components", "dynamic_map")]
sys.modules["dm_scan_fit"] = package
ob, sf = (importlib.import_module(f"dm_scan_fit.{m}") for m in ("objects", "scan_fit"))
KINDS = ob.load_kinds()

# 10 x 5 m: a living room of 6 x 5 and an office of 4 x 5, whose door sits in a 10 cm recess
OFFICE = [(6, 0), (10, 0), (10, 5), (7.5, 5), (7.5, 5.1), (6.5, 5.1), (6.5, 5), (6, 5)]
ROOMS = [{"id": "liv", "name": "Living room", "polygon": [[0, 0], [60, 0], [60, 98], [0, 98]]},
         {"id": "off", "name": "Office", "polygon": [[x * 10, y / 5.1 * 100] for x, y in OFFICE]}]
DOOR, WINDOW = ((6.6, 5), (7.4, 5)), ((8.5, 0), (9.5, 0))


def opening(kind, x, y, w, d, turn=0):
    return {"id": f"{kind}{x}", "kind": kind, "position": [x * 10, y / 5.1 * 100], "rotation": turn, "config": {}, "scaleX": w / 0.24, "scaleY": d / 0.24}


THINGS = [opening("door", 7, 4.6, 0.8, 0.8, 180), opening("window", 9, 0, 1, 0.2), opening("door", 1, 4.6, 0.8, 0.8), opening("window", 3, 0, 2, 0.2)]


def house(scale=0.01, things=THINGS, rooms=ROOMS):
    return [ob.Floor(1, things, rooms, {"canvas": {"w": 1000, "h": 510}, "metres_per_unit": scale}, KINDS)]


def scanned(turn=0.0, shift=(0.0, 0.0), noise=0.0, openings=(("door", DOOR), ("window", WINDOW))):
    """(walls, openings) of the office as a phone gives them: in its own directions, from its own zero point."""
    rng = random.Random(1)
    own = lambda p: tuple(a + b + rng.uniform(-noise, noise) for a, b in zip(ob.rotate(*p, 0, 0, turn), shift))
    corners = [(6, 0), (10, 0), (10, 5), (6, 5)]
    return ([[own(a), own(b)] for a, b in zip(corners, corners[1:] + corners[:1])], [{"kind": k, "ends": [own(p) for p in ends]} for k, ends in openings])


@pytest.mark.parametrize("turn", [0, 33, 90, 137.5, 180, 270, 301])
def test_the_right_room_the_right_way_round_whatever_way_the_phone_started(turn):
    found = sf.fit(house(), *scanned(turn, (-3.2, 11.0), 0.02))
    assert (found.room["id"], found.sure, found.true_scale) == ("off", True, True)
    assert found.turn(turn) == pytest.approx(0, abs=1.5) or found.turn(turn) == pytest.approx(360, abs=1.5)
    shelf = tuple(a + b for a, b in zip(ob.rotate(9.5, 4, 0, 0, turn), (-3.2, 11.0)))     # a thing the phone saw at 9.5, 4
    assert found.at(*shelf) == pytest.approx((9.5, 4), abs=0.08)


def test_a_map_drawn_too_large_is_measured_and_its_things_still_found():
    found = sf.fit(house(0.0125), *scanned(33))
    assert not found.true_scale and found.stretch == pytest.approx(1.25, abs=0.01) and found.metres_per_unit == pytest.approx(0.01, abs=0.0001)
    assert found.skew < 0.02 and found.room["id"] == "off"
    assert found.at(*ob.rotate(9.5, 4, 0, 0, 33)) == pytest.approx((9.5 * 1.25, 4 * 1.25), abs=0.06)


def test_a_recess_counts_for_no_more_than_its_length():
    assert sf.fit(house(), *scanned()).stretch == pytest.approx(1, abs=0.004)


def test_the_opening_says_which_way_round_and_without_one_it_is_not_sure():
    assert sf.fit(house(), *scanned(openings=[("window", WINDOW)])).sure
    assert not sf.fit(house(), *scanned(openings=())).sure


def test_a_named_room_is_taken_and_an_opening_the_map_lacks_does_not_turn_it():
    more = [("door", DOOR), ("window", WINDOW), ("window", ((10, 2), (10, 3)))]
    found = sf.fit(house(), *scanned(openings=more), room="Office")
    assert found.room["id"] == "off" and found.turned == pytest.approx(0, abs=0.01) and found.off < 0.4
    assert sf.fit(house(), *scanned(), room="Living room").off > 0.5      # it obeys, and says how badly it fits


def test_half_a_room_is_refused():
    walls, openings = scanned()
    with pytest.raises(ob.ObjectError, match="no whole room"):
        sf.fit(house(), walls[:2], openings)
    with pytest.raises(ob.ObjectError, match="no room"):
        sf.fit(house(rooms=[]), walls, openings)
