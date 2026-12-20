import uuid

import sqlalchemy as sa

from app.core.security import create_access_token
from app.db.seed import seed_categories
from app.models.business import Business, BusinessStatus
from app.models.category import Category
from app.models.post import Post
from app.models.user import UserRole


def auth(user):
    return {"Authorization": f"Bearer {create_access_token(user.id, user.role.value)}"}


async def _admin(create_user):
    return await create_user(
        "09125550001", UserRole.ADMIN, permissions=["post.read", "post.manage"]
    )


async def _approved_business(db_session, create_user):
    await seed_categories(db_session)
    await db_session.commit()
    category = (await db_session.execute(sa.select(Category))).scalars().first()
    owner = await create_user("09125550002", UserRole.OWNER)
    business = Business(
        owner_id=owner.id,
        category_id=category.id,
        name="کافه تست",
        slug="cafe-test",
        address="بهبهان",
        status=BusinessStatus.APPROVED,
        profile_image_url="https://cdn.example.com/cafe.jpg",
    )
    db_session.add(business)
    await db_session.commit()
    await db_session.refresh(business)
    return business


async def _create(client, admin, **overrides):
    body = {
        "type": "news",
        "title": "خبر تازه شهر",
        "body": "متن کامل خبر",
        "is_published": True,
    }
    body.update(overrides)
    response = await client.post("/api/v1/admin/posts", json=body, headers=auth(admin))
    assert response.status_code == 200, response.text
    return response.json()["data"]


async def test_public_posts_list_is_cached_and_invalidated_on_admin_writes(
    client, fake_redis, create_user
):
    admin = await _admin(create_user)
    first_post = await _create(client, admin, title="خبر اول")

    first = await client.get("/api/v1/posts")
    assert first.status_code == 200
    keys = [key for key in fake_redis.data if key.startswith("posts:list:v")]
    assert len(keys) == 1
    assert fake_redis.ttls[keys[0]] == 60

    # Second read is served from the cached payload.
    await client.patch(
        f"/api/v1/admin/posts/{first_post['id']}",
        json={"title": "عنوان تغییر یافته"},
        headers=auth(admin),
    )
    second = await client.get("/api/v1/posts")
    assert second.json()["data"]["items"][0]["title"] == "عنوان تغییر یافته"

    newer = await _create(client, admin, title="خبر تازه")
    third = await client.get("/api/v1/posts")
    assert [item["id"] for item in third.json()["data"]["items"]] == [
        newer["id"],
        first_post["id"],
    ]


async def test_public_feed_filters_and_hides_drafts(client, db_session, create_user):
    admin = await _admin(create_user)
    news = await _create(client, admin, title="خبر منتشر شده")
    video = await _create(
        client,
        admin,
        type="video",
        title="ویدئوی شهر",
        media_url="https://cdn.example.com/city.mp4",
    )
    await _create(client, admin, title="پیش‌نویس", is_published=False)

    feed = await client.get("/api/v1/posts")
    assert feed.status_code == 200
    items = feed.json()["data"]["items"]
    assert {item["slug"] for item in items} == {news["slug"], video["slug"]}
    assert all(item["body"] is None for item in items)

    only_video = await client.get("/api/v1/posts", params={"type": "video"})
    assert [item["slug"] for item in only_video.json()["data"]["items"]] == [video["slug"]]

    drafts = await client.get("/api/v1/posts", params={"type": "news"})
    assert [item["slug"] for item in drafts.json()["data"]["items"]] == [news["slug"]]

    first_page = await client.get("/api/v1/posts", params={"limit": 1, "offset": 0})
    second_page = await client.get("/api/v1/posts", params={"limit": 1, "offset": 1})
    assert first_page.json()["meta"] == {"total": 2, "limit": 1, "offset": 0}
    assert len(first_page.json()["data"]["items"]) == 1
    assert (
        first_page.json()["data"]["items"][0]["id"]
        != second_page.json()["data"]["items"][0]["id"]
    )


