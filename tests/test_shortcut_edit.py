"""Unit tests for shortcut_edit.py, the one-item edits behind save_shortcut (#4873)."""
import importlib.util
import os

import pytest

PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                    "custom_components", "dynamic_map", "shortcut_edit.py")
spec = importlib.util.spec_from_file_location("dynamic_map_shortcut_edit", PATH)
se = importlib.util.module_from_spec(spec)
spec.loader.exec_module(se)

ROOMS = {"room_kitchen", "room_office"}
ENTITIES = {"light.reading", "light.desk"}
exists = ENTITIES.__contains__
POS = {"horizontal": [10.0, 20.0], "vertical": [10.0, 20.0]}


def lamp(**extra):
    return {"id": "sc_lamp", "name": "Lamp", "type": "light", "entity_id": "light.desk",
            "position": dict(POS), "scaleX": 1, "scaleY": 1,
            "config": {"shape": "circle", "actions": [{"id": "a1"}], "states": []}, **extra}


def items():
    return [{"id": "decor", "name": "Table", "type": "generic", "position": dict(POS),
             "config": {}}, lamp()]


def test_create_fills_defaults_and_both_orientations():
    out, saved, created = se.upsert(items(), {"name": "Reading", "type": "light",
                                              "entity_id": "light.reading", "position": [40, 55]},
                                    ROOMS, exists)
    assert created and len(out) == 3 and out[-1] is saved
    assert saved["id"].startswith("sc_") and se.ID_RE.match(saved["id"])
    assert saved["position"] == {"horizontal": [40.0, 55.0], "vertical": [40.0, 55.0]}
    assert saved["scaleX"] == saved["scaleY"] == 1
    assert saved["config"] == {"actions": [], "states": []}


def test_create_with_unknown_id_keeps_it():
    _, saved, created = se.upsert(items(), {"id": "sc_new", "name": "N", "type": "generic",
                                            "position": {"vertical": [1, 2]}}, ROOMS, exists)
    assert created and saved["id"] == "sc_new"
    assert saved["position"] == {"horizontal": [1.0, 2.0], "vertical": [1.0, 2.0]}


@pytest.mark.parametrize("missing", ["name", "type", "position"])
def test_create_needs_name_type_position(missing):
    patch = {"name": "N", "type": "light", "position": [1, 1]}
    del patch[missing]
    with pytest.raises(se.ShortcutError, match=missing):
        se.upsert(items(), patch, ROOMS, exists)


def test_edit_merges_top_level_and_config_one_level():
    before = items()
    out, saved, created = se.upsert(before, {"id": "sc_lamp", "name": "Desk lamp",
                                             "config": {"glow": False, "shape": None}},
                                    ROOMS, exists)
    assert not created and len(out) == 2 and out[1] is saved
    assert saved["name"] == "Desk lamp" and saved["entity_id"] == "light.desk"
    assert saved["config"] == {"actions": [{"id": "a1"}], "states": [], "glow": False}
    assert before[1]["name"] == "Lamp"          # the input list is left alone
    assert out[0] is before[0]                  # other items untouched


def test_null_removes_optional_key_but_not_required():
    _, saved, _ = se.upsert(items(), {"id": "sc_lamp", "entity_id": None}, ROOMS, exists)
    assert "entity_id" not in saved
    with pytest.raises(se.ShortcutError, match="can't be removed"):
        se.upsert(items(), {"id": "sc_lamp", "name": None}, ROOMS, exists)


def test_runtime_keys_stripped_at_any_depth():
    _, saved, _ = se.upsert(items(), {"id": "sc_lamp", "_expanded": True,
                                      "config": {"actions": [{"id": "a", "_open": 1}]}},
                            ROOMS, exists)
    assert "_expanded" not in saved and saved["config"]["actions"] == [{"id": "a"}]


@pytest.mark.parametrize("patch,msg", [
    ({"entity_id": "light.nope"}, "No entity"),
    ({"parent": "room_attic"}, "No room"),
    ({"position": [120, 5]}, "inside the map"),
    ({"position": [1]}, r"\[x, y\]"),
    ({"position": {"diagonal": [1, 1]}}, "horizontal and vertical"),
    ({"scaleX": 0}, "above 0"),
    ({"scale": {"horizontal": -1}}, "above 0"),
    ({"name": "  "}, "non-empty"),
    ({"config": "x"}, "object"),
    ({"description": 3}, "string"),
])
def test_edit_refuses_bad_values(patch, msg):
    with pytest.raises(se.ShortcutError, match=msg):
        se.upsert(items(), {"id": "sc_lamp", **patch}, ROOMS, exists)


def test_edit_checks_only_given_keys():
    """An old item whose entity has gone can still be renamed."""
    old = [lamp(entity_id="light.gone", parent="room_gone")]
    _, saved, _ = se.upsert(old, {"id": "sc_lamp", "name": "Renamed"}, ROOMS, exists)
    assert saved["name"] == "Renamed" and saved["entity_id"] == "light.gone"


def test_parent_must_be_a_room():
    _, saved, _ = se.upsert(items(), {"id": "sc_lamp", "parent": "room_office"}, ROOMS, exists)
    assert saved["parent"] == "room_office"


@pytest.mark.parametrize("sid", ["../x", "a b", "", "x" * 65, 5])
def test_bad_ids_refused(sid):
    with pytest.raises(se.ShortcutError, match="id must"):
        se.upsert(items(), {"id": sid, "name": "N", "type": "t", "position": [1, 1]}, ROOMS, exists)


def test_delete_returns_the_item():
    out, removed = se.delete(items(), "sc_lamp")
    assert [x["id"] for x in out] == ["decor"] and removed["name"] == "Lamp"
    with pytest.raises(se.ShortcutError, match="No shortcut"):
        se.delete(items(), "nope")


def test_summarize_keeps_only_set_summary_keys():
    summary = se.summarize(items())
    assert summary[0] == {"id": "decor", "name": "Table", "type": "generic"}
    assert summary[1] == {"id": "sc_lamp", "name": "Lamp", "type": "light", "entity_id": "light.desk"}


def test_round_trip_deleted_item_saves_back():
    out, removed = se.delete(items(), "sc_lamp")
    back, saved, created = se.upsert(out, removed, ROOMS, exists)
    assert created and saved == lamp() and len(back) == 2
