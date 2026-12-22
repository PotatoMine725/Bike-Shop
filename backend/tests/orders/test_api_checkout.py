"""POST /api/orders/checkout (no Stripe yet: checkout_url is always null until #63)."""

import re
from datetime import UTC, datetime, timedelta

from .conftest import (
    ADDRESS,
    CHECKOUT_BODY,
    auth,
    cart_rows,
    count,
    fetch_all,
    make_user,
    put_line,
)

URL = "/api/orders/checkout"
VN = timedelta(hours=7)


async def _checkout(api, user_id, body=CHECKOUT_BODY):
    return await api.post(URL, json=body, headers=auth(user_id))


async def test_checkout_requires_login(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=5)
    await put_line(session_factory, user_id, v, 1)

    for headers in ({}, {"Authorization": "Bearer not-a-token"}):
        r = await api.post(URL, json=CHECKOUT_BODY, headers=headers)
        assert r.status_code == 401

    assert await count(session_factory, "orders") == 0
    assert await catalog.stock(v) == 5


async def test_checkout_creates_order(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    p = await catalog.product()
    v1 = await catalog.variant(
        product_id=p, price=1_200_000, stock=5, attributes={"color": "Xám", "size": "M"}
    )
    v2 = await catalog.variant(price=300_000, stock=10, attributes={})
    await put_line(session_factory, user_id, v2, 3)
    await put_line(session_factory, user_id, v1, 2)
    cart_before = await cart_rows(session_factory)

    r = await _checkout(api, user_id, {**CHECKOUT_BODY, "note": "Giao giờ hành chính"})

    assert r.status_code == 201, r.text
    body = r.json()
    month = (datetime.now(UTC) + VN).strftime("%y%m")
    assert re.fullmatch(rf"BK{month}-\d{{4,}}", body["code"]), body["code"]
    assert body["status"] == "pending_payment"
    assert (body["subtotal"], body["discount"], body["shipping_fee"], body["total"]) == (
        3_300_000,
        0,
        150_000,
        3_450_000,
    )
    assert body["contact_email"] == CHECKOUT_BODY["contact_email"]
    assert body["shipping_address"] == ADDRESS
    assert body["note"] == "Giao giờ hành chính"
    # Lines in cart order, as snapshots of the DB rows.
    (sku1, name1), (sku2, name2) = await _sku_and_name(session_factory, v1, v2)
    assert body["items"] == [
        {
            "variant_id": v2,
            "sku": sku2,
            "product_name": name2,
            "variant_label": "",
            "unit_price": 300_000,
            "quantity": 3,
            "line_total": 900_000,
        },
        {
            "variant_id": v1,
            "sku": sku1,
            "product_name": name1,
            "variant_label": "M / Xám",
            "unit_price": 1_200_000,
            "quantity": 2,
            "line_total": 2_400_000,
        },
    ]
    assert await fetch_all(
        session_factory,
        "SELECT variant_id, sku, product_name, variant_label, unit_price, quantity "
        "FROM order_items ORDER BY id",
    ) == [(v2, sku2, name2, "", 300_000, 3), (v1, sku1, name1, "M / Xám", 1_200_000, 2)]
    assert [(h["from_status"], h["to_status"]) for h in body["history"]] == [
        (None, "pending_payment")
    ]
    assert body["payment"] == {"status": "pending", "checkout_url": None, "paid_at": None}
    created = datetime.fromisoformat(body["created_at"])
    assert datetime.fromisoformat(body["expires_at"]) - created == timedelta(minutes=35)
    assert created.utcoffset() is not None

    assert await catalog.stock(v1) == 3
    assert await catalog.stock(v2) == 7
    assert await fetch_all(
        session_factory, "SELECT from_status, to_status, changed_by FROM order_status_history"
    ) == [(None, "pending_payment", user_id)]
    [(order_user, code, expires_minus_created)] = await fetch_all(
        session_factory, "SELECT user_id, code, expires_at - created_at FROM orders"
    )
    assert (order_user, code) == (user_id, body["code"])
    assert expires_minus_created == timedelta(minutes=35)
    [payment] = await fetch_all(
        session_factory,
        "SELECT p.provider, p.amount, p.currency, p.status, p.idempotency_key IS NOT NULL, "
        "p.stripe_session_id, p.checkout_url FROM payments p",
    )
    assert payment == ("stripe", 3_450_000, "vnd", "pending", True, None, None)
    assert await cart_rows(session_factory) == cart_before


async def _sku_and_name(factory, *variant_ids):
    rows = await fetch_all(
        factory,
        "SELECT v.sku, p.name FROM product_variants v JOIN products p ON p.id = v.product_id "
        "WHERE v.id = ANY(:ids) ORDER BY v.id",
        ids=list(variant_ids),
    )
    return rows


async def test_checkout_uses_current_db_price(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(price=1_000_000, stock=5)
    await put_line(session_factory, user_id, v, 1)
    await catalog.set_variant(v, price=4_000_000)

    r = await _checkout(api, user_id)

    assert r.status_code == 201
    assert r.json()["items"][0]["unit_price"] == 4_000_000
    assert r.json()["subtotal"] == 4_000_000
    assert r.json()["total"] == 4_150_000


async def test_order_codes_are_unique_and_increasing(api, session_factory, catalog):
    codes = []
    for _ in range(2):
        user_id = await make_user(session_factory)
        v = await catalog.variant(stock=1)
        await put_line(session_factory, user_id, v, 1)
        r = await _checkout(api, user_id)
        codes.append(r.json()["code"])
    numbers = [int(c.split("-")[1]) for c in codes]
    assert numbers[1] > numbers[0]