async def test_post_detail_counts_views_and_posts_have_urls(
    client, db_session, create_user
):
    admin = await _admin(create_user)
    created = await _create(client, admin, title="آغاز عملیات عمرانی")

    assert created["slug"] == "آغاز-عملیات-عمرانی"

    detail = await client.get(f"/api/v1/posts/{created['slug']}")
    assert detail.status_code == 200
    data = detail.json()["data"]
    assert data["title"] == "آغاز عملیات عمرانی"
    assert data["body"] == "متن کامل خبر"
    assert data["view_count"] == 1
    assert data["is_liked"] is False

    again = await client.get(f"/api/v1/posts/{created['slug']}")
    assert again.json()["data"]["view_count"] == 2

    missing = await client.get("/api/v1/posts/does-not-exist")
    assert missing.status_code == 404


async def test_share_links_resolve_by_short_id(client, db_session, create_user):
    admin = await _admin(create_user)
    created = await _create(client, admin, title="خبر با لینک کوتاه")
    assert created["short_id"] > 0

    resolved = await client.get(f"/api/v1/posts/short/{created['short_id']}")
    assert resolved.status_code == 200
    assert resolved.json()["data"]["slug"] == created["slug"]

    # Drafts and unknown numbers must not leak or 500.
    draft = await _create(client, admin, title="پیش‌نویس", is_published=False)
    hidden = await client.get(f"/api/v1/posts/short/{draft['short_id']}")
    assert hidden.status_code == 404

    missing = await client.get("/api/v1/posts/short/999999")
    assert missing.status_code == 404


async def test_like_and_unlike_a_post(client, db_session, create_user):
    admin = await _admin(create_user)
    created = await _create(client, admin)
    reader = await create_user("09125550003", UserRole.CUSTOMER)
    slug = created["slug"]

    liked = await client.post(f"/api/v1/posts/{slug}/like", headers=auth(reader))
    assert liked.status_code == 200
    assert liked.json()["data"] == {"liked": True, "like_count": 1}

    detail = await client.get(f"/api/v1/posts/{slug}", headers=auth(reader))
    assert detail.json()["data"]["is_liked"] is True
    assert detail.json()["data"]["like_count"] == 1

    unliked = await client.delete(f"/api/v1/posts/{slug}/like", headers=auth(reader))
    assert unliked.json()["data"] == {"liked": False, "like_count": 0}


async def test_promo_posts_link_to_an_approved_business(
    client, db_session, create_user
):
    admin = await _admin(create_user)
    business = await _approved_business(db_session, create_user)

    created = await _create(
        client,
        admin,
        type="promo",
        title="پیشنهاد ویژه کافه",
        business_id=str(business.id),
        promo_label="۳۰ درصد تخفیف",
    )
    assert created["business"]["slug"] == "cafe-test"
    assert created["business"]["profile_image_url"].endswith("cafe.jpg")
    assert created["promo_label"] == "۳۰ درصد تخفیف"

    news = await _create(client, admin, title="خبر عادی", promo_label="نامربوط")
    assert news["promo_label"] is None

    cleared = await client.patch(
        f"/api/v1/admin/posts/{created['id']}",
        json={"promo_label": ""},
        headers=auth(admin),
    )
    assert cleared.status_code == 200
    assert cleared.json()["data"]["promo_label"] is None

    missing_business = await client.post(
        "/api/v1/admin/posts",
        json={"type": "promo", "title": "بدون کسب‌وکار", "is_published": True},
        headers=auth(admin),
    )
    assert missing_business.status_code == 422

    fallback = await client.post(
        "/api/v1/admin/posts",
        json={
            "type": "promo",
            "title": "",
            "business_id": str(business.id),
            "is_published": True,
        },
        headers=auth(admin),
    )
    assert fallback.status_code == 200, fallback.text
    assert fallback.json()["data"]["title"] == business.name


async def test_media_is_required_for_image_and_video_posts(client, db_session, create_user):
    admin = await _admin(create_user)
    for post_type in ("image", "video"):
        response = await client.post(
            "/api/v1/admin/posts",
            json={"type": post_type, "title": f"بدون مدیا {post_type}", "is_published": True},
            headers=auth(admin),
        )
        assert response.status_code == 422


