"""The floors as 3D files (binary glTF), drawn by render/ after a save.

    GET  /api/house/models              {floor: what the file says of itself, with its sha256 and bytes}
    GET  /api/house/models/floorN.glb   the file
    POST /api/house/models/floorN.glb   the file as the body, from render/

Kept beside the house's files, not among them: Home Assistant and the maps have no
use for them, so they get no revision and are not copied. No history: they can be
drawn again. A file describes itself (`asset.extras`), so there is no list to go stale.
"""
import asyncio
import hashlib
import json
import os
import re
import struct

from aiohttp import web

import storage

NAME = r"floor\d+\.glb"
TYPE = "model/gltf-binary"


def about(data):
    """What a glTF file says of itself, or ValueError when it is not one."""
    if len(data) < 20:
        raise ValueError("too short")
    magic, version, length, size, kind = struct.unpack("<4sIII4s", data[:20])
    if magic != b"glTF" or version != 2 or length != len(data) or kind != b"JSON":
        raise ValueError("not a whole binary glTF 2.0 file")
    return json.loads(data[20:20 + size])["asset"].get("extras") or {}


class Models:
    def __init__(self, root):
        self.dir = os.path.join(root, "models")

    def list(self):
        names = sorted(os.listdir(self.dir)) if os.path.isdir(self.dir) else []
        out = {}
        for name in names:
            if re.fullmatch(NAME, name):
                with open(os.path.join(self.dir, name), "rb") as fh:
                    data = fh.read()
                out[name[5:-4]] = {**about(data), "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)}
        return out

    async def index(self, request):
        return web.json_response(await asyncio.to_thread(self.list))

    async def get(self, request):
        path = os.path.join(self.dir, request.match_info["name"])
        if not os.path.isfile(path):
            return web.json_response({"error": "this floor has no 3D file yet"}, status=404)
        return web.FileResponse(path, headers={"Cache-Control": "no-cache", "Content-Type": TYPE})

    async def put(self, request):
        data = await request.read()
        try:
            about(data)
        except (ValueError, KeyError, TypeError, AttributeError) as err:
            return web.json_response({"error": str(err)}, status=400)
        await asyncio.to_thread(storage.write_bytes_atomic, os.path.join(self.dir, request.match_info["name"]), data)
        return web.json_response({"bytes": len(data)})

    def add_to(self, app):
        app.add_routes([web.get("/api/house/models", self.index),
                        web.get(rf"/api/house/models/{{name:{NAME}}}", self.get),
                        web.post(rf"/api/house/models/{{name:{NAME}}}", self.put)])
