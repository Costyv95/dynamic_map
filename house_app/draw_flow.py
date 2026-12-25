"""Has the floors drawn again after a save: a signal to the Flows flow dynamic_map/map-pictures (render/).

A person edits in bursts, so the signal waits until the house has been left alone
for QUIET_S. A signal that is lost costs little: the flow also runs every night.
"""
import asyncio
import logging

import aiohttp

QUIET_S = 20
log = logging.getLogger("house.draw")


class DrawFlow:
    def __init__(self, url, token, quiet_s=QUIET_S):
        self.url, self.headers, self.quiet_s = url, {"Authorization": f"Bearer {token}"}, quiet_s
        self.waiting = None

    def __call__(self, revision):
        """The house was saved as `revision`."""
        if self.waiting:
            self.waiting.cancel()
        self.waiting = asyncio.get_running_loop().create_task(self._signal(revision))

    async def _signal(self, revision):
        await asyncio.sleep(self.quiet_s)
        self.waiting = None    # on its way: a newer save sends its own
        try:
            async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15)) as http:
                async with http.post(self.url, headers=self.headers, json={"data": {"revision": revision}}) as resp:
                    if resp.status >= 300:
                        log.error("the drawing flow was not started: Flows answered %s", resp.status)
        except (aiohttp.ClientError, TimeoutError) as err:
            log.error("the drawing flow was not started: %s", err or type(err).__name__)

    async def _stop(self, app):
        if self.waiting:
            self.waiting.cancel()

    def add_to(self, app):
        app.on_cleanup.append(self._stop)
