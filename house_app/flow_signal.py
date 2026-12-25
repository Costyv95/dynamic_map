"""Starts a Flows flow of the project dynamic_map (flows/) by a signal."""
import logging

import aiohttp

log = logging.getLogger("house.flows")


async def signal(url, token, data):
    """Says whether it was taken; a refusal is logged, for the caller has nobody to tell."""
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15)) as http:
            async with http.post(url, headers={"Authorization": f"Bearer {token}"}, json={"data": data}) as resp:
                if resp.status < 300:
                    return True
                log.error("%s: Flows answered %s", url, resp.status)
    except (aiohttp.ClientError, TimeoutError) as err:
        log.error("%s: %s", url, err or type(err).__name__)
    return False
