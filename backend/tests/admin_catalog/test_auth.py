"""Every admin endpoint checks the role before it reads the body or the data."""

import pytest

from .conftest import auth, make_user
from .helpers import snapshot

ENDPOINTS = [
    ("GET", "/api/admin/categories"),
    ("GET", "/api/admin/products"),
    ("GET", "/api/admin/products/1"),
    ("POST", "/api/admin/products"),
    ("PATCH", "/api/admin/products/1"),
    ("DELETE", "/api/admin/products/1"),
    ("POST", "/api/admin/variants"),
    ("PATCH", "/api/admin/variants/1"),
    ("DELETE", "/api/admin/variants/1"),
    ("POST", "/api/admin/uploads"),
    ("PUT", "/api/admin/products/1/images"),
]


@pytest.mark.parametrize(("method", "path"), ENDPOINTS)
async def test_no_token_is_401(api, method, path):
    r = await api.request(method, path, json={})

    assert (r.status_code, r.json()["code"]) == (401, "unauthorized")


@pytest.mark.parametrize(("method", "path"), ENDPOINTS)
async def test_customer_is_403(api, session_factory, catalog, method, path):
    assert await catalog.variant(product_id=await catalog.product()) == 1
    before = await snapshot(session_factory)

    r = await api.request(method, path, json={}, headers=auth(await make_user(session_factory)))

    assert (r.status_code, r.json()["code"]) == (403, "forbidden")
    assert await snapshot(session_factory) == before
