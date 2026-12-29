from datetime import UTC, datetime, timedelta

import pytest

from .conftest import add_coupon, auth, make_user, used_count

URL = "/api/coupons/validate"
NOT_FOUND = {"code": "coupon_not_found", "message": "Mã giảm giá không tồn tại."}


@pytest.fixture
async def customer(session_factory) -> dict[str, str]:
    return auth(await make_user(session_factory))


async def _validate(api, headers, code: str = "SALE10", subtotal: int = 1_000_000):
    return await api.post(URL, json={"code": code, "subtotal": subtotal}, headers=headers)


async def test_validate_returns_quote(api, session_factory, customer):
    await add_coupon(session_factory)

    response = await _validate(api, customer, " sale10 ", 38_500_000)

    assert response.status_code == 200
    assert response.json() == {
        "code": "SALE10",
        "type": "percent",
        "value": 10,
        "subtotal": 38_500_000,
        "discount": 3_850_000,
        "subtotal_after_discount": 34_650_000,
    }


async def test_validate_requires_login(api, session_factory):
    await add_coupon(session_factory)

    response = await api.post(URL, json={"code": "SALE10", "subtotal": 1_000_000})

    assert response.status_code == 401


async def test_validate_does_not_consume_use(api, session_factory, customer):
    coupon_id = await add_coupon(session_factory, max_uses=1)

    for _ in range(3):
        assert (await _validate(api, customer)).status_code == 200

    assert await used_count(session_factory, coupon_id) == 0


@pytest.mark.parametrize("code", ["NOPE10", "!!", "SALE\u0000", "OFF10"])
async def test_unusable_codes_look_the_same(api, session_factory, customer, code):
    await add_coupon(session_factory, code="OFF10", is_active=False)

    response = await _validate(api, customer, code)

    assert (response.status_code, response.json()) == (404, NOT_FOUND)


@pytest.mark.parametrize(
    ("overrides", "status", "error"),
    [
        ({"starts_at": timedelta(days=1)}, 400, "coupon_not_started"),
        ({"expires_at": timedelta(days=-1)}, 400, "coupon_expired"),
        ({"max_uses": 1, "used_count": 1}, 409, "coupon_exhausted"),
        ({"min_order": 5_000_000}, 400, "coupon_min_order_not_met"),
    ],
)
async def test_rejections_map_to_http(api, session_factory, customer, overrides, status, error):
    now = datetime.now(UTC)
    await add_coupon(
        session_factory,
        **{k: now + v if isinstance(v, timedelta) else v for k, v in overrides.items()},
    )

    response = await _validate(api, customer)

    assert (response.status_code, response.json()["code"]) == (status, error)


@pytest.mark.parametrize(
    ("body", "field"),
    [
        ({"subtotal": 1000}, "code"),
        ({"code": "", "subtotal": 1000}, "code"),
        ({"code": "A" * 65, "subtotal": 1000}, "code"),
        ({"code": "SALE10", "subtotal": 1000, "discount": 1000}, "discount"),
        ({"code": "SALE10", "subtotal": 0}, "subtotal"),
        ({"code": "SALE10", "subtotal": -1}, "subtotal"),
        ({"code": "SALE10", "subtotal": 1.5}, "subtotal"),
        ({"code": "SALE10", "subtotal": 10**12 + 1}, "subtotal"),
    ],
)
async def test_invalid_body_returns_common_error_shape(api, customer, body, field):
    response = await api.post(URL, json=body, headers=customer)

    assert response.status_code == 422
    assert set(response.json()) == {"code", "message"}
    assert response.json()["code"] == "validation_error"
    assert response.json()["message"].startswith(f"{field}: ")
