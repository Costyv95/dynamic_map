"""The house app: the one place the house is stored (docs/house_app.md).

    GET  /api/house?since=REV     {revision, files: {name: sha256}, floors, names}; with `since`
                                  it answers when there is a newer revision, or after WAIT_S
    GET  /api/house/files/NAME    one file
    POST /api/house/save          {files: {name: content | null}, base?: {name: sha256}, by}
                                  -> {revision, changed}; 409 {conflicts} when `base` moved on
    /api/house/objects...         what happened to each object, and undo (object_views.py)
    POST /api/house/pictures/N    {files: {name: base64}}: what render/ drew of floor N
    /api/house/models...          the floors as 3D files (models.py)
    GET  /, /app/FILE             the app's own page (frontend/page/, built)
    /scan, /scans/NAME            recordings of the house from a phone (scans.py)
    /me, /ha/...                  who is signed in, and Home Assistant for that page (ha_proxy.py)
    GET  /health

Every /api/ call needs HOUSE_TOKEN. HOUSE_MODELS_TOKEN only reads the 3D files.
"""
import asyncio
import hmac
import logging
import mimetypes
import os

from aiohttp import web

import storage
from draw_flow import DrawFlow
from flow_signal import signal
from ha_proxy import HomeAssistant
from models import Models
from object_views import ObjectViews
from scan_pass import ScanPasses
from scans import Scans
from store import Conflict, Invalid, Store

WAIT_S = 25
WEB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "web")
MAX_BODY = 8 * 1024 * 1024
STORE = web.AppKey("store", Store)
TOKEN = web.AppKey("token", str)
READ_ONLY = web.AppKey("read_only", dict)  # {handler: a second token that opens only this one}
CHANGED = web.AppKey("changed", asyncio.Condition)
ON_SAVE = web.AppKey("on_save", object)
log = logging.getLogger("house")


@web.middleware
async def signed_in(request, handler):
    if request.path.startswith("/api/"):
        given = request.headers.get("Authorization", "").removeprefix("Bearer ")
        # By handler, not by path: what the router chose is what runs.
        accepted = {request.app[TOKEN], request.app[READ_ONLY].get(request.match_info.handler)} - {None}
        if not any(hmac.compare_digest(given.encode(), token.encode()) for token in accepted):
            return web.json_response({"error": "sign in first"}, status=401)
    return await handler(request)


def manifest(app):
    store = app[STORE]
    return {**store.manifest(), "floors": storage.discover_floors(store.files_dir),
            "names": {str(n): name for n, name in storage.floor_names(store.files_dir).items()}}


async def house(request):
    app, since = request.app, request.query.get("since")
    if since is not None:
        async with app[CHANGED]:
            try:
                # Not `newer`: after a restore from backup the revision can be lower.
                await asyncio.wait_for(app[CHANGED].wait_for(lambda: str(app[STORE].revision) != since), WAIT_S)
            except TimeoutError:
                pass
    return web.json_response(await asyncio.to_thread(manifest, app))


async def file(request):
    path = storage.resolve_data_file(request.app[STORE].files_dir, request.match_info["name"])
    if path is None:
        return web.json_response({"error": "no such file"}, status=404)
    body = await asyncio.to_thread(lambda: open(path, "rb").read())
    return web.Response(body=body, content_type=mimetypes.guess_type(path)[0] or "application/octet-stream",
                        headers={"Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff"})


async def save(request):
    app = request.app
    try:
        body = await request.json()
        files, base, by, how = body["files"], body.get("base"), str(body.get("by") or "unknown")[:80], body.get("how", "hand")
    except (ValueError, KeyError, TypeError, AttributeError):
        return web.json_response({"error": "expected {files, base?, by, how?}"}, status=400)
    return await save_and_draw(app, by, app[STORE].save, files, by, base, how)


async def save_and_draw(app, by, write, *args):
    """A write that may move something: the floor's pictures are drawn again after it."""
    answer = await store_and_tell(app, by, write, *args)
    if answer.status == 200 and app[ON_SAVE]:
        app[ON_SAVE](app[STORE].revision)
    return answer


