"""The things in the house say whether the map's metres are real (house_scale.py; #7749)."""
import importlib
import os
import sys
import types

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
package = types.ModuleType("dm_house_scale")
package.__path__ = [os.path.join(ROOT, "custom_components", "dynamic_map")]
sys.modules["dm_house_scale"] = package
ob, hs = (importlib.import_module(f"dm_house_scale.{m}") for m in ("objects", "house_scale"))
KINDS = ob.load_kinds()
REAL = [("counter", 2.4, 0.61), ("fridge", 0.6, 0.65), ("bathtub", 1.7, 0.75), ("washer", 0.6, 0.6), ("bed", 1.8, 2.1), ("door", 0.88, 0.88), ("sofa", 3.1, 1.2)]


def things(stretch=1.0, real=REAL):
    return [{"id": f"{kind}{i}", "name": kind, "kind": kind, "size": [w * stretch, d * stretch]} for i, (kind, w, d) in enumerate(real)]


@pytest.mark.parametrize("stretch", [0.5, 0.8, 1.0, 1.25, 2.0])
def test_things_of_a_standard_size_say_how_far_off_the_map_is(stretch):
    found = hs.told(things(stretch), KINDS)
    assert found.stretch == pytest.approx(stretch, rel=0.03) and found.true_scale == (stretch == 1.0)
    assert "sofa" not in found.by and not found.odd       # sofas come in every size


def test_one_that_is_drawn_wrong_is_named_and_does_not_count():
    found = hs.told([*things(1.25), {"id": "w", "name": "Washroom door", "kind": "door", "size": [0.5, 0.5]}], KINDS)
    assert found.stretch == pytest.approx(1.25, rel=0.03)
    assert [(o["id"], o["side"], o["is"]) for o in found.odd] == [("w", "width", pytest.approx(0.4, abs=0.02))]


def test_too_few_things_say_nothing():
    assert hs.told(things(1.25, REAL[:3]), KINDS) is None
    assert hs.told([], KINDS) is None and hs.of_house([]) is None


def test_all_floors_count_together():
    config = {"canvas": {"w": 1000, "h": 500}, "metres_per_unit": 0.01}
    drawn = [{"id": t["id"], "kind": t["kind"], "position": [50, 50], "config": {}, "scaleX": t["size"][0] / 0.24, "scaleY": t["size"][1] / 0.24} for t in things(1.25)]
    assert hs.of_house([ob.Floor(1, drawn[:3], [], config, KINDS)]) is None
    assert hs.of_house([ob.Floor(1, drawn[:3], [], config, KINDS), ob.Floor(2, drawn[3:], [], config, KINDS)]).stretch == pytest.approx(1.25, rel=0.03)


def test_a_scanned_room_is_used_when_the_things_agree_and_refused_when_not():
    found = hs.told(things(1.25), KINDS)
    assert hs.best(found, 1.24) == 1.24 and hs.best(found) == found.stretch and hs.best(None, 1.3) == 1.3
    with pytest.raises(ValueError, match="The scan says 1.00"):
        hs.best(found, 1.0)
    with pytest.raises(ValueError, match="Too few"):
        hs.best(None)