async def test_admin_can_publish_update_and_delete(client, db_session, create_user):
    admin = await _admin(create_user)
    created = await _create(client, admin, title="پیش‌نویس اولیه", is_published=False)

    published = await client.patch(
        f"/api/v1/admin/posts/{created['id']}",
        json={"is_published": True},
        headers=auth(admin),
    )
    assert published.status_code == 200
    assert published.json()["data"]["is_published"] is True
    assert published.json()["data"]["published_at"] is not None

    renamed = await client.patch(
        f"/api/v1/admin/posts/{created['id']}",
        json={"title": "عنوان تازه"},
        headers=auth(admin),
    )
    assert renamed.json()["data"]["title"] == "عنوان تازه"

    deleted = await client.delete(
        f"/api/v1/admin/posts/{created['id']}", headers=auth(admin)
    )
    assert deleted.status_code == 200
    assert (await client.get(f"/api/v1/posts/{created['slug']}")).status_code == 404

    stored = (
        await db_session.execute(
            sa.select(Post).where(Post.id == uuid.UUID(created["id"]))
        )
    ).scalars().first()
    assert stored.deleted_at is not None


async def test_post_summary_is_saved_and_served(client, create_user):
    admin = await _admin(create_user)
    created = await _create(client, admin, summary="خلاصه خبر برای صفحه پست")
    assert created["summary"] == "خلاصه خبر برای صفحه پست"

    detail = await client.get(f"/api/v1/posts/{created['slug']}")
    assert detail.status_code == 200
    assert detail.json()["data"]["summary"] == "خلاصه خبر برای صفحه پست"

    cleared = await client.patch(
        f"/api/v1/admin/posts/{created['id']}",
        json={"summary": ""},
        headers=auth(admin),
    )
    assert cleared.status_code == 200
    assert cleared.json()["data"]["summary"] is None


async def test_pinned_posts_lead_the_feed_and_can_be_unpinned(
    client, db_session, create_user
):
    admin = await _admin(create_user)
    older = await _create(client, admin, title="خبر قدیمی")
    newer = await _create(client, admin, title="خبر تازه")
    feed = (await client.get("/api/v1/posts")).json()["data"]["items"]
    assert [item["id"] for item in feed].index(newer["id"]) < [
        item["id"] for item in feed
    ].index(older["id"])

    pinned = await client.patch(
        f"/api/v1/admin/posts/{older['id']}",
        json={"pinned": True},
        headers=auth(admin),
    )
    assert pinned.status_code == 200
    assert pinned.json()["data"]["pinned_at"] is not None
    feed = (await client.get("/api/v1/posts")).json()["data"]["items"]
    assert feed[0]["id"] == older["id"]

    unpinned = await client.patch(
        f"/api/v1/admin/posts/{older['id']}",
        json={"pinned": False},
        headers=auth(admin),
    )
    assert unpinned.json()["data"]["pinned_at"] is None
    feed = (await client.get("/api/v1/posts")).json()["data"]["items"]
    assert feed[0]["id"] != older["id"]


async def test_card_size_defaults_to_one_by_one_and_is_editable(
    client, db_session, create_user
):
    admin = await _admin(create_user)
    created = await _create(client, admin, title="کارت معمولی")
    assert created["card_size"] == "1x1"

    wide = await _create(client, admin, title="کارت بزرگ", card_size="2x2")
    assert wide["card_size"] == "2x2"

    feed = (await client.get("/api/v1/posts")).json()["data"]["items"]
    assert {item["slug"]: item["card_size"] for item in feed}[wide["slug"]] == "2x2"

    resized = await client.patch(
        f"/api/v1/admin/posts/{created['id']}",
        json={"card_size": "1x2"},
        headers=auth(admin),
    )
    assert resized.json()["data"]["card_size"] == "1x2"

    invalid = await client.patch(
        f"/api/v1/admin/posts/{created['id']}",
        json={"card_size": "3x3"},
        headers=auth(admin),
    )
    assert invalid.status_code == 422


async def test_admin_posts_list_supports_search_status_date_and_pagination(
    client, create_user
):
    admin = await _admin(create_user)
    published = await _create(client, admin, title="خبر منتشر شده")
    draft = await _create(client, admin, title="پیش‌نویس آزمایشی", is_published=False)

    by_status = await client.get(
        "/api/v1/admin/posts", params={"status": "draft"}, headers=auth(admin)
    )
    assert [item["id"] for item in by_status.json()["data"]["items"]] == [draft["id"]]

    by_title = await client.get(
        "/api/v1/admin/posts", params={"q": "منتشر"}, headers=auth(admin)
    )
    assert [item["id"] for item in by_title.json()["data"]["items"]] == [published["id"]]

    by_date = await client.get(
        "/api/v1/admin/posts",
        params={"date_from": "2000-01-01", "date_to": "2100-01-01"},
        headers=auth(admin),
    )
    assert {item["id"] for item in by_date.json()["data"]["items"]} == {
        published["id"],
        draft["id"],
    }

    old_date = await client.get(
        "/api/v1/admin/posts",
        params={"date_from": "2000-01-01", "date_to": "2000-01-02"},
        headers=auth(admin),
    )
    assert old_date.json()["data"]["items"] == []

    page = await client.get(
        "/api/v1/admin/posts",
        params={"page": 1, "per_page": 1},
        headers=auth(admin),
    )
    assert page.json()["meta"] == {"page": 1, "per_page": 1, "total": 2, "pages": 2}