async def pictures(request):
    try:
        files = (await request.json())["files"]
    except (ValueError, KeyError, TypeError):
        return web.json_response({"error": "expected {files}"}, status=400)
    store = request.app[STORE]
    return await store_and_tell(request.app, "render", store.save_pictures, int(request.match_info["floor"]), files, "render")


async def store_and_tell(app, by, write, *args):
    """Run one write of the store and wake everyone who waits for a newer house."""
    try:
        changed = await asyncio.to_thread(write, *args)
    except Invalid as err:
        return web.json_response({"error": str(err)}, status=400)
    except Conflict as err:
        return web.json_response({"error": str(err), "conflicts": err.names}, status=409)
    if changed:
        log.info("revision %s by %s: %s", app[STORE].revision, by, ", ".join(changed))
        async with app[CHANGED]:
            app[CHANGED].notify_all()
    return web.json_response({"revision": app[STORE].revision, "changed": changed})


async def page(request):
    name = request.match_info.get("name", "index.html")
    path = storage.resolve_data_file(WEB, name)
    if path is None:
        return web.json_response({"error": "no such file"}, status=404)
    # A versioned URL never changes; the page that names the versions is asked for every time.
    cache = "public, max-age=31536000, immutable" if "v" in request.query else "no-cache"
    return web.FileResponse(path, headers={"Cache-Control": cache, "X-Content-Type-Options": "nosniff"})


async def scan_page(_request):
    return web.FileResponse(os.path.join(WEB, "scan.html"), headers={"Cache-Control": "no-cache"})


async def health(request):
    return web.json_response({"ok": True, "revision": request.app[STORE].revision})


def make_app(root, token, home_assistant=None, on_save=None, models_token=None, scans=None):
    if len(token) < 24:
        raise SystemExit("HOUSE_TOKEN is missing or too short")
    if models_token is not None and len(models_token) < 24:
        raise SystemExit("HOUSE_MODELS_TOKEN is too short")
    app = web.Application(middlewares=[signed_in], client_max_size=MAX_BODY)
    app[STORE], app[TOKEN], app[CHANGED], app[ON_SAVE] = Store(root), token, asyncio.Condition(), on_save
    app.add_routes([web.get("/health", health), web.get("/", page), web.get("/scan", scan_page), web.get("/app/{name}", page),
                    web.get("/api/house", house),
                    web.get("/api/house/files/{name:.+}", file), web.post("/api/house/save", save),
                    web.post(r"/api/house/pictures/{floor:\d+}", pictures)])
    ObjectViews(app[STORE], lambda by, *args: save_and_draw(app, by, app[STORE].undo, *args, by)).add_to(app)
    models = Models(root)
    models.add_to(app)
    app[READ_ONLY] = {models.index: models_token, models.get: models_token}
    if home_assistant:
        home_assistant.add_to(app)
    if scans:
        scans.add_to(app)
    if on_save:
        on_save.add_to(app)
    return app


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s")
    env = os.environ
    home_assistant = HomeAssistant(env["HA_URL"], env["HA_TOKEN"], env["GATE_URL"], env["PAGE_ORIGIN"])
    signals, flows_token = env.get("FLOWS_SIGNALS_URL"), env.get("FLOWS_TOKEN")
    draw = DrawFlow(f"{signals}/house.saved", flows_token) if flows_token else None

    async def scanned(scan):
        return bool(flows_token) and await signal(f"{signals}/house.scanned", flows_token, scan)
    scans = Scans(env.get("HOUSE_SCANS", "/scans"), home_assistant, scanned, ScanPasses(env.get("HOUSE_TOKEN", ""), env["PAGE_ORIGIN"]))
    web.run_app(make_app(env.get("HOUSE_DATA", "/data"), env.get("HOUSE_TOKEN", ""), home_assistant, draw,
                         env.get("HOUSE_MODELS_TOKEN"), scans),
                port=int(os.environ.get("PORT", "8160")), access_log=None)
