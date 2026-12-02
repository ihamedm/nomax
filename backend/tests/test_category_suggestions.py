import pytest
import sqlalchemy as sa

from app.core.config import settings
from app.core.security import create_access_token
from app.db.seed import seed_categories
from app.models.category import Category, Subcategory
from app.models.user import UserRole
from app.services import category_embeddings, category_suggestions


def auth(user):
    return {"Authorization": f"Bearer {create_access_token(user.id, user.role.value)}"}


async def _catalog(db_session):
    await seed_categories(db_session)
    await db_session.commit()
    categories = {
        row.slug: row
        for row in (await db_session.execute(sa.select(Category))).scalars().all()
    }
    subcategories = {
        row.slug: row
        for row in (await db_session.execute(sa.select(Subcategory))).scalars().all()
    }
    return categories, subcategories


@pytest.mark.asyncio
async def test_suggestion_requires_login(client):
    response = await client.post(
        "/api/v1/categories/suggest",
        json={"title": "کافه تست", "description": "قهوه و کیک و صبحانه"},
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "auth_unauthorized"


@pytest.mark.asyncio
async def test_suggestion_is_disabled_by_its_own_switch(client, create_user, monkeypatch):
    user = await create_user("09150000031")
    monkeypatch.setattr(settings, "SUGGESTIONS_ENABLED", False)

    response = await client.post(
        "/api/v1/categories/suggest",
        json={"title": "کافه تست", "description": "قهوه و کیک و صبحانه"},
        headers=auth(user),
    )
    assert response.status_code == 200
    body = response.json()["data"]
    assert body["status"] == "disabled"
    assert body["suggestions"] == []


@pytest.mark.asyncio
async def test_rules_answer_without_laya(client, db_session, create_user, monkeypatch):
    await _catalog(db_session)
    user = await create_user("09150000045")
    monkeypatch.setattr(settings, "LAYA_ENABLED", False)

    async def fake_choice(state, question):
        del state, question
        raise AssertionError("LAYA_ENABLED=false must never call Laya")

    monkeypatch.setattr(category_suggestions, "_laya_choice", fake_choice)

    response = await client.post(
        "/api/v1/categories/suggest",
        json={
            "title": "رستوران سنتی نومکس",
            "description": "غذای ایرانی و کباب در بهبهان",
        },
        headers=auth(user),
    )
    assert response.status_code == 200
    body = response.json()["data"]
    assert body["status"] == "ok"
    suggestion = body["suggestions"][0]
    assert suggestion["category"]["slug"] == "food"
    assert suggestion["category_source"] == "rules"


@pytest.mark.asyncio
async def test_no_local_match_without_laya_is_not_an_error(
    client, create_user, monkeypatch
):
    user = await create_user("09150000046")
    monkeypatch.setattr(settings, "LAYA_ENABLED", False)

    response = await client.post(
        "/api/v1/categories/suggest",
        json={"title": "xyzq nope", "description": "هیچ نشانی از دسته‌ها"},
        headers=auth(user),
    )
    assert response.status_code == 200
    body = response.json()["data"]
    assert body["status"] == "no_match"
    assert body["suggestions"] == []


@pytest.mark.asyncio
async def test_rule_layer_picks_clear_persian_business_without_laya(
    client, db_session, create_user, monkeypatch
):
    await _catalog(db_session)
    user = await create_user("09150000032")
    monkeypatch.setattr(settings, "LAYA_ENABLED", True)
    calls = []

    async def fake_choice(state, question):
        del state, question
        calls.append(True)
        raise AssertionError("clear alias should not call Laya")

    monkeypatch.setattr(category_suggestions, "_laya_choice", fake_choice)

    response = await client.post(
        "/api/v1/categories/suggest",
        json={
            "title": "رستوران سنتی نومکس",
            "description": "غذای ایرانی و کباب در بهبهان واقع شده است.",
        },
        headers=auth(user),
    )
    assert response.status_code == 200
    body = response.json()["data"]
    assert body["status"] == "ok"
    suggestion = body["suggestions"][0]
    assert suggestion["category"]["slug"] == "food"
    assert suggestion["subcategory"]["slug"] == "restaurant"
    assert suggestion["category_source"] == "rules"
    assert suggestion["subcategory_source"] == "rules"
    assert suggestion["quality"] == "high"
    assert calls == []


@pytest.mark.asyncio
async def test_laya_fallback_handles_two_stage_choice(
    client, db_session, create_user, monkeypatch
):
    categories, subcategories = await _catalog(db_session)
    food = categories["food"]
    restaurant = subcategories["restaurant"]
    user = await create_user("09150000035")
    monkeypatch.setattr(settings, "LAYA_ENABLED", True)
    monkeypatch.setattr(settings, "LAYA_BASE_URL", "http://laya.test")
    calls = []

    async def fake_choice(state, question):
        del state
        calls.append(question["instructions"])
        if "دسته اصلی" in question["instructions"]:
            return {
                "type": "choice",
                "choice": str(food.id),
                "probabilities": {str(food.id): 0.91, str(categories["retail"].id): 0.09},
            }
        return {
            "type": "choice",
            "choice": str(restaurant.id),
            "probabilities": {
                str(restaurant.id): 0.84,
                str(subcategories["cafe"].id): 0.16,
            },
        }

    monkeypatch.setattr(category_suggestions, "_laya_choice", fake_choice)

    response = await client.post(
        "/api/v1/categories/suggest",
        json={
            "title": "امداد نومکس",
            "description": "پشتیبانی و رسیدگی به درخواست‌های ویژه",
        },
        headers=auth(user),
    )
    assert response.status_code == 200
    body = response.json()["data"]
    assert body["status"] == "ok"
    assert body["enabled"] is True
    assert len(calls) == 2
    suggestion = body["suggestions"][0]
    assert suggestion["category"]["slug"] == "food"
    assert suggestion["subcategory"]["slug"] == "restaurant"
    assert suggestion["subcategory"]["standard_tags"]
    assert suggestion["category_source"] == "laya"
    assert suggestion["subcategory_source"] == "laya"
    assert suggestion["quality"] in {"high", "medium"}
    assert 0 < suggestion["confidence"] <= 1


@pytest.mark.asyncio
async def test_ambiguous_category_abstains(
    client, db_session, create_user, monkeypatch
):
    categories, _ = await _catalog(db_session)
    user = await create_user("09150000033")
    monkeypatch.setattr(settings, "LAYA_ENABLED", True)

    async def fake_choice(state, question):
        del state, question
        return {
            "type": "choice",
            "choice": str(categories["food"].id),
            "probabilities": {
                str(categories["food"].id): 0.31,
                str(categories["retail"].id): 0.30,
            },
        }

    monkeypatch.setattr(category_suggestions, "_laya_choice", fake_choice)

    response = await client.post(
        "/api/v1/categories/suggest",
        json={"title": "امداد نومکس", "description": "پشتیبانی و رسیدگی ویژه"},
        headers=auth(user),
    )
    assert response.status_code == 200
    body = response.json()["data"]
    assert body["status"] == "no_match"
    assert body["suggestions"] == []


@pytest.mark.asyncio
async def test_sidecar_failure_degrades_to_manual_picker(
    client, db_session, create_user, monkeypatch
):
    await _catalog(db_session)
    user = await create_user("09150000034")
    monkeypatch.setattr(settings, "LAYA_ENABLED", True)

    async def fake_choice(state, question):
        del state, question
        raise category_suggestions.LayaUnavailable("connection refused")

    monkeypatch.setattr(category_suggestions, "_laya_choice", fake_choice)

    response = await client.post(
        "/api/v1/categories/suggest",
        json={"title": "امداد نومکس", "description": "پشتیبانی و رسیدگی ویژه"},
        headers=auth(user),
    )
    assert response.status_code == 200
    body = response.json()["data"]
    assert body["status"] == "unavailable"
    assert body["suggestions"] == []


@pytest.mark.asyncio
async def test_rule_layer_disambiguates_veterinary_from_medical_clinic(
    client, db_session, create_user, monkeypatch
):
    await _catalog(db_session)
    user = await create_user("09150000036")
    monkeypatch.setattr(settings, "LAYA_ENABLED", True)

    async def fake_choice(state, question):
        del state, question
        raise AssertionError("veterinary aliases should win without Laya")

    monkeypatch.setattr(category_suggestions, "_laya_choice", fake_choice)

    response = await client.post(
        "/api/v1/categories/suggest",
        json={
            "title": "کلینیک دامپزشکی دکتر روانبخش",
            "description": "معاینه و درمان حیوانات خانگی و دام",
        },
        headers=auth(user),
    )
    assert response.status_code == 200
    suggestion = response.json()["data"]["suggestions"][0]
    assert suggestion["category"]["slug"] == "agriculture"
    assert suggestion["subcategory"]["slug"] == "vet"


@pytest.mark.asyncio
async def test_rule_layer_handles_automotive_service_phrases(
    client, db_session, create_user, monkeypatch
):
    await _catalog(db_session)
    user = await create_user("09150000037")
    monkeypatch.setattr(settings, "LAYA_ENABLED", True)

    async def fake_choice(state, question):
        del state, question
        raise AssertionError("automotive aliases should win without Laya")

    monkeypatch.setattr(category_suggestions, "_laya_choice", fake_choice)

    for title, expected_subcategory in (
        ("برق خودرو بهبهان", "electric"),
        ("آژانس تاکسی بهبهان", "taxi"),
    ):
        response = await client.post(
            "/api/v1/categories/suggest",
            json={"title": title, "description": "خدمات تخصصی در بهبهان"},
            headers=auth(user),
        )
        assert response.status_code == 200
        suggestion = response.json()["data"]["suggestions"][0]
        assert suggestion["category"]["slug"] == "automotive"
        assert suggestion["subcategory"]["slug"] == expected_subcategory


def test_term_matcher_rejects_short_tags_inside_longer_words():
    text = "اتوگالری بهبهانی"
    tokens = text.split()
    # "اتو" is a real tag on a home-appliance subcategory; it must not match
    # the "اتوگالری" compound.
    assert category_suggestions._term_occurrences(text, tokens, "اتو") == 0
    assert category_suggestions._term_occurrences(text, tokens, "اتوگالری") == 1
    # Persian compounds still match their head word.
    assert (
        category_suggestions._term_occurrences(
            "کتابفروشی مرکزی", ["کتابفروشی", "مرکزی"], "کتاب"
        )
        == 1
    )


@pytest.mark.asyncio
async def test_rule_layer_uses_subcategory_tag_when_category_alias_is_missing(
    client, db_session, create_user, monkeypatch
):
    categories, _subcategories = await _catalog(db_session)
    db_session.add(
        Subcategory(
            category_id=categories["automotive"].id,
            name="اتوگالری خودرو",
            slug="cargallery",
            sort_order=99,
            standard_tags=["اتوگالری"],
        )
    )
    await db_session.commit()
    user = await create_user("09150000038")
    monkeypatch.setattr(settings, "LAYA_ENABLED", True)

    async def fake_choice(state, question):
        del state, question
        raise AssertionError("a distinctive subcategory tag should win without Laya")

    monkeypatch.setattr(category_suggestions, "_laya_choice", fake_choice)

    response = await client.post(
        "/api/v1/categories/suggest",
        json={"title": "اتوگالری بهبهانی"},
        headers=auth(user),
    )
    assert response.status_code == 200
    body = response.json()["data"]
    assert body["status"] == "ok"
    suggestion = body["suggestions"][0]
    assert suggestion["category"]["slug"] == "automotive"
    assert suggestion["subcategory"]["slug"] == "cargallery"
    assert suggestion["category_source"] == "rules"
    assert suggestion["subcategory_source"] == "rules"


@pytest.mark.asyncio
async def test_rules_can_be_disabled_for_raw_laya_benchmark(
    client, db_session, create_user, monkeypatch
):
    categories, subcategories = await _catalog(db_session)
    user = await create_user("09150000038")
    monkeypatch.setattr(settings, "LAYA_ENABLED", True)
    monkeypatch.setattr(settings, "LAYA_RULES_ENABLED", False)
    calls = []

    async def fake_choice(state, question):
        del state
        calls.append(question["instructions"])
        if "دسته اصلی" in question["instructions"]:
            return {
                "type": "choice",
                "choice": str(categories["food"].id),
                "probabilities": {
                    str(categories["food"].id): 0.91,
                    str(categories["retail"].id): 0.09,
                },
            }
        return {
            "type": "choice",
            "choice": str(subcategories["restaurant"].id),
            "probabilities": {
                str(subcategories["restaurant"].id): 0.84,
                str(subcategories["cafe"].id): 0.16,
            },
        }

    monkeypatch.setattr(category_suggestions, "_laya_choice", fake_choice)

    response = await client.post(
        "/api/v1/categories/suggest",
        json={"title": "برق خودرو بهبهان", "description": "تعمیر برق خودرو"},
        headers=auth(user),
    )
    assert response.status_code == 200
    body = response.json()["data"]
    assert len(calls) == 2
    suggestion = body["suggestions"][0]
    assert suggestion["category_source"] == "laya"
    assert suggestion["subcategory_source"] == "laya"


@pytest.mark.asyncio
async def test_diagnostics_requires_category_permission(client, create_user, monkeypatch):
    user = await create_user("09150000039")
    monkeypatch.setattr(settings, "LAYA_ENABLED", False)

    response = await client.post(
        "/api/v1/admin/categories/suggest/diagnose",
        json={"title": "رستوران تست", "description": "غذای ایرانی"},
        headers=auth(user),
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "forbidden"


@pytest.mark.asyncio
async def test_diagnostics_reports_disabled_configuration(
    client, create_user, monkeypatch
):
    admin = await create_user(
        "09150000040", role=UserRole.ADMIN, permissions=["category.read"]
    )
    monkeypatch.setattr(settings, "SUGGESTIONS_ENABLED", False)

    response = await client.post(
        "/api/v1/admin/categories/suggest/diagnose",
        json={"title": "رستوران تست", "description": "غذای ایرانی"},
        headers=auth(admin),
    )
    assert response.status_code == 200
    body = response.json()["data"]
    assert body["verdict"] == "disabled"
    assert body["status"] == "disabled"
    assert body["config"]["suggestions_enabled"] is False
    assert body["suggestions"] == []
    assert body["tuning"][0]["severity"] == "critical"


@pytest.mark.asyncio
async def test_diagnostics_runs_locally_without_laya(
    client, db_session, create_user, monkeypatch
):
    await _catalog(db_session)
    admin = await create_user(
        "09150000047", role=UserRole.ADMIN, permissions=["category.read"]
    )
    monkeypatch.setattr(settings, "LAYA_ENABLED", False)

    async def fake_choice(state, question):
        del state, question
        raise AssertionError("LAYA_ENABLED=false must never call Laya")

    monkeypatch.setattr(category_suggestions, "_laya_choice", fake_choice)

    response = await client.post(
        "/api/v1/admin/categories/suggest/diagnose",
        json={
            "title": "رستوران سنتی نومکس",
            "description": "غذای ایرانی و کباب در بهبهان",
        },
        headers=auth(admin),
    )
    assert response.status_code == 200
    body = response.json()["data"]
    assert body["verdict"] == "local_only"
    assert body["status"] == "ok"
    assert body["suggestions"][0]["category_source"] == "rules"
    # The embedding layer stays visible in the payload so it can be evaluated.
    assert body["embeddings"]["enabled"] is False
    assert body["embeddings"]["category"] is None
    assert body["probe"] is None
    assert body["health"]["status"] == "skipped"


@pytest.mark.asyncio
async def test_diagnostics_exposes_embedding_decision(
    client, db_session, create_user, monkeypatch
):
    categories, subcategories = await _catalog(db_session)
    retail, retail_subs = _as_taxonomy(categories["retail"], subcategories.values())
    admin = await create_user(
        "09150000048", role=UserRole.ADMIN, permissions=["category.read"]
    )
    monkeypatch.setattr(settings, "LAYA_ENABLED", False)
    monkeypatch.setattr(settings, "EMBEDDINGS_ENABLED", True)

    async def fake_match(text, cats, subs=None):
        del text, cats, subs
        return retail, retail_subs["women_clothing"], 0.71

    monkeypatch.setattr(category_embeddings, "match_text", fake_match)

    response = await client.post(
        "/api/v1/admin/categories/suggest/diagnose",
        json={"title": "امداد نومکس", "description": "پشتیبانی و رسیدگی ویژه"},
        headers=auth(admin),
    )
    assert response.status_code == 200
    body = response.json()["data"]
    assert body["verdict"] == "local_only"
    assert body["suggestions"][0]["category_source"] == "embeddings"
    stage = body["embeddings"]["category"]
    assert stage["subcategory"]["slug"] == "women_clothing"
    assert stage["similarity"] == 0.71


@pytest.mark.asyncio
async def test_diagnostics_probes_laya_even_when_rules_decide(
    client, db_session, create_user, monkeypatch
):
    categories, subcategories = await _catalog(db_session)
    admin = await create_user(
        "09150000041", role=UserRole.ADMIN, permissions=["category.read"]
    )
    monkeypatch.setattr(settings, "LAYA_ENABLED", True)

    async def fake_health():
        return {
            "status": "ok",
            "latency_ms": 12,
            "http_status": 200,
            "detail": {"status": "ok"},
            "error": None,
        }

    async def fake_choice(state, question):
        del state
        if "دسته اصلی" in question["instructions"]:
            return {
                "type": "choice",
                "choice": str(categories["food"].id),
                "probabilities": {
                    str(categories["food"].id): 0.91,
                    str(categories["retail"].id): 0.09,
                },
            }
        return {
            "type": "choice",
            "choice": str(subcategories["restaurant"].id),
            "probabilities": {
                str(subcategories["restaurant"].id): 0.84,
                str(subcategories["cafe"].id): 0.16,
            },
        }

    monkeypatch.setattr(category_suggestions, "_laya_health", fake_health)
    monkeypatch.setattr(category_suggestions, "_laya_choice", fake_choice)

    response = await client.post(
        "/api/v1/admin/categories/suggest/diagnose",
        json={
            "title": "رستوران سنتی نومکس",
            "description": "غذای ایرانی و کباب",
            "probe_laya": True,
        },
        headers=auth(admin),
    )
    assert response.status_code == 200
    body = response.json()["data"]
    assert body["verdict"] == "working"
    assert body["probe"]["status"] == "ok"
    assert body["probe"]["category"]["slug"] == "food"
    assert body["probe"]["subcategory"]["slug"] == "restaurant"
    stages = [event["stage"] for event in body["events"]]
    assert "rules_category" in stages
    assert "laya_probe_category" in stages
    assert "laya_probe_subcategory" in stages
    assert body["suggestions"][0]["category"]["slug"] == "food"
    assert body["config"]["rules_enabled"] is True


@pytest.mark.asyncio
async def test_diagnostics_raw_mode_skips_the_duplicate_probe(
    client, db_session, create_user, monkeypatch
):
    categories, subcategories = await _catalog(db_session)
    admin = await create_user(
        "09150000042", role=UserRole.ADMIN, permissions=["category.read"]
    )
    monkeypatch.setattr(settings, "LAYA_ENABLED", True)
    calls = []

    async def fake_health():
        return {
            "status": "ok",
            "latency_ms": 10,
            "http_status": 200,
            "detail": {"status": "ok"},
            "error": None,
        }

    async def fake_choice(state, question):
        del state
        calls.append(question["instructions"])
        if "دسته اصلی" in question["instructions"]:
            return {
                "type": "choice",
                "choice": str(categories["food"].id),
                "probabilities": {str(categories["food"].id): 0.9},
            }
        return {
            "type": "choice",
            "choice": str(subcategories["restaurant"].id),
            "probabilities": {str(subcategories["restaurant"].id): 0.85},
        }

    monkeypatch.setattr(category_suggestions, "_laya_health", fake_health)
    monkeypatch.setattr(category_suggestions, "_laya_choice", fake_choice)

    response = await client.post(
        "/api/v1/admin/categories/suggest/diagnose",
        json={
            "title": "امداد نومکس",
            "description": "خدمات و پشتیبانی ویژه",
            "rules_enabled": False,
            "probe_laya": True,
        },
        headers=auth(admin),
    )
    assert response.status_code == 200
    body = response.json()["data"]
    assert body["config"]["rules_enabled"] is False
    assert body["verdict"] == "working"
    assert body["probe"] is None
    assert len(calls) == 2
    stages = [event["stage"] for event in body["events"]]
    assert "laya_probe_category" not in stages
    assert "laya_probe" in stages


@pytest.mark.asyncio
async def test_diagnostics_reports_unreachable_model(
    client, db_session, create_user, monkeypatch
):
    await _catalog(db_session)
    admin = await create_user(
        "09150000043", role=UserRole.ADMIN, permissions=["category.read"]
    )
    monkeypatch.setattr(settings, "LAYA_ENABLED", True)

    async def fake_health():
        return {
            "status": "unreachable",
            "latency_ms": 4,
            "http_status": None,
            "detail": None,
            "error": "connection refused",
        }

    async def fake_choice(state, question):
        del state, question
        raise category_suggestions.LayaUnavailable("connection refused")

    monkeypatch.setattr(category_suggestions, "_laya_health", fake_health)
    monkeypatch.setattr(category_suggestions, "_laya_choice", fake_choice)

    response = await client.post(
        "/api/v1/admin/categories/suggest/diagnose",
        json={
            "title": "امداد نومکس",
            "description": "خدمات و پشتیبانی ویژه",
        },
        headers=auth(admin),
    )
    assert response.status_code == 200
    body = response.json()["data"]
    assert body["verdict"] == "unavailable"
    assert body["status"] == "unavailable"
    assert body["probe"] is None
    stages = [event["stage"] for event in body["events"]]
    assert "laya_category" in stages
    severities = {hint["severity"] for hint in body["tuning"]}
    assert "critical" in severities


def test_embedding_confidence_stays_below_auto_select(monkeypatch):
    monkeypatch.setattr(settings, "EMBEDDINGS_MIN_SIMILARITY", 0.52)
    assert category_embeddings.confidence(0.10) == category_embeddings.MIN_CONFIDENCE
    assert category_embeddings.confidence(0.52) == category_embeddings.MIN_CONFIDENCE
    assert category_embeddings.confidence(1.0) == category_embeddings.MAX_CONFIDENCE
    assert category_embeddings.confidence(0.99) <= category_embeddings.MAX_CONFIDENCE
    # "high" triggers auto-selection in the wizard; embeddings never qualify.
    assert category_embeddings.MAX_CONFIDENCE < settings.LAYA_HIGH_CONFIDENCE


def test_model_path_uses_the_mounted_snapshot(tmp_path, monkeypatch):
    model = "minishlab/blink-multilingual-64M-int8"
    snapshot = tmp_path / f"models--{model.replace('/', '--')}" / "snapshots" / "abc123"
    snapshot.mkdir(parents=True)
    monkeypatch.setattr(settings, "EMBEDDINGS_CACHE_DIR", str(tmp_path))
    monkeypatch.setattr(settings, "EMBEDDINGS_MODEL", model)
    assert category_embeddings._model_path() == str(snapshot)

    # Nothing published yet: fall back to the Hub repo id so a warm cache works.
    monkeypatch.setattr(settings, "EMBEDDINGS_CACHE_DIR", str(tmp_path / "empty"))
    assert category_embeddings._model_path() == model


class _FakeEmbedder:
    """Two-axis fake embedder: the vector points at the taxonomy area of a text."""

    def encode(self, texts):
        for text in texts:
            if "اتوگالری" in text:
                yield [1.0, 0.0, 0.0]
            elif "رستوران" in text:
                yield [0.0, 1.0, 0.0]
            else:
                yield [0.0, 0.0, 1.0]


def _embedding_taxonomy():
    automotive = category_suggestions.TaxonomyCategory(
        id=1, slug="automotive", name="خودرو و حمل‌ونقل", icon="", sort_order=1
    )
    gallery = category_suggestions.TaxonomySubcategory(
        id=11,
        category_id=1,
        slug="cargallery",
        name="اتوگالری خودرو",
        icon="",
        sort_order=1,
        standard_tags=["اتوگالری"],
    )
    automotive.subcategories.append(gallery)
    food = category_suggestions.TaxonomyCategory(
        id=2, slug="food", name="خوراک و رستوران", icon="", sort_order=2
    )
    restaurant = category_suggestions.TaxonomySubcategory(
        id=21,
        category_id=2,
        slug="restaurant",
        name="رستوران",
        icon="",
        sort_order=1,
        standard_tags=["رستوران"],
    )
    food.subcategories.append(restaurant)
    return [automotive, food], automotive, gallery, food, restaurant


def test_embedding_match_respects_similarity_gate_and_restriction(monkeypatch):
    categories, _automotive, _gallery, _food, restaurant = _embedding_taxonomy()
    monkeypatch.setattr(settings, "EMBEDDINGS_ENABLED", True)
    monkeypatch.setattr(settings, "EMBEDDINGS_MIN_SIMILARITY", 0.52)
    monkeypatch.setattr(category_embeddings, "_load", lambda: _FakeEmbedder())
    monkeypatch.setattr(category_embeddings, "_cache", None)

    match = category_embeddings._match_sync("اتوگالری بهبهانی", categories, None)
    assert match is not None
    assert match[0].slug == "automotive"
    assert match[1].slug == "cargallery"
    assert match[2] > 0.99

    # Below the gate nothing is returned.
    monkeypatch.setattr(settings, "EMBEDDINGS_MIN_SIMILARITY", 0.99)
    assert (
        category_embeddings._match_sync("فروشگاه ناشناس", categories, None) is None
    )

    # Restricting candidates to another category hides the automotive match.
    monkeypatch.setattr(settings, "EMBEDDINGS_MIN_SIMILARITY", 0.52)
    assert (
        category_embeddings._match_sync("اتوگالری بهبهانی", categories, [restaurant])
        is None
    )


def _as_taxonomy(category, subcategory_rows):
    """Build the plain dataclasses the pipeline uses from seeded ORM rows."""
    cat = category_suggestions.TaxonomyCategory(
        id=category.id,
        slug=category.slug,
        name=category.name,
        icon=category.icon,
        sort_order=category.sort_order,
    )
    subs = {}
    for row in subcategory_rows:
        if row.category_id != category.id:
            continue
        sub = category_suggestions.TaxonomySubcategory(
            id=row.id,
            category_id=row.category_id,
            slug=row.slug,
            name=row.name,
            icon=row.icon,
            sort_order=row.sort_order,
            standard_tags=list(row.standard_tags or []),
        )
        cat.subcategories.append(sub)
        subs[row.slug] = sub
    return cat, subs


@pytest.mark.asyncio
async def test_embedding_layer_fills_a_category_rule_miss(
    client, db_session, create_user, monkeypatch
):
    categories, subcategories = await _catalog(db_session)
    retail, retail_subs = _as_taxonomy(categories["retail"], subcategories.values())
    user = await create_user("09150000043")
    monkeypatch.setattr(settings, "LAYA_ENABLED", True)
    monkeypatch.setattr(settings, "EMBEDDINGS_ENABLED", True)

    async def fake_match(text, cats, subs=None):
        del text, cats, subs
        return retail, retail_subs["women_clothing"], 0.91

    async def fake_choice(state, question):
        del state, question
        raise AssertionError("embeddings should answer before Laya")

    monkeypatch.setattr(category_embeddings, "match_text", fake_match)
    monkeypatch.setattr(category_suggestions, "_laya_choice", fake_choice)

    response = await client.post(
        "/api/v1/categories/suggest",
        json={"title": "امداد نومکس", "description": "پشتیبانی و رسیدگی ویژه"},
        headers=auth(user),
    )
    assert response.status_code == 200
    body = response.json()["data"]
    assert body["status"] == "ok"
    suggestion = body["suggestions"][0]
    assert suggestion["category"]["slug"] == "retail"
    assert suggestion["subcategory"]["slug"] == "women_clothing"
    assert suggestion["category_source"] == "embeddings"
    assert suggestion["subcategory_source"] == "embeddings"
    # Opt-in only: never auto-selected by the wizard.
    assert suggestion["quality"] == "medium"


@pytest.mark.asyncio
async def test_embedding_layer_fills_only_the_subcategory(
    client, db_session, create_user, monkeypatch
):
    categories, subcategories = await _catalog(db_session)
    retail, retail_subs = _as_taxonomy(categories["retail"], subcategories.values())
    user = await create_user("09150000044")
    monkeypatch.setattr(settings, "LAYA_ENABLED", True)
    monkeypatch.setattr(settings, "EMBEDDINGS_ENABLED", True)

    monkeypatch.setattr(
        category_suggestions,
        "resolve_category_rule",
        lambda text, cats, trace=None: (retail, [retail], 1.0),
    )
    monkeypatch.setattr(
        category_suggestions,
        "resolve_subcategory_rule",
        lambda text, subs, trace=None: (None, 0.0),
    )

    async def fake_match(text, cats, subs=None):
        del text, cats
        assert subs is not None, "the subcategory stage must pass a candidate list"
        return retail, retail_subs["shoes"], 0.90

    async def fake_choice(state, question):
        del state, question
        raise AssertionError("embeddings should answer before Laya")

    monkeypatch.setattr(category_embeddings, "match_text", fake_match)
    monkeypatch.setattr(category_suggestions, "_laya_choice", fake_choice)

    response = await client.post(
        "/api/v1/categories/suggest",
        json={"title": "فروشگاه نومکس", "description": "کفش و کیف چرم"},
        headers=auth(user),
    )
    assert response.status_code == 200
    body = response.json()["data"]
    suggestion = body["suggestions"][0]
    assert suggestion["category_source"] == "rules"
    assert suggestion["subcategory_source"] == "embeddings"
    assert suggestion["subcategory"]["slug"] == "shoes"
    assert suggestion["quality"] != "high"
