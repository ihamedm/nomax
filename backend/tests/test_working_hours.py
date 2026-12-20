from datetime import datetime

import pytest
import sqlalchemy as sa

from app.core.security import create_access_token
from app.db.seed import seed_categories
from app.models.business import Business, BusinessStatus
from app.models.category import Category
from app.models.user import UserRole
from app.services.working_hours import (
    TEHRAN_TZ,
    has_working_hours,
    hours_summary,
    is_open_now,
    normalize_working_hours,
)


def test_continuous_same_every_day():
    data = {
        "mode": "same_every_day",
        "scheduleType": "continuous",
        "openTime": "08:00",
        "closeTime": "22:00",
    }
    assert has_working_hours(data)
    normalized = normalize_working_hours(data)
    assert normalized["scheduleType"] == "continuous"
    assert normalized["days"][0]["openTime"] == "08:00"
    assert hours_summary(data) == "هر روز 08:00 تا 22:00"


def test_split_same_every_day():
    data = {
        "mode": "same_every_day",
        "scheduleType": "split",
        "morningOpen": "08:00",
        "morningClose": "12:00",
        "afternoonOpen": "17:00",
        "afternoonClose": "22:00",
    }
    assert has_working_hours(data)
    normalized = normalize_working_hours(data)
    assert normalized["days"][0]["scheduleType"] == "split"
    assert hours_summary(data) == "هر روز 08:00 تا 12:00 و 17:00 تا 22:00"


def test_split_weekly_day():
    data = {
        "mode": "weekly",
        "scheduleType": "split",
        "days": [
            {
                "day": "saturday",
                "isClosed": False,
                "scheduleType": "split",
                "morningOpen": "09:00",
                "morningClose": "13:00",
                "afternoonOpen": "16:00",
                "afternoonClose": "21:00",
            },
            {"day": "friday", "isClosed": True},
        ],
    }
    assert has_working_hours(data)
    normalized = normalize_working_hours(data)
    saturday = next(day for day in normalized["days"] if day["day"] == "saturday")
    assert saturday["morningOpen"] == "09:00"
    assert saturday["afternoonClose"] == "21:00"


def test_weekly_preserves_per_day_differences():
    data = {
        "mode": "weekly",
        "days": [
            {
                "day": "saturday",
                "isClosed": False,
                "scheduleType": "split",
                "morningOpen": "09:00",
                "morningClose": "13:00",
                "afternoonOpen": "16:00",
                "afternoonClose": "21:00",
            },
            {
                "day": "monday",
                "isClosed": False,
                "scheduleType": "continuous",
                "openTime": "10:00",
                "closeTime": "20:00",
            },
            {"day": "friday", "isClosed": True},
        ],
    }
    normalized = normalize_working_hours(data)
    assert normalized["mode"] == "weekly"
    saturday = next(day for day in normalized["days"] if day["day"] == "saturday")
    monday = next(day for day in normalized["days"] if day["day"] == "monday")
    assert saturday["morningOpen"] == "09:00"
    assert monday["openTime"] == "10:00"


def test_legacy_continuous_without_schedule_type():
    data = {
        "mode": "weekly",
        "days": [
            {
                "day": "saturday",
                "isClosed": False,
                "openTime": "08:00",
                "closeTime": "14:00",
            },
        ],
    }
    assert has_working_hours(data)
    # Saturday 10:00 Tehran time is inside the range.
    now = datetime(2026, 12, 19, 10, 0, tzinfo=TEHRAN_TZ)
    assert is_open_now(data, now=now)
    assert not is_open_now(data, now=datetime(2026, 12, 18, 10, 0, tzinfo=TEHRAN_TZ))


def test_invalid_payloads_are_rejected():
    with pytest.raises(ValueError):
        normalize_working_hours({"mode": "monthly"})
    with pytest.raises(ValueError):
        normalize_working_hours({"mode": "same_every_day", "openTime": "25:00", "closeTime": "22:00"})


def auth(user):
    return {"Authorization": f"Bearer {create_access_token(user.id, user.role.value)}"}


