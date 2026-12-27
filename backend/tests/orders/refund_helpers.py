"""Paid orders and reads for the refund tests (#67)."""

from dataclasses import dataclass

from sqlalchemy import text

from app.modules.orders.service import OrderService
from app.modules.payments.provider import PaidSession

from .conftest import CHECKOUT_BODY, auth, fetch_all, make_user, put_line

TOTAL = 1_150_000  # 2 x 500_000 + shipping; also what FakePaymentProvider says was charged


@dataclass(frozen=True)
class PaidOrder:
    id: int
    code: str
    variant: int
    intent: str


async def paid_order(api, factory, catalog, *, status: str = "paid") -> PaidOrder:
    """An order made by checkout for 2 of a variant with 5 in stock, then paid; `status`
    may move it on to `processing`."""
    user_id = await make_user(factory)
    variant = await catalog.variant(price=500_000, stock=5)
    await put_line(factory, user_id, variant, 2)
    r = await api.post("/api/orders/checkout", json=CHECKOUT_BODY, headers=auth(user_id))
    assert r.status_code == 201, r.text
    code = r.json()["code"]
    async with factory() as s:
        order_id, session_id = (
            await s.execute(
                text(
                    "SELECT o.id, p.stripe_session_id FROM orders o "
                    "JOIN payments p ON p.order_id = o.id WHERE o.code = :c"
                ),
                {"c": code},
            )
        ).one()
        intent = f"pi_{order_id}"
        service = OrderService(s)
        paid = PaidSession(session_id, "paid", TOTAL, "vnd", str(order_id), intent)
        assert await service.mark_paid(order_id, paid)
        if status != "paid":
            assert await service.change_status(order_id, ["paid"], status, None)
        await s.commit()
    return PaidOrder(order_id, code, variant, intent)


def refund(api, admin_id: str, order_id: int):
    return api.post(f"/api/admin/orders/{order_id}/refund", headers=auth(admin_id))


async def refund_state(factory, order_id: int) -> tuple:
    """(order status, payment status, review_reason, stripe_refund_id, has a refund key,
    refunded_at is set)."""
    [row] = await fetch_all(
        factory,
        "SELECT o.status, p.status, p.review_reason, p.stripe_refund_id, "
        "p.refund_idempotency_key IS NOT NULL, p.refunded_at IS NOT NULL "
        "FROM orders o JOIN payments p ON p.order_id = o.id WHERE o.id = :o",
        o=order_id,
    )
    return row


async def refund_key(factory, order_id: int) -> str | None:
    [(key,)] = await fetch_all(
        factory,
        "SELECT refund_idempotency_key::text FROM payments WHERE order_id = :o",
        o=order_id,
    )
    return key


async def moves(factory, order_id: int) -> list[tuple[str, str]]:
    """The status changes since the order was paid."""
    rows = await fetch_all(
        factory,
        "SELECT from_status, to_status FROM order_status_history WHERE order_id = :o ORDER BY id",
        o=order_id,
    )
    return [r for r in rows if r[0] is not None and r != ("pending_payment", "paid")]
