"""What happened to the things in the house, over HTTP (object_log.py).

    GET  /api/house/objects/changes?id=ID&limit=N   the newest first
    GET  /api/house/objects/origins                 {id: {place, size, name, device: {how, by, at}}}
    POST /api/house/objects/undo                    {revision, id?, by} -> {revision, changed}
"""
from aiohttp import web

from object_log import Undone


class ObjectViews:
    def __init__(self, store, undo):
        self.store, self._undo = store, undo

    def add_to(self, app):
        app.add_routes([web.get("/api/house/objects/changes", self.changes), web.get("/api/house/objects/origins", self.origins),
                        web.post("/api/house/objects/undo", self.undo)])

    async def changes(self, request):
        try:
            limit = min(500, max(1, int(request.query.get("limit", 50))))
        except ValueError:
            return web.json_response({"error": "limit must be a number"}, status=400)
        return web.json_response({"changes": self.store.objects.last(request.query.get("id"), limit)})

    async def origins(self, _request):
        return web.json_response({"origins": self.store.objects.origins()})

    async def undo(self, request):
        try:
            body = await request.json()
            revision, oid, by = int(body["revision"]), body.get("id"), str(body.get("by") or "unknown")[:80]
        except (ValueError, KeyError, TypeError, AttributeError):
            return web.json_response({"error": "expected {revision, id?, by}"}, status=400)
        try:
            return await self._undo(by, revision, oid)
        except Undone as err:
            return web.json_response({"error": str(err)}, status=409)
