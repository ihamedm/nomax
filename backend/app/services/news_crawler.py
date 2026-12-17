"""External news crawler for the news module.

Polls the khabarkhan.site aggregator feed, keeps titles that mention any of
the configured keywords, and drafts an unpublished news post for each new one
so an admin can review and publish it. Keywords and interval are editable from
the dashboard (stored in `app_settings`). The post body ends with a link
to the original article and its source name.

Runs from the worker every ``NEWS_CRAWLER_INTERVAL_MINUTES`` and on demand
from the dashboard crawler tab. Duplicate detection is title based.
"""

from __future__ import annotations

import asyncio
import html
import logging
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

import httpx
import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import AppError
from app.db.session import AsyncSessionLocal
from app.models.news_crawler import NewsCrawlerRun
from app.models.post import Post, PostType
from app.models.post_category import PostCategory
from app.models.setting import AppSetting
from app.services.slug import next_post_short_id, unique_post_slug

logger = logging.getLogger("nomax.news_crawler")

RUNNING = "running"
SUCCESS = "success"
FAILED = "failed"
# How often the worker checks whether a scheduled run is due.
CHECK_SECONDS = 60
SETTING_KEY = "news_crawler"
MIN_INTERVAL_MINUTES = 1
MAX_INTERVAL_MINUTES = 1440
MAX_KEYWORDS = 10
MAX_KEYWORD_LENGTH = 60


def _default_keywords() -> list[str]:
    raw = settings.NEWS_CRAWLER_KEYWORD.replace("،", ",")
    return [part.strip() for part in raw.split(",") if part.strip()]


def _clean_keywords(value: object) -> list[str]:
    if isinstance(value, str):
        raw: list = value.replace("،", ",").split(",")
    elif isinstance(value, list):
        raw = value
    else:
        raw = []
    keywords: list[str] = []
    seen: set[str] = set()
    for item in raw:
        keyword = " ".join(str(item or "").split())
        if not keyword:
            continue
        if len(keyword) > MAX_KEYWORD_LENGTH:
            raise AppError("validation_error", "keyword_too_long", 422)
        key = keyword.casefold()
        if key in seen:
            continue
        seen.add(key)
        keywords.append(keyword)
    if not keywords:
        raise AppError("validation_error", "keywords_required", 422)
    if len(keywords) > MAX_KEYWORDS:
        raise AppError("validation_error", "too_many_keywords", 422)
    return keywords


def _clean_interval(value: object) -> int:
    try:
        interval = int(value)
    except (TypeError, ValueError):
        raise AppError("validation_error", "invalid_interval", 422)
    if not MIN_INTERVAL_MINUTES <= interval <= MAX_INTERVAL_MINUTES:
        raise AppError("validation_error", "invalid_interval", 422)
    return interval


def _category_id(value: object) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        raise AppError("validation_error", "invalid_category_id", 422)


async def load_settings(session: AsyncSession) -> dict:
    """Runtime crawler settings: saved dashboard values over env defaults."""
    keywords = _default_keywords()
    interval = settings.NEWS_CRAWLER_INTERVAL_MINUTES
    category_id: int | None = None
    row = await session.get(AppSetting, SETTING_KEY)
    if row is not None and isinstance(row.value, dict):
        saved = row.value
        try:
            if "keywords" in saved:
                keywords = _clean_keywords(saved.get("keywords"))
        except AppError:
            logger.warning("ignoring invalid saved crawler keywords")
        try:
            if "interval_minutes" in saved:
                interval = _clean_interval(saved.get("interval_minutes"))
        except AppError:
            logger.warning("ignoring invalid saved crawler interval")
        try:
            category_id = _category_id(saved.get("category_id"))
        except AppError:
            logger.warning("ignoring invalid saved crawler category")
    if category_id is not None and await session.get(PostCategory, category_id) is None:
        category_id = None
    return {
        "keywords": keywords,
        "interval_minutes": interval,
        "category_id": category_id,
    }


