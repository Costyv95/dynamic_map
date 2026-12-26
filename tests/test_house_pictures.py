"""The pictures render/ draws of a floor, in the house app and in Home Assistant's copy (#7714)."""
import base64
import json
import os

from aiohttp import web

from test_house_app import ROOMS, TOKEN, mods, run, until  # noqa: F401  (mods is a fixture)

WEBP = b"RIFF\x04\x00\x00\x00WEBPxxxx"
NAMES = ("above_floor2_color.webp", "above_floor2_light.webp", "above_floor2_lights.json")


def drawn(**other):
    return {name: base64.b64encode(data).decode() for name, data in
            {NAMES[0]: WEBP, NAMES[1]: WEBP, NAMES[2]: b'{"key": "k"}', **other}.items()}


async def send(w, files, floor=2, token=TOKEN):
    async with w.session.post(f"{w.url}/api/house/pictures/{floor}", json={"files": files},
                              headers={"Authorization": f"Bearer {token}"}) as resp:
        return resp.status, await resp.json()


def test_pictures_reach_home_assistant_and_keep_no_history(mods, tmp_path):  # noqa: F811
    async def scenario(w):
        w.link.async_start()
        await until(lambda: os.path.exists(os.path.join(w.copy, ROOMS)))
        assert await send(w, drawn()) == (200, {"revision": 1, "changed": sorted(NAMES)})
        await until(lambda: all(os.path.exists(os.path.join(w.copy, n)) for n in NAMES))
        assert json.load(open(os.path.join(w.copy, NAMES[2]))) == {"key": "k"}
        assert sorted(NAMES)[-1] == NAMES[2]   # what describes the others is copied last
        assert not os.path.exists(os.path.join(w.house, "history", "1"))
        assert (await send(w, drawn()))[1]["changed"] == []
    run(mods, tmp_path, scenario)


def test_only_real_pictures_of_that_floor_are_taken(mods, tmp_path):  # noqa: F811
    async def scenario(w):
        assert (await send(w, drawn(), token="wrong"))[0] == 401
        for files in ({ROOMS: "W10="}, {NAMES[0]: "not base64!"}, {NAMES[0]: base64.b64encode(b"<svg>").decode()},
                      {NAMES[2]: base64.b64encode(b"{").decode()}, {NAMES[0]: None}, {"above_floor2_../x.webp": ""}, {}, []):
            assert (await send(w, files))[0] == 400, files
        assert (await send(w, drawn(), floor=3))[0] == 400
        assert (await w.post({"files": {NAMES[2]: {}}, "by": "x"}))[0] == 400   # not through the editor's save
        assert w.runner.app[w.mods.app.STORE].revision == 0
    run(mods, tmp_path, scenario)


def test_a_burst_of_saves_starts_the_drawing_once_and_pictures_never_do(mods, tmp_path):  # noqa: F811
    async def scenario(w):
        from draw_flow import DrawFlow
        got = []

        async def signal(request):
            got.append((request.headers["Authorization"], await request.json()))
            return web.json_response([])

        flows = web.Application()
        flows.add_routes([web.post("/signal", signal)])
        runner = web.AppRunner(flows)
        await runner.setup()
        site = web.TCPSite(runner, "127.0.0.1", 0)
        await site.start()
        w.runner.app[w.mods.app.ON_SAVE] = drawing = DrawFlow(f"http://127.0.0.1:{site._server.sockets[0].getsockname()[1]}/signal", "f" * 8)
        signals = []
        for n in range(3):
            drawing.quiet_s = 60 if n < 2 else 0   # the burst ends with the last save, however slow the machine is
            assert (await w.post({"files": {ROOMS: [{"id": str(n)}]}, "by": "x"}))[0] == 200
            signals.append(drawing.waiting)
        await until(lambda: got)
        assert [s.cancelled() for s in signals[:2]] == [True, True]
        await send(w, drawn())
        assert drawing.waiting is None
        assert got == [("Bearer " + "f" * 8, {"data": {"revision": 3}})]
        await runner.cleanup()
    run(mods, tmp_path, scenario)
