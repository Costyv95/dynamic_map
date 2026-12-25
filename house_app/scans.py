"""Recordings of the house from a phone: the page /scan sends them here (docs/house_app.md, #7666).

    GET  /scan                    the page
    GET  /scans/NAME?size=TOTAL   {have}: how much of that file is here already
    POST /scans/NAME?size=TOTAL&offset=AT   the next piece as the body -> {have}, with {scan} once complete

A recording is gigabytes over Wi-Fi from a phone that may lock its screen, so it
comes in pieces, and a broken upload goes on where it stopped. The page is signed in;
Portal's phone app brings a pass for its one recording instead (scan_pass.py). Kept outside the
house's data (HOUSE_SCANS): it is private, large, and no copy of it goes to git.
"""
import asyncio
import logging
import os
import re
import shutil
import zipfile
from datetime import datetime

from aiohttp import web

NAME = r"[A-Za-z0-9_][A-Za-z0-9_ .()\-]{0,99}\.zip"
MAX_SIZE = 20 * 1024**3
KEEP_FREE = 50 * 1024**3
NEEDED = ("odometry.csv", "rgb.mp4")
log = logging.getLogger("house.scans")


def about(path):
    """What a zipped Stray Scanner recording holds, or ValueError saying what is wrong with it."""
    try:
        with zipfile.ZipFile(path) as z:
            names = [n for n in z.namelist() if not n.startswith("__MACOSX/")]
            poses = [n for n in names if os.path.basename(n) == NEEDED[0]]
            if len(poses) != 1:
                raise ValueError("This zip holds no recording." if not poses else "This zip holds several recordings. Send them one by one.")
            folder = os.path.dirname(poses[0])
            depth = [n for n in names if re.fullmatch(re.escape(os.path.join(folder, "depth/")) + r"\d+\.png", n)]
            if os.path.join(folder, NEEDED[1]) not in names or not depth:
                raise ValueError("The recording has no video or no depth pictures.")
            with z.open(poses[0]) as fh:
                times = [float(line.split(b",")[0]) for line in fh.read().splitlines()[1:] if line.strip()]
    except zipfile.BadZipFile as err:
        raise ValueError("The zip file is damaged.") from err
    if len(times) < 2:
        raise ValueError("The recording is empty.")
    return {"seconds": round(times[-1] - times[0]), "frames": len(times), "depth_frames": len(depth)}


class Scans:
    def __init__(self, root, home_assistant, tell, passes, keep_free=KEEP_FREE):
        self.root, self.ha, self.tell, self.passes, self.keep_free = root, home_assistant, tell, passes, keep_free
        self.busy = set()

    async def _sender(self, request, changes=False):
        """{by, and with a pass: name, floor}, or the refusal."""
        given = request.headers.get("Authorization", "")
        if given:
            said = self.passes.read(given.removeprefix("Bearer "), request.match_info["name"])
            if not said:
                raise web.HTTPUnauthorized(text="This pass has run out or is for another recording.")
            return said
        if changes:
            self.ha.same_page(request)
        return {"by": await self.ha.person(request)}

    def _whole(self, sender):
        """The stored file of a pass's recording, or None. Its name says so, as the last answer can get lost."""
        end = f"-{sender['name']}" if "name" in sender else None
        return next((n for n in os.listdir(self.root) if end and n.endswith(end)), None)

    def _part(self, request):
        name, size = request.match_info["name"], request.query.get("size", "")
        if not re.fullmatch(r"[1-9]\d{0,11}", size) or int(size) > MAX_SIZE:
            raise web.HTTPRequestEntityTooLarge(max_size=MAX_SIZE, actual_size=0, text="The file is empty or larger than 20 GB.")
        return name, int(size), os.path.join(self.root, f"{size}-{name}.part")

    @staticmethod
    def _have(part):
        return os.path.getsize(part) if os.path.exists(part) else 0

    async def state(self, request):
        sender = await self._sender(request)
        _, size, part = self._part(request)
        whole = self._whole(sender)
        return web.json_response({"have": size, "done": True} if whole else {"have": self._have(part)}, headers={"Cache-Control": "no-store"})

    async def piece(self, request):
        sender = await self._sender(request, changes=True)
        name, size, part = self._part(request)
        if self._whole(sender):
            return web.json_response({"have": size, "done": True})
        if part in self.busy:
            return web.json_response({"error": "This file is being sent already."}, status=423)
        self.busy.add(part)
        try:
            data = await request.read()
            have = self._have(part)
            if request.query.get("offset") != str(have) or have + len(data) > size:
                return web.json_response({"have": have}, status=409)
            if shutil.disk_usage(self.root).free - (size - have) < self.keep_free:
                return web.json_response({"error": "The server's disk is too full for this file."}, status=507)
            await asyncio.to_thread(self._append, part, data)
            if have + len(data) < size:
                return web.json_response({"have": have + len(data)})
            return await self._finish(name, size, part, sender)
        finally:
            self.busy.discard(part)

    @staticmethod
    def _append(part, data):
        with open(part, "ab") as fh:
            fh.write(data)

    async def _finish(self, name, size, part, sender):
        try:
            scan = await asyncio.to_thread(about, part)
        except (ValueError, KeyError) as err:
            os.remove(part)
            return web.json_response({"error": str(err)}, status=422)
        stored = f"{datetime.now():%Y%m%d-%H%M%S}" + (f"-{name}" if "name" in sender else ".zip")
        os.replace(part, os.path.join(self.root, stored))
        log.info("scan %s (%s, %s bytes) by %s: %s", stored, name, size, sender["by"], scan)
        if not await self.tell({"scan": stored, "bytes": size, **({"floor": sender["floor"]} if "floor" in sender else {}), **scan}):
            log.error("scan %s is stored, but its flow did not start", stored)
        return web.json_response({"have": size, "scan": scan})

    def add_to(self, app):
        app.add_routes([web.get(rf"/scans/{{name:{NAME}}}", self.state), web.post(rf"/scans/{{name:{NAME}}}", self.piece),
                        web.post("/api/house/scan-pass", self.passes.ask)])