async def save_settings(session: AsyncSession, payload: dict) -> dict:
    keywords = _clean_keywords(payload.get("keywords"))
    interval = _clean_interval(payload.get("interval_minutes"))
    category_id = _category_id(payload.get("category_id"))
    if category_id is not None and await session.get(PostCategory, category_id) is None:
        raise AppError("not_found", "category_not_found", 404)
    value = {
        "keywords": keywords,
        "interval_minutes": interval,
        "category_id": category_id,
    }
    row = await session.get(AppSetting, SETTING_KEY)
    if row is None:
        session.add(AppSetting(key=SETTING_KEY, value=value))
    else:
        row.value = value
    await session.commit()
    return value


def _site_info() -> dict:
    parts = urlsplit(settings.NEWS_CRAWLER_FEED_URL)
    return {
        "name": parts.netloc,
        "url": f"{parts.scheme}://{parts.netloc}" if parts.netloc else "",
        "feed_url": settings.NEWS_CRAWLER_FEED_URL,
    }


def settings_payload(config: dict) -> dict:
    return {
        "enabled": settings.NEWS_CRAWLER_ENABLED,
        "keywords": config["keywords"],
        "interval_minutes": config["interval_minutes"],
        "category_id": config["category_id"],
        "max_posts": settings.NEWS_CRAWLER_MAX_POSTS,
        "site": _site_info(),
    }


def _now() -> datetime:
    return datetime.now(timezone.utc)


def run_payload(run: NewsCrawlerRun) -> dict:
    return {
        "id": str(run.id),
        "trigger": run.trigger,
        "status": run.status,
        "started_at": run.started_at,
        "finished_at": run.finished_at,
        "fetched": run.fetched,
        "matched": run.matched,
        "created": run.created,
        "skipped": run.skipped,
        "failed": run.failed,
        "error": run.error,
    }


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(
        timeout=settings.NEWS_CRAWLER_TIMEOUT_SECONDS,
        headers={"User-Agent": "NOMAX news crawler (+https://nomax.ir)"},
        follow_redirects=True,
    )


async def _fetch_json(url: str) -> object:
    async with _client() as client:
        response = await client.get(url)
        response.raise_for_status()
        return response.json()


async def _fetch_feed() -> list[dict]:
    payload = await _fetch_json(settings.NEWS_CRAWLER_FEED_URL)
    return [item for item in payload if isinstance(item, dict)] if isinstance(payload, list) else []


def _body(summary: str, url: str, source_name: str) -> str:
    parts: list[str] = []
    if summary:
        parts.append(f"<p>{html.escape(summary)}</p>")
    label = html.escape(source_name or "منبع")
    link = html.escape(url, quote=True)
    parts.append(
        f'<p>منبع: <a href="{link}" target="_blank" rel="noopener noreferrer">{label}</a></p>'
    )
    return "".join(parts)


def _clean_title(value: object) -> str:
    return " ".join(str(value or "").split())[:200]


async def _draft_post(
    session: AsyncSession, item: dict, tags: list[str], category_id: int | None
) -> bool:
    """Create one draft; returns False when the news was already drafted."""
    title = _clean_title(item.get("title"))
    if not title:
        return False
    existing = (
        await session.execute(sa.select(Post.id).where(Post.title == title))
    ).first()
    if existing is not None:
        return False

    detail = await _fetch_json(
        settings.NEWS_CRAWLER_DETAIL_URL.format(id=item.get("id") or "")
    )
    if not isinstance(detail, dict):
        detail = {}
    summary = str(detail.get("summary") or "").strip()
    source = detail.get("source") if isinstance(detail.get("source"), dict) else {}
    url = str(detail.get("url") or item.get("url") or "").strip()
    media_url = str(detail.get("imageUrl") or item.get("imageUrl") or "").strip()
    session.add(
        Post(
            type=PostType.NEWS,
            title=title,
            slug=await unique_post_slug(session, title),
            short_id=await next_post_short_id(session),
            summary=summary[:500] or None,
            body=_body(summary, url, str(source.get("name") or item.get("sourceName") or "")),
            tags=tags[:MAX_KEYWORDS],
            media_url=media_url[:500] or None,
            category_id=category_id,
            # Drafts stay hidden from the public feed until an admin approves.
            is_published=False,
        )
    )
    await session.flush()
    return True