async def test_post_admin_requires_the_post_permission(client, db_session, create_user):
    owner = await create_user("09125550004", UserRole.OWNER)
    response = await client.get("/api/v1/admin/posts", headers=auth(owner))
    assert response.status_code == 403


async def test_hashtags_are_normalized_and_editable(client, db_session, create_user):
    admin = await _admin(create_user)
    created = await _create(
        client, admin, title="بازار محلی", tags=["#بازار", "بازار", " خرید نوروزی "]
    )
    assert created["tags"] == ["بازار", "خرید نوروزی"]

    detail = await client.get(f"/api/v1/posts/{created['slug']}")
    assert detail.json()["data"]["tags"] == ["بازار", "خرید نوروزی"]

    updated = await client.patch(
        f"/api/v1/admin/posts/{created['id']}",
        json={"tags": ["کافه"]},
        headers=auth(admin),
    )
    assert updated.json()["data"]["tags"] == ["کافه"]


async def test_post_categories_crud_assignment_and_archive_filter(
    client, db_session, create_user
):
    admin = await _admin(create_user)
    created = await client.post(
        "/api/v1/admin/posts/categories",
        json={
            "name": "رویدادها",
            "slug": "events",
            "description": "خبرهای رویدادهای شهر",
            "image_url": "https://cdn.example.com/events.jpg",
        },
        headers=auth(admin),
    )
    assert created.status_code == 200, created.text
    category = created.json()["data"]
    assert category["slug"] == "events"
    assert category["image_url"].endswith("events.jpg")

    duplicate = await client.post(
        "/api/v1/admin/posts/categories",
        json={"name": "تکراری", "slug": "events"},
        headers=auth(admin),
    )
    assert duplicate.status_code == 409

    minimal = await client.post(
        "/api/v1/admin/posts/categories",
        json={"name": "شهری", "slug": "city"},
        headers=auth(admin),
    )
    assert minimal.status_code == 200
    assert minimal.json()["data"]["description"] is None
    assert minimal.json()["data"]["image_url"] is None

    inside = await _create(
        client, admin, title="خبر رویداد", category_id=category["id"]
    )
    assert inside["category"]["slug"] == "events"
    await _create(client, admin, title="خبر شهری")
    await _create(
        client, admin, title="خبر پیش‌نویس", is_published=False, category_id=category["id"]
    )

    listed = await client.get("/api/v1/posts/categories")
    assert [item["slug"] for item in listed.json()["data"]["items"]] == ["events", "city"]

    archive = await client.get("/api/v1/posts/categories/events")
    assert archive.status_code == 200
    assert archive.json()["data"]["description"] == "خبرهای رویدادهای شهر"

    filtered = await client.get("/api/v1/posts", params={"category": "events"})
    assert [item["slug"] for item in filtered.json()["data"]["items"]] == [
        inside["slug"]
    ]

    cleared = await client.patch(
        f"/api/v1/admin/posts/{inside['id']}",
        json={"category_id": None},
        headers=auth(admin),
    )
    assert cleared.json()["data"]["category"] is None

    updated = await client.patch(
        f"/api/v1/admin/posts/categories/{category['id']}",
        json={"name": "مناسبت‌ها", "description": "", "image_url": None},
        headers=auth(admin),
    )
    assert updated.json()["data"]["name"] == "مناسبت‌ها"
    assert updated.json()["data"]["description"] is None
    assert updated.json()["data"]["image_url"] is None

    deleted = await client.delete(
        f"/api/v1/admin/posts/categories/{category['id']}", headers=auth(admin)
    )
    assert deleted.status_code == 200
    assert (await client.get("/api/v1/posts/categories/events")).status_code == 404


