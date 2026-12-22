import pytest

from .conftest import auth, cart_rows, make_user

EMPTY = {"items": [], "total_quantity": 0, "subtotal": 0}


async def test_get_empty_cart_creates_no_row(api, session_factory):
    user_id = await make_user(session_factory)
    r = await api.get("/api/cart", headers=auth(user_id))
    assert r.status_code == 200
    assert r.json() == EMPTY
    assert await cart_rows(session_factory) == []


@pytest.mark.parametrize(
    "headers", [{}, {"Authorization": "Bearer not-a-token"}], ids=["missing", "invalid"]
)
async def test_get_requires_login(api, session_factory, headers):
    r = await api.get("/api/cart", headers=headers)
    assert r.status_code == 401
    assert await cart_rows(session_factory) == []
