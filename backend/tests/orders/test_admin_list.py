"""`GET /api/admin/orders` (#66, AC43)."""

import unicodedata
from datetime import datetime

import pytest

from .admin_helpers import admin_api, make_admin  # noqa: F401
from .conftest import ADDRESS, auth, insert_order, make_user

ITEM_KEYS = {
    "id",
    "code",
    "created_at",
    "status",
    "payment_status",
    "total",
    "contact_email",
    "recipient",
}
URL = "/api/admin/orders"


def at(iso: str) -> datetime:
    return datetime.fromisoformat(iso)


@pytest.fixture
async def admin(session_factory) -> dict[str, str]:
    return auth(await make_admin(session_factory))


async def _order(session_factory, code: str, **kwargs) -> int:
    """One customer per order: a customer can only have one order waiting for payment."""
    user_id = await make_user(session_factory)
    kwargs.setdefault("address", ADDRESS)
    return await insert_order(session_factory, user_id, code=code, **kwargs)


async def _codes(admin_api, admin, **params) -> list[str]:  # noqa: F811
    r = await admin_api.get(URL, params=params, headers=admin)
    assert r.status_code == 200, r.text
    return [i["code"] for i in r.json()["items"]]


async def test_items_and_order(admin_api, session_factory, admin):  # noqa: F811
    await _order(session_factory, "BK-OLD", created_at=at("2026-12-01T10:00:00+07:00"))
    await _order(session_factory, "BK-TIE-1", created_at=at("2026-12-02T10:00:00+07:00"))
    last = await _order(session_factory, "BK-TIE-2", created_at=at("2026-12-02T10:00:00+07:00"))

    r = await admin_api.get(URL, headers=admin)

    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["page"], body["page_size"], body["total"]) == (1, 20, 3)
    assert [i["code"] for i in body["items"]] == ["BK-TIE-2", "BK-TIE-1", "BK-OLD"]
    first = body["items"][0]
    assert set(first) == ITEM_KEYS
    assert (first["id"], first["recipient"], first["contact_email"]) == (
        last,
        "Nguyễn Văn An",
        "a@example.com",
    )


@pytest.mark.parametrize(
    "q",
    [
        "2612-00",
        "KHACH.HANG",
        "nguyen van an",
        "NGUYỄN",
        "  an  ",
        unicodedata.normalize("NFD", "Nguyễn"),
    ],
)
async def test_search(admin_api, session_factory, admin, q):  # noqa: F811
    await _order(session_factory, "BK2612-0042", contact_email="khach.hang@example.com")
    await _order(
        session_factory,
        "BK0000-9999",
        contact_email="b@example.com",
        address={**ADDRESS, "recipient": "Lê Bình"},
    )

    assert await _codes(admin_api, admin, q=q) == ["BK2612-0042"]


@pytest.mark.parametrize("q", ["%", "_"])
async def test_search_wildcards_are_literal(admin_api, session_factory, admin, q):  # noqa: F811
    await _order(session_factory, "BK2612-0042")

    assert await _codes(admin_api, admin, q=q) == []


async def test_blank_search_does_not_filter(admin_api, session_factory, admin):  # noqa: F811
    await _order(session_factory, "BK2612-0042")

    assert await _codes(admin_api, admin, q="   ") == ["BK2612-0042"]


async def test_filter_by_status(admin_api, session_factory, admin):  # noqa: F811
    await _order(session_factory, "BK-PAID", status="paid")
    await _order(session_factory, "BK-WAIT")

    r = await admin_api.get(URL, params={"status": "paid"}, headers=admin)

    assert (r.json()["total"], [i["code"] for i in r.json()["items"]]) == (1, ["BK-PAID"])


async def test_dates_are_vietnam_days_and_inclusive(admin_api, session_factory, admin):  # noqa: F811
    await _order(session_factory, "BK-FIRST", created_at=at("2026-12-31T00:00:00+07:00"))
    await _order(session_factory, "BK-LATE", created_at=at("2026-12-31T23:30:00+07:00"))
    await _order(session_factory, "BK-NEXT", created_at=at("2027-01-01T00:00:00+07:00"))

    assert await _codes(admin_api, admin, date_to="2026-12-31") == ["BK-LATE", "BK-FIRST"]
    assert await _codes(admin_api, admin, date_from="2026-12-31") == [
        "BK-NEXT",
        "BK-LATE",
        "BK-FIRST",
    ]
    assert await _codes(admin_api, admin, date_from="2027-01-01") == ["BK-NEXT"]


async def test_date_to_max_is_accepted(admin_api, session_factory, admin):  # noqa: F811
    await _order(session_factory, "BK2612-0042")

    assert await _codes(admin_api, admin, date_to="9999-12-31") == ["BK2612-0042"]


async def test_paging(admin_api, session_factory, admin):  # noqa: F811
    for n in range(3):
        await _order(session_factory, f"BK-{n}")

    second = await admin_api.get(URL, params={"page": 2, "page_size": 2}, headers=admin)
    ninth = await admin_api.get(URL, params={"page": 9, "page_size": 2}, headers=admin)

    assert (len(second.json()["items"]), second.json()["total"]) == (1, 3)
    assert (ninth.json()["items"], ninth.json()["total"]) == ([], 3)


async def test_payment_status_is_the_stored_value(admin_api, session_factory, admin):  # noqa: F811
    await _order(session_factory, "BK2612-0042", payment_status="review")

    r = await admin_api.get(URL, headers=admin)

    assert r.json()["items"][0]["payment_status"] == "review"


@pytest.mark.parametrize(
    "params",
    [
        {"status": "all"},
        {"date_from": ""},
        {"date_from": "31/12/2026"},
        {"page": 0},
        {"page_size": 101},
        {"q": "x" * 201},
        {"q": "a\x00b"},  # PostgreSQL text cannot hold a NUL
        {"date_from": "2026-12-02", "date_to": "2026-12-01"},
    ],
)
async def test_bad_params_are_422(admin_api, admin, params):  # noqa: F811
    r = await admin_api.get(URL, params=params, headers=admin)

    assert r.status_code == 422, r.text
    assert r.json()["code"] == "validation_error"
