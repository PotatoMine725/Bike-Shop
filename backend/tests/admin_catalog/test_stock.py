import pytest

from tests.orders.conftest import CHECKOUT_BODY

from .conftest import auth, make_user
from .helpers import error

URL = "/api/admin/variants"


async def _patch(api, admin, variant_id: int, **changes):
    return await api.patch(f"{URL}/{variant_id}", json=changes, headers=admin)


async def _buy(api, factory, variant_id: int, quantity: int) -> None:
    user = auth(await make_user(factory))
    line = {"variant_id": variant_id, "quantity": quantity}
    assert (await api.post("/api/cart/items", json=line, headers=user)).status_code == 200
    r = await api.post("/api/orders/checkout", json=CHECKOUT_BODY, headers=user)
    assert r.status_code == 201, r.text


async def test_set_stock(api, admin, catalog):
    v = await catalog.variant(stock=10)

    r = await _patch(api, admin, v, stock=15, expected_stock=10)

    assert (r.status_code, r.json()["stock"]) == (200, 15)
    assert "expected_stock" not in r.json()
    assert await catalog.stock(v) == 15


async def test_sold_meanwhile_is_409(api, admin, session_factory, catalog):
    v = await catalog.variant(stock=10, price=1_000_000)
    await _buy(api, session_factory, v, 2)

    r = await _patch(api, admin, v, stock=15, expected_stock=10, price=2_000_000)

    assert error(r) == (409, "stock_changed")
    assert r.json()["message"] == "Tồn kho vừa đổi thành 8. Hãy tải lại rồi sửa."
    assert await catalog.stock(v) == 8
    r = await _patch(api, admin, v, stock=13, expected_stock=8)
    assert (r.json()["stock"], r.json()["price"]) == (13, 1_000_000)


@pytest.mark.parametrize(
    "changes",
    [
        {"stock": 15},
        {"expected_stock": 10},
        {"stock": None, "expected_stock": 10},
        {"stock": 15, "expected_stock": None},
        {"stock": -1, "expected_stock": 10},
        {"stock": 1_000_001, "expected_stock": 10},
        {"stock": 15, "expected_stock": 2**31},
    ],
)
async def test_invalid_stock_changes(api, admin, catalog, changes):
    v = await catalog.variant(stock=10)

    assert error(await _patch(api, admin, v, **changes)) == (422, "validation_error")
    assert await catalog.stock(v) == 10


async def test_stock_above_the_limit_can_be_lowered(api, admin, catalog):
    """Cancelled orders can push stock above what an admin may type."""
    v = await catalog.variant(stock=1_000_005)

    r = await _patch(api, admin, v, stock=1_000_000, expected_stock=1_000_005)

    assert (r.status_code, r.json()["stock"]) == (200, 1_000_000)


async def test_zero_stock(api, admin, session_factory, catalog):
    v = await catalog.variant(stock=10)
    user = auth(await make_user(session_factory))
    line = {"variant_id": v, "quantity": 1}
    assert (await api.post("/api/cart/items", json=line, headers=user)).status_code == 200

    assert (await _patch(api, admin, v, stock=0, expected_stock=10)).status_code == 200

    cart = (await api.get("/api/cart", headers=user)).json()
    assert [i["status"] for i in cart["items"]] == ["out_of_stock"]
    assert (await api.get("/api/products")).json()["items"][0]["in_stock"] is False
