import sqlalchemy as sa

from app.core.security import create_access_token
from app.models.post import Post
from app.models.user import UserRole
from app.services import news_crawler

FEED = [
    {
        "id": "news-1",
        "title": "افتتاح بیمارستان جدید در بهبهان",
        "url": "https://example.com/behbahan-hospital",
        "sourceName": "خبرگزاری مهر",
    },
    {"id": "news-2", "title": "خبر نامرتبط", "url": "https://example.com/other"},
]

DETAIL = {
    "id": "news-1",
    "summary": "بیمارستان جدید بهبهان با حضور مسئولان افتتاح شد.",
    "url": "https://example.com/behbahan-hospital",
    "imageUrl": "https://example.com/hospital.jpg",
    "source": {"name": "خبرگزاری مهر"},
}


def auth(user):
    return {"Authorization": f"Bearer {create_access_token(user.id, user.role.value)}"}


async def _admin(create_user):
    return await create_user(
        "09125550009", UserRole.ADMIN, permissions=["post.read", "post.manage"]
    )


def _patch_feed(monkeypatch, feed=None, detail=None):
    async def fake_feed():
        if isinstance(feed, Exception):
            raise feed
        return FEED if feed is None else feed

    async def fake_json(_url):
        return DETAIL if detail is None else detail

    monkeypatch.setattr(news_crawler, "_fetch_feed", fake_feed)
    monkeypatch.setattr(news_crawler, "_fetch_json", fake_json)


async def test_crawl_drafts_keyword_news_with_source_and_skips_duplicates(
    db_session, monkeypatch
):
    _patch_feed(monkeypatch)

    first = await news_crawler.crawl(db_session, "cron")
    assert first.status == news_crawler.SUCCESS
    assert (first.fetched, first.matched, first.created, first.skipped) == (2, 1, 1, 0)

    post = (await db_session.execute(sa.select(Post))).scalars().one()
    assert post.type.value == "news"
    assert post.is_published is False
    assert post.published_at is None
    assert post.media_url == "https://example.com/hospital.jpg"
    assert post.summary == DETAIL["summary"]
    assert "خبرگزاری مهر" in post.body
    assert "https://example.com/behbahan-hospital" in post.body

    second = await news_crawler.crawl(db_session, "manual")
    assert (second.matched, second.created, second.skipped) == (1, 0, 1)
    assert (await db_session.execute(sa.select(Post))).scalars().all() == [post]


async def test_crawl_marks_run_failed_when_feed_is_unreachable(db_session, monkeypatch):
    _patch_feed(monkeypatch, feed=RuntimeError("boom"))

    run = await news_crawler.crawl(db_session, "cron")

    assert run.status == news_crawler.FAILED
    assert "boom" in run.error
    assert run.finished_at is not None


async def test_crawler_endpoints_run_and_report(client, create_user, monkeypatch):
    _patch_feed(monkeypatch)
    admin = await _admin(create_user)

    empty = await client.get("/api/v1/admin/posts/crawler", headers=auth(admin))
    assert empty.status_code == 200
    assert empty.json()["data"]["latest"] is None

    started = await client.post("/api/v1/admin/posts/crawler/run", headers=auth(admin))
    assert started.status_code == 200
    assert started.json()["data"]["status"] == "success"
    assert started.json()["data"]["created"] == 1

    status = await client.get("/api/v1/admin/posts/crawler", headers=auth(admin))
    body = status.json()["data"]
    assert body["latest"]["trigger"] == "manual"
    assert body["settings"]["keywords"] == ["بهبهان"]
    assert body["settings"]["site"]["name"] == "www.khabarkhan.site"
    assert len(body["runs"]) == 1

    drafts = await client.get("/api/v1/admin/posts?per_page=100", headers=auth(admin))
    titles = [item["title"] for item in drafts.json()["data"]["items"]]
    assert "افتتاح بیمارستان جدید در بهبهان" in titles


