"""Behbahan weather, proxied from Open-Meteo and cached in Redis.

The browser used to call Open-Meteo directly, so every visitor made a fresh
request. Caching on the server shares one upstream call across visitors and
keeps the upstream quota off the hot path.
"""
from __future__ import annotations

import json
import logging
from datetime import datetime, timezone

import httpx

from app.core.errors import AppError

logger = logging.getLogger("nomax.weather")

_BASE = "https://api.open-meteo.com/v1/forecast"
_LAT = 30.5959
_LON = 50.2417
_CACHE_KEY = "weather:behbahan"
_GENERATED_KEY = "weather:behbahan:generated_at"
_CACHE_TTL_SECONDS = 15 * 60
_TIMEOUT_SECONDS = 10.0


def _unavailable() -> AppError:
    return AppError("weather_unavailable", "weather_unavailable", 502)


async def _fetch() -> dict:
    params = {
        "latitude": _LAT,
        "longitude": _LON,
        "current": "temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code",
        "daily": "temperature_2m_max,temperature_2m_min",
        "timezone": "Asia/Tehran",
        "forecast_days": 1,
    }
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT_SECONDS) as client:
            response = await client.get(_BASE, params=params)
    except httpx.HTTPError:
        raise _unavailable()
    if response.status_code != 200:
        raise _unavailable()
    try:
        raw = response.json()
        current = raw["current"]
        daily = raw["daily"]
        return {
            "temperature": float(current["temperature_2m"]),
            "humidity": float(current["relative_humidity_2m"]),
            "wind": float(current["wind_speed_10m"]),
            "code": int(current["weather_code"]),
            "max": float(daily["temperature_2m_max"][0]),
            "min": float(daily["temperature_2m_min"][0]),
        }
    except (KeyError, IndexError, TypeError, ValueError):
        raise _unavailable()


async def _cache_get(redis) -> dict | None:
    try:
        raw = await redis.get(_CACHE_KEY)
    except Exception:  # noqa: BLE001 - Redis outage must not break weather
        logger.warning("weather cache read failed", exc_info=True)
        return None
    if not raw:
        return None
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return None


async def _cache_set(redis, data: dict) -> None:
    try:
        await redis.set(_CACHE_KEY, json.dumps(data), ex=_CACHE_TTL_SECONDS)
        await redis.set(
            _GENERATED_KEY,
            datetime.now(timezone.utc).isoformat(),
            ex=_CACHE_TTL_SECONDS,
        )
    except Exception:  # noqa: BLE001
        logger.warning("weather cache write failed", exc_info=True)


async def fetch_behbahan_weather(redis) -> dict:
    cached = await _cache_get(redis)
    if cached is not None:
        return cached
    data = await _fetch()
    await _cache_set(redis, data)
    return data


async def flush_weather_cache(redis) -> None:
    try:
        await redis.delete(_CACHE_KEY, _GENERATED_KEY)
    except Exception:  # noqa: BLE001
        logger.warning("weather cache flush failed", exc_info=True)


async def rebuild_weather_cache(redis) -> None:
    await flush_weather_cache(redis)
    try:
        await fetch_behbahan_weather(redis)
    except AppError:
        logger.warning("weather cache rebuild failed", exc_info=True)


async def cache_status(redis) -> dict:
    data = await _cache_get(redis)
    if data is None:
        return {
            "ready": False,
            "generated_at": None,
            "ttl_minutes": _CACHE_TTL_SECONDS // 60,
        }
    try:
        generated_at = await redis.get(_GENERATED_KEY)
    except Exception:  # noqa: BLE001
        generated_at = None
    return {
        "ready": True,
        "generated_at": generated_at,
        "ttl_minutes": _CACHE_TTL_SECONDS // 60,
        "temperature": data.get("temperature"),
        "humidity": data.get("humidity"),
    }
