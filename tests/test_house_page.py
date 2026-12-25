"""The house app's own page: signed in with Yale, Home Assistant passed on under /ha (house_app/ha_proxy.py, #7699)."""
import asyncio
import importlib
import os
import sys
import types

import aiohttp
import pytest
from aiohttp import web

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORIGIN, HA_TOKEN, SESSION = "https://house.tailad1bae.ts.net", "ha-secret", {"Cookie": "gate_session=good"}
PAGE = {**SESSION, "Origin": ORIGIN}


@pytest.fixture(scope="module")
def mods():
    before, path = set(sys.modules), list(sys.path)
    sys.path[:0] = [os.path.join(ROOT, "house_app"), os.path.join(ROOT, "custom_components", "dynamic_map")]
    yield types.SimpleNamespace(app=importlib.import_module("app"), proxy=importlib.import_module("ha_proxy"))
    sys.path[:] = path
    for name in set(sys.modules) - before:
        del sys.modules[name]


class World:
    """The house app between a made-up gate and a made-up Home Assistant."""

    def __init__(self, mods, tmp):
        self.mods, self.tmp, self.seen, self.signed_in, self.runners = mods, str(tmp), [], True, []

    async def serve(self, app):
        runner = web.AppRunner(app, shutdown_timeout=0.1)
        self.runners.append(runner)
        await runner.setup()
        site = web.TCPSite(runner, "127.0.0.1", 0)
        await site.start()
        return f"http://127.0.0.1:{site._server.sockets[0].getsockname()[1]}"

    async def gate(self, request):
        assert request.headers["X-Forwarded-Host"] == "house.tailad1bae.ts.net"
        if self.signed_in and request.headers.get("Cookie") == SESSION["Cookie"]:
            return web.Response(status=204, headers={"X-Yale-User": "costi@example.com"})
        return web.Response(status=401)

    async def ha_http(self, request):
        self.seen.append((request.method, request.path_qs, request.headers.get("Authorization"), await request.text()))
        return web.json_response({"ok": True}, headers={"Set-Cookie": "x=y", "ETag": '"1"'})

    async def ha_socket(self, request):
        ws = web.WebSocketResponse()
        await ws.prepare(request)
        await ws.send_json({"type": "auth_required"})
        self.seen.append(await ws.receive_json())
        await ws.send_json({"type": "auth_ok"})
        async for msg in ws:
            self.seen.append(msg.json())
            await ws.send_json({"id": 1, "type": "result", "success": True})
        return ws

    async def __aenter__(self):
        gate, ha = web.Application(), web.Application()
        gate.add_routes([web.get("/check", self.gate)])
        ha.add_routes([web.get("/api/websocket", self.ha_socket), web.route("*", "/{path:.*}", self.ha_http)])
        gate_url, ha_url = await self.serve(gate), await self.serve(ha)
        self.proxy = self.mods.proxy.HomeAssistant(ha_url, HA_TOKEN, gate_url + "/check", ORIGIN)
        self.url = await self.serve(self.mods.app.make_app(self.tmp, "t" * 32, self.proxy))
        self.http = aiohttp.ClientSession(cookie_jar=aiohttp.DummyCookieJar())
        return self

    async def __aexit__(self, *_):
        await self.http.close()
        for runner in reversed(self.runners):
            await runner.cleanup()

    async def ask(self, path, headers=None, method="GET", body=None):
        async with self.http.request(method, self.url + path, headers=headers, data=body) as resp:
            return resp.status, await resp.text(), resp.headers


def run(mods, tmp_path, scenario):
    async def go():
        async with World(mods, tmp_path) as world:
            await scenario(world)
    asyncio.run(asyncio.wait_for(go(), 30))


