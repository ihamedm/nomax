"""Explorer posts: city news, photos, videos and business promotions.

The public feed is small (a handful of posts per day), so it queries the
database directly. Each published post owns a slug and a public URL.
"""
from __future__ import annotations

import re
import uuid
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

import sqlalchemy as sa
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, Depends, File, Query, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user, get_optional_user, require_permissions
from app.core.config import settings
from app.core.errors import AppError
from app.core.redis import get_redis
from app.db.session import get_db
from app.models.business import Business, BusinessStatus
from app.models.news_crawler import NewsCrawlerRun
from app.models.post import Post, PostSchemaType, PostType
from app.models.post_category import PostCategory
from app.models.post_like import PostLike
from app.models.user import User
from app.services import news_crawler, posts_cache, storage
from app.services.slug import next_post_short_id, unique_post_slug

router = APIRouter(prefix="/posts", tags=["posts"])
admin_router = APIRouter(prefix="/admin/posts", tags=["admin-posts"])

POST_TYPES = {item.value for item in PostType}
MAX_POST_UPLOAD_BYTES = 200 * 1024 * 1024


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _clean_text(value: object, *, limit: int) -> str | None:
    text = str(value or "").strip()
    if not text:
        return None
    if len(text) > limit:
        raise AppError("validation_error", "text_too_long", 422)
    return text


def _clean_url(value: object) -> str | None:
    url = str(value or "").strip()
    if not url:
        return None
    if len(url) > 500:
        raise AppError("validation_error", "url_too_long", 422)
    return url


def _clean_tags(value: object) -> list[str]:
    """Normalize hashtags: `#کافه` → `کافه`, deduped and capped."""
    if isinstance(value, str):
        raw = value.replace("،", ",").split(",")
    elif isinstance(value, list):
        raw = value
    else:
        raw = []
    tags: list[str] = []
    for item in raw:
        tag = str(item or "").strip().lstrip("#").strip()
        tag = " ".join(tag.split()).lower()
        if not tag:
            continue
        if len(tag) > 30:
            raise AppError("validation_error", "tag_too_long", 422)
        if tag not in tags:
            tags.append(tag)
    if len(tags) > 10:
        raise AppError("validation_error", "too_many_tags", 422)
    return tags


def _type(value: object) -> PostType:
    try:
        return PostType(str(value))
    except ValueError:
        raise AppError("validation_error", "invalid_post_type", 422)


CARD_SIZES = ("1x1", "1x2", "2x1", "2x2")
SCHEMA_TYPES = {item.value for item in PostSchemaType}
MAX_FOCUS_KEYWORDS = 5


def _card_size(value: object) -> str:
    size = str(value or "1x1")
    if size not in CARD_SIZES:
        raise AppError("validation_error", "invalid_card_size", 422)
    return size


def _clean_keywords(value: object) -> list[str]:
    """Normalize focus keywords: comma/newline separated, deduped, capped at 5."""
    if isinstance(value, str):
        raw = value.replace("،", ",").replace("\n", ",").split(",")
    elif isinstance(value, list):
        raw = value
    else:
        raw = []
    keywords: list[str] = []
    for item in raw:
        keyword = " ".join(str(item or "").strip().lower().split())
        if not keyword:
            continue
        if len(keyword) > 60:
            raise AppError("validation_error", "keyword_too_long", 422)
        if keyword not in keywords:
            keywords.append(keyword)
    if len(keywords) > MAX_FOCUS_KEYWORDS:
        raise AppError("validation_error", "too_many_keywords", 422)
    return keywords


def _schema_type(value: object) -> str:
    schema = str(value or PostSchemaType.AUTO.value)
    if schema not in SCHEMA_TYPES:
        raise AppError("validation_error", "invalid_schema_type", 422)
    return schema


