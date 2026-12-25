"""Home Assistant for the app's own page, under /ha: live states, switching and saving (docs/house_app.md).

The page signs in with Yale. The gate (home_net) says whose session the browser's
cookie is, and is asked here again: port 8160 is open on the LAN, so a header that
Caddy would have set proves nothing. Home Assistant sees one user of its own, the
house app's; its token stays here and the browser never gets it.
"""
import asyncio
import json
import logging

import aiohttp
from aiohttp import web

PATHS = ("/api/dynamic_map/", "/dynamic_map_data/", "/api/history/", "/api/image_proxy/", "/api/camera_proxy/")
RECHECK_S = 600     # how long an open page may outlive its sign-in
MAX_MESSAGE = 8 * 1024 * 1024
PASS_ON = ("Content-Type", "Cache-Control", "ETag", "Last-Modified")
log = logging.getLogger("house.ha")


def stamp(message, person):
    """A save says who made it: the person the gate named, whatever the page wrote."""
    if message.get("type") == "call_service" and message.get("domain") == "dynamic_map" and message.get("service") == "save":
        return {**message, "service_data": {**(message.get("service_data") or {}), "by": person}}
    return message


class HomeAssistant:
    def __init__(self, url, token, gate_url, origin):
        self.url, self.token, self.gate_url, self.origin = url.rstrip("/"), token, gate_url, origin

    async def session(self, app):
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=60, connect=5)) as self.http:
            yield

    async def person(self, request):
        """The address the browser's Yale session belongs to; 401 without one, 503 when the gate is away."""
        host = self.origin.split("://")[1]
        try:
            async with self.http.get(self.gate_url, allow_redirects=False, headers={
                    "Cookie": request.headers.get("Cookie", ""), "X-Forwarded-Host": host, "X-Forwarded-Proto": "https",
                    "X-Forwarded-Method": request.method, "X-Forwarded-Uri": request.path}) as resp:
                email = resp.headers.get("X-Yale-User")
                if resp.status == 204 and email:
                    return email
                status = resp.status
        except (aiohttp.ClientError, TimeoutError) as err:
            log.error("the sign-in gate did not answer: %s", err)
            raise web.HTTPServiceUnavailable(text="The sign-in cannot be checked just now.") from err
        if status not in (302, 401):
            log.error("the sign-in gate answered %s", status)
        raise web.HTTPUnauthorized(text="Sign in first.")

    def same_page(self, request):
        """Other *.home.lan pages send the cookie too: only this page's own requests may change things."""
        if request.headers.get("Origin") != self.origin:
            raise web.HTTPForbidden(text="Not from the house's own page.")

    async def me(self, request):
        return web.json_response({"email": await self.person(request)}, headers={"Cache-Control": "no-store"})

    async def forward(self, request):
        """The few HTTP reads and calls the card and the editor make."""
        path = request.path.removeprefix("/ha")
        if not path.startswith(PATHS) or ".." in path:
            raise web.HTTPNotFound()
        if request.method != "GET":
            self.same_page(request)
        await self.person(request)
        headers = {"Authorization": f"Bearer {self.token}"}
        headers |= {k: request.headers[k] for k in ("Content-Type", "If-None-Match", "If-Modified-Since") if k in request.headers}
        try:
            async with self.http.request(request.method, self.url + path, params=request.query, headers=headers,
                                         data=await request.read() or None, allow_redirects=False,
                                         timeout=aiohttp.ClientTimeout(total=270)) as resp:
                return web.Response(status=resp.status, body=await resp.read(),
                                    headers={k: resp.headers[k] for k in PASS_ON if k in resp.headers} | {"X-Content-Type-Options": "nosniff"})
        except (aiohttp.ClientError, TimeoutError) as err:
            raise web.HTTPBadGateway(text="Home Assistant is not answering.") from err

    async def websocket(self, request):
        """Home Assistant's websocket: the page signs in with a placeholder, this puts the real token in."""
        self.same_page(request)
        person = await self.person(request)
        try:
            up = await self.http.ws_connect(self.url + "/api/websocket", max_msg_size=0, heartbeat=30)
        except (aiohttp.ClientError, TimeoutError) as err:
            raise web.HTTPBadGateway(text="Home Assistant is not answering.") from err
        down = web.WebSocketResponse(max_msg_size=MAX_MESSAGE, heartbeat=30)
        await down.prepare(request)

        async def from_page():
            async for msg in down:
                if msg.type is not aiohttp.WSMsgType.TEXT:
                    break
                try:
                    data = json.loads(msg.data)
                    if isinstance(data, dict) and data.get("type") == "auth":
                        out = {"type": "auth", "access_token": self.token}
                    else:
                        out = [stamp(m, person) for m in data] if isinstance(data, list) else stamp(data, person)
                except (ValueError, AttributeError):
                    break   # not a message of the page's
                await up.send_json(out)

        async def from_home_assistant():
            async for msg in up:
                if msg.type is aiohttp.WSMsgType.TEXT:
                    await down.send_str(msg.data)
                elif msg.type is aiohttp.WSMsgType.BINARY:
                    await down.send_bytes(msg.data)

        async def signed_in():
            while True:
                await asyncio.sleep(RECHECK_S)
                try:
                    await self.person(request)
                except web.HTTPServiceUnavailable:
                    pass    # the gate restarts now and then: ask again next time
                except web.HTTPUnauthorized:
                    return

        tasks = [asyncio.ensure_future(part()) for part in (from_page, from_home_assistant, signed_in)]
        try:
            await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        finally:
            for task in tasks:
                task.cancel()
            for error in await asyncio.gather(*tasks, return_exceptions=True):
                if isinstance(error, Exception) and not isinstance(error, (ConnectionError, aiohttp.ClientError)):
                    log.error("the page's connection ended: %r", error)
            await up.close()
            await down.close()
        return down

    def add_to(self, app):
        app.cleanup_ctx.append(self.session)
        app.add_routes([web.get("/me", self.me), web.get("/ha/api/websocket", self.websocket), web.get("/ha/{path:.+}", self.forward),
                        web.post("/ha/{path:.+}", self.forward), web.delete("/ha/{path:.+}", self.forward)])