def test_without_a_session_nothing_of_home_assistant_answers(mods, tmp_path):
    async def scenario(w):
        made_up = {"X-Yale-User": "costi@example.com", "Origin": ORIGIN}   # port 8160 is open on the LAN
        for headers in ({}, made_up, {**made_up, "Cookie": "gate_session=forged"}):
            for path in ("/me", "/ha/dynamic_map_data/rooms_floor2.json"):
                assert (await w.ask(path, headers))[0] == 401
            with pytest.raises(aiohttp.WSServerHandshakeError, match="401"):
                await w.http.ws_connect(w.url + "/ha/api/websocket", headers=headers | {"Origin": ORIGIN})
        assert w.seen == []
    run(mods, tmp_path, scenario)


def test_reads_go_through_with_the_apps_own_token_and_only_the_cards_paths(mods, tmp_path):
    async def scenario(w):
        status, body, headers = await w.ask("/ha/dynamic_map_data/rooms_floor2.json?v=1", {**SESSION, "Authorization": "Bearer mine"})
        assert status == 200 and "ok" in body and headers["ETag"] == '"1"' and "Set-Cookie" not in headers
        assert w.seen == [("GET", "/dynamic_map_data/rooms_floor2.json?v=1", f"Bearer {HA_TOKEN}", "")]
        for path in ("/ha/api/states", "/ha/api/config", "/ha/auth/token", "/ha/api/dynamic_map/../states", "/ha/api/dynamic_map/%2e%2e/states"):
            assert (await w.ask(path, SESSION))[0] == 404, path
        assert len(w.seen) == 1
        assert '"email": "costi@example.com"' in (await w.ask("/me", SESSION))[1]
    run(mods, tmp_path, scenario)


def test_another_home_page_cannot_use_the_session(mods, tmp_path):
    async def scenario(w):
        other = {**SESSION, "Origin": "https://other.home.lan"}
        for headers in (other, SESSION):
            assert (await w.ask("/ha/api/dynamic_map/generate_texture", headers, "POST", "{}"))[0] == 403
            with pytest.raises(aiohttp.WSServerHandshakeError, match="403"):
                await w.http.ws_connect(w.url + "/ha/api/websocket", headers=headers)
        assert (await w.ask("/ha/api/dynamic_map/generate_texture", PAGE, "POST", "{}"))[0] == 200
    run(mods, tmp_path, scenario)


def test_the_websocket_hides_the_token_and_names_the_person_in_a_save(mods, tmp_path):
    async def scenario(w):
        ws = await w.http.ws_connect(w.url + "/ha/api/websocket", headers=PAGE)
        assert (await ws.receive_json())["type"] == "auth_required"
        await ws.send_json({"type": "auth", "access_token": "the house app has it"})
        ok = await ws.receive_str()
        assert "auth_ok" in ok and HA_TOKEN not in ok
        save = {"id": 1, "type": "call_service", "domain": "dynamic_map", "service": "save", "service_data": {"files": {}, "by": "someone else"}}
        light = {"id": 2, "type": "call_service", "domain": "light", "service": "toggle", "service_data": {"entity_id": "light.a"}}
        await ws.send_json([save, light])   # Home Assistant takes several messages in one
        await ws.receive_json()
        assert w.seen[0] == {"type": "auth", "access_token": HA_TOKEN}
        assert w.seen[1][0]["service_data"] == {"files": {}, "by": "costi@example.com"} and w.seen[1][1] == light
        await ws.close()
    run(mods, tmp_path, scenario)


def test_an_open_page_closes_when_the_sign_in_ends(mods, tmp_path, monkeypatch):
    async def scenario(w):
        monkeypatch.setattr(mods.proxy, "RECHECK_S", 0.05)
        ws = await w.http.ws_connect(w.url + "/ha/api/websocket", headers=PAGE)
        await ws.receive_json()
        await asyncio.sleep(0.2)
        assert not ws.closed
        w.signed_in = False
        assert (await ws.receive(timeout=5)).type in (aiohttp.WSMsgType.CLOSE, aiohttp.WSMsgType.CLOSED)
    run(mods, tmp_path, scenario)


def test_a_gate_that_does_not_answer_is_not_a_signed_out_person(mods, tmp_path):
    async def scenario(w):
        w.proxy.gate_url = "http://127.0.0.1:9/check"
        assert (await w.ask("/me", SESSION))[0] == 503
    run(mods, tmp_path, scenario)
