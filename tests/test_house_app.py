"""The house app (house_app/) and Home Assistant's link to it (house_link.py), run against each other (#7663).

Home Assistant itself is not installed here: `hass` is the few things the link uses.
"""
import asyncio
import importlib
import json
import os
import sys
import types
from unittest.mock import MagicMock

import aiohttp
import pytest
from aiohttp import web

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COMPONENT = os.path.join(ROOT, "custom_components", "dynamic_map")
TOKEN, MODELS_TOKEN = "t" * 32, "m" * 32
ROOMS, SHORTCUTS = "rooms_floor2.json", "shortcuts_floor2.json"


@pytest.fixture(scope="module")
def mods():
    """house_app's modules and the integration's house_link, imported with Home Assistant stubbed."""
    before = dict(sys.modules)
    path = list(sys.path)
    for name in ("core", "components", "exceptions", "helpers", "helpers.aiohttp_client", "helpers.dispatcher"):
        sys.modules[f"homeassistant.{name}"] = MagicMock()
    sys.modules["homeassistant"] = MagicMock()
    sys.modules["voluptuous"] = MagicMock()
    sys.modules["homeassistant.core"].callback = lambda fn: fn
    for name in ("ServiceValidationError", "Unauthorized"):
        setattr(sys.modules["homeassistant.exceptions"], name, type(name, (Exception,), {"__init__": lambda self, *a, **k: Exception.__init__(self, *a)}))
    sys.modules["homeassistant.helpers.aiohttp_client"].async_get_clientsession = lambda hass: hass.session
    package = types.ModuleType("dm_component")
    package.__path__ = [COMPONENT]
    sys.modules["dm_component"] = package
    sys.path[:0] = [os.path.join(ROOT, "house_app"), COMPONENT]
    out = types.SimpleNamespace(app=importlib.import_module("app"), store=importlib.import_module("store"),
                                link=importlib.import_module("dm_component.house_link"),
                                service=importlib.import_module("dm_component.house_service"))
    yield out
    sys.path[:] = path
    for name in set(sys.modules) - set(before):
        del sys.modules[name]


class Hass:
    def __init__(self, root, session):
        self.session, self.data = session, {"dynamic_map": {}}
        self.config = types.SimpleNamespace(path=lambda *parts: os.path.join(root, *parts))
        self.tasks = []

    async def async_add_executor_job(self, fn, *args):
        return await asyncio.to_thread(fn, *args)

    def async_create_background_task(self, coro, name):
        self.tasks.append(asyncio.ensure_future(coro))