async def _setup(db_session, create_user):
    await seed_categories(db_session)
    await db_session.commit()
    category = (await db_session.execute(sa.select(Category))).scalars().first()
    owner = await create_user("09141000001", UserRole.OWNER)
    business = Business(
        owner_id=owner.id,
        category_id=category.id,
        name="کافه ساعات",
        slug="hours-cafe",
        address="بهبهان",
        status=BusinessStatus.PENDING,
    )
    db_session.add(business)
    await db_session.commit()
    await db_session.refresh(business)
    return owner, business


@pytest.mark.asyncio
async def test_owner_updates_and_clears_working_hours(client, db_session, create_user):
    owner, business = await _setup(db_session, create_user)
    payload = {
        "mode": "same_every_day",
        "scheduleType": "continuous",
        "openTime": "08:00",
        "closeTime": "22:00",
    }

    saved = await client.put(
        f"/api/v1/me/businesses/{business.id}/hours", json=payload, headers=auth(owner)
    )
    assert saved.status_code == 200
    body = saved.json()["data"]
    assert body["has_hours"] is True
    assert body["hours_summary"] == "هر روز 08:00 تا 22:00"
    assert body["working_hours"]["days"][0]["openTime"] == "08:00"

    fetched = await client.get(
        f"/api/v1/me/businesses/{business.id}/hours", headers=auth(owner)
    )
    assert fetched.status_code == 200
    assert fetched.json()["data"]["hours_summary"] == "هر روز 08:00 تا 22:00"

    detail = await client.get(f"/api/v1/me/businesses/{business.id}", headers=auth(owner))
    assert detail.json()["data"]["working_hours"]["timezone"] == "Asia/Tehran"

    cleared = await client.delete(
        f"/api/v1/me/businesses/{business.id}/hours", headers=auth(owner)
    )
    assert cleared.status_code == 200
    assert cleared.json()["data"]["has_hours"] is False
    await db_session.refresh(business)
    assert business.working_hours is None


@pytest.mark.asyncio
async def test_owner_hours_edit_goes_to_moderation(client, db_session, create_user):
    owner, business = await _setup(db_session, create_user)
    business.status = BusinessStatus.APPROVED
    await db_session.commit()

    response = await client.put(
        f"/api/v1/me/businesses/{business.id}/hours",
        json={
            "mode": "same_every_day",
            "scheduleType": "continuous",
            "openTime": "09:00",
            "closeTime": "18:00",
        },
        headers=auth(owner),
    )
    assert response.status_code == 200
    await db_session.refresh(business)
    assert business.status == BusinessStatus.PENDING
    assert "working_hours" in (business.pending_changes or {})
    assert business.pending_changes["working_hours"]["from"] is None


@pytest.mark.asyncio
async def test_public_hours_and_detail(client, db_session, create_user):
    owner, business = await _setup(db_session, create_user)
    business.status = BusinessStatus.APPROVED
    business.working_hours = normalize_working_hours(
        {
            "mode": "same_every_day",
            "scheduleType": "continuous",
            "openTime": "08:00",
            "closeTime": "22:00",
        }
    )
    await db_session.commit()

    public = await client.get(f"/api/v1/businesses/{business.slug}/hours")
    assert public.status_code == 200
    data = public.json()["data"]
    assert data["mode"] == "same_every_day"
    assert isinstance(data["isOpenNow"], bool)

    detail = await client.get(f"/api/v1/businesses/{business.slug}")
    assert detail.status_code == 200
    body = detail.json()["data"]
    assert body["hours_summary"] == "هر روز 08:00 تا 22:00"
    assert body["working_hours"]["days"][0]["openTime"] == "08:00"


@pytest.mark.asyncio
async def test_admin_can_set_working_hours(client, db_session, create_user):
    _, business = await _setup(db_session, create_user)
    admin = await create_user("09141000002", UserRole.ADMIN, permissions=["business.update"])

    response = await client.patch(
        f"/api/v1/admin/businesses/{business.id}",
        json={
            "working_hours": {
                "mode": "same_every_day",
                "scheduleType": "continuous",
                "openTime": "10:00",
                "closeTime": "20:00",
            }
        },
        headers=auth(admin),
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["hours_summary"] == "هر روز 10:00 تا 20:00"
