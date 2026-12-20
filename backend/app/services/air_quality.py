"""Behbahan air quality, proxied from the DOE AQMS web app.

The public AQMS app has no documented API. Its Angular client logs in
anonymously and reads these endpoints with a bearer token. The browser cannot
call them directly: the Authorization header triggers a preflight the AQMS
server rejects, so we proxy and cache here instead.
"""

import json
import logging

import httpx

from app.core.errors import AppError

logger = logging.getLogger("nomax.air_quality")

_BASE = "https://aqms.doe.ir/Service/api"
_STATE_ID = 9  # Khuzestan
_STATION_ID = 44  # Behbahan
_CACHE_KEY = "aqms:behbahan"
_CACHE_TTL_SECONDS = 10 * 60
_TIMEOUT_SECONDS = 10.0


def _unavailable() -> AppError:
    return AppError("air_quality_unavailable", "air_quality_unavailable", 502)


async def _fetch() -> dict:
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT_SECONDS) as client:
            login = await client.post(
                f"{_BASE}/webapp_login/", data={"grant_type": "password"}
            )
            if login.status_code != 200:
                raise _unavailable()
            try:
                token = login.json().get("access_token")
            except (ValueError, AttributeError):
                raise _unavailable()
            if not token:
                raise _unavailable()

            response = await client.get(
                f"{_BASE}/v2/AQI/Get/",
                params={"StateId": _STATE_ID},
                headers={"Authorization": f"Bearer {token}"},
            )
    except httpx.HTTPError:
        raise _unavailable()

    if response.status_code != 200:
        raise _unavailable()

    try:
        rows = response.json()
    except ValueError:
        raise _unavailable()
    if not isinstance(rows, list):
        raise _unavailable()

    row = next((item for item in rows if item.get("stationId") == _STATION_ID), None)
    if row is None:
        raise _unavailable()
    return {"aqi": row.get("aqi"), "pm25": row.get("pM2_5"), "date": row.get("date")}


async def fetch_behbahan_air(redis) -> dict:
    try:
        cached = await redis.get(_CACHE_KEY)
        if cached:
            return json.loads(cached)
    except Exception:  # noqa: BLE001 - Redis outage must not break the proxy
        logger.warning("air quality cache read failed", exc_info=True)
    data = await _fetch()
    try:
        await redis.set(_CACHE_KEY, json.dumps(data), ex=_CACHE_TTL_SECONDS)
    except Exception:  # noqa: BLE001
        logger.warning("air quality cache write failed", exc_info=True)
    return data
