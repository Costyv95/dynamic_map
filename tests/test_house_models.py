"""The floors' 3D files in the house app (#7714)."""
import json
import os
import struct

import pytest

from test_house_app import MODELS_TOKEN, TOKEN, mods, run  # noqa: F401  (mods is a fixture)

SIGNED_IN = {"Authorization": f"Bearer {TOKEN}"}


def glb(**extras):
    text = json.dumps({"asset": {"version": "2.0", "extras": extras}}).encode()
    text += b" " * (-len(text) % 4)
    return struct.pack("<4sIII4s", b"glTF", 2, 20 + len(text), len(text), b"JSON") + text


async def call(w, method, path="", data=None, headers=SIGNED_IN):
    async with w.session.request(method, f"{w.url}/api/house/models{path}", data=data, headers=headers) as resp:
        return resp.status, await resp.read()


def test_a_floor_model_is_kept_and_describes_itself(mods, tmp_path):  # noqa: F811
    async def scenario(w):
        assert await call(w, "GET") == (200, b"{}")
        assert (await call(w, "GET", "/floor2.glb"))[0] == 404
        for key in ("old", "new"):
            assert (await call(w, "POST", "/floor2.glb", glb(key=key, up=-2.6)))[0] == 200
        assert await call(w, "GET", "/floor2.glb") == (200, glb(key="new", up=-2.6))
        floors = json.loads((await call(w, "GET"))[1])
        assert list(floors) == ["2"] and floors["2"]["key"] == "new" and floors["2"]["bytes"] == len(glb(key="new", up=-2.6))
        assert w.runner.app[w.mods.app.STORE].revision == 0   # nothing for Home Assistant to copy
    run(mods, tmp_path, scenario)


def test_only_whole_models_from_a_signed_in_renderer_are_taken(mods, tmp_path):  # noqa: F811
    async def scenario(w):
        assert (await call(w, "POST", "/floor2.glb", glb(), headers={}))[0] == 401
        assert (await call(w, "GET", "/floor2.glb", headers={}))[0] == 401
        for bad in (b"", b"RIFF" + bytes(40), glb()[:-1], glb() + b"x", glb().replace(b'"asset"', b'"other"')):
            assert (await call(w, "POST", "/floor2.glb", bad))[0] == 400, bad
        for path in ("/floor2.json", "/..%2ffloor2.glb", "/floorx.glb"):
            assert (await call(w, "POST", path, glb()))[0] in (404, 405), path
        assert not os.path.exists(os.path.join(w.house, "models"))
    run(mods, tmp_path, scenario)


def test_the_models_key_reads_the_3d_files_and_nothing_else(mods, tmp_path):  # noqa: F811
    async def scenario(w):
        key = {"Authorization": f"Bearer {MODELS_TOKEN}"}
        assert (await call(w, "POST", "/floor2.glb", glb(key="a")))[0] == 200
        assert (await call(w, "GET", headers=key))[0] == 200
        assert await call(w, "GET", "/floor2.glb", headers=key) == (200, glb(key="a"))
        for method, path in (("POST", "/floor2.glb"), ("GET", "/../../house"), ("GET", "/%2e%2e/files/rooms_floor2.json"),
                             ("GET", "/../files/rooms_floor2.json"), ("POST", "/../save"), ("POST", "/../pictures/2")):
            assert (await call(w, method, path, glb(key="b"), headers=key))[0] == 401, path
        assert await call(w, "GET", "/floor2.glb") == (200, glb(key="a"))
    run(mods, tmp_path, scenario)


def test_no_models_key_means_no_second_way_in(mods, tmp_path):  # noqa: F811
    async def scenario(w):
        w.runner.app[w.mods.app.READ_ONLY] = w.mods.app.make_app(w.house, TOKEN)[w.mods.app.READ_ONLY]
        for given in ("", "None", MODELS_TOKEN):
            assert (await call(w, "GET", headers={"Authorization": f"Bearer {given}"}))[0] == 401
    run(mods, tmp_path, scenario)
    with pytest.raises(SystemExit):
        mods.app.make_app(str(tmp_path), TOKEN, models_token="")
