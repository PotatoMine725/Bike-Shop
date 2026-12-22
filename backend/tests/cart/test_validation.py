import pytest

from .conftest import auth, cart_rows, make_user, put_line

TOO_BIG = 2**63
BAD_QUANTITIES = [0, -1, 100, "abc", None]


def assert_validation_error(r, field: str) -> None:
    assert r.status_code == 422
    body = r.json()
    assert body["code"] == "validation_error"
    assert body["message"].startswith(f"{field}: "), body


@pytest.fixture
async def user(session_factory) -> str:
    return await make_user(session_factory)


@pytest.mark.parametrize("quantity", BAD_QUANTITIES)
async def test_invalid_quantity_on_add(api, session_factory, user, quantity):
    body = {"variant_id": 1}
    if quantity is not None:
        body["quantity"] = quantity
    r = await api.post("/api/cart/items", json=body, headers=auth(user))
    assert_validation_error(r, "quantity")
    assert await cart_rows(session_factory) == []


@pytest.mark.parametrize("quantity", BAD_QUANTITIES)
async def test_invalid_quantity_on_patch(api, session_factory, catalog, user, quantity):
    item = await put_line(session_factory, user, await catalog.variant(), 2)
    body = {} if quantity is None else {"quantity": quantity}
    r = await api.patch(f"/api/cart/items/{item}", json=body, headers=auth(user))
    assert_validation_error(r, "quantity")


@pytest.mark.parametrize("quantity", BAD_QUANTITIES)
async def test_invalid_quantity_on_merge(api, user, quantity):
    line = {"variant_id": 1}
    if quantity is not None:
        line["quantity"] = quantity
    r = await api.post("/api/cart/merge", json={"items": [line]}, headers=auth(user))
    assert_validation_error(r, "items.0.quantity")


@pytest.mark.parametrize("variant_id", [0, -1, TOO_BIG])
async def test_invalid_variant_id_in_body(api, user, variant_id):
    r = await api.post(
        "/api/cart/items", json={"variant_id": variant_id, "quantity": 1}, headers=auth(user)
    )
    assert_validation_error(r, "variant_id")
    r = await api.post(
        "/api/cart/merge",
        json={"items": [{"variant_id": variant_id, "quantity": 1}]},
        headers=auth(user),
    )
    assert_validation_error(r, "items.0.variant_id")


@pytest.mark.parametrize("item_id", [0, -1, TOO_BIG, "abc"])
async def test_invalid_item_id_in_url(api, user, item_id):
    r = await api.patch(f"/api/cart/items/{item_id}", json={"quantity": 1}, headers=auth(user))
    assert_validation_error(r, "item_id")
    r = await api.delete(f"/api/cart/items/{item_id}", headers=auth(user))
    assert_validation_error(r, "item_id")


async def test_merge_more_than_100_items(api, user):
    items = [{"variant_id": i, "quantity": 1} for i in range(1, 102)]
    r = await api.post("/api/cart/merge", json={"items": items}, headers=auth(user))
    assert_validation_error(r, "items")


async def test_merge_100_items_is_accepted(api, user):
    items = [{"variant_id": i, "quantity": 1} for i in range(1, 101)]
    r = await api.post("/api/cart/merge", json={"items": items}, headers=auth(user))
    assert r.status_code == 200
    assert len(r.json()["adjustments"]) == 100


async def test_missing_items_on_merge(api, user):
    r = await api.post("/api/cart/merge", json={}, headers=auth(user))
    assert_validation_error(r, "items")
