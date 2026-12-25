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


def run(mods, tmp_path, scenario, keep_free=0):  # noqa: F811
    async def go():
        async with World(mods, tmp_path / "house") as w:
            w.told, w.dir = [], tmp_path / "scans"
            w.dir.mkdir()

            async def tell(scan):
                w.told.append(scan)
                return True
            scans = importlib.import_module("scans")
            app = mods.app.make_app(str(tmp_path / "house2"), "t" * 32, w.proxy, scans=scans.Scans(str(w.dir), w.proxy, tell, keep_free))
            w.url = await w.serve(app)
            await scenario(w)
    asyncio.run(asyncio.wait_for(go(), 30))


async def send(w, data, offset, piece, headers=PAGE, name="my scan.zip"):
    status, text, _ = await w.ask(f"/scans/{name}?size={len(data)}&offset={offset}", headers, "POST", piece)
    return status, json.loads(text) if text.startswith("{") else text


def test_a_recording_arrives_in_pieces_and_goes_on_after_a_break(mods, tmp_path):  # noqa: F811
    async def scenario(w):
        data = recording()
        assert await send(w, data, 0, data[:100]) == (200, {"have": 100})
        assert await send(w, data, 0, data[:100]) == (409, {"have": 100})     # its answer was lost: nothing doubles
        status, text, _ = await w.ask(f"/scans/my scan.zip?size={len(data)}", SESSION)
        assert (status, json.loads(text)) == (200, {"have": 100})
        about = {"seconds": 10, "frames": 3, "depth_frames": 3}
        assert await send(w, data, 100, data[100:]) == (200, {"have": len(data), "scan": about})
        (stored,) = os.listdir(w.dir)
        assert (w.dir / stored).read_bytes() == data
        assert w.told == [{"scan": stored, "bytes": len(data), **about}]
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
