"""What the shop's admins do with orders (#66). Status changes still go through `OrderService`."""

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
from app.modules.orders.service import ORDER_NOT_FOUND, OrderService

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


def _wrong_move(current: str, target: str) -> ApiError:
    if current == target:
        return _bad_transition(f'Đơn đã ở trạng thái "{STATUS_LABELS[current]}".')
    return _bad_transition(
        f'Không thể chuyển đơn từ "{STATUS_LABELS[current]}" sang "{STATUS_LABELS[target]}".'
    )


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
