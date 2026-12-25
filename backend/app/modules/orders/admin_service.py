"""What the shop's admins do with orders (#66). Status changes still go through `OrderService`."""

import logging
from collections.abc import Callable

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.chatbot.errors import ApiError
from app.modules.orders.repository import AdminOrderFilters, OrderRepository
from app.modules.orders.schemas import (
    AdminHistoryOut,
    AdminOrderItemOut,
    AdminOrderListOut,
    AdminOrderOut,
    AdminOrderSummaryOut,
    AdminPaymentOut,
    AdminUserOut,
    ShippingAddress,
)
from app.modules.orders.service import ORDER_NOT_FOUND, PAYMENT_PROVIDER_ERROR, OrderService
from app.modules.payments.deps import PAYMENT_NOT_CONFIGURED
from app.modules.payments.provider import PaymentProvider, PaymentProviderError

log = logging.getLogger(__name__)

STATUS_LABELS = {
    "pending_payment": "Chờ thanh toán",
    "paid": "Đã thanh toán",
    "processing": "Đang xử lý",
    "shipping": "Đang giao",
    "delivered": "Đã giao",
    "cancelled": "Đã huỷ",
    "refunding": "Đang hoàn tiền",
    "refunded": "Đã hoàn tiền",
}
# The status each delivery move starts from.
MOVES = {"processing": "paid", "shipping": "processing", "delivered": "shipping"}


def _bad_transition(message: str) -> ApiError:
    return ApiError(409, "invalid_status_transition", message)


REFUND_HINT = "Đơn đã thanh toán, hãy dùng chức năng hoàn tiền."
PAID_MISMATCH = "Khách đã trả tiền nhưng số liệu không khớp, hãy kiểm tra trên Stripe Dashboard."


def _wrong_move(current: str, target: str) -> ApiError:
    if current == target:
        return _bad_transition(f'Đơn đã ở trạng thái "{STATUS_LABELS[current]}".')
    return _bad_transition(
        f'Không thể chuyển đơn từ "{STATUS_LABELS[current]}" sang "{STATUS_LABELS[target]}".'
    )


def _cannot_cancel(current: str) -> ApiError:
    error = _wrong_move(current, "cancelled")
    if current in ("paid", "processing"):
        return _bad_transition(f"{error.message} {REFUND_HINT}")
    return error


class AdminOrderService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = OrderRepository(session)

    async def move(self, order_id: int, to_status: str, admin_id: str) -> AdminOrderOut:
        """A delivery move. The order row lock lets one of two admins win."""
        orders = OrderService(self.session)
        if not await orders.change_status(order_id, [MOVES[to_status]], to_status, admin_id):
            current = await self.repo.get_status(order_id)
            if current is None:
                raise ORDER_NOT_FOUND
            raise _wrong_move(current, to_status)
        await self.session.commit()
        return await self.get(order_id)

    async def cancel(
        self,
        order_id: int,
        provider: PaymentProvider | None,
        admin_id: str,
        on_paid: Callable[[int], None],
    ) -> AdminOrderOut:
        """Cancels an order waiting for payment, closing its Checkout Session first. If the
        customer has paid meanwhile, the order becomes `paid` (`on_paid` is then called) and
        the cancel is refused."""
        current = await self.repo.get_status(order_id)
        if current is None:
            raise ORDER_NOT_FOUND
        if current != "pending_payment":
            raise _cannot_cancel(current)
        try:
            completed = await OrderService(self.session).close_and_cancel(
                order_id, provider, admin_id, on_paid
            )
        except PaymentProviderError as e:
            if e.kind == "NotConfigured":
                raise PAYMENT_NOT_CONFIGURED from None
            # Only safe fields: the provider's message may echo the customer's email.
            log.warning(
                "order %s: could not close its session: %s (Stripe request %s)",
                order_id,
                e.kind,
                e.request_id,
            )
            raise PAYMENT_PROVIDER_ERROR from None
        current = await self.repo.get_status(order_id)
        if completed is not None:
            raise _bad_transition(REFUND_HINT if current == "paid" else PAID_MISMATCH)
        if current != "cancelled":
            raise _cannot_cancel(current)
        # `close_and_cancel` also returns None when someone else cancelled first. The system
        # doing it (the `expired` webhook our own call set off) is still what the admin wanted.
        if await self.repo.cancelled_by(order_id) not in (admin_id, None):
            raise _wrong_move(current, "cancelled")
        return await self.get(order_id)

    async def list(
        self, filters: AdminOrderFilters, page: int, page_size: int
    ) -> AdminOrderListOut:
        rows, total = await self.repo.list_all(filters, (page - 1) * page_size, page_size)
        return AdminOrderListOut(
            items=[AdminOrderSummaryOut(**r._mapping) for r in rows],
            page=page,
            page_size=page_size,
            total=total,
        )

    async def get(self, order_id: int) -> AdminOrderOut:
        order = await self.repo.get_order(order_id)
        if order is None:
            raise ORDER_NOT_FOUND
        payment = await self.repo.get_payment(order_id)
        user = await self.repo.get_user(order.user_id)
        return AdminOrderOut(
            id=order.id,
            user=AdminUserOut(id=user.id, username=user.username, email=user.email),
            code=order.code,
            status=order.status,
            created_at=order.created_at,
            expires_at=order.expires_at,
            subtotal=order.subtotal,
            discount=order.discount,
            shipping_fee=order.shipping_fee,
            total=order.total,
            contact_email=order.contact_email,
            shipping_address=ShippingAddress(**order.shipping_address),
            note=order.note,
            items=[
                AdminOrderItemOut(
                    id=i.id,
                    variant_id=i.variant_id,
                    sku=i.sku,
                    product_name=i.product_name,
                    variant_label=i.variant_label,
                    unit_price=i.unit_price,
                    quantity=i.quantity,
                    line_total=i.unit_price * i.quantity,
                )
                for i in await self.repo.list_items(order_id)
            ],
            history=[
                AdminHistoryOut(
                    from_status=h.from_status,
                    to_status=h.to_status,
                    created_at=h.created_at,
                    changed_by=h.changed_by,
                )
                for h in await self.repo.list_history_with_names(order_id)
            ],
            payment=AdminPaymentOut(
                status=payment.status,
                review_reason=payment.review_reason,
                stripe_payment_intent_id=payment.stripe_payment_intent_id,
                stripe_refund_id=payment.stripe_refund_id,
                paid_at=payment.paid_at,
                refunded_at=payment.refunded_at,
            ),
        )
