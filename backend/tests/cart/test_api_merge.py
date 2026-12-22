import pytest

from .conftest import auth, cart_rows, make_user, put_line


async def merge(api, user_id, lines):
    items = [{"variant_id": v, "quantity": q} for v, q in lines]
    return await api.post("/api/cart/merge", json={"items": items}, headers=auth(user_id))


def quantities(body) -> dict[int, int]:
    return {i["variant_id"]: i["quantity"] for i in body["cart"]["items"]}


async def test_merge_takes_larger_quantity(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    a, b, c = [await catalog.variant(stock=10) for _ in range(3)]
    await put_line(session_factory, user_id, a, 2)
    await put_line(session_factory, user_id, b, 4)

    r = await merge(api, user_id, [(a, 5), (b, 1), (c, 1)])

    assert r.status_code == 200
    assert quantities(r.json()) == {a: 5, b: 4, c: 1}
    assert r.json()["adjustments"] == []
    assert r.json()["cart"]["total_quantity"] == 10


async def test_merge_twice_same_result(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    a, b = [await catalog.variant(stock=10) for _ in range(2)]
    await put_line(session_factory, user_id, a, 2)
    lines = [(a, 5), (b, 3)]

    first = await merge(api, user_id, lines)
    second = await merge(api, user_id, lines)

    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()
    assert quantities(second.json()) == {a: 5, b: 3}


async def test_merge_empty_items(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant()
    await put_line(session_factory, user_id, v, 2)

    r = await merge(api, user_id, [])

    assert r.status_code == 200
    assert quantities(r.json()) == {v: 2}
    assert r.json()["adjustments"] == []
    assert await cart_rows(session_factory) == [(user_id, v, 2)]


async def test_merge_sums_duplicate_lines_in_body(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=10)

    r = await merge(api, user_id, [(v, 2), (v, 1)])

    assert r.status_code == 200
    assert quantities(r.json()) == {v: 3}


@pytest.mark.parametrize(
    "headers", [{}, {"Authorization": "Bearer not-a-token"}], ids=["missing", "invalid"]
)
async def test_merge_requires_login(api, session_factory, catalog, headers):
    v = await catalog.variant()
    r = await api.post(
        "/api/cart/merge", json={"items": [{"variant_id": v, "quantity": 1}]}, headers=headers
    )
    assert r.status_code == 401
    assert await cart_rows(session_factory) == []
