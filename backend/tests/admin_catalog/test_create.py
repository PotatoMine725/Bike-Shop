import json

import pytest

from tests.orders.conftest import count

from .conftest import add_category
from .helpers import error

URL = "/api/admin/products"


async def test_create_defaults(api, admin, new_product):
    r = await api.post(URL, json=new_product | {"name": "  Xe đạp road A  "}, headers=admin)

    assert r.status_code == 201, r.text
    body = r.json()
    assert {k: body[k] for k in new_product} == new_product
    assert (body["is_active"], body["min_price"], body["stock"]) == (False, 0, 0)
    assert (body["description"], body["specs"], body["variants"]) == ("", {}, [])
    assert (await api.get(f"{URL}/{body['id']}", headers=admin)).json() == body


async def test_slug_taken_is_409(api, admin, session_factory, new_product):
    assert (await api.post(URL, json=new_product, headers=admin)).status_code == 201

    r = await api.post(URL, json=new_product | {"name": "Other"}, headers=admin)

    assert error(r) == (409, "product_slug_taken")
    assert await count(session_factory, "products") == 1


@pytest.mark.parametrize(
    "slug", ["", "Xe-Dap", "xe dap", "-xe", "xe-", "xe--dap", "xe_dap", "xe-đạp", "a" * 201]
)
async def test_invalid_slug_is_422(api, admin, new_product, slug):
    r = await api.post(URL, json=new_product | {"slug": slug}, headers=admin)

    assert error(r) == (422, "validation_error")


async def test_unknown_or_mismatched_references(api, admin, session_factory, new_product):
    light = await add_category(
        session_factory, "light", await add_category(session_factory, "phu-kien")
    )
    for change, code in (
        ({"category_id": 999}, "category_not_found"),
        ({"brand_id": 999}, "brand_not_found"),
        ({"category_id": light}, "category_type_mismatch"),
        ({"type": "part"}, "category_type_mismatch"),
    ):
        r = await api.post(URL, json=new_product | change, headers=admin)
        assert error(r) == (422, code), change
    assert await count(session_factory, "products") == 0


async def test_unknown_root_takes_any_type(api, admin, session_factory, new_product):
    other = await add_category(session_factory, "khac")

    r = await api.post(
        URL, json=new_product | {"category_id": other, "type": "part"}, headers=admin
    )

    assert r.status_code == 201, r.text


async def test_active_without_variants_is_409(api, admin, session_factory, new_product):
    r = await api.post(URL, json=new_product | {"is_active": True}, headers=admin)

    assert error(r) == (409, "product_has_no_variants")
    assert await count(session_factory, "products") == 0


@pytest.mark.parametrize(
    "change",
    [
        {"color": "red"},
        {"min_price": 1},
        {"stock": 1},
        {"name": "   "},
        {"name": "a" * 201},
        {"name": "a\x00b"},
        {"description": "a" * 20_001},
        {"specs": {str(n): "x" for n in range(51)}},
        {"specs": {"a": {"b": "c"}}},
        {"specs": {"a": None}},
        {"specs": {"a": [1]}},
        {"specs": {"a": "x" * 501}},
        {"specs": {"a": "1" * 501}},
        {"specs": {"k" * 101: "x"}},
        {"specs": {"": "x"}},
        {"specs": {"a\x00": "x"}},
        {"specs": {"a": ["x\x00"]}},
        {"category_id": 2**63},
    ],
    ids=lambda change: str(change)[:30],
)
async def test_rejected_bodies(api, admin, session_factory, new_product, change):
    r = await api.post(URL, json=new_product | change, headers=admin)

    assert error(r) == (422, "validation_error")
    assert await count(session_factory, "products") == 0


@pytest.mark.parametrize("number", ["NaN", "Infinity", "1e999"])
async def test_non_finite_spec_is_422(api, admin, new_product, number):
    raw = json.dumps(new_product | {"specs": {"a": 0}}).replace('"a": 0', f'"a": {number}')

    r = await api.post(URL, content=raw, headers=admin | {"Content-Type": "application/json"})

    assert error(r) == (422, "validation_error")


async def test_specs_types_are_kept(api, admin, new_product):
    specs = {"a": True, "b": 1, "c": 1.5, "d": "1", "e": ["x", "y"]}

    r = await api.post(URL, json=new_product | {"specs": specs}, headers=admin)

    assert r.status_code == 201, r.text
    got = r.json()["specs"]
    assert got == specs
    assert {k: type(v) for k, v in got.items()} == {k: type(v) for k, v in specs.items()}