async def test_manual_run_requires_post_manage(client, create_user):
    reader = await create_user(
        "09125550010", UserRole.ADMIN, permissions=["post.read"]
    )

    response = await client.post("/api/v1/admin/posts/crawler/run", headers=auth(reader))
    assert response.status_code == 403

    status = await client.get("/api/v1/admin/posts/crawler", headers=auth(reader))
    assert status.status_code == 200


async def test_crawler_settings_are_editable_and_multiple_keywords_match(
    client, create_user, db_session, monkeypatch
):
    feed = [
        {"id": "n1", "title": "خبر تازه بهبهان", "url": "https://example.com/1"},
        {"id": "n2", "title": "رویداد در آبادان", "url": "https://example.com/2"},
        {"id": "n3", "title": "خبر نامرتبط", "url": "https://example.com/3"},
    ]
    _patch_feed(monkeypatch, feed=feed)
    admin = await _admin(create_user)

    category = await client.post(
        "/api/v1/admin/posts/categories",
        json={"name": "شهری", "slug": "city"},
        headers=auth(admin),
    )
    assert category.status_code == 200, category.text
    category_id = category.json()["data"]["id"]

    saved = await client.patch(
        "/api/v1/admin/posts/crawler/settings",
        json={
            "keywords": "بهبهان، آبادان",
            "interval_minutes": 5,
            "category_id": category_id,
        },
        headers=auth(admin),
    )
    assert saved.status_code == 200, saved.text
    assert saved.json()["data"]["keywords"] == ["بهبهان", "آبادان"]
    assert saved.json()["data"]["interval_minutes"] == 5
    assert saved.json()["data"]["category_id"] == category_id

    report = await client.get("/api/v1/admin/posts/crawler", headers=auth(admin))
    assert report.json()["data"]["settings"]["keywords"] == ["بهبهان", "آبادان"]
    assert report.json()["data"]["settings"]["interval_minutes"] == 5
    assert report.json()["data"]["settings"]["category_id"] == category_id

    run = await client.post("/api/v1/admin/posts/crawler/run", headers=auth(admin))
    data = run.json()["data"]
    assert (data["fetched"], data["matched"], data["created"]) == (3, 2, 2)

    posts = (await db_session.execute(sa.select(Post).order_by(Post.title))).scalars().all()
    by_title = {post.title: post for post in posts}
    assert by_title["خبر تازه بهبهان"].tags == ["بهبهان"]
    assert by_title["رویداد در آبادان"].tags == ["آبادان"]
    assert by_title["خبر تازه بهبهان"].category_id == category_id
    assert by_title["رویداد در آبادان"].category_id == category_id

    bad_interval = await client.patch(
        "/api/v1/admin/posts/crawler/settings",
        json={"keywords": "بهبهان", "interval_minutes": 0},
        headers=auth(admin),
    )
    assert bad_interval.status_code == 422

    empty_keywords = await client.patch(
        "/api/v1/admin/posts/crawler/settings",
        json={"keywords": " ، ", "interval_minutes": 10},
        headers=auth(admin),
    )
    assert empty_keywords.status_code == 422

    missing_category = await client.patch(
        "/api/v1/admin/posts/crawler/settings",
        json={"keywords": "بهبهان", "interval_minutes": 10, "category_id": 99999},
        headers=auth(admin),
    )
    assert missing_category.status_code == 404

    cleared = await client.patch(
        "/api/v1/admin/posts/crawler/settings",
        json={"keywords": "بهبهان", "interval_minutes": 10, "category_id": None},
        headers=auth(admin),
    )
    assert cleared.status_code == 200
    assert cleared.json()["data"]["category_id"] is None

    reader = await create_user(
        "09125550011", UserRole.ADMIN, permissions=["post.read"]
    )
    denied = await client.patch(
        "/api/v1/admin/posts/crawler/settings",
        json={"keywords": "بهبهان", "interval_minutes": 10},
        headers=auth(reader),
    )
    assert denied.status_code == 403
