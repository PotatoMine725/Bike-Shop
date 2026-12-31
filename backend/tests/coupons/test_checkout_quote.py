"""POST /api/orders/quote with a coupon (#160): same amounts as checkout, no use held."""

import pytest

from .checkout_helpers import UNUSABLE, UNUSABLE_IDS, buyer, quote
from .conftest import add_coupon, used_count


async def test_quote_applies_coupon(api, session_factory, catalog):
    v = await catalog.variant(price=500_000, stock=5)
    user_id = await buyer(session_factory, (v, 2))
    coupon_id = await add_coupon(session_factory)

    for _ in range(3):
        r = await quote(api, user_id, " sale10 ")

        assert r.status_code == 200, r.text
        assert r.json() == {
            "subtotal": 1_000_000,
            "discount": 100_000,
            "shipping_fee": 150_000,
            "total": 1_050_000,
        }
    assert await used_count(session_factory, coupon_id) == 0


async def test_quote_free_shipping_uses_subtotal_before_discount(api, session_factory, catalog):
    v = await catalog.variant(price=5_000_000, stock=5)
    user_id = await buyer(session_factory, (v, 1))
    await add_coupon(session_factory)

    r = await quote(api, user_id, "SALE10")

    assert r.status_code == 200, r.text
    assert (r.json()["shipping_fee"], r.json()["total"]) == (0, 4_500_000)


async def test_quote_null_code_means_no_coupon(api, session_factory, catalog):
    v = await catalog.variant(price=500_000, stock=5)
    user_id = await buyer(session_factory, (v, 2))
    await add_coupon(session_factory)

    r = await quote(api, user_id, None)

    assert r.status_code == 200, r.text
    assert r.json()["discount"] == 0


@pytest.mark.parametrize(("coupon", "code", "status", "error"), UNUSABLE, ids=UNUSABLE_IDS)
async def test_quote_rejects_unusable_coupon(
    api, session_factory, catalog, coupon, code, status, error
):
    v = await catalog.variant(price=500_000, stock=5)
    user_id = await buyer(session_factory, (v, 2))
    if coupon is not None:
        await add_coupon(session_factory, **coupon)

    r = await quote(api, user_id, code)

    assert (r.status_code, r.json()["code"]) == (status, error)


@pytest.mark.parametrize("code", ["", "   ", "A" * 65], ids=["empty", "blank", "too_long"])
async def test_quote_rejects_malformed_code(api, session_factory, catalog, code):
    v = await catalog.variant(price=500_000, stock=5)
    user_id = await buyer(session_factory, (v, 2))

    r = await quote(api, user_id, code)

    assert (r.status_code, r.json()["code"]) == (422, "validation_error")
    assert r.json()["message"].startswith("coupon_code:")
