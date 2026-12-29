"""POST /api/orders/quote: same pricing as checkout, no lock, no write (AC14)."""

from .conftest import CHECKOUT_BODY, auth, cart_rows, count, make_user, put_line

URL = "/api/orders/quote"


async def test_quote_matches_checkout(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    bike = await catalog.variant(price=1_500_000, stock=5)
    part = await catalog.variant(price=250_000, stock=5)
    await put_line(session_factory, user_id, bike, 2)
    await put_line(session_factory, user_id, part, 1)

    quote = await api.post(URL, json={}, headers=auth(user_id))
    order = await api.post("/api/orders/checkout", json=CHECKOUT_BODY, headers=auth(user_id))

    assert quote.status_code == 200
    assert quote.json() == {
        "subtotal": 3_250_000,
        "discount": 0,
        "shipping_fee": 150_000,
        "total": 3_400_000,
    }
    assert {k: order.json()[k] for k in quote.json()} == quote.json()


async def test_quote_without_body(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(price=6_000_000, stock=5)
    await put_line(session_factory, user_id, v, 1)

    r = await api.post(URL, headers=auth(user_id))

    assert r.status_code == 200
    assert r.json()["shipping_fee"] == 0


async def test_quote_writes_nothing(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=5)
    await put_line(session_factory, user_id, v, 2)
    cart_before = await cart_rows(session_factory)

    r = await api.post(URL, json={}, headers=auth(user_id))

    assert r.status_code == 200
    assert await catalog.stock(v) == 5
    assert await cart_rows(session_factory) == cart_before
    for table in ("orders", "order_items", "payments", "order_status_history"):
        assert await count(session_factory, table) == 0


async def test_quote_errors(api, session_factory, catalog):
    user_id = await make_user(session_factory)

    r = await api.post(URL, json={}, headers=auth(user_id))
    assert (r.status_code, r.json()["code"]) == (409, "cart_empty")
    assert await cart_rows(session_factory) == []

    v = await catalog.variant(stock=1)
    await put_line(session_factory, user_id, v, 2)
    r = await api.post(URL, json={}, headers=auth(user_id))
    assert (r.status_code, r.json()["code"]) == (409, "insufficient_stock")

    await catalog.hide_product_of(v)
    r = await api.post(URL, json={}, headers=auth(user_id))
    assert (r.status_code, r.json()["code"]) == (409, "product_unavailable")


async def test_quote_requires_login(api, session_factory):
    for headers in ({}, {"Authorization": "Bearer not-a-token"}):
        r = await api.post(URL, json={}, headers=headers)
        assert r.status_code == 401


async def test_quote_rejects_unknown_fields(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=5)
    await put_line(session_factory, user_id, v, 1)

    r = await api.post(URL, json={"coupon_code": "SALE10"}, headers=auth(user_id))

    assert r.status_code == 422
    assert r.json()["code"] == "validation_error"
    assert r.json()["message"].startswith("coupon_code:")
