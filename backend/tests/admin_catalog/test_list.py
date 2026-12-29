import unicodedata

import pytest
from sqlalchemy import text

from .conftest import add_category
from .helpers import error
from .test_detail import SUMMARY_KEYS

URL = "/api/admin/products"


async def _set(factory, product_id: int, **values) -> None:
    sets = ", ".join(f"{k} = :{k}" for k in values)
    async with factory() as s:
        await s.execute(
            text(f"UPDATE products SET {sets} WHERE id = :id"), values | {"id": product_id}
        )
        await s.commit()


async def _ids(api, admin, **params) -> list[int]:
    r = await api.get(URL, params=params, headers=admin)
    assert r.status_code == 200, r.text
    assert r.json()["total"] == len(r.json()["items"])
    return [item["id"] for item in r.json()["items"]]


async def test_lists_active_hidden_and_variantless(api, admin, catalog):
    active = await catalog.product()
    await catalog.variant(product_id=active, price=300, stock=1)
    await catalog.variant(product_id=active, price=200, stock=4)
    hidden = await catalog.product(is_active=False)
    await catalog.variant(product_id=hidden, price=500, stock=7)
    empty = await catalog.product(is_active=False)

    body = (await api.get(URL, headers=admin)).json()

    assert (body["page"], body["page_size"], body["total"]) == (1, 20, 3)
    assert set(body["items"][0]) == SUMMARY_KEYS
    assert {i["id"]: (i["min_price"], i["stock"], i["is_active"]) for i in body["items"]} == {
        active: (200, 5, True),
        hidden: (500, 7, False),
        empty: (0, 0, False),
    }
    public = (await api.get("/api/products")).json()
    assert [p["id"] for p in public["items"]] == [active]


async def test_newest_first(api, admin, session_factory, catalog):
    a, b, c = [await catalog.product() for _ in range(3)]
    async with session_factory() as s:
        await s.execute(text("UPDATE products SET created_at = '2026-12-01T00:00Z'"))
        await s.execute(
            text("UPDATE products SET created_at = '2026-12-02T00:00Z' WHERE id = :id"), {"id": a}
        )
        await s.commit()

    assert await _ids(api, admin) == [a, c, b]


@pytest.mark.parametrize(
    "q",
    ["xe dap", "XE ĐẠP", "  đạp  ", "dap-ro", unicodedata.normalize("NFD", "Đạp")],
)
async def test_search(api, admin, session_factory, catalog, q):
    wanted, _ = await catalog.product(), await catalog.product()
    await _set(session_factory, wanted, name="Xe đạp Rồng", slug="xe-dap-rong")

    assert await _ids(api, admin, q=q) == [wanted]


async def test_blank_search_is_ignored(api, admin, catalog):
    p = await catalog.product()

    assert await _ids(api, admin, q="   ") == [p]


@pytest.mark.parametrize("q", ["%", "_", "\\"])
async def test_search_is_literal(api, admin, session_factory, catalog, q):
    wanted, _ = await catalog.product(), await catalog.product()
    await _set(session_factory, wanted, name=f"Giảm 50{q} giá")

    assert await _ids(api, admin, q=q) == [wanted]


async def test_filters_combine(api, admin, session_factory, catalog):
    root = await add_category(session_factory, "phu-kien")
    child = await add_category(session_factory, "light", root)
    grandchild = await add_category(session_factory, "rear-light", child)
    other = await add_category(session_factory, "helmet")
    products = [await catalog.product(is_active=n != 0) for n in range(5)]
    hidden_child, in_root, in_grandchild, bike_type, elsewhere = products
    await _set(session_factory, hidden_child, category_id=child, type="accessory")
    await _set(session_factory, in_root, category_id=root, type="accessory")
    await _set(session_factory, in_grandchild, category_id=grandchild, type="accessory")
    await _set(session_factory, bike_type, category_id=child, type="bike")
    await _set(session_factory, elsewhere, category_id=other, type="accessory")

    in_tree = {hidden_child, in_root, in_grandchild, bike_type}
    assert set(await _ids(api, admin, category_id=root)) == in_tree
    assert set(await _ids(api, admin, category_id=grandchild)) == {in_grandchild}
    assert await _ids(
        api, admin, category_id=root, type="accessory", is_active="false", q="product"
    ) == [hidden_child]
    assert set(await _ids(api, admin, is_active="true")) == set(products) - {hidden_child}
    assert await _ids(api, admin, category_id=999) == []


async def test_category_cycle_does_not_hang(api, admin, session_factory, catalog):
    a = await add_category(session_factory, "a")
    b = await add_category(session_factory, "b", a)
    async with session_factory() as s:
        await s.execute(
            text("UPDATE categories SET parent_id = :b WHERE id = :a"), {"a": a, "b": b}
        )
        await s.commit()
    p = await catalog.product()
    await _set(session_factory, p, category_id=b)

    assert await _ids(api, admin, category_id=a) == [p]


async def test_paging(api, admin, catalog):
    ids = [await catalog.product() for _ in range(3)]

    body = (await api.get(URL, params={"page": 2, "page_size": 2}, headers=admin)).json()

    assert [i["id"] for i in body["items"]] == [ids[0]]
    assert (body["page"], body["page_size"], body["total"]) == (2, 2, 3)


@pytest.mark.parametrize(
    "query",
    [
        "page_size=101",
        "page=0",
        "page=10001",
        "type=car",
        "is_active=maybe",
        "category_id=9223372036854775808",
        "q=a%00b",
        "q=" + "a" * 201,
    ],
)
async def test_invalid_query_is_422(api, admin, query):
    assert error(await api.get(f"{URL}?{query}", headers=admin)) == (422, "validation_error")


async def test_query_count_is_constant(api, admin, catalog, queries):
    counts = []
    for new_products in (1, 4):
        for _ in range(new_products):
            await catalog.variant()
        queries.count = 0
        await _ids(api, admin)
        counts.append(queries.count)

    assert counts[0] == counts[1]
