from datetime import datetime, timedelta, timezone

from app.core.security import create_access_token
from app.models.gold import GoldItem
from app.models.user import UserRole


def auth(user):
    return {"Authorization": f"Bearer {create_access_token(user.id, user.role.value)}"}


async def _admin(create_user):
    return await create_user(
        "09125550101", UserRole.ADMIN, permissions=["post.read", "post.manage"]
    )


async def _add(client, admin, item: GoldItem, price: int, **extra):
    body = {"prices": {item.value: price}, **extra}
    response = await client.post(
        "/api/v1/admin/gold-prices", json=body, headers=auth(admin)
    )
    assert response.status_code == 200, response.text
    return response.json()["data"]["items"][0]


async def test_public_board_lists_every_index_and_compares_with_previous(
    client, create_user
):
    admin = await _admin(create_user)

    empty = await client.get("/api/v1/gold-prices/behbahan")
    assert empty.status_code == 200
    board = empty.json()["data"]
    assert board["updated_at"] is None
    assert [item["key"] for item in board["items"]] == [item.value for item in GoldItem]
    assert all(item["price"] is None for item in board["items"])

    await _add(client, admin, GoldItem.GOLD_18, 25_000_000)
    await _add(client, admin, GoldItem.GOLD_18, 25_400_000)
    await _add(client, admin, GoldItem.COIN_FULL, 252_000_000)

    board = (await client.get("/api/v1/gold-prices/behbahan")).json()["data"]
    assert board["updated_at"] is not None
    gold = next(item for item in board["items"] if item["key"] == "gold18")
    assert gold["label"] == "طلای ۱۸ عیار (گرم)"
    assert gold["price"] == 25_400_000
    assert gold["previous_price"] == 25_000_000
    assert gold["change"] == 400_000
    assert gold["direction"] == "up"
    # Both entries were made on the same day, so the chart keeps the last one.
    assert gold["history"] == [{"date": gold["history"][0]["date"], "price": 25_400_000}]

    coin = next(item for item in board["items"] if item["key"] == "coin_full")
    assert coin["price"] == 252_000_000
    assert coin["previous_price"] is None
    assert coin["direction"] is None


async def test_board_charts_daily_history_and_down_direction(client, create_user):
    admin = await _admin(create_user)
    now = datetime.now(timezone.utc)
    for days_ago, price in zip(range(6, -1, -1), [100, 102, 101, 104, 103, 105, 103]):
        await _add(
            client,
            admin,
            GoldItem.MITHQAL,
            price * 1_000_000,
            recorded_at=(now - timedelta(days=days_ago)).isoformat(),
        )

    mitqal = next(
        item
        for item in (await client.get("/api/v1/gold-prices/behbahan")).json()["data"]["items"]
        if item["key"] == "mithqal"
    )
    assert mitqal["direction"] == "down"
    assert mitqal["change"] == -2_000_000
    assert [point["price"] for point in mitqal["history"]] == [
        100_000_000,
        102_000_000,
        101_000_000,
        104_000_000,
        103_000_000,
        105_000_000,
        103_000_000,
    ]


async def test_one_entry_records_every_index_with_the_same_timestamp(
    client, create_user
):
    smith = await create_user("09125550104", UserRole.GOLDSMITH)
    prices = {item.value: 1_000_000 for item in GoldItem}

    response = await client.post(
        "/api/v1/admin/gold-prices", json={"prices": prices}, headers=auth(smith)
    )
    assert response.status_code == 200, response.text
    entries = response.json()["data"]["items"]
    assert [entry["item"] for entry in entries] == list(prices)
    assert len({entry["recorded_at"] for entry in entries}) == 1

    board = (await client.get("/api/v1/gold-prices/behbahan")).json()["data"]
    assert [item["price"] for item in board["items"]] == [1_000_000] * len(GoldItem)


async def test_goldsmith_can_add_and_edit_but_not_delete(client, create_user):
    smith = await create_user("09125550103", UserRole.GOLDSMITH)

    created = await _add(client, smith, GoldItem.GOLD_18, 25_000_000)
    edited = await client.patch(
        f"/api/v1/admin/gold-prices/{created['id']}",
        json={"price": 25_500_000},
        headers=auth(smith),
    )
    assert edited.status_code == 200, edited.text
    assert edited.json()["data"]["price"] == 25_500_000

    listing = await client.get("/api/v1/admin/gold-prices", headers=auth(smith))
    assert listing.status_code == 200

    denied = await client.delete(
        f"/api/v1/admin/gold-prices/{created['id']}", headers=auth(smith)
    )
    assert denied.status_code == 403
    # The role stays inside the gold board.
    assert (
        await client.get("/api/v1/admin/quotes", headers=auth(smith))
    ).status_code == 403


async def test_gold_price_admin_validation_permissions_and_delete(
    client, create_user
):
    admin = await _admin(create_user)
    customer = await create_user("09125550102", UserRole.CUSTOMER)

    denied = await client.get(
        "/api/v1/admin/gold-prices", headers=auth(customer)
    )
    assert denied.status_code == 403

    invalid_item = await client.post(
        "/api/v1/admin/gold-prices",
        json={"prices": {"silver": 1000}},
        headers=auth(admin),
    )
    assert invalid_item.status_code == 422
    invalid_price = await client.post(
        "/api/v1/admin/gold-prices",
        json={"prices": {"gold18": 0}},
        headers=auth(admin),
    )
    assert invalid_price.status_code == 422

    created = await _add(client, admin, GoldItem.COIN_GRAM, 37_000_000)
    listing = await client.get("/api/v1/admin/gold-prices", headers=auth(admin))
    assert listing.status_code == 200
    assert listing.json()["meta"]["total"] == 1

    deleted = await client.delete(
        f"/api/v1/admin/gold-prices/{created['id']}", headers=auth(admin)
    )
    assert deleted.status_code == 200
    after = await client.get("/api/v1/admin/gold-prices", headers=auth(admin))
    assert after.json()["meta"]["total"] == 0