def _business_ref(business: Business | None) -> dict | None:
    if business is None:
        return None
    category = business.category
    return {
        "id": str(business.id),
        "slug": business.slug,
        "name": business.name,
        "profile_image_url": business.profile_image_url,
        "avatar_url": business.avatar_url,
        "address": business.address,
        "category": (
            {"name": category.name, "icon": category.icon} if category is not None else None
        ),
    }


def _post_category_ref(category: PostCategory | None) -> dict | None:
    if category is None:
        return None
    return {
        "id": category.id,
        "slug": category.slug,
        "name": category.name,
        "image_url": category.image_url,
    }


def _post_category_payload(category: PostCategory) -> dict:
    return {
        "id": category.id,
        "slug": category.slug,
        "name": category.name,
        "description": category.description,
        "image_url": category.image_url,
    }


_SLUG_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def _post_category_slug(value: object, *, required: bool = True) -> str:
    slug = str(value or "").strip().lower()
    if not slug:
        if required:
            raise AppError("validation_error", "slug_required", 422)
        return ""
    if not _SLUG_PATTERN.fullmatch(slug):
        raise AppError("validation_error", "invalid_slug", 422)
    return slug


async def _ensure_post_category_slug_free(
    session: AsyncSession, slug: str, *, exclude_id: int | None = None
) -> None:
    stmt = sa.select(PostCategory.id).where(PostCategory.slug == slug)
    if exclude_id is not None:
        stmt = stmt.where(PostCategory.id != exclude_id)
    if (await session.execute(stmt)).scalars().first() is not None:
        raise AppError("conflict", "category_slug_already_exists", 409)


async def _resolve_post_category(
    session: AsyncSession, value: object
) -> PostCategory | None:
    if value is None or value == "":
        return None
    try:
        category_id = int(value)
    except (TypeError, ValueError):
        raise AppError("validation_error", "invalid_category_id", 422)
    category = await session.get(PostCategory, category_id)
    if category is None:
        raise AppError("not_found", "category_not_found", 404)
    return category


def _payload(post: Post, *, include_body: bool = True) -> dict:
    return {
        "id": str(post.id),
        "type": post.type.value,
        "slug": post.slug,
        "short_id": post.short_id,
        "title": post.title,
        "summary": post.summary,
        "body": post.body if include_body else None,
        "tags": post.tags or [],
        "media_url": post.media_url,
        "cover_url": post.cover_url,
        "promo_label": post.promo_label,
        "card_size": post.card_size,
        "view_count": post.view_count,
        "like_count": post.like_count,
        "is_published": post.is_published,
        "published_at": post.published_at,
        "pinned_at": post.pinned_at,
        "seo_title": post.seo_title,
        "seo_description": post.seo_description,
        "focus_keywords": post.focus_keywords or [],
        "canonical_url": post.canonical_url,
        "robots_index": post.robots_index,
        "robots_follow": post.robots_follow,
        "og_title": post.og_title,
        "og_description": post.og_description,
        "og_image_url": post.og_image_url,
        "schema_type": post.schema_type,
        "created_at": post.created_at,
        "business": _business_ref(post.business),
        "category": _post_category_ref(post.category),
    }


def _published_query() -> sa.Select:
    return sa.select(Post).where(
        Post.is_published.is_(True),
        Post.deleted_at.is_(None),
        Post.published_at.is_not(None),
    )


async def _published_post(session: AsyncSession, slug: str) -> Post:
    post = (
        await session.execute(_published_query().where(Post.slug == slug))
    ).scalars().unique().first()
    if post is None:
        raise AppError("not_found", "post_not_found", 404)
    return post


async def _approved_business(session: AsyncSession, business_id: object) -> Business:
    try:
        bid = uuid.UUID(str(business_id))
    except (ValueError, TypeError):
        raise AppError("validation_error", "invalid_business_id", 422)
    business = await session.get(Business, bid)
    if (
        business is None
        or business.deleted_at is not None
        or business.status != BusinessStatus.APPROVED
    ):
        raise AppError("not_found", "business_not_found", 404)
    return business


