"""POST /api/orders/checkout with a coupon (#160): the discount is charged, a use is held."""

import pytest

from tests.orders.conftest import CHECKOUT_BODY, auth, cart_rows, count, fetch_all

from .checkout_helpers import (
    CHECKOUT_URL,
    UNUSABLE,
    UNUSABLE_IDS,
    buyer,
    checkout,
    quote,
)
from .conftest import add_coupon, used_count

AMOUNTS = ("subtotal", "discount", "shipping_fee", "total")


async def assert_nothing_held(factory, catalog, variant_id, stock, cart_before, coupon_id, used):
    for table in ("orders", "payments"):
        assert await count(factory, table) == 0
    assert await catalog.stock(variant_id) == stock
    assert await cart_rows(factory) == cart_before
    if coupon_id is not None:
        assert await used_count(factory, coupon_id) == used


async def test_checkout_applies_coupon(api, session_factory, catalog, payments):
    v = await catalog.variant(price=500_000, stock=5)
    user_id = await buyer(session_factory, (v, 2))
    coupon_id = await add_coupon(session_factory, used_count=5)

    r = await checkout(api, user_id, " sale10 ")

    assert r.status_code == 201, r.text
    assert (r.json()["discount"], r.json()["total"]) == (100_000, 1_050_000)
    assert await fetch_all(session_factory, "SELECT coupon_id FROM orders") == [(coupon_id,)]
    assert await fetch_all(session_factory, "SELECT amount FROM payments") == [(1_050_000,)]
    assert payments.created[0].amount == 1_050_000
    assert await used_count(session_factory, coupon_id) == 6


@pytest.mark.parametrize(
    ("price", "coupon"),
    [(99_999, {"value": 15}), (300_000, {"type": "fixed", "value": 500_000})],
    ids=["percent_rounded_down", "fixed_capped"],
)
async def test_checkout_matches_quote(api, session_factory, catalog, price, coupon):
    v = await catalog.variant(price=price, stock=5)
    user_id = await buyer(session_factory, (v, 1))
    await add_coupon(session_factory, **coupon)

    quoted = await quote(api, user_id, "SALE10")
    order = await checkout(api, user_id, "SALE10")

    assert order.status_code == 201, order.text
    assert {k: order.json()[k] for k in AMOUNTS} == quoted.json()


@pytest.mark.parametrize("extra", [{}, {"coupon_code": None}], ids=["absent", "null"])
async def test_checkout_without_code(api, session_factory, catalog, extra):
    v = await catalog.variant(price=500_000, stock=5)
    user_id = await buyer(session_factory, (v, 2))
    coupon_id = await add_coupon(session_factory, used_count=5)

    r = await api.post(CHECKOUT_URL, json={**CHECKOUT_BODY, **extra}, headers=auth(user_id))

    assert r.status_code == 201, r.text
    assert r.json()["discount"] == 0
    assert await fetch_all(session_factory, "SELECT coupon_id FROM orders") == [(None,)]
    assert await used_count(session_factory, coupon_id) == 5


@pytest.mark.parametrize(("coupon", "code", "status", "error"), UNUSABLE, ids=UNUSABLE_IDS)
async def test_checkout_rejects_unusable_coupon(
    api, session_factory, catalog, coupon, code, status, error
):
    v = await catalog.variant(price=500_000, stock=5)
    user_id = await buyer(session_factory, (v, 2))
    coupon_id = await add_coupon(session_factory, **coupon) if coupon is not None else None
    cart_before = await cart_rows(session_factory)
    quoted = await quote(api, user_id, code)

    r = await checkout(api, user_id, code)

    assert (r.status_code, r.json()["code"]) == (status, error)
    assert r.json() == quoted.json()
    await assert_nothing_held(
        session_factory,
        catalog,
        v,
        5,
        cart_before,
        coupon_id,
        (coupon or {}).get("used_count", 0),
    )


async def test_checkout_free_shipping_before_discount(api, session_factory, catalog):
    v = await catalog.variant(price=5_000_000, stock=5)
    user_id = await buyer(session_factory, (v, 1))
    await add_coupon(session_factory)

    r = await checkout(api, user_id, "SALE10")

    assert r.status_code == 201, r.text
    assert (r.json()["shipping_fee"], r.json()["total"]) == (0, 4_500_000)


async def test_total_too_low_holds_no_use(api, session_factory, catalog):
    # 5.000.000 ships free, so the total is what the coupon leaves.
    v = await catalog.variant(price=5_000_000, stock=5)
    user_id = await buyer(session_factory, (v, 1))
    coupon_id = await add_coupon(
        session_factory, code="TOOBIG", type="fixed", value=4_980_001, used_count=5
    )
    await add_coupon(session_factory, code="JUSTFITS", type="fixed", value=4_980_000)
    cart_before = await cart_rows(session_factory)

    r = await checkout(api, user_id, "TOOBIG")

    assert (r.status_code, r.json()["code"]) == (409, "order_total_too_low")
    await assert_nothing_held(session_factory, catalog, v, 5, cart_before, coupon_id, 5)

    r = await checkout(api, user_id, "JUSTFITS")
    assert r.status_code == 201, r.text
    assert r.json()["total"] == 20_000


async def test_out_of_stock_holds_no_use(api, session_factory, catalog):
    v = await catalog.variant(price=500_000, stock=1)
    user_id = await buyer(session_factory, (v, 2))
    coupon_id = await add_coupon(session_factory, used_count=5)
    cart_before = await cart_rows(session_factory)

    r = await checkout(api, user_id, "SALE10")

    assert (r.status_code, r.json()["code"]) == (409, "insufficient_stock")
    await assert_nothing_held(session_factory, catalog, v, 1, cart_before, coupon_id, 5)
