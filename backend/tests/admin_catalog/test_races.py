"""Concurrent admin writes. Every request has its own DB connection, so they truly run in
parallel. Lock order: product, then variants by ascending id."""

from tests.orders.conftest import count
from tests.orders.test_concurrency import _gather, _outcome

PRODUCTS = "/api/admin/products"


async def test_two_creates_with_one_slug(api, admin, session_factory, new_product):
    for n in range(5):
        body = new_product | {"slug": f"slug-{n}"}

        results = await _gather(*(api.post(PRODUCTS, json=body, headers=admin) for _ in range(2)))

        assert sorted(map(_outcome, results), key=str) == [
            (201, None),
            (409, "product_slug_taken"),
        ]
    assert await count(session_factory, "products") == 5