def _validate_state(post: Post) -> None:
    if not post.title.strip():
        raise AppError("validation_error", "title_required", 422)
    if post.type in (PostType.IMAGE, PostType.VIDEO) and not post.media_url:
        raise AppError("validation_error", "media_required", 422)
    if post.type == PostType.PROMO and post.business_id is None:
        raise AppError("validation_error", "business_required", 422)


@router.get("")
async def list_posts(
    type: str | None = Query(None),
    category: str | None = Query(None, max_length=120),
    limit: int = Query(30, ge=1, le=60),
    offset: int = Query(0, ge=0),
    session: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
) -> dict:
    normalized_type = type or None
    normalized_category = category or None
    key = await posts_cache.cache_key(
        redis,
        type=normalized_type,
        category=normalized_category,
        limit=limit,
        offset=offset,
    )
    cached = await posts_cache.get(redis, key)
    if cached is not None:
        return cached

    conditions = [
        Post.is_published.is_(True),
        Post.deleted_at.is_(None),
        Post.published_at.is_not(None),
    ]
    if normalized_type is not None:
        conditions.append(Post.type == _type(normalized_type))
    if normalized_category:
        conditions.append(Post.category.has(PostCategory.slug == normalized_category))

    total = int(
        (
            await session.execute(
                sa.select(sa.func.count(Post.id)).where(*conditions)
            )
        ).scalar()
        or 0
    )
    posts = (
        await session.execute(
            sa.select(Post)
            .where(*conditions)
            # Pinned posts lead the feed, newest pin first; the rest stay newest-published first.
            .order_by(
                Post.pinned_at.desc().nulls_last(),
                Post.published_at.desc(),
                Post.created_at.desc(),
            )
            .offset(offset)
            .limit(limit)
        )
    ).scalars().unique().all()
    payload = {
        "data": {"items": [_payload(post, include_body=False) for post in posts]},
        "meta": {"total": total, "limit": limit, "offset": offset},
    }
    await posts_cache.set(redis, key, payload)
    return payload


@router.get("/categories")
async def list_post_categories(
    session: AsyncSession = Depends(get_db),
) -> dict:
    categories = (
        await session.execute(
            sa.select(PostCategory).order_by(PostCategory.id)
        )
    ).scalars().all()
    return {"data": {"items": [_post_category_payload(item) for item in categories]}}


@router.get("/categories/{slug}")
async def get_post_category(
    slug: str,
    session: AsyncSession = Depends(get_db),
) -> dict:
    category = (
        await session.execute(sa.select(PostCategory).where(PostCategory.slug == slug))
    ).scalars().first()
    if category is None:
        raise AppError("not_found", "category_not_found", 404)
    return {"data": _post_category_payload(category)}