async def test_post_slug_keeps_normalized_persian_title(client, create_user):
    admin = await _admin(create_user)
    first = await _create(client, admin, title="كيفيت يادگيري در شهر")
    assert first["slug"] == "کیفیت-یادگیری-در-شهر"

    second = await _create(client, admin, title="كيفيت يادگيري در شهر")
    assert second["slug"] == "کیفیت-یادگیری-در-شهر-2"

    normalized = await _create(client, admin, title="خبرِ مهم! (ویژه)")
    assert normalized["slug"] == "خبر-مهم-ویژه"

    fallback = await _create(client, admin, title="!!!")
    assert fallback["slug"] == "post"

    assert (await client.get(f"/api/v1/posts/{first['slug']}")).status_code == 200


async def test_post_seo_fields_are_saved_validated_and_served(client, create_user):
    admin = await _admin(create_user)
    created = await _create(client, admin, title="خبر سئو")
    assert created["seo_title"] is None
    assert created["seo_description"] is None
    assert created["focus_keywords"] == []
    assert created["canonical_url"] is None
    assert created["robots_index"] is True
    assert created["robots_follow"] is True
    assert created["schema_type"] == "auto"

    updated = await client.patch(
        f"/api/v1/admin/posts/{created['id']}",
        json={
            "seo_title": "عنوان سئو تازه",
            "seo_description": "توضیح متا برای گوگل",
            "focus_keywords": "بازار محلی، بازار محلی, نوروز",
            "canonical_url": "https://nomax.ir/explore/custom",
            "robots_index": False,
            "robots_follow": False,
            "og_title": "عنوان اشتراک",
            "og_description": "توضیح اشتراک",
            "og_image_url": "https://cdn.example.com/og.jpg",
            "schema_type": "article",
        },
        headers=auth(admin),
    )
    assert updated.status_code == 200, updated.text
    data = updated.json()["data"]
    assert data["seo_title"] == "عنوان سئو تازه"
    assert data["seo_description"] == "توضیح متا برای گوگل"
    assert data["focus_keywords"] == ["بازار محلی", "نوروز"]
    assert data["canonical_url"] == "https://nomax.ir/explore/custom"
    assert data["robots_index"] is False
    assert data["robots_follow"] is False
    assert data["og_title"] == "عنوان اشتراک"
    assert data["og_description"] == "توضیح اشتراک"
    assert data["og_image_url"] == "https://cdn.example.com/og.jpg"
    assert data["schema_type"] == "article"

    detail = await client.get(f"/api/v1/posts/{created['slug']}")
    assert detail.status_code == 200
    assert detail.json()["data"]["seo_title"] == "عنوان سئو تازه"
    assert detail.json()["data"]["focus_keywords"] == ["بازار محلی", "نوروز"]

    too_many = await client.patch(
        f"/api/v1/admin/posts/{created['id']}",
        json={"focus_keywords": ["a", "b", "c", "d", "e", "f"]},
        headers=auth(admin),
    )
    assert too_many.status_code == 422

    bad_schema = await client.patch(
        f"/api/v1/admin/posts/{created['id']}",
        json={"schema_type": "product"},
        headers=auth(admin),
    )
    assert bad_schema.status_code == 422

    cleared = await client.patch(
        f"/api/v1/admin/posts/{created['id']}",
        json={"seo_title": "", "canonical_url": "", "focus_keywords": "", "schema_type": "auto"},
        headers=auth(admin),
    )
    assert cleared.status_code == 200
    assert cleared.json()["data"]["seo_title"] is None
    assert cleared.json()["data"]["canonical_url"] is None
    assert cleared.json()["data"]["focus_keywords"] == []
    assert cleared.json()["data"]["schema_type"] == "auto"


async def test_post_category_management_requires_posts_permission(
    client, create_user
):
    reader = await create_user(
        "09125550010", UserRole.ADMIN, permissions=["post.read"]
    )
    denied = await client.post(
        "/api/v1/admin/posts/categories",
        json={"name": "خبر", "slug": "news"},
        headers=auth(reader),
    )
    assert denied.status_code == 403
    allowed = await client.get(
        "/api/v1/admin/posts/categories", headers=auth(reader)
    )
    assert allowed.status_code == 200
