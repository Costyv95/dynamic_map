"""Recordings of the house sent from a phone in pieces (house_app/scans.py, #7666)."""
import asyncio
import importlib
import io
import json
import os
import zipfile

from test_house_page import ORIGIN, PAGE, SESSION, World, mods  # noqa: F401  (mods is a fixture)


def recording(folder="71de12f9", skip=(), frames=3):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        files = {"odometry.csv": "timestamp, frame, x\n" + "".join(f"{100 + n * 5}.0, {n:06}, 0\n" for n in range(frames)), "rgb.mp4": "video",
                 **{f"depth/{n:06}.png": "d" for n in range(frames)}}
        for name, text in files.items():
            if name not in skip:
                z.writestr(f"{folder}/{name}", text)
        z.writestr(f"__MACOSX/{folder}/._odometry.csv", "x")
    return out.getvalue()


def run(mods, tmp_path, scenario, keep_free=0, now=lambda: 1000):  # noqa: F811
    async def go():
        async with World(mods, tmp_path / "house") as w:
            w.told, w.dir = [], tmp_path / "scans"
            w.dir.mkdir()

            async def tell(scan):
                w.told.append(scan)
                return True
            scans = importlib.import_module("scans")
            passes = importlib.import_module("scan_pass").ScanPasses("t" * 32, ORIGIN, now)
            app = mods.app.make_app(str(tmp_path / "house2"), "t" * 32, w.proxy, scans=scans.Scans(str(w.dir), w.proxy, tell, passes, keep_free))
            w.url = await w.serve(app)
            await scenario(w)
    asyncio.run(asyncio.wait_for(go(), 30))


async def send(w, data, offset, piece, headers=PAGE, name="my scan.zip"):
    status, text, _ = await w.ask(f"/scans/{name}?size={len(data)}&offset={offset}", headers, "POST", piece)
    return status, json.loads(text) if text.startswith("{") else text


def whole(data):
    return {"have": len(data), "got": [[0, len(data)]], "done": True}


def test_a_recording_arrives_in_pieces_and_goes_on_after_a_break(mods, tmp_path):  # noqa: F811
    async def scenario(w):
        data = recording()
        first = (200, {"have": 100, "got": [[0, 100]]})
        assert await send(w, data, 0, data[:100]) == first
        assert await send(w, data, 0, data[:100]) == first     # its answer was lost: nothing doubles
        status, text, _ = await w.ask(f"/scans/my scan.zip?size={len(data)}", SESSION)
        assert (status, json.loads(text)) == first
        about = {"seconds": 10, "frames": 3, "depth_frames": 3}
        assert await send(w, data, 100, data[100:]) == (200, {**whole(data), "scan": about})
        (stored,) = os.listdir(w.dir)
        assert (w.dir / stored).read_bytes() == data
        assert w.told == [{"scan": stored, "bytes": len(data), **about}]
    run(mods, tmp_path, scenario)


def test_pieces_come_in_any_order_together_and_twice(mods, tmp_path):  # noqa: F811
    async def scenario(w):
        data = recording(frames=40)
        at = list(range(0, len(data), 500))
        assert await send(w, data, at[2], data[at[2]:at[3]]) == (200, {"have": 0, "got": [[1000, 1500]]})
        answers = await asyncio.gather(*(send(w, data, start, data[start:start + 500]) for start in [*reversed(at), *at[:3]]))
        assert {status for status, _ in answers} == {200} and sum("scan" in answer for _, answer in answers) == 1
        kept = [n for n in os.listdir(w.dir) if n.endswith(".zip")]
        assert len(kept) == len(w.told) == 1 and (w.dir / kept[0]).read_bytes() == data
    run(mods, tmp_path, scenario)


def test_a_piece_outside_the_file_is_refused(mods, tmp_path):  # noqa: F811
    async def scenario(w):
        data = recording()
        for offset, piece in ((len(data) - 1, b"ab"), (-1, b"a"), ("x", b"a"), (0, b"")):
            assert (await send(w, data, offset, piece))[0] == 400
        assert os.listdir(w.dir) == []
    run(mods, tmp_path, scenario)


def test_a_full_disk_takes_nothing(mods, tmp_path):  # noqa: F811
    async def scenario(w):
        assert (await send(w, recording(), 0, b"PK"))[0] == 507
        assert os.listdir(w.dir) == []
    run(mods, tmp_path, scenario, keep_free=1 << 60)


