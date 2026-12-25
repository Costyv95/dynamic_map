"""Where a map edit is saved, and how this Home Assistant follows the house app.

With `house_url` set, the house app (house_app/) owns the house's files: every
save goes there, and this keeps DATA_DIR as an exact copy, which position.py,
the card, Portal and the services read. The app being down stops saving, not
showing. Without `house_url` DATA_DIR itself is the house, as before.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os

import aiohttp

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from . import data_feed, storage
from .const import DATA_DIR, DOMAIN

_LOGGER = logging.getLogger(__name__)

WAIT = aiohttp.ClientTimeout(total=60, connect=5)    # the app holds a waiting read for 25 s
SAVE = aiohttp.ClientTimeout(total=15, connect=5)
RETRY_S = (2, 5, 15, 30, 60)
CONFLICT = "Someone else saved this since you opened it, so nothing was saved. Load their version first."


class HouseError(Exception):
    """The edit was not saved; the message is for the person who made it."""


class HouseConflict(HouseError):
    """Someone else saved the same file in between."""


def local_shas(data_dir):
    out = {}
    for name in storage.list_data_files(data_dir):
        with open(os.path.join(data_dir, name), "rb") as fh:
            out[name] = hashlib.sha256(fh.read()).hexdigest()
    return out


def plan(local, remote):
    """(names to fetch, names to remove) that make `local` the same as `remote` ({name: sha})."""
    if not any(name.startswith("rooms_floor") for name in remote):
        return [], []   # an empty house is a lost disk, not an edit: keep the copy
    return (sorted(n for n, sha in remote.items() if storage.is_data_file(n) and local.get(n) != sha),
            sorted(n for n in local if n not in remote))


class HouseLink:
    def __init__(self, hass: HomeAssistant, url: str | None, token: str | None):
        self.hass = hass
        self.url = url.rstrip("/") if url else None
        self.headers = {"Authorization": f"Bearer {token}"} if token else {}
        self.data_dir = hass.config.path(DATA_DIR)
        self.revision = None
        self._sync_lock = asyncio.Lock()

    @callback
    def async_start(self):
        if self.url:
            self.hass.async_create_background_task(self._follow(), f"{DOMAIN}_house_follow")

    # --- following ------------------------------------------------------------

    async def _follow(self):
        failed = 0
        while True:
            try:
                if self.revision is None or await self._newer():
                    await self._sync()
                if failed:
                    _LOGGER.warning("The house app answers again")
                failed = 0
            except (aiohttp.ClientError, TimeoutError, OSError, ValueError, KeyError) as err:
                if not failed:
                    _LOGGER.warning("The house app is not answering (%s): the map shows its last copy", err or type(err).__name__)
                await asyncio.sleep(RETRY_S[min(failed, len(RETRY_S) - 1)])
                failed += 1

    async def _get(self, path, params=None):
        async with async_get_clientsession(self.hass).get(
                f"{self.url}/api/house{path}", params=params, headers=self.headers, timeout=WAIT) as resp:
            resp.raise_for_status()
            return await (resp.read() if path else resp.json())

    async def _newer(self):
        """Wait (up to the app's limit) for a revision that is not ours."""
        return str((await self._get("", {"since": self.revision}))["revision"]) != self.revision

    async def _sync(self):
        """Make DATA_DIR the app's current files."""
        run = self.hass.async_add_executor_job
        async with self._sync_lock:   # one at a time, each from a fresh list: an older one never wins
            house = await self._get("")
            fetch, remove = plan(await run(local_shas, self.data_dir), house["files"])
            for name in fetch:
                await run(storage.write_bytes_atomic, os.path.join(self.data_dir, name), await self._get(f"/files/{name}"))
            for name in remove:
                await run(os.remove, os.path.join(self.data_dir, name))
            self.revision = str(house["revision"])
        for name in (*fetch, *remove):
            data_feed.changed(self.hass, name)
        if fetch or remove:
            _LOGGER.info("House revision %s: %s", self.revision, ", ".join((*fetch, *remove)))

    # --- saving -----------------------------------------------------------------

    async def async_save(self, files: dict, by: str, base: dict | None = None, how: str = "hand"):
        """Save {name: content, or None to delete}, all or none; returns when DATA_DIR has it.

        `base` is {name: sha256 the edit started from, or None for no file}; HouseConflict
        when one moved on. `how` (hand, agent, scan) goes into the objects' history. Returns {name: sha256 as saved, None when deleted}.
        """
        saved = {n: None if c is None else hashlib.sha256(storage.file_bytes(c)).hexdigest() for n, c in files.items()}
        if not self.url:
            async with self._sync_lock:
                await self.hass.async_add_executor_job(self._save_here, files, base or {})
            for name in files:
                data_feed.changed(self.hass, name)
            return saved
        body = {"files": files, "by": by, "how": how, **({"base": base} if base else {})}
        status, _ = await self._write("save", body)
        if status == 409:
            raise HouseConflict(CONFLICT)
        return saved

    async def _write(self, what, body):
        """Post to the app and bring the copy here up to date; (200 or 409, its answer)."""
        try:
            async with async_get_clientsession(self.hass).post(
                    f"{self.url}/api/house/{what}", json=body, headers=self.headers, timeout=SAVE) as resp:
                status, answer = resp.status, await resp.json()
        except (aiohttp.ClientError, TimeoutError, ValueError) as err:
            _LOGGER.warning("%s by %s failed: %s", what, body["by"], err or type(err).__name__)
            raise HouseError("The house app is not answering, so this was not saved. Try again in a minute.") from err
        if status not in (200, 409):
            raise HouseError(answer.get("error") or f"The house app answered {status}")
        try:
            await self._sync()
        except (aiohttp.ClientError, TimeoutError, OSError, ValueError, KeyError) as err:
            _LOGGER.warning("Saved, but the copy here is behind until the house app answers: %s", err)
        return status, answer

    async def async_object_changes(self, oid: str | None, limit: int):
        """{changes: [...]} from the app's object log, the newest first."""
        if not self.url:
            raise HouseError("Only the house app keeps a history of the objects")
        try:
            return json.loads(await self._get("/objects/changes", {"limit": limit, **({"id": oid} if oid else {})}))
        except (aiohttp.ClientError, TimeoutError, ValueError) as err:
            raise HouseError("The house app is not answering. Try again in a minute.") from err

    async def async_scan_pass(self, floor: int, by: str):
        """{url, pass, until} for a phone to send one recording of the house to the app (house_app/scan_pass.py)."""
        if not self.url:
            raise HouseError("Only the house app takes recordings of the house")
        try:
            async with async_get_clientsession(self.hass).post(
                    f"{self.url}/api/house/scan-pass", json={"floor": floor, "by": by}, headers=self.headers, timeout=SAVE) as resp:
                resp.raise_for_status()
                return await resp.json()
        except (aiohttp.ClientError, TimeoutError, ValueError) as err:
            _LOGGER.warning("no scan pass for %s: %s", by, err or type(err).__name__)
            raise HouseError("The house app is not answering. Try again in a minute.") from err

    async def async_undo(self, revision: int, oid: str | None, by: str):
        """Take back what one save did to the objects, or to one of them."""
        if not self.url:
            raise HouseError("Only the house app can take a change back")
        status, answer = await self._write("objects/undo", {"revision": revision, "by": by, **({"id": oid} if oid else {})})
        if status == 409:
            raise HouseConflict(answer.get("error") or CONFLICT)
        return answer

    def _save_here(self, files, base):
        now = local_shas(self.data_dir) if base else {}
        if any(now.get(name) != seen for name, seen in base.items()):
            raise HouseConflict(CONFLICT)
        for name, content in files.items():
            path = os.path.join(self.data_dir, name)
            if content is not None:   # the version before is kept: without the house app this is the only copy
                storage.write_bytes_atomic(path, storage.file_bytes(content), keep_previous=not isinstance(content, str))
            elif os.path.exists(path):
                os.remove(path)
