"""Behbahan gold prices, entered by operators from the dashboard.

Prices are manual (no external API). The public tile compares each item with
its previous entry and charts the last 7 days; admin routes add/remove entries.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import require_any_permission, require_permissions
from app.core.errors import AppError
from app.db.session import get_db
from app.models.gold import GOLD_ITEM_LABELS, GoldItem, GoldPrice
from app.models.user import User

router = APIRouter(prefix="/gold-prices", tags=["gold-prices"])
admin_router = APIRouter(prefix="/admin/gold-prices", tags=["admin-gold-prices"])

TEHRAN_TZ = timezone(timedelta(hours=3, minutes=30))
HISTORY_DAYS = 7
# shortcut: only 8 days are read for the change/history payload; entries older
# than that are ignored when comparing. Fine for a daily price board.
LOOKBACK = timedelta(days=HISTORY_DAYS + 1)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _as_tehran(value: datetime) -> datetime:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(TEHRAN_TZ)


def _item(value: object) -> GoldItem:
    try:
        return GoldItem(str(value))
    except ValueError:
        raise AppError("validation_error", "invalid_gold_item", 422)


def _entry(row: GoldPrice) -> dict:
    return {
        "id": row.id,
        "item": row.item.value,
        "label": GOLD_ITEM_LABELS[row.item],
        "price": row.price,
        "recorded_at": row.recorded_at,
    }


def _history_days(rows: list[GoldPrice], today: date) -> list[dict]:
    """Last price per Tehran day, oldest first, within the chart window."""
    per_day: dict[date, GoldPrice] = {}
    for row in rows:  # ascending by recorded_at, so later rows win the day
        per_day[_as_tehran(row.recorded_at).date()] = row
    start = today - timedelta(days=HISTORY_DAYS - 1)
    return [
        {"date": day.isoformat(), "price": row.price}
        for day, row in sorted(per_day.items())
        if start <= day <= today
    ]


@router.get("/behbahan")
async def behbahan_gold(session: AsyncSession = Depends(get_db)) -> dict:
    now = _now()
    rows = (
        await session.execute(
            select(GoldPrice)
            .where(GoldPrice.recorded_at >= now - LOOKBACK)
            .order_by(GoldPrice.recorded_at)
        )
    ).scalars().all()
    by_item: dict[GoldItem, list[GoldPrice]] = {}
    for row in rows:
        by_item.setdefault(row.item, []).append(row)

    today = _as_tehran(now).date()
    items = []
    latest_overall: datetime | None = None
    for item in GoldItem:
        history = by_item.get(item, [])
        latest = history[-1] if history else None
        previous = history[-2] if len(history) > 1 else None
        change = latest.price - previous.price if latest and previous else None
        direction = None if change is None else ("up" if change > 0 else "down" if change < 0 else "flat")
        if latest is not None and (latest_overall is None or latest.recorded_at > latest_overall):
            latest_overall = latest.recorded_at
        items.append(
            {
                "key": item.value,
                "label": GOLD_ITEM_LABELS[item],
                "price": latest.price if latest else None,
                "previous_price": previous.price if previous else None,
                "change": change,
                "change_percent": (
                    round(change / previous.price * 100, 2)
                    if change is not None and previous and previous.price
                    else None
                ),
                "direction": direction,
                "recorded_at": latest.recorded_at if latest else None,
                "history": _history_days(history, today),
            }
        )

    return {"data": {"updated_at": latest_overall, "items": items}}


@admin_router.get("")
async def list_gold_prices(
    page: int = 1,
    per_page: int = 50,
    actor: User = Depends(require_any_permission("gold.read", "post.read")),
    session: AsyncSession = Depends(get_db),
) -> dict:
    del actor
    page = max(1, page)
    per_page = min(100, max(1, per_page))
    total = int(
        (await session.execute(select(func.count(GoldPrice.id)))).scalar() or 0
    )
    rows = (
        await session.execute(
            select(GoldPrice)
            .order_by(GoldPrice.recorded_at.desc(), GoldPrice.id.desc())
            .offset((page - 1) * per_page)
            .limit(per_page)
        )
    ).scalars().all()
    return {
        "data": {"items": [_entry(row) for row in rows]},
        "meta": {
            "page": page,
            "per_page": per_page,
            "total": total,
            "pages": max(1, (total + per_page - 1) // per_page),
        },
    }


def _price(payload: dict) -> int:
    try:
        price = int(payload.get("price") or 0)
    except (TypeError, ValueError):
        price = 0
    if price <= 0:
        raise AppError("validation_error", "invalid_gold_price", 422)
    return price


@admin_router.post("")
async def create_gold_prices(
    payload: dict,
    actor: User = Depends(require_any_permission("gold.create", "post.manage")),
    session: AsyncSession = Depends(get_db),
) -> dict:
    """Records one daily snapshot: every index is saved with the same timestamp."""
    del actor
    prices = payload.get("prices")
    if not isinstance(prices, dict) or not prices:
        raise AppError("validation_error", "invalid_gold_price", 422)

    recorded_at = _now()
    raw = payload.get("recorded_at")
    if raw:
        try:
            recorded_at = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
        except ValueError:
            raise AppError("validation_error", "invalid_recorded_at", 422)
        if recorded_at.tzinfo is None:
            recorded_at = recorded_at.replace(tzinfo=TEHRAN_TZ)

    rows = [
        GoldPrice(
            item=_item(key),
            price=_price({"price": value}),
            recorded_at=recorded_at,
        )
        for key, value in prices.items()
    ]
    session.add_all(rows)
    await session.flush()
    return {"data": {"items": [_entry(row) for row in rows]}}


@admin_router.patch("/{price_id}")
async def update_gold_price(
    price_id: int,
    payload: dict,
    actor: User = Depends(require_any_permission("gold.update", "post.manage")),
    session: AsyncSession = Depends(get_db),
) -> dict:
    del actor
    row = await session.get(GoldPrice, price_id)
    if row is None:
        raise AppError("not_found", "gold_price_not_found", 404)
    row.price = _price(payload)
    await session.flush()
    await session.refresh(row)
    return {"data": _entry(row)}


@admin_router.delete("/{price_id}")
async def delete_gold_price(
    price_id: int,
    actor: User = Depends(require_permissions("post.manage")),
    session: AsyncSession = Depends(get_db),
) -> dict:
    del actor
    row = await session.get(GoldPrice, price_id)
    if row is None:
        raise AppError("not_found", "gold_price_not_found", 404)
    await session.delete(row)
    return {"data": {"deleted": True}}
