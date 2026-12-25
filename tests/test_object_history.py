"""Who did what to the things in the house, taking it back, and the services agents call (object_log.py, object_services.py; #7744)."""
import importlib
import json
import types

import pytest
from test_house_app import SHORTCUTS, TOKEN, World, read, run, write

DRAWN = {"decor": True, "autoRotate": True, "shape": "rect"}
SOFA = {"id": "sofa", "name": "Sofa", "kind": "sofa", "position": [20, 40], "scaleX": 8, "scaleY": 4, "config": DRAWN}
LAMP = {"id": "lamp", "name": "Lamp", "kind": "floor_lamp", "position": [60, 40], "entity_id": "light.a", "config": {"image": "/l.svg"}}


async def ask(w, method, path, **kwargs):
    async with w.session.request(method, f"{w.url}/api/house/objects/{path}", headers={"Authorization": f"Bearer {TOKEN}"}, **kwargs) as resp:
        return resp.status, await resp.json()


async def save(w, items, by="Costin", **more):
    status, answer = await w.post({"files": {SHORTCUTS: items}, "by": by, **more})
    assert status == 200, answer
    return answer["revision"]


def world(mods, tmp_path, scenario):
    async def go(w):
        await save(w, [SOFA, LAMP])
        await scenario(w)
    run(mods, tmp_path, go)


def test_every_save_tells_what_changed_and_who_said_what(mods, tmp_path):
    async def scenario(w):
        await save(w, [{**SOFA, "position": [30, 40]}, LAMP], by="scan", how="scan")
        await save(w, [{**SOFA, "position": [30, 40], "name": "Couch", "config": {**DRAWN, "actions": []}}, LAMP], by="niffty", how="agent")
        _, answer = await ask(w, "GET", "changes", params={"id": "sofa", "limit": "2"})
        renamed, moved = answer["changes"]
        assert (renamed["what"], renamed["before"], renamed["after"]) == ("changed", {"name": "Sofa", "config.actions": None}, {"name": "Couch", "config.actions": []})
        assert (moved["how"], moved["floor"], moved["before"]) == ("scan", 2, {"position": [20, 40]})
        origins = (await ask(w, "GET", "origins"))[1]["origins"]
        assert {k: v["how"] for k, v in origins["sofa"].items()} == {"place": "scan", "name": "agent", "size": "hand"}
        assert origins["lamp"]["device"]["by"] == "Costin"
        assert w.mods.store.Store(w.house).objects.origins() == origins   # still known after a restart
    world(mods, tmp_path, scenario)


def test_the_programs_own_rewrite_is_nobodys_opinion(mods, tmp_path):
    async def scenario(w):
        await save(w, [{**SOFA, "position": [21, 40]}, LAMP], by="ha_dev", how="system")
        assert (await ask(w, "GET", "origins"))[1]["origins"]["sofa"]["place"]["by"] == "Costin"
    world(mods, tmp_path, scenario)


def test_undo_takes_back_one_object_or_the_whole_save(mods, tmp_path):
    async def scenario(w):
        moved = await save(w, [{**SOFA, "position": [30, 40]}, {**LAMP, "name": "Big lamp"}, {"id": "new", "name": "New"}])
        assert (await ask(w, "POST", "undo", json={"revision": moved, "id": "sofa", "by": "Costin"}))[0] == 200
        assert [o["name"] for o in read(w.files, SHORTCUTS)] == ["Sofa", "Big lamp", "New"] and read(w.files, SHORTCUTS)[0] == SOFA
        gone = await save(w, [SOFA])
        assert (await ask(w, "POST", "undo", json={"revision": gone, "by": "Costin"}))[0] == 200
        assert {o["id"]: o for o in read(w.files, SHORTCUTS)}["lamp"] == {**LAMP, "name": "Big lamp"}
        added = await save(w, [*read(w.files, SHORTCUTS), {"id": "x", "name": "X"}])
        await ask(w, "POST", "undo", json={"revision": added, "by": "Costin"})
        assert "x" not in {o["id"] for o in read(w.files, SHORTCUTS)}
    world(mods, tmp_path, scenario)


