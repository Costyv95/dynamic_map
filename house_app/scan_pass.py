"""A pass to send one recording of the house, for a phone that has no sign-in here (#7842).

    POST /api/house/scan-pass {by, floor}  -> {url, pass, until}

Home Assistant asks for it (dynamic_map.scan_pass) for someone who manages the house;
the phone then sends the recording to `url` with the pass as its bearer token.
The pass opens that one name and nothing else, until its time is over. It is signed,
not stored: a restart of this app in the middle of an upload does not end it.
"""
import base64
import hashlib
import hmac
import json
import secrets
import time

from aiohttp import web

LASTS_S = 24 * 3600   # filmed away from the home Wi-Fi, sent in the evening


class ScanPasses:
    def __init__(self, key, origin, now=time.time):
        # A key of its own: nothing signed here can be taken for another use of HOUSE_TOKEN.
        self.key = hmac.new(key.encode(), b"scan-pass", hashlib.sha256).digest()
        self.origin, self.now = origin, now

    def _sign(self, body):
        return hmac.new(self.key, body.encode(), hashlib.sha256).hexdigest()

    def give(self, by, floor):
        until = int(self.now() + LASTS_S)
        name = f"phone-{secrets.token_hex(8)}.zip"
        body = base64.urlsafe_b64encode(json.dumps({"name": name, "by": by, "floor": floor, "until": until}).encode()).decode()
        return {"url": f"{self.origin}/scans/{name}", "pass": f"{body}.{self._sign(body)}", "until": until}

    def read(self, given, name):
        """What the pass says ({name, by, floor, until}), or None when it does not open `name` now."""
        body, _, signature = given.partition(".")
        if not hmac.compare_digest(signature.encode(), self._sign(body).encode()):
            return None
        said = json.loads(base64.urlsafe_b64decode(body))
        return said if said["name"] == name and self.now() < said["until"] else None

    async def ask(self, request):
        try:
            data = await request.json()
            by, floor = data["by"], data["floor"]
        except (ValueError, KeyError, TypeError):
            by = floor = None
        if not isinstance(by, str) or not by or type(floor) is not int:
            return web.json_response({"error": "Say who films (by) and which floor."}, status=400)
        return web.json_response(self.give(by, floor), headers={"Cache-Control": "no-store"})
