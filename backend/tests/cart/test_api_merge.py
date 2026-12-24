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


async def test_merge_reports_adjustments(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    normal = await catalog.variant(stock=10)
    over_stock = await catalog.variant(stock=3)
    over_limit = await catalog.variant(stock=500)
    empty = await catalog.variant(stock=0)
    hidden = await catalog.variant(stock=10, is_active=False)
    missing = 999_999

    r = await merge(
        api,
        user_id,
        [
            (missing, 1),
            (hidden, 2),
            (empty, 1),
            (over_limit, 60),
            (over_limit, 60),
            (over_stock, 5),
            (normal, 2),
        ],
    )

    assert r.status_code == 200
    assert quantities(r.json()) == {over_stock: 3, over_limit: 99, normal: 2}
    assert r.json()["adjustments"] == sorted(
        [
            {"variant_id": over_stock, "requested": 5, "quantity": 3, "reason": "quantity_reduced"},
            {
                "variant_id": over_limit,
                "requested": 120,
                "quantity": 99,
                "reason": "quantity_reduced",
            },
            {"variant_id": empty, "requested": 1, "quantity": 0, "reason": "out_of_stock"},
            {"variant_id": hidden, "requested": 2, "quantity": 0, "reason": "unavailable"},
            {"variant_id": missing, "requested": 1, "quantity": 0, "reason": "unavailable"},
        ],
        key=lambda a: a["variant_id"],
    )
    rows = await cart_rows(session_factory)
    assert all(q > 0 for _, _, q in rows)
    assert {v for _, v, _ in rows} == {over_stock, over_limit, normal}


async def test_merge_never_lowers_existing_line(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=3)
    await put_line(session_factory, user_id, v, 5)

    r = await merge(api, user_id, [(v, 2)])

    assert r.status_code == 200
    assert quantities(r.json()) == {v: 5}
    assert r.json()["adjustments"] == []


async def test_merge_keeps_existing_line_of_hidden_product(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=10)
    await put_line(session_factory, user_id, v, 1)
    await catalog.hide_product_of(v)

    r = await merge(api, user_id, [(v, 4)])

    assert quantities(r.json()) == {v: 1}
    assert r.json()["adjustments"] == [
        {"variant_id": v, "requested": 4, "quantity": 1, "reason": "unavailable"}
    ]


async def test_merge_adjustments_same_on_retry(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    short = await catalog.variant(stock=2)
    body = [(short, 5), (999_999, 1)]

    first = await merge(api, user_id, body)
    second = await merge(api, user_id, body)

    assert first.json() == second.json()
    assert len(second.json()["adjustments"]) == 2


async def test_merge_does_not_change_stock(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=3)
    await merge(api, user_id, [(v, 5)])
    assert await catalog.stock(v) == 3
