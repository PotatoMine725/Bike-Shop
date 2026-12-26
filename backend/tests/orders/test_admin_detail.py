"""`GET /api/admin/orders/{id}` (#66, AC44)."""

import pytest
from sqlalchemy import text

from .admin_helpers import admin_api, make_admin  # noqa: F401
from .conftest import ADDRESS, auth, insert_order, make_user

ORDER_KEYS = {
    "id",
    "user",
    "code",
    "status",
    "created_at",
    "expires_at",
    "subtotal",
    "discount",
    "shipping_fee",
    "total",
    "contact_email",
    "shipping_address",
    "note",
    "items",
    "history",
    "payment",
}
PAYMENT_KEYS = {
    "status",
    "review_reason",
    "stripe_payment_intent_id",
    "stripe_refund_id",
    "paid_at",
    "refunded_at",
}


async def test_detail_has_customer_payment_and_history(admin_api, session_factory):  # noqa: F811
    admin = await make_admin(session_factory, "boss")
    customer = await make_user(session_factory, "khach")
    order_id = await insert_order(
        session_factory,
        customer,
        status="paid",
        payment_status="paid",
        address=ADDRESS,
        items=[(None, 2)],
    )
    async with session_factory() as s:
        for from_status, to_status, changed_by, age in (
            ("pending_payment", "paid", None, 2),
            ("paid", "processing", admin, 1),
        ):
            await s.execute(
                text(
                    "INSERT INTO order_status_history "
                    "(order_id, from_status, to_status, changed_by, created_at) "
                    "VALUES (:o, :f, :t, :c, now() - :age * interval '1 hour')"
                ),
                {"o": order_id, "f": from_status, "t": to_status, "c": changed_by, "age": age},
            )
        await s.commit()

    r = await admin_api.get(f"/api/admin/orders/{order_id}", headers=auth(admin))

    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == ORDER_KEYS
    assert body["id"] == order_id
    assert body["user"] == {"id": customer, "username": "khach", "email": None}
    assert set(body["payment"]) == PAYMENT_KEYS
    assert body["payment"]["status"] == "paid"
    assert [h["changed_by"] for h in body["history"]] == [None, "boss"]
    assert isinstance(body["items"][0]["id"], int)
    assert body["items"][0]["line_total"] == 2000


async def test_unknown_id_is_404(admin_api, session_factory):  # noqa: F811
    admin = await make_admin(session_factory)

    r = await admin_api.get("/api/admin/orders/999", headers=auth(admin))

    assert r.status_code == 404
    assert r.json()["code"] == "order_not_found"


@pytest.mark.parametrize("bad", ["abc", "0", "9223372036854775808"])
async def test_bad_id_is_422(admin_api, session_factory, bad):  # noqa: F811
    admin = await make_admin(session_factory)

    r = await admin_api.get(f"/api/admin/orders/{bad}", headers=auth(admin))

    assert r.status_code == 422
    assert r.json()["code"] == "validation_error"
