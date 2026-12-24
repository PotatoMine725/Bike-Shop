import uuid
from collections.abc import Sequence

from sqlalchemy import Row
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.cart.repository import CartRepository
from app.modules.chatbot.errors import ApiError
from app.modules.orders.pricing import OrderAmounts, PricedLine, price_order, variant_label
from app.modules.orders.repository import OrderRepository
from app.modules.orders.schemas import (
    CheckoutIn,
    HistoryOut,
    OrderItemOut,
    OrderOut,
    PaymentOut,
    QuoteOut,
    ShippingAddress,
)

ORDER_NOT_FOUND = ApiError(404, "order_not_found", "Không tìm thấy đơn hàng.")


CART_EMPTY = ApiError(409, "cart_empty", "Giỏ hàng đang trống.")


def _check_lines(lines: list[tuple[int, int]], variants: dict[int, Row]) -> None:
    """Every line must be on sale and in stock (checked in cart order)."""
    for variant_id, quantity in lines:
        v = variants.get(variant_id)
        if v is None or not v.is_active:
            name = f'Sản phẩm "{v.product_name}"' if v is not None else "Một sản phẩm trong giỏ"
            raise ApiError(409, "product_unavailable", f"{name} đã ngừng bán.")
        if v.stock < quantity:
            left = "đã hết hàng." if v.stock == 0 else f"chỉ còn {v.stock}."
            raise ApiError(409, "insufficient_stock", f'Sản phẩm "{v.product_name}" {left}')


def _priced(lines: list[tuple[int, int]], variants: dict[int, Row]) -> OrderAmounts:
    _check_lines(lines, variants)
    return price_order(
        [
            PricedLine(
                unit_price=variants[v].price, quantity=q, product_type=variants[v].product_type
            )
            for v, q in lines
        ]
    )


class OrderService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = OrderRepository(session)

    async def change_status(
        self,
        order_id: int,
        from_statuses: Sequence[str],
        to_status: str,
        changed_by: str | None,
    ) -> bool:
        """The only way an order changes status. Changes it only if it is currently in
        `from_statuses`, records the change in `order_status_history` and returns True;
        otherwise changes nothing and returns False.

        Side effects of a change (returning stock...) must run only when this returns True:
        webhook, job and customer may race, and the order row lock lets exactly one of them
        win. Runs in the caller's transaction; the caller commits.
        """
        current = await self.repo.lock_status(order_id)
        if current is None or current not in from_statuses:
            return False
        await self.repo.set_status(order_id, to_status)
        await self.repo.add_history(order_id, current, to_status, changed_by)
        return True

    async def cancel_order(self, order_id: int, changed_by: str | None) -> bool:
        """Cancels an order waiting for payment: returns its stock (once) and cancels the
        payment. False if the order was not `pending_payment`. The caller commits."""
        if not await self.change_status(order_id, ["pending_payment"], "cancelled", changed_by):
            return False
        await self.repo.add_stock(await self.repo.item_quantities(order_id))
        await self.repo.set_payment_status(order_id, "cancelled")
        return True

    async def quote(self, user_id: str) -> QuoteOut:
        """Amounts of the current cart, computed exactly like checkout. Locks and writes
        nothing, so the figures may differ from a checkout made later."""
        cart_id = await self.repo.find_cart(user_id)
        lines = await self.repo.cart_quantities(cart_id) if cart_id is not None else []
        if not lines:
            raise CART_EMPTY
        variants = await self.repo.get_variants(sorted(v for v, _ in lines))
        amounts = _priced(lines, variants)
        return QuoteOut(
            subtotal=amounts.subtotal,
            discount=amounts.discount,
            shipping_fee=amounts.shipping_fee,
            total=amounts.total,
        )

    async def checkout(self, user_id: str, data: CheckoutIn) -> OrderOut:
        """Creates a `pending_payment` order from the user's cart and holds its stock.

        Prices come from the DB, never from the client. The cart is left as it is: it is only
        trimmed once the order is paid (#64).
        """
        # Lock order: the cart first (same lock as every cart write, so a double submit runs
        # one after the other and an edit in progress finishes first), then the variants by
        # ascending id. lock_cart creates a missing cart; the rollback on error removes it.
        cart_id = await CartRepository(self.session).lock_cart(user_id)
        # The partial UNIQUE index is the last guard; this gives the customer a useful message.
        pending = await self.repo.find_pending_code(user_id)
        if pending is not None:
            raise ApiError(
                409,
                "pending_order_exists",
                f"Bạn có đơn {pending} đang chờ thanh toán. Hãy thanh toán hoặc huỷ đơn đó trước.",
            )
        lines = await self.repo.cart_quantities(cart_id)
        if not lines:
            raise CART_EMPTY
        variants = await self.repo.get_variants(sorted(v for v, _ in lines), lock=True)
        amounts = _priced(lines, variants)

        await self.repo.add_stock({v: -q for v, q in lines})
        order_id, month = await self.repo.next_order_id()
        await self.repo.insert_order(
            {
                "id": order_id,
                "code": f"BK{month}-{order_id:04d}",
                "user_id": user_id,
                "status": "pending_payment",
                "subtotal": amounts.subtotal,
                "discount": amounts.discount,
                "shipping_fee": amounts.shipping_fee,
                "total": amounts.total,
                "contact_email": data.contact_email,
                "shipping_address": data.shipping_address.model_dump(),
                "note": data.note,
            }
        )
        await self.repo.insert_items(
            [
                {
                    "order_id": order_id,
                    "variant_id": v,
                    "sku": variants[v].sku,
                    "product_name": variants[v].product_name,
                    "variant_label": variant_label(variants[v].attributes),
                    "unit_price": variants[v].price,
                    "quantity": q,
                }
                for v, q in lines
            ]
        )
        # Creation is not a change of status, but it is recorded the same way.
        await self.repo.add_history(order_id, None, "pending_payment", user_id)
        await self.repo.insert_payment(
            {
                "order_id": order_id,
                "provider": "stripe",
                "amount": amounts.total,
                "currency": "vnd",
                "status": "pending",
                "idempotency_key": uuid.uuid4(),
            }
        )
        await self.session.commit()
        return await self.get_detail(order_id)

    async def get_detail(self, order_id: int) -> OrderOut:
        order = await self.repo.get_order(order_id)
        if order is None:
            raise ORDER_NOT_FOUND
        payment = await self.repo.get_payment(order_id)
        return OrderOut(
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
                OrderItemOut(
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
                HistoryOut(
                    from_status=h.from_status, to_status=h.to_status, created_at=h.created_at
                )
                for h in await self.repo.list_history(order_id)
            ],
            # The Checkout Session (and its URL) is created by #63.
            payment=PaymentOut(
                status=payment.status, checkout_url=payment.checkout_url, paid_at=payment.paid_at
            ),
        )