@router.get("/{slug}")
async def get_post(
    slug: str,
    user: User | None = Depends(get_optional_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    post = await _published_post(session, slug)
    liked = False
    if user is not None:
        liked = (
            await session.execute(
                sa.select(PostLike.id).where(
                    PostLike.post_id == post.id, PostLike.user_id == user.id
                )
            )
        ).first() is not None

    data = _payload(post)
    data["is_liked"] = liked
    # A view is not an edit: keep updated_at pinned.
    await session.execute(
        sa.update(Post)
        .where(Post.id == post.id)
        .values(view_count=Post.view_count + 1, updated_at=Post.updated_at)
        .execution_options(synchronize_session=False)
    )
    await session.commit()
    data["view_count"] += 1
    return {"data": data}


@router.get("/short/{short_id}")
async def resolve_short_link(
    short_id: int,
    session: AsyncSession = Depends(get_db),
) -> dict:
    """Resolve a `/?p=<n>` share link to the post's canonical slug."""
    post = (
        await session.execute(_published_query().where(Post.short_id == short_id))
    ).scalars().unique().first()
    if post is None:
        raise AppError("not_found", "post_not_found", 404)
    return {"data": {"slug": post.slug}}


@router.post("/{slug}/like")
async def like_post(
    slug: str,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    post = await _published_post(session, slug)
    existing = (
        await session.execute(
            sa.select(PostLike.id).where(
                PostLike.post_id == post.id, PostLike.user_id == user.id
            )
        )
    ).first()
    if existing is None:
        session.add(PostLike(post_id=post.id, user_id=user.id))
        await session.execute(
            sa.update(Post)
            .where(Post.id == post.id)
            .values(like_count=Post.like_count + 1, updated_at=Post.updated_at)
            .execution_options(synchronize_session=False)
        )
        await session.commit()
    count = int(
        (
            await session.execute(
                sa.select(sa.func.count(PostLike.id)).where(PostLike.post_id == post.id)
            )
        ).scalar()
        or 0
    )
    return {"data": {"liked": True, "like_count": count}}


@router.delete("/{slug}/like")
async def unlike_post(
    slug: str,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    post = await _published_post(session, slug)
    existing = (
        await session.execute(
            sa.select(PostLike).where(
                PostLike.post_id == post.id, PostLike.user_id == user.id
            )
        )
    ).scalars().first()
    if existing is not None:
        await session.delete(existing)
        await session.execute(
            sa.update(Post)
            .where(Post.id == post.id)
            .values(
                like_count=sa.case(
                    (Post.like_count > 0, Post.like_count - 1), else_=0
                ),
                updated_at=Post.updated_at,
            )
            .execution_options(synchronize_session=False)
        )
        await session.commit()
    count = int(
        (
            await session.execute(
                sa.select(sa.func.count(PostLike.id)).where(PostLike.post_id == post.id)
            )
        ).scalar()
        or 0
    )
    return {"data": {"liked": False, "like_count": count}}


@admin_router.get("")
async def list_admin_posts(
    q: str | None = Query(None, max_length=120),
    status: str | None = Query(None, pattern="^(draft|published)$"),
    date_from: str | None = Query(None),
    date_to: str | None = Query(None),
    page: int = Query(1, ge=1),
    per_page: int = Query(20, ge=1, le=100),
    actor: User = Depends(require_permissions("post.read")),
    session: AsyncSession = Depends(get_db),
) -> dict:
    del actor
    conditions = [Post.deleted_at.is_(None)]
    if q:
        term = f"%{q.strip()}%"
        conditions.append(Post.title.ilike(term))
    if status == "published":
        conditions.append(Post.is_published.is_(True))
    elif status == "draft":
        conditions.append(Post.is_published.is_(False))

    date_col = sa.func.coalesce(Post.published_at, Post.created_at)
    try:
        if date_from:
            start = datetime.combine(
                date.fromisoformat(date_from), time.min, tzinfo=ZoneInfo("Asia/Tehran")
            ).astimezone(timezone.utc)
            conditions.append(date_col >= start)
        if date_to:
            end = datetime.combine(
                date.fromisoformat(date_to) + timedelta(days=1),
                time.min,
                tzinfo=ZoneInfo("Asia/Tehran"),
            ).astimezone(timezone.utc)
            conditions.append(date_col < end)
    except ValueError:
        raise AppError("validation_error", "invalid_date", 422)

    total = int(
        (
            await session.execute(
                sa.select(sa.func.count(Post.id)).where(*conditions)
            )
        ).scalar()
        or 0
    )
    posts = (
        await session.execute(
            sa.select(Post)
            .where(*conditions)
            .order_by(date_col.desc())
            .offset((page - 1) * per_page)
            .limit(per_page)
        )
    ).scalars().unique().all()
    return {
        "data": {"items": [_payload(post) for post in posts]},
        "meta": {
            "page": page,
            "per_page": per_page,
            "total": total,
            "pages": max(1, (total + per_page - 1) // per_page),
        },
    }


@admin_router.post("/upload")
async def upload_post_media(
    file: UploadFile = File(...),
    actor: User = Depends(require_permissions("post.manage")),
) -> dict:
    del actor
    content_type = (file.content_type or "").lower()
    if not (content_type.startswith("image/") or content_type.startswith("video/")):
        raise AppError("validation_error", "image_or_video_required", 422)
    data = await file.read()
    if len(data) > MAX_POST_UPLOAD_BYTES:
        raise AppError("validation_error", "file_too_large", 413)
    try:
        entry = await storage.upload_file(
            "public", "posts/", file.filename or "media", data, content_type
        )
    except storage.StorageNotConfigured:
        raise AppError("storage_not_configured", "storage_not_configured", 503)
    except storage.StorageValidationError as exc:
        raise AppError("validation_error", str(exc), 422)
    except (BotoCoreError, ClientError) as exc:
        raise AppError(
            "storage_error", "storage_operation_failed", 502, {"detail": str(exc)}
        )
    return {
        "data": {
            "url": storage.public_url(entry["key"]),
            "key": entry["key"],
            "type": "video" if content_type.startswith("video/") else "image",
        }
    }


@admin_router.post("")
async def create_post(
    payload: dict,
    actor: User = Depends(require_permissions("post.manage")),
    session: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
) -> dict:
    del actor
    post_type = _type(payload.get("type") or PostType.NEWS.value)
    business = None
    if post_type == PostType.PROMO:
        business = await _approved_business(session, payload.get("business_id"))
    title = _clean_text(payload.get("title"), limit=200)
    if not title and business is not None:
        # Promo posts may borrow the business name until an editor overrides it.
        title = business.name
    if not title:
        raise AppError("validation_error", "title_required", 422)
    body = _clean_text(payload.get("body"), limit=50_000)
    summary = _clean_text(payload.get("summary"), limit=500)
    tags = _clean_tags(payload.get("tags"))
    media_url = _clean_url(payload.get("media_url"))
    cover_url = _clean_url(payload.get("cover_url"))
    promo_label = (
        _clean_text(payload.get("promo_label"), limit=60)
        if post_type == PostType.PROMO
        else None
    )
    category = await _resolve_post_category(session, payload.get("category_id"))
    is_published = bool(payload.get("is_published"))

    post = Post(
        type=post_type,
        title=title,
        slug=await unique_post_slug(session, title),
        short_id=await next_post_short_id(session),
        summary=summary,
        body=body,
        tags=tags,
        media_url=media_url,
        cover_url=cover_url,
        promo_label=promo_label,
        business_id=business.id if business is not None else None,
        category_id=category.id if category is not None else None,
        is_published=is_published,
        published_at=_now() if is_published else None,
        pinned_at=_now() if payload.get("pinned") else None,
        card_size=_card_size(payload.get("card_size")),
        seo_title=_clean_text(payload.get("seo_title"), limit=200),
        seo_description=_clean_text(payload.get("seo_description"), limit=500),
        focus_keywords=_clean_keywords(payload.get("focus_keywords")),
        canonical_url=_clean_url(payload.get("canonical_url")),
        robots_index=bool(payload.get("robots_index", True)),
        robots_follow=bool(payload.get("robots_follow", True)),
        og_title=_clean_text(payload.get("og_title"), limit=200),
        og_description=_clean_text(payload.get("og_description"), limit=500),
        og_image_url=_clean_url(payload.get("og_image_url")),
        schema_type=_schema_type(payload.get("schema_type")),
    )
    _validate_state(post)
    session.add(post)
    await session.commit()
    await session.refresh(post)
    await posts_cache.invalidate(redis)
    return {"data": _payload(post)}


@admin_router.patch("/{post_id}")
async def update_post(
    post_id: str,
    payload: dict,
    actor: User = Depends(require_permissions("post.manage")),
    session: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
) -> dict:
    del actor
    try:
        bid = uuid.UUID(post_id)
    except ValueError:
        raise AppError("validation_error", "invalid_id", 422)
    post = await session.get(Post, bid)
    if post is None or post.deleted_at is not None:
        raise AppError("not_found", "post_not_found", 404)

    title_value = None
    if "title" in payload:
        title_value = _clean_text(payload.get("title"), limit=200)
    if "type" in payload:
        post.type = _type(payload.get("type"))
    if "summary" in payload:
        post.summary = _clean_text(payload.get("summary"), limit=500)
    if "body" in payload:
        post.body = _clean_text(payload.get("body"), limit=50_000)
    if "tags" in payload:
        post.tags = _clean_tags(payload.get("tags"))
    if "media_url" in payload:
        post.media_url = _clean_url(payload.get("media_url"))
    if "cover_url" in payload:
        post.cover_url = _clean_url(payload.get("cover_url"))
    if "category_id" in payload:
        category = await _resolve_post_category(session, payload.get("category_id"))
        post.category_id = category.id if category is not None else None
    if post.type == PostType.PROMO:
        if "business_id" in payload:
            post.business_id = (await _approved_business(session, payload.get("business_id"))).id
        if "promo_label" in payload:
            post.promo_label = _clean_text(payload.get("promo_label"), limit=60)
    else:
        post.business_id = None
        post.promo_label = None
    if title_value is not None:
        post.title = title_value
    if not post.title.strip() and post.business_id is not None:
        business = await session.get(Business, post.business_id)
        if business is not None:
            post.title = business.name
    if "is_published" in payload:
        post.is_published = bool(payload.get("is_published"))
        if post.is_published and post.published_at is None:
            post.published_at = _now()
    if "pinned" in payload:
        # Keep the original pin time when re-saved, so the pin order is stable.
        if bool(payload.get("pinned")):
            post.pinned_at = post.pinned_at or _now()
        else:
            post.pinned_at = None
    if "card_size" in payload:
        post.card_size = _card_size(payload.get("card_size"))
    for field, limit in (
        ("seo_title", 200),
        ("seo_description", 500),
        ("og_title", 200),
        ("og_description", 500),
    ):
        if field in payload:
            setattr(post, field, _clean_text(payload.get(field), limit=limit))
    for field in ("canonical_url", "og_image_url"):
        if field in payload:
            setattr(post, field, _clean_url(payload.get(field)))
    if "focus_keywords" in payload:
        post.focus_keywords = _clean_keywords(payload.get("focus_keywords"))
    for field in ("robots_index", "robots_follow"):
        if field in payload:
            setattr(post, field, bool(payload.get(field)))
    if "schema_type" in payload:
        post.schema_type = _schema_type(payload.get("schema_type"))

    _validate_state(post)
    await session.commit()
    await session.refresh(post)
    await posts_cache.invalidate(redis)
    return {"data": _payload(post)}


@admin_router.delete("/{post_id}")
async def delete_post(
    post_id: str,
    actor: User = Depends(require_permissions("post.manage")),
    session: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
) -> dict:
    del actor
    try:
        bid = uuid.UUID(post_id)
    except ValueError:
        raise AppError("validation_error", "invalid_id", 422)
    post = await session.get(Post, bid)
    if post is None or post.deleted_at is not None:
        raise AppError("not_found", "post_not_found", 404)
    post.deleted_at = _now()
    await session.commit()
    await posts_cache.invalidate(redis)
    return {"data": {"id": str(post.id), "deleted": True}}


@admin_router.get("/crawler")
async def news_crawler_status(
    actor: User = Depends(require_permissions("post.read")),
    session: AsyncSession = Depends(get_db),
) -> dict:
    """Recent crawler runs plus the settings the dashboard tab reports."""
    del actor
    runs = (
        await session.execute(
            sa.select(NewsCrawlerRun).order_by(NewsCrawlerRun.started_at.desc()).limit(20)
        )
    ).scalars().all()
    config = await news_crawler.load_settings(session)
    return {
        "data": {
            "latest": news_crawler.run_payload(runs[0]) if runs else None,
            "runs": [news_crawler.run_payload(run) for run in runs],
            "settings": news_crawler.settings_payload(config),
        }
    }


@admin_router.patch("/crawler/settings")
async def update_news_crawler_settings(
    payload: dict,
    actor: User = Depends(require_permissions("post.manage")),
    session: AsyncSession = Depends(get_db),
) -> dict:
    """Save crawler keywords and poll interval for the worker and manual runs."""
    del actor
    config = await news_crawler.save_settings(session, payload)
    return {"data": news_crawler.settings_payload(config)}


@admin_router.post("/crawler/run")
async def run_news_crawler(
    actor: User = Depends(require_permissions("post.manage")),
    session: AsyncSession = Depends(get_db),
) -> dict:
    """Fetch the feed now instead of waiting for the worker schedule."""
    del actor
    run = await news_crawler.crawl(session, "manual")
    return {"data": news_crawler.run_payload(run)}


@admin_router.get("/categories")
async def admin_list_post_categories(
    actor: User = Depends(require_permissions("post.read")),
    session: AsyncSession = Depends(get_db),
) -> dict:
    del actor
    categories = (
        await session.execute(
            sa.select(PostCategory).order_by(PostCategory.id)
        )
    ).scalars().all()
    return {"data": {"items": [_post_category_payload(item) for item in categories]}}


@admin_router.post("/categories")
async def create_post_category(
    payload: dict,
    actor: User = Depends(require_permissions("post.manage")),
    session: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
) -> dict:
    del actor
    name = _clean_text(payload.get("name"), limit=120)
    if not name:
        raise AppError("validation_error", "name_required", 422)
    slug = _post_category_slug(payload.get("slug"))
    await _ensure_post_category_slug_free(session, slug)
    category = PostCategory(
        name=name,
        slug=slug,
        description=_clean_text(payload.get("description"), limit=1000),
        image_url=_clean_url(payload.get("image_url")),
    )
    session.add(category)
    await session.commit()
    await session.refresh(category)
    await posts_cache.invalidate(redis)
    return {"data": _post_category_payload(category)}


@admin_router.patch("/categories/{category_id}")
async def update_post_category(
    category_id: int,
    payload: dict,
    actor: User = Depends(require_permissions("post.manage")),
    session: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
) -> dict:
    del actor
    category = await session.get(PostCategory, category_id)
    if category is None:
        raise AppError("not_found", "category_not_found", 404)
    if "name" in payload:
        name = _clean_text(payload.get("name"), limit=120)
        if not name:
            raise AppError("validation_error", "name_required", 422)
        category.name = name
    if "slug" in payload:
        slug = _post_category_slug(payload.get("slug"))
        await _ensure_post_category_slug_free(session, slug, exclude_id=category.id)
        category.slug = slug
    if "description" in payload:
        category.description = _clean_text(payload.get("description"), limit=1000)
    if "image_url" in payload:
        category.image_url = _clean_url(payload.get("image_url"))
    await session.commit()
    await session.refresh(category)
    await posts_cache.invalidate(redis)
    return {"data": _post_category_payload(category)}


@admin_router.delete("/categories/{category_id}")
async def delete_post_category(
    category_id: int,
    actor: User = Depends(require_permissions("post.manage")),
    session: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
) -> dict:
    del actor
    category = await session.get(PostCategory, category_id)
    if category is None:
        raise AppError("not_found", "category_not_found", 404)
    await session.execute(
        sa.update(Post).where(Post.category_id == category_id).values(category_id=None)
    )
    await session.delete(category)
    await session.commit()
    await posts_cache.invalidate(redis)
    return {"data": {"id": category_id, "deleted": True}}