def test_only_the_signed_in_page_sends(mods, tmp_path):  # noqa: F811
    async def scenario(w):
        data = recording()
        assert (await send(w, data, 0, data, {"Origin": ORIGIN}))[0] == 401
        assert (await send(w, data, 0, data, {**SESSION, "Origin": "https://other.home.lan"}))[0] == 403
        assert (await w.ask(f"/scans/a.zip?size={len(data)}"))[0] == 401
        for name in ("..%2Fa.zip", "a.txt", ".zip"):
            assert (await send(w, data, 0, data, name=name))[0] == 404
        assert (await send(w, b"", 0, b""))[0] == 413
        assert os.listdir(w.dir) == []
    run(mods, tmp_path, scenario)


def test_a_file_that_is_no_recording_is_refused_and_not_kept(mods, tmp_path):  # noqa: F811
    async def scenario(w):
        for data, why in ((b"not a zip", "damaged"), (recording(skip=("odometry.csv",)), "no recording"),
                          (recording(skip=("rgb.mp4",)), "no video"), (recording(frames=0), "no video"), (recording(frames=1), "empty")):
            status, answer = await send(w, data, 0, data)
            assert status == 422 and why in answer["error"]
        assert os.listdir(w.dir) == [] and w.told == []
    run(mods, tmp_path, scenario)


async def scan_pass(w, body=b'{"by": "Costi (Portal)", "floor": 2}', token="t" * 32):
    status, text, _ = await w.ask("/api/house/scan-pass", {"Authorization": f"Bearer {token}"}, "POST", body)
    answer = json.loads(text)
    if status == 200:
        assert answer["url"].startswith(ORIGIN + "/scans/phone-")
        answer |= {"name": answer["url"].rsplit("/", 1)[1], "headers": {"Authorization": f"Bearer {answer['pass']}"}}
    return status, answer


def test_a_phone_sends_one_recording_with_a_pass_and_no_sign_in(mods, tmp_path):  # noqa: F811
    async def scenario(w):
        data = recording()
        _, p = await scan_pass(w)
        assert await send(w, data, 0, data[:100], p["headers"], p["name"]) == (200, {"have": 100, "got": [[0, 100]]})
        status, answer = await send(w, data, 100, data[100:], p["headers"], p["name"])
        assert status == 200 and answer["scan"]["frames"] == 3
        (stored,) = os.listdir(w.dir)
        assert stored.endswith("-" + p["name"]) and (w.told[0]["scan"], w.told[0]["floor"]) == (stored, 2)
        # The last answer was lost: asking or sending again changes nothing.
        done = whole(data)
        status, text, _ = await w.ask(f"/scans/{p['name']}?size={len(data)}", p["headers"])
        assert (status, json.loads(text)) == (200, done)
        assert await send(w, data, 0, data, p["headers"], p["name"]) == (200, done)
        assert os.listdir(w.dir) == [stored] and len(w.told) == 1
    run(mods, tmp_path, scenario)


def test_a_pass_opens_only_its_own_recording_for_its_own_time(mods, tmp_path):  # noqa: F811
    clock = [1000]

    async def scenario(w):
        data = recording()
        (_, mine), (_, other) = await scan_pass(w), await scan_pass(w)
        assert mine["name"] != other["name"]
        said, signature = mine["pass"].split(".")
        for bad in (other["pass"], said, f"{said}.", f"{said}.{'0' * 64}", f"{other['pass'].split('.')[0]}.{signature}", "t" * 32, "\u00e4"):
            headers = {**SESSION, "Authorization": f"Bearer {bad}"}       # a bad pass is refused, also beside a session
            assert (await send(w, data, 0, data, headers, mine["name"]))[0] == 401, bad
        for path in ("/api/house", "/me"):
            assert (await w.ask(path, mine["headers"]))[0] == 401
        clock[0] = mine["until"]
        assert (await send(w, data, 0, data, mine["headers"], mine["name"]))[0] == 401
        assert os.listdir(w.dir) == []
    run(mods, tmp_path, scenario, now=lambda: clock[0])


def test_only_the_house_key_gets_a_pass(mods, tmp_path):  # noqa: F811
    async def scenario(w):
        assert (await scan_pass(w, token="x" * 32))[0] == 401
        for body in (b"", b"[]", b'{"by": "", "floor": 2}', b'{"by": "x", "floor": "2"}', b'{"by": "x", "floor": true}'):
            assert (await scan_pass(w, body))[0] == 400, body
    run(mods, tmp_path, scenario)
