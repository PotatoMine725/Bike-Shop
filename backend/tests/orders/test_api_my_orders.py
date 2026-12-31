"""GET /api/orders and GET /api/orders/{code}: a customer's own orders (#63, AC20–AC23)."""

import json
from datetime import UTC, datetime

import pytest
from sqlalchemy import text

from .conftest import ADDRESS, CHECKOUT_BODY, auth, fetch_all, insert_order, make_user, put_line

NOT_FOUND = {"code": "order_not_found", "message": "Không tìm thấy đơn hàng."}


async def _sql(factory, sql: str, **params) -> None:
    async with factory() as s:
        await s.execute(text(sql), params)
        await s.commit()


async def _code(factory, order_id: int) -> str:
    [(code,)] = await fetch_all(factory, "SELECT code FROM orders WHERE id = :o", o=order_id)
    return code


async def _ordered(api, session_factory, catalog, user_id):
    v = await catalog.variant(stock=5)
    await put_line(session_factory, user_id, v, 1)
    r = await api.post("/api/orders/checkout", json=CHECKOUT_BODY, headers=auth(user_id))
    assert r.status_code == 201, r.text
    return r.json()


# --- GET /orders/{code} ---


async def test_detail_of_own_order(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    created = await _ordered(api, session_factory, catalog, user_id)

    r = await api.get(f"/api/orders/{created['code'].lower()}", headers=auth(user_id))

    assert r.status_code == 200, r.text
    assert r.json() == created
    assert r.json()["payment"]["checkout_url"] is not None


async def test_detail_needs_login(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    created = await _ordered(api, session_factory, catalog, user_id)

    r = await api.get(f"/api/orders/{created['code']}")

    assert r.status_code == 401


async def test_other_users_order_looks_missing(api, session_factory, catalog):
    owner = await make_user(session_factory)
    other = await make_user(session_factory)
    created = await _ordered(api, session_factory, catalog, owner)

    theirs = await api.get(f"/api/orders/{created['code']}", headers=auth(other))
    missing = await api.get("/api/orders/BK2612-999999", headers=auth(other))

    assert (theirs.status_code, theirs.json()) == (404, NOT_FOUND)
    assert (missing.status_code, missing.json()) == (404, NOT_FOUND)


async def test_checkout_url_hidden_once_expired(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    created = await _ordered(api, session_factory, catalog, user_id)
    await _sql(session_factory, "UPDATE orders SET expires_at = now() - interval '1 second'")

    r = await api.get(f"/api/orders/{created['code']}", headers=auth(user_id))

    assert r.json()["status"] == "pending_payment"
    assert r.json()["payment"]["checkout_url"] is None


@pytest.mark.parametrize("status", ["paid", "cancelled"])
async def test_checkout_url_hidden_unless_pending(api, session_factory, catalog, status):
    user_id = await make_user(session_factory)
    created = await _ordered(api, session_factory, catalog, user_id)
    await _sql(session_factory, "UPDATE orders SET status = :s", s=status)

    r = await api.get(f"/api/orders/{created['code']}", headers=auth(user_id))

    assert r.json()["payment"]["checkout_url"] is None
    # Still stored: only the answer hides it.
    assert await fetch_all(session_factory, "SELECT checkout_url IS NOT NULL FROM payments") == [
        (True,)
    ]


async def test_history_sorted_by_time_then_id(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    order_id = await insert_order(session_factory, user_id)
    code = await _code(session_factory, order_id)
    await _sql(
        session_factory,
        "UPDATE orders SET shipping_address = CAST(:a AS jsonb)",
        a=json.dumps(ADDRESS),
    )
    # Inserted out of time order; the last two share a timestamp.
    for from_s, to_s, at in (
        ("pending_payment", "paid", datetime(2026, 12, 26, 3, 20, tzinfo=UTC)),
        (None, "pending_payment", datetime(2026, 12, 26, 3, 10, tzinfo=UTC)),
        ("paid", "processing", datetime(2026, 12, 26, 4, 0, tzinfo=UTC)),
        ("processing", "shipping", datetime(2026, 12, 26, 4, 0, tzinfo=UTC)),
    ):
        await _sql(
            session_factory,
            "INSERT INTO order_status_history (order_id, from_status, to_status, created_at) "
            "VALUES (:o, :f, :t, :at)",
            o=order_id,
            f=from_s,
            t=to_s,
            at=at,
        )

    r = await api.get(f"/api/orders/{code}", headers=auth(user_id))

    assert [h["to_status"] for h in r.json()["history"]] == [
        "pending_payment",
        "paid",
        "processing",
        "shipping",
    ]


# --- GET /orders ---


async def _three_orders(session_factory, catalog, user_id) -> list[str]:
    """Three orders of `user_id`, created a day apart; codes oldest first."""
    v = await catalog.variant(stock=50)
    codes = []
    for days_ago, status, items in (
        (3, "cancelled", [(v, 1)]),
        (2, "paid", [(v, 2), (None, 3)]),
        (1, "pending_payment", [(v, 1)]),
    ):
        order_id = await insert_order(session_factory, user_id, status=status, items=items)
        await _sql(
            session_factory,
            "UPDATE orders SET created_at = now() - make_interval(days => :d) WHERE id = :o",
            d=days_ago,
            o=order_id,
        )
        codes.append(await _code(session_factory, order_id))
    return codes


async def test_list_own_orders_newest_first(api, session_factory, catalog):
    me = await make_user(session_factory)
    other = await make_user(session_factory)
    old, middle, new = await _three_orders(session_factory, catalog, me)
    await insert_order(session_factory, other)

    r = await api.get("/api/orders", headers=auth(me))

    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["page"], body["page_size"], body["total"]) == (1, 20, 3)
    assert [i["code"] for i in body["items"]] == [new, middle, old]
    item = body["items"][1]
    assert set(item) == {"code", "status", "total", "item_count", "created_at"}
    assert (item["status"], item["total"], item["item_count"]) == ("paid", 1_150_000, 5)


async def test_list_pages_and_status_filter(api, session_factory, catalog):
    me = await make_user(session_factory)
    old, middle, new = await _three_orders(session_factory, catalog, me)

    page2 = (await api.get("/api/orders?page=2&page_size=2", headers=auth(me))).json()
    paid = (await api.get("/api/orders?status=paid", headers=auth(me))).json()

    assert ([i["code"] for i in page2["items"]], page2["total"]) == ([old], 3)
    assert ([i["code"] for i in paid["items"]], paid["total"]) == ([middle], 1)


async def test_list_empty(api, session_factory):
    me = await make_user(session_factory)

    r = await api.get("/api/orders", headers=auth(me))

    assert r.json() == {"items": [], "page": 1, "page_size": 20, "total": 0}


@pytest.mark.parametrize(
    "query", ["page_size=101", "page_size=0", "page=0", "page=10001", "status=shipped"]
)
async def test_list_rejects_bad_query(api, session_factory, query):
    me = await make_user(session_factory)

    r = await api.get(f"/api/orders?{query}", headers=auth(me))

    assert r.status_code == 422
    assert r.json()["code"] == "validation_error"


async def test_list_needs_login(api):
    assert (await api.get("/api/orders")).status_code == 401


async def test_nul_in_order_code_is_404(api, session_factory):
    user_id = await make_user(session_factory)

    r = await api.get("/api/orders/BK%00", headers=auth(user_id))

    assert r.status_code == 404, r.text
    assert r.json() == NOT_FOUND