def test_undo_never_loses_a_later_change(mods, tmp_path):
    async def scenario(w):
        first = await save(w, [{**SOFA, "position": [30, 40]}, LAMP])
        await save(w, [{**SOFA, "position": [35, 40]}, LAMP])
        status, answer = await ask(w, "POST", "undo", json={"revision": first, "by": "x"})
        assert status == 409 and "changed again since" in answer["error"]
        assert read(w.files, SHORTCUTS)[0]["position"] == [35, 40]
        assert (await ask(w, "POST", "undo", json={"revision": 999, "by": "x"}))[0] == 409
        assert (await ask(w, "POST", "undo", json={"by": "x"}))[0] == 400
    world(mods, tmp_path, scenario)


class Refused(Exception):
    pass


@pytest.fixture
def services(mods, monkeypatch):
    module = importlib.import_module("dm_component.object_services")

    async def writer(_hass, call, writers):
        if call.user not in writers:
            raise Refused
        return call.user
    monkeypatch.setattr(module, "check_writer", writer)
    monkeypatch.setattr(module, "ServiceValidationError", Refused)
    return module


def call(user="niffty", **data):
    return types.SimpleNamespace(user=user, data={"how": "agent", "limit": 20, **data})


def test_an_agent_changes_one_object_through_home_assistant(mods, services, tmp_path):
    async def scenario(w):
        write(w.files, {"config_floor2.json": {"canvas": {"w": 1000, "h": 1000}, "metres_per_unit": 0.01},
                        "rooms_floor2.json": [{"id": "r", "name": "Living", "polygon": [[0, 0], [100, 0], [100, 100], [0, 100]]}]})
        w.hass.data["dynamic_map"]["house"] = w.link
        w.hass.states = types.SimpleNamespace(get={"light.new": 1}.get)
        services.er.async_get.return_value.async_get = {}.get
        await w.link._sync()
        s = services.ObjectServices(w.hass, ["niffty"])
        with pytest.raises(Refused):
            await s.async_change(call("guest", changes=[{"do": "remove", "id": "sofa"}]))
        with pytest.raises(Refused, match="No entity"):   # the second is wrong: the first is not saved either
            await s.async_change(call(changes=[{"do": "move", "id": "sofa", "by": [1, 0]}, {"do": "link", "id": "sofa", "entity_id": "light.gone"}]))
        assert read(w.files, SHORTCUTS) == [SOFA, LAMP]

        done = await s.async_change(call(changes=[{"do": "move", "id": "sofa", "by": [1, 0]}, {"do": "link", "id": "sofa", "entity_id": "light.new"}]))
        assert done["objects"][0]["at"] == [3, 4] and done["objects"][0]["entities"] == ["light.new"]
        assert read(w.files, SHORTCUTS) == read(w.copy, SHORTCUTS) and read(w.files, SHORTCUTS)[1] == LAMP
        history = await s.async_history(call(id="sofa"))
        assert (history["changes"][0]["by"], history["changes"][0]["how"]) == ("niffty", "agent")

        await s.async_undo(call(revision=int(done["revision"])))
        found = await s.async_list(types.SimpleNamespace(data={"room": "living", "kind": "sofa"}))
        assert found["objects"][0]["at"] == [2, 4] and found["objects"][0]["entities"] == []

        said = [{"do": "add", "kind": "floor_lamp", "name": "New lamp", "place": {"near": "sofa", "side": "left"}}]
        (new,) = (await s.async_change(call(changes=said, own_only=True)))["objects"]
        assert new["unconfirmed"] and (new["beside"][0]["id"], new["beside"][0]["side"]) == ("sofa", "left")
        with pytest.raises(Refused, match="by a person"):
            await s.async_change(call(changes=[{"do": "remove", "id": "sofa"}], own_only=True))
        assert json.dumps(found)
    world(mods, tmp_path, scenario)


def test_two_agents_at_once_both_get_their_change(mods, services, tmp_path, monkeypatch):
    async def scenario(w):
        w.hass.data["dynamic_map"]["house"] = w.link
        await w.link._sync()
        s, real = services.ObjectServices(w.hass, ["niffty"]), w.link.async_save

        async def beaten(*args, **kwargs):   # somebody saves just before we do
            monkeypatch.setattr(w.link, "async_save", real)
            await save(w, [SOFA, {**LAMP, "name": "Theirs"}])
            return await real(*args, **kwargs)
        monkeypatch.setattr(w.link, "async_save", beaten)
        await s.async_change(call(changes=[{"do": "rename", "id": "sofa", "name": "Mine"}]))
        assert [o["name"] for o in read(w.files, SHORTCUTS)] == ["Mine", "Theirs"]
    world(mods, tmp_path, scenario)
