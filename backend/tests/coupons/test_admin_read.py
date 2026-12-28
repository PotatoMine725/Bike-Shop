"""`GET /api/admin/coupons` and `GET /api/admin/coupons/{id}` (AC17, AC18)."""

import pytest

from .conftest import add_coupon

URL = "/api/admin/coupons"
NOT_FOUND = {"code": "coupon_not_found", "message": "Không tìm thấy mã giảm giá."}


async def codes(api, admin, **params) -> list[str]:
    r = await api.get(URL, params=params, headers=admin)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["total"] == len(body["items"])
    return [item["code"] for item in body["items"]]


async def test_list_pagination_newest_first(api, admin, session_factory):
    for n in range(1, 26):
        await add_coupon(session_factory, code=f"CODE{n:02d}")

    first = (await api.get(URL, headers=admin)).json()
    second = (await api.get(URL, params={"page": 2}, headers=admin)).json()

    assert (first["page"], first["page_size"], first["total"]) == (1, 20, 25)
    assert [c["code"] for c in first["items"]] == [f"CODE{n:02d}" for n in range(25, 5, -1)]
    assert (second["page"], second["total"]) == (2, 25)
    assert [c["code"] for c in second["items"]] == [f"CODE{n:02d}" for n in range(5, 0, -1)]


async def test_list_search(api, admin, session_factory):
    for code in ("TET2027", "A_B1", "AXB1"):
        await add_coupon(session_factory, code=code)

    assert await codes(api, admin, q=" tet ") == ["TET2027"]
    assert await codes(api, admin, q="_") == ["A_B1"]
    assert await codes(api, admin, q="  ") == ["AXB1", "A_B1", "TET2027"]
    for impossible in ("%", "\x00", "tết"):
        assert await codes(api, admin, q=impossible) == []


@pytest.mark.parametrize(
    "params",
    [{"page": 0}, {"page": 10_001}, {"page_size": 0}, {"page_size": 101}, {"q": "A" * 201}],
)
async def test_list_invalid_paging_422(api, admin, params):
    r = await api.get(URL, params=params, headers=admin)

    assert (r.status_code, r.json()["code"]) == (422, "validation_error")


async def test_get_returns_coupon(api, admin, session_factory):
    coupon_id = await add_coupon(session_factory, max_uses=5, used_count=2)

    r = await api.get(f"{URL}/{coupon_id}", headers=admin)

    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["id"], body["code"], body["max_uses"], body["used_count"]) == (
        coupon_id,
        "SALE10",
        5,
        2,
    )


async def test_get_missing_404(api, admin):
    r = await api.get(f"{URL}/999", headers=admin)

    assert (r.status_code, r.json()) == (404, NOT_FOUND)


@pytest.mark.parametrize("bad", [0, 2**63])
async def test_get_id_out_of_bigint_range_422(api, admin, bad):
    r = await api.get(f"{URL}/{bad}", headers=admin)

    assert (r.status_code, r.json()["code"]) == (422, "validation_error")
