"""Redis cache for the public explorer post list.

Cached for a short TTL and versioned so admin writes invalidate every filter
combination with one INCR instead of scanning keys.
"""
from __future__ import annotations

import hashlib
import json
import logging
from datetime import datetime, timezone

from fastapi.encoders import jsonable_encoder

logger = logging.getLogger("nomax.posts_cache")

CACHE_TTL_SECONDS = 60
_VERSION_KEY = "posts:list:version"
_GENERATED_KEY = "posts:list:generated_at"


async def _version(redis) -> int:
    try:
        return int(await redis.get(_VERSION_KEY) or 0)
    except Exception:  # noqa: BLE001 - Redis outage must not break the feed
        logger.warning("posts cache version read failed", exc_info=True)
        return 0


async def cache_key(
    redis,
    *,
    type: str | None,
    category: str | None,
    limit: int,
    offset: int,
) -> str:
    raw = f"{type or ''}|{category or ''}|{limit}|{offset}"
    digest = hashlib.sha1(raw.encode()).hexdigest()[:16]
    return f"posts:list:v{await _version(redis)}:{digest}"


async def get(redis, key: str) -> dict | None:
    try:
        raw = await redis.get(key)
    except Exception:  # noqa: BLE001
        logger.warning("posts cache read failed", exc_info=True)
        return None
    if not raw:
        return None
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return None


async def set(redis, key: str, payload: dict) -> None:
    try:
        await redis.set(
            key,
            json.dumps(jsonable_encoder(payload), separators=(",", ":")),
            ex=CACHE_TTL_SECONDS,
        )
        await redis.set(
            _GENERATED_KEY,
            datetime.now(timezone.utc).isoformat(),
            ex=CACHE_TTL_SECONDS,
        )
    except Exception:  # noqa: BLE001
        logger.warning("posts cache write failed", exc_info=True)


async def invalidate(redis) -> None:
    try:
        await redis.incr(_VERSION_KEY)
    except Exception:  # noqa: BLE001
        logger.warning("posts cache invalidation failed", exc_info=True)


async def flush_posts_cache(redis) -> None:
    await invalidate(redis)
    try:
        keys = [key async for key in redis.scan_iter(match="posts:list:v*:*")]
        if keys:
            await redis.delete(*keys)
        await redis.delete(_GENERATED_KEY)
    except Exception:  # noqa: BLE001
        logger.warning("posts cache flush failed", exc_info=True)


async def cache_status(redis) -> dict:
    version = await _version(redis)
    entries = 0
    try:
        async for _key in redis.scan_iter(match="posts:list:v*:*"):
            entries += 1
    except Exception:  # noqa: BLE001
        logger.warning("posts cache status failed", exc_info=True)
    try:
        generated_at = await redis.get(_GENERATED_KEY)
    except Exception:  # noqa: BLE001
        generated_at = None
    return {
        "ready": entries > 0,
        "generated_at": generated_at,
        "version": version,
        "entries": entries,
        "ttl_minutes": 1,
    }