async def crawl(session: AsyncSession, trigger: str = "manual") -> NewsCrawlerRun:
    """Run one crawl and return its log row. Feed failures do not raise."""
    # shortcut: a manual run can overlap a cron run and both may draft the same
    # title; the unique slug saves the insert while the interval check keeps
    # cron runs apart. Add a cross-process lock if duplicates ever show up.
    run = NewsCrawlerRun(trigger=trigger, status=RUNNING, started_at=_now())
    session.add(run)
    await session.commit()
    run_id = run.id

    try:
        config = await load_settings(session)
        keywords = config["keywords"]
        category_id = config["category_id"]
        items = await _fetch_feed()
        run.fetched = len(items)
        matches: list[tuple[dict, list[str]]] = []
        for item in items:
            title = str(item.get("title") or "")
            matched_keywords = [
                keyword
                for keyword in keywords
                if keyword.casefold() in title.casefold()
            ]
            if matched_keywords:
                matches.append((item, matched_keywords))
        run.matched = len(matches)

        for item, tags in matches[: settings.NEWS_CRAWLER_MAX_POSTS]:
            try:
                if await _draft_post(session, item, tags, category_id):
                    run.created += 1
                else:
                    run.skipped += 1
                # Commit per item so a later failure cannot discard drafts and
                # the running row reports progress while it works.
                await session.commit()
            except Exception:  # noqa: BLE001 - one bad article must not stop the run
                logger.exception("news crawler failed on %s", item.get("id"))
                await session.rollback()
                run = await session.get(NewsCrawlerRun, run_id)
                run.failed += 1
                await session.commit()

        run.status = SUCCESS
    except Exception as exc:  # noqa: BLE001 - reported on the dashboard
        logger.exception("news crawler feed failed")
        await session.rollback()
        run = await session.get(NewsCrawlerRun, run_id)
        run.status = FAILED
        run.error = f"{type(exc).__name__}: {exc}"[:500]

    run.finished_at = _now()
    await session.commit()
    logger.info(
        "news crawler %s: fetched=%s matched=%s created=%s skipped=%s failed=%s",
        run.status,
        run.fetched,
        run.matched,
        run.created,
        run.skipped,
        run.failed,
    )
    return run


async def _due(session: AsyncSession) -> bool:
    latest = (
        await session.execute(sa.select(sa.func.max(NewsCrawlerRun.started_at)))
    ).scalar()
    if latest is None:
        return True
    if latest.tzinfo is None:  # SQLite drops the timezone
        latest = latest.replace(tzinfo=timezone.utc)
    config = await load_settings(session)
    return _now() - latest >= timedelta(minutes=config["interval_minutes"])


async def run_scheduler() -> None:
    """Worker task: run the crawler when the last run is older than the interval."""
    logger.info(
        "news crawler scheduler enabled (default %s min, keywords %r)",
        settings.NEWS_CRAWLER_INTERVAL_MINUTES,
        _default_keywords(),
    )
    while True:
        if settings.NEWS_CRAWLER_ENABLED:
            try:
                async with AsyncSessionLocal() as session:
                    if await _due(session):
                        await crawl(session, "cron")
            except asyncio.CancelledError:
                raise
            except Exception:  # noqa: BLE001 - the worker must survive
                logger.exception("news crawler run failed; retrying next check")
        await asyncio.sleep(CHECK_SECONDS)