def write(folder, files):
    for name, content in files.items():
        path = os.path.join(folder, name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(content if isinstance(content, str) else json.dumps(content))


def read(folder, name):
    with open(os.path.join(folder, name), encoding="utf-8") as fh:
        return json.load(fh)


async def until(check, seconds=10):
    for _ in range(int(seconds * 50)):
        if check():
            return
        await asyncio.sleep(0.02)
    raise AssertionError("did not happen in time")


class World:
    """A running house app, and one Home Assistant that follows it."""

    def __init__(self, mods, tmp):
        self.mods, self.house = mods, str(tmp / "house")
        self.files, self.ha = os.path.join(self.house, "files"), str(tmp / "ha")
        self.copy = os.path.join(self.ha, "dynamic_map_data")
        os.makedirs(self.copy)
        write(self.files, {ROOMS: [{"id": "r1"}], SHORTCUTS: [{"id": "a"}], "config_floor2.json": {"name": "Living"},
                           "icons/lamp.svg": "<svg></svg>"})

    async def start_app(self, port=0):
        passes = importlib.import_module("scan_pass").ScanPasses(TOKEN, "https://house.tailad1bae.ts.net")
        scans = importlib.import_module("scans").Scans(self.house, None, None, passes)
        self.runner = web.AppRunner(self.mods.app.make_app(self.house, TOKEN, models_token=MODELS_TOKEN, scans=scans), shutdown_timeout=0.1)
        await self.runner.setup()
        site = web.TCPSite(self.runner, "127.0.0.1", port)
        await site.start()
        self.port = site._server.sockets[0].getsockname()[1]
        self.url = f"http://127.0.0.1:{self.port}"

    async def __aenter__(self):
        self.session = aiohttp.ClientSession()
        await self.start_app()
        self.hass = Hass(self.ha, self.session)
        self.link = self.mods.link.HouseLink(self.hass, self.url, TOKEN)
        return self

    async def __aexit__(self, *_):
        for task in self.hass.tasks:
            task.cancel()
        await self.session.close()
        await self.runner.cleanup()

    async def post(self, body, token=TOKEN):
        async with self.session.post(f"{self.url}/api/house/save", json=body,
                                     headers={"Authorization": f"Bearer {token}"}) as resp:
            return resp.status, await resp.json()


def run(mods, tmp_path, scenario):
    async def go():
        async with World(mods, tmp_path) as world:
            await scenario(world)
    asyncio.run(asyncio.wait_for(go(), 60))


def test_home_assistant_becomes_a_copy_and_follows_saves(mods, tmp_path):
    async def scenario(w):
        write(w.copy, {ROOMS: [{"id": "old"}], "rooms_floor9.json": [], "shortcuts_floor2.json.bak-x": "keep me"})
        w.link.async_start()
        await until(lambda: w.link.revision == "0")
        assert read(w.copy, ROOMS) == [{"id": "r1"}] and os.path.exists(os.path.join(w.copy, "icons/lamp.svg"))
        assert not os.path.exists(os.path.join(w.copy, "rooms_floor9.json"))
        assert os.path.exists(os.path.join(w.copy, "shortcuts_floor2.json.bak-x"))
        # Someone else saves: the waiting read ends and the copy follows.
        assert (await w.post({"files": {SHORTCUTS: [{"id": "b"}]}, "by": "page"}))[0] == 200
        await until(lambda: read(w.copy, SHORTCUTS) == [{"id": "b"}])
    run(mods, tmp_path, scenario)


def test_a_save_from_home_assistant_is_in_both_places_when_it_returns(mods, tmp_path):
    async def scenario(w):
        await w.link.async_save({ROOMS: [{"id": "r2"}], "icons/new.svg": "<svg/>"}, by="Costin")
        assert read(w.files, ROOMS) == read(w.copy, ROOMS) == [{"id": "r2"}]
        await w.link.async_save(dict.fromkeys([ROOMS, SHORTCUTS, "config_floor2.json"]) | {"rooms_floor3.json": []}, by="Costin")
        assert sorted(os.listdir(w.copy)) == ["icons", "rooms_floor3.json"]
        with open(os.path.join(w.house, "history.jsonl"), encoding="utf-8") as fh:
            lines = [json.loads(line) for line in fh]
        assert [(x["revision"], x["by"]) for x in lines] == [(1, "Costin"), (2, "Costin")]
        assert read(os.path.join(w.house, "history", "1"), ROOMS) == [{"id": "r2"}]
    run(mods, tmp_path, scenario)


def test_a_save_on_an_old_version_changes_nothing(mods, tmp_path):
    async def scenario(w):
        store = w.runner.app[w.mods.app.STORE]
        seen = store.shas[SHORTCUTS]
        await w.post({"files": {SHORTCUTS: [{"id": "theirs"}]}, "by": "page"})
        with pytest.raises(w.mods.link.HouseConflict):
            await w.link.async_save({SHORTCUTS: [{"id": "mine"}], ROOMS: []}, by="x", base={SHORTCUTS: seen})
        assert read(w.files, SHORTCUTS) == read(w.copy, SHORTCUTS) == [{"id": "theirs"}]   # and ours is fresh
        assert read(w.files, ROOMS) == [{"id": "r1"}]
        await w.link.async_save({SHORTCUTS: [{"id": "mine"}]}, by="x", base={SHORTCUTS: store.shas[SHORTCUTS]})
        assert read(w.copy, SHORTCUTS) == [{"id": "mine"}]
    run(mods, tmp_path, scenario)


def test_the_app_away_stops_saving_only_and_is_caught_up_with(mods, tmp_path, monkeypatch):
    async def scenario(w):
        monkeypatch.setattr(w.mods.link, "RETRY_S", (0.05,))
        w.link.async_start()
        await until(lambda: w.link.revision == "0")
        await w.runner.cleanup()
        with pytest.raises(w.mods.link.HouseError, match="not saved"):
            await w.link.async_save({ROOMS: []}, by="x")
        assert read(w.copy, ROOMS) == [{"id": "r1"}]
        write(w.files, {ROOMS: [{"id": "restored"}]})
        w.link.revision = "7"   # a restored backup may have a lower revision than the one we saw
        await w.start_app(w.port)
        await until(lambda: read(w.copy, ROOMS) == [{"id": "restored"}])
    run(mods, tmp_path, scenario)


def test_a_house_that_lost_its_floors_never_empties_the_copy(mods):
    assert mods.link.plan({ROOMS: "a"}, {}) == ([], [])
    assert mods.link.plan({ROOMS: "a"}, {"outside.json": "b"}) == ([], [])
    assert mods.link.plan({ROOMS: "a", "outside.json": "x"}, {ROOMS: "b", "../evil": "c"}) == ([ROOMS], ["outside.json"])


def test_only_house_files_and_only_with_the_token(mods, tmp_path):
    async def scenario(w):
        assert (await w.post({"files": {ROOMS: []}, "by": "x"}, token="wrong"))[0] == 401
        async with w.session.get(f"{w.url}/api/house/files/{ROOMS}") as resp:
            assert resp.status == 401
        for files in ({"../x.json": []}, {"secrets.yaml": "a"}, {ROOMS: {"not": "a list"}}, {"icons/a.svg": "text"},
                      {"icons/../../a.svg": "<svg/>"}, {"history.jsonl": None}, {}, []):
            assert (await w.post({"files": files, "by": "x"}))[0] == 400, files
        assert (await w.post(["nope"]))[0] == 400
        assert w.runner.app[w.mods.app.STORE].revision == 0
        async with w.session.get(f"{w.url}/api/house/%2e%2e/history.jsonl") as resp:
            assert resp.status in (401, 404)
        with pytest.raises(SystemExit):
            w.mods.app.make_app(w.house, "")
    run(mods, tmp_path, scenario)


def test_without_a_house_app_home_assistant_keeps_the_files_itself(mods, tmp_path):
    async def scenario(w):
        write(w.copy, {ROOMS: [{"id": "r1"}]})
        alone = w.mods.link.HouseLink(w.hass, None, None)
        alone.async_start()
        await alone.async_save({ROOMS: [{"id": "r2"}], "icons/x.svg": "<svg/>"}, by="x")
        assert w.hass.tasks == [] and read(w.copy, ROOMS) == [{"id": "r2"}]
        assert read(w.copy, f"{ROOMS}.bak") == [{"id": "r1"}]
        await alone.async_save({ROOMS: None}, by="x")
        assert not os.path.exists(os.path.join(w.copy, ROOMS))
    run(mods, tmp_path, scenario)


def test_the_save_service_takes_an_admin_or_portal_and_never_an_old_version(mods, tmp_path):
    users = {uid: types.SimpleNamespace(name=name, is_admin=admin) for uid, name, admin in
             (("c", "Costin", True), ("p", "Portal", False), ("g", "Guest", False))}

    async def scenario(w):
        async def user(uid):
            return users[uid]
        registered = {}
        w.hass.auth = types.SimpleNamespace(async_get_user=user)
        w.hass.services = types.SimpleNamespace(async_register=lambda domain, name, fn, *_, **__: registered.update({name: fn}))
        w.hass.data["dynamic_map"]["house"] = w.link
        mods.service.async_setup(w.hass, ["p"])

        async def save(uid, **data):
            return await registered["save"](types.SimpleNamespace(service="save", data=data, context=types.SimpleNamespace(user_id=uid)))
        shas = w.runner.app[mods.app.STORE].shas
        seen, new = shas[ROOMS], [{"id": "r1", "name": "Küche", "x": 0.5}]
        for uid in ("g", None):
            with pytest.raises(mods.service.Unauthorized):
                await save(uid, files={ROOMS: new}, base={ROOMS: seen})
        for files, base in (({ROOMS: new}, {}), ({ROOMS: {"not": "a list"}}, {ROOMS: seen}), ({"../x.json": None}, {"../x.json": None})):
            with pytest.raises(mods.service.ServiceValidationError):
                await save("c", files=files, base=base)
        # The version it returns is the one the next save is based on, also for a file that was not there.
        first = await save("p", files={ROOMS: new, "rooms_floor3.json": []}, base={ROOMS: seen, "rooms_floor3.json": None}, by="Diana")
        assert first["files"] == {n: shas[n] for n in (ROOMS, "rooms_floor3.json")} and read(w.copy, ROOMS) == new
        with open(os.path.join(w.house, "history.jsonl"), encoding="utf-8") as fh:
            assert json.loads(fh.readline())["by"] == "Diana (Portal)"
        with pytest.raises(mods.service.ServiceValidationError, match="Someone else saved this"):
            await save("c", files={ROOMS: []}, base={ROOMS: seen})
        gone = await save("c", files={ROOMS: None, "bg_floor2.png": None}, base={ROOMS: first["files"][ROOMS], "bg_floor2.png": None})
        assert gone["files"] == {ROOMS: None, "bg_floor2.png": None} and not os.path.exists(os.path.join(w.copy, ROOMS))
        # Without the house app Home Assistant checks the version itself.
        w.hass.data["dynamic_map"]["house"] = mods.link.HouseLink(w.hass, None, None)
        sha = first["files"]["rooms_floor3.json"]
        done = await save("c", files={"rooms_floor3.json": new}, base={"rooms_floor3.json": sha})
        with pytest.raises(mods.service.ServiceValidationError, match="Someone else saved this"):
            await save("c", files={"rooms_floor3.json": []}, base={"rooms_floor3.json": sha})
        assert read(w.copy, "rooms_floor3.json") == new
        await save("c", files={"rooms_floor3.json": []}, base=done["files"])
    run(mods, tmp_path, scenario)


def test_the_entity_list_is_for_editors_only_and_tells_no_states(mods, tmp_path, monkeypatch):
    ns = types.SimpleNamespace
    entries = {"light.desk": ns(area_id=None, device_id="d1"), "light.hall": ns(area_id="hall", device_id="d1"), "sensor.lost": ns(area_id=None, device_id="gone")}
    registry = lambda **methods: ns(async_get=lambda hass: ns(**methods))
    monkeypatch.setattr(mods.service, "er", registry(async_get=entries.get))
    monkeypatch.setattr(mods.service, "dr", registry(async_get={"d1": ns(area_id="office")}.get))
    monkeypatch.setattr(mods.service, "ar", registry(async_list_areas=lambda: [ns(id="office", name="Office"), ns(id="hall", name="Hall")]))

    async def scenario(w):
        async def user(uid):
            return ns(name=uid, is_admin=False)
        registered = {}
        w.hass.auth = ns(async_get_user=user)
        w.hass.services = ns(async_register=lambda domain, name, fn, *_, **__: registered.update({name: fn}))
        w.hass.states = ns(async_all=lambda: [ns(entity_id=i, name=n, state="secret") for i, n in
                                              (("sensor.lost", "Lost"), ("light.hall", "Hall"), ("light.desk", "Desk"), ("sun.sun", "Sun"))])
        mods.service.async_setup(w.hass, ["portal"])
        ask = lambda uid: registered["list_entities"](ns(service="list_entities", data={}, context=ns(user_id=uid)))
        with pytest.raises(mods.service.Unauthorized):
            await ask("guest")
        assert await ask("portal") == {
            "entities": [{"id": "light.desk", "name": "Desk", "area": "office"}, {"id": "light.hall", "name": "Hall", "area": "hall"},
                         {"id": "sensor.lost", "name": "Lost", "area": None}, {"id": "sun.sun", "name": "Sun", "area": None}],
            "areas": [{"id": "hall", "name": "Hall"}, {"id": "office", "name": "Office"}]}
    run(mods, tmp_path, scenario)


def test_the_page_is_open_and_the_house_behind_it_is_not(mods, tmp_path, monkeypatch):
    web_dir = tmp_path / "web"
    write(str(web_dir), {"index.html": "<html>", "page.js": "1"})
    write(str(tmp_path), {"secret.txt": "x"})
    monkeypatch.setattr(mods.app, "WEB", str(web_dir))

    async def scenario(w):
        async def get(path):
            async with w.session.get(w.url + path) as resp:
                return resp.status, resp.headers.get("Cache-Control")
        assert await get("/") == (200, "no-cache")
        assert (await get("/app/page.js?v=1"))[1].endswith("immutable")
        assert (await get("/app/..%2fsecret.txt"))[0] == 404
        for path in ("/api/house", f"/api/house/files/{ROOMS}", "/api/nothing"):
            assert (await get(path))[0] == 401
    run(mods, tmp_path, scenario)


def test_only_who_may_edit_the_house_gets_a_pass_to_send_a_recording(mods, tmp_path):
    async def scenario(w):
        async def user(uid):
            return types.SimpleNamespace(name=uid, is_admin=False)
        registered = {}
        w.hass.auth = types.SimpleNamespace(async_get_user=user)
        w.hass.services = types.SimpleNamespace(async_register=lambda domain, name, fn, *_, **__: registered.update({name: fn}))
        w.hass.data["dynamic_map"]["house"] = w.link
        mods.service.async_setup(w.hass, ["portal"])
        ask = lambda uid: registered["scan_pass"](types.SimpleNamespace(
            service="scan_pass", data={"floor": 2, "by": "Costi"}, context=types.SimpleNamespace(user_id=uid)))
        with pytest.raises(mods.service.Unauthorized):
            await ask("guest")
        answer = await ask("portal")
        said = importlib.import_module("scan_pass").ScanPasses(TOKEN, "").read(answer["pass"], answer["url"].rsplit("/", 1)[1])
        assert (said["by"], said["floor"], said["until"]) == ("Costi (portal)", 2, answer["until"])
        await w.runner.cleanup()
        with pytest.raises(mods.service.ServiceValidationError, match="not answering"):
            await ask("portal")
    run(mods, tmp_path, scenario)
