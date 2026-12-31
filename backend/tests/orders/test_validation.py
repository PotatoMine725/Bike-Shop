"""Invalid checkout input → 422 in the common `{code, message}` shape; nothing is created.
Amounts and lines are never taken from the client (AC5, AC13)."""

import pytest
from sqlalchemy import text

from .conftest import ADDRESS, CHECKOUT_BODY, auth, count, make_user, put_line

URL = "/api/orders/checkout"


@pytest.fixture
async def buyer(session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=5)
    await put_line(session_factory, user_id, v, 1)
    return user_id


async def _assert_422(api, session_factory, user_id, body, field):
    r = await api.post(URL, json=body, headers=auth(user_id))
    assert r.status_code == 422, r.text
    assert r.json()["code"] == "validation_error"
    assert r.json()["message"].startswith(f"{field}:"), r.json()
    assert await count(session_factory, "orders") == 0


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("price", 1),
        ("total", 1),
        ("subtotal", 1),
        ("items", [{"variant_id": 1, "quantity": 1}]),
        ("discount", 1),
    ],
)
async def test_client_amounts_rejected(api, session_factory, buyer, field, value):
    await _assert_422(api, session_factory, buyer, {**CHECKOUT_BODY, field: value}, field)


async def test_unknown_address_field_rejected(api, session_factory, buyer):
    body = {**CHECKOUT_BODY, "shipping_address": {**ADDRESS, "lat": 10.7}}
    await _assert_422(api, session_factory, buyer, body, "shipping_address.lat")


def _address(**changes):
    address = {**ADDRESS, **changes}
    return {**CHECKOUT_BODY, "shipping_address": {k: v for k, v in address.items() if v != ...}}


@pytest.mark.parametrize(
    ("body", "field"),
    [
        ({**CHECKOUT_BODY, "contact_email": "an.nguyen"}, "contact_email"),
        ({**CHECKOUT_BODY, "contact_email": "an@example"}, "contact_email"),
        ({**CHECKOUT_BODY, "contact_email": "a b@example.com"}, "contact_email"),
        ({**CHECKOUT_BODY, "contact_email": "a,b@example.com"}, "contact_email"),
        ({**CHECKOUT_BODY, "contact_email": "a..b@example.com"}, "contact_email"),
        ({**CHECKOUT_BODY, "contact_email": "bảo@example.com"}, "contact_email"),
        ({**CHECKOUT_BODY, "contact_email": "a@" + "b" * 250 + ".com"}, "contact_email"),
        ({"shipping_address": ADDRESS}, "contact_email"),
        ({"contact_email": "a@example.com"}, "shipping_address"),
        (_address(phone="12345"), "shipping_address.phone"),
        (_address(phone="0901234"), "shipping_address.phone"),
        (_address(phone="09012345678901"), "shipping_address.phone"),
        (_address(phone="1901234567"), "shipping_address.phone"),
        (_address(recipient=...), "shipping_address.recipient"),
        (_address(recipient="   "), "shipping_address.recipient"),
        (_address(recipient="x" * 101), "shipping_address.recipient"),
        (_address(line=...), "shipping_address.line"),
        (_address(line="x" * 256), "shipping_address.line"),
        (_address(ward=...), "shipping_address.ward"),
        (_address(ward=""), "shipping_address.ward"),
        (_address(district="x" * 101), "shipping_address.district"),
        (_address(province=...), "shipping_address.province"),
        ({**CHECKOUT_BODY, "note": "x" * 501}, "note"),
        ({**CHECKOUT_BODY, "note": "a\x00b"}, "note"),
        (_address(recipient="a\x00b"), "shipping_address.recipient"),
        (_address(line="a\x00b"), "shipping_address.line"),
        (_address(ward="a\x00b"), "shipping_address.ward"),
        (_address(district="a\x00b"), "shipping_address.district"),
        (_address(province="a\x00b"), "shipping_address.province"),
    ],
)
async def test_invalid_contact_and_address(api, session_factory, buyer, body, field):
    await _assert_422(api, session_factory, buyer, body, field)


async def test_nul_changes_nothing(api, session_factory, buyer):
    async def stock_and_cart():
        async with session_factory() as db:
            stock = await db.execute(text("SELECT id, stock FROM product_variants ORDER BY id"))
            cart = await db.execute(text("SELECT variant_id, quantity FROM cart_items"))
            return stock.all(), cart.all()

    before = await stock_and_cart()

    await _assert_422(api, session_factory, buyer, {**CHECKOUT_BODY, "note": "a\x00b"}, "note")

    assert await stock_and_cart() == before


async def test_vietnamese_and_newlines_are_kept(api, session_factory, buyer):
    address = {
        **ADDRESS,
        "recipient": "Đặng Thị Bưởi",
        "line": "Số 12, ngõ Chợ Cũ",
        "ward": "Phường Bến Nghé",
        "province": "Thừa Thiên Huế",
    }
    note = "Gọi trước khi giao\nCổng sau"
    body = {**CHECKOUT_BODY, "shipping_address": address, "note": note}

    r = await api.post(URL, json=body, headers=auth(buyer))

    assert r.status_code == 201, r.text
    assert r.json()["note"] == note
    assert {k: r.json()["shipping_address"][k] for k in address} == address


async def test_valid_variants_accepted(api, session_factory, buyer):
    body = {
        "contact_email": "  an@example.vn ",
        "shipping_address": {
            **ADDRESS,
            "recipient": "  Nguyễn Văn An  ",
            "phone": "+84901234567",
            "district": "Quận 1",
        },
        "note": "x" * 500,
    }
    body["shipping_address"].pop("district")

    r = await api.post(URL, json=body, headers=auth(buyer))

    assert r.status_code == 201, r.text
    assert r.json()["contact_email"] == "an@example.vn"
    assert r.json()["shipping_address"]["recipient"] == "Nguyễn Văn An"
    assert r.json()["shipping_address"]["phone"] == "+84901234567"
    assert r.json()["shipping_address"]["district"] is None


@pytest.mark.parametrize(
    ("phone", "stored"),
    [
        ("0901 234 567", "0901234567"),
        ("0901.234.567", "0901234567"),
        ("0901-234-567", "0901234567"),
        ("+84 901 234 567", "+84901234567"),
    ],
)
async def test_phone_separators_are_removed(api, session_factory, buyer, phone, stored):
    r = await api.post(URL, json=_address(phone=phone), headers=auth(buyer))

    assert r.status_code == 201, r.text
    assert r.json()["shipping_address"]["phone"] == stored
    async with session_factory() as s:
        saved = await s.scalar(text("SELECT shipping_address->>'phone' FROM orders"))
    assert saved == stored


async def test_phone_with_letters_still_rejected(api, session_factory, buyer):
    await _assert_422(
        api, session_factory, buyer, _address(phone="0901 234 56a"), "shipping_address.phone"
    )
