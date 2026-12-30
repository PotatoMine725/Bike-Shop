import logging
import uuid
from collections.abc import Awaitable, Callable, Sequence
from datetime import UTC, datetime

from sqlalchemy import Row
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.cart.repository import CartRepository
from app.modules.chatbot.errors import ApiError
from app.modules.coupons.service import (
    AppliedCoupon,
    quote_coupon,
    redeem_coupon,
    release_coupon,
)
from app.modules.orders.pricing import (
    OrderAmounts,
    PricedLine,
    price_order,
    subtotal_of,
    variant_label,
)
from app.modules.orders.repository import OrderRepository
from app.modules.orders.schemas import (
    CheckoutIn,
    HistoryOut,
    OrderItemOut,
    OrderListOut,
    OrderOut,
    OrderSummaryOut,
    PaymentOut,
    QuoteOut,
    ShippingAddress,
)
from app.modules.payments.provider import (
    CheckoutRequest,
    CheckoutSession,
    PaidSession,
    PaymentProvider,
    PaymentProviderError,
    close_session,
    paid_session,
)

log = logging.getLogger(__name__)

ORDER_NOT_FOUND = ApiError(404, "order_not_found", "Không tìm thấy đơn hàng.")


CART_EMPTY = ApiError(409, "cart_empty", "Giỏ hàng đang trống.")
PAYMENT_PROVIDER_ERROR = ApiError(
    502, "payment_provider_error", "Cổng thanh toán đang gặp sự cố, vui lòng thử lại sau."
)
ORDER_NOT_CANCELLABLE = ApiError(
    409,
    "order_not_cancellable",
    "Chỉ huỷ được đơn đang chờ thanh toán. Đơn đã thanh toán, vui lòng liên hệ cửa hàng.",
)
ORDER_ALREADY_PAID = ApiError(
    409,
    "order_already_paid",
    "Đơn hàng đã được thanh toán, không huỷ được.",
)


ORDER_CANCELLED = ApiError(409, "order_cancelled", "Đơn hàng đã bị huỷ, vui lòng đặt lại.")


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


def _priced_lines(lines: list[tuple[int, int]], variants: dict[int, Row]) -> list[PricedLine]:
    _check_lines(lines, variants)
    return [
        PricedLine(unit_price=variants[v].price, quantity=q, product_type=variants[v].product_type)
        for v, q in lines
    ]


# quote_coupon (reads only) or redeem_coupon (holds a use).
UseCoupon = Callable[..., Awaitable[AppliedCoupon]]


def _mismatch(order_id: int, total: int, paid: PaidSession) -> str | None:
    """Why a completed session cannot mark this order paid; None if it can."""
    if paid.payment_status != "paid":
        return "payment_status_mismatch"
    if paid.currency != "vnd":
        return "currency_mismatch"
    if paid.amount_total != total:
        return "amount_mismatch"
    if paid.order_id != str(order_id):
        return "order_mismatch"
    return None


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
        """Cancels an order waiting for payment: returns its stock and its coupon use (once) and
        cancels the payment. False if the order was not `pending_payment`. The caller commits."""
        if not await self.change_status(order_id, ["pending_payment"], "cancelled", changed_by):
            return False
        await self.repo.add_stock(await self.repo.item_quantities(order_id))
        # After the variants: the coupon row is always locked last.
        coupon_id = await self.repo.get_coupon_id(order_id)
        if coupon_id is not None:
            await release_coupon(self.session, coupon_id)
        await self.repo.set_payment_status(order_id, "cancelled")
        return True

    async def mark_paid(
        self, order_id: int, paid: PaidSession, changed_by: str | None = None
    ) -> bool:
        """Applies a completed Checkout Session to its order. True if the order has just
        become `paid` (the caller queues the `order_paid` mail after commit).

        A session whose figures do not match the order, or a payment for an order already
        cancelled (and restocked), is never applied: the payment goes to `review` for a person
        to check on the Stripe dashboard. Runs in the caller's transaction; the caller commits.
        """
        order = await self.repo.get_order(order_id)
        # Lock order: the cart, then the order (in change_status / lock_status).
        cart_id = await self.repo.lock_existing_cart(order.user_id)
        reason = _mismatch(order.id, order.total, paid)
        if reason is not None:
            if await self.repo.lock_status(order_id) in ("pending_payment", "cancelled"):
                await self.repo.set_payment_review(order_id, reason)
            log.error("order %s: session %s not applied (%s)", order_id, paid.session_id, reason)
            return False
        if not await self.change_status(order_id, ["pending_payment"], "paid", changed_by):
            if await self.repo.lock_status(order_id) == "cancelled":
                # Paid too late: the stock is back on sale. Never resurrect the order.
                await self.repo.set_payment_review(order_id, "paid_after_cancel")
                log.error("order %s: paid after it was cancelled", order_id)
            return False
        await self.repo.set_payment_paid(order_id, paid.payment_intent_id)
        if cart_id is not None:
            await self.repo.remove_from_cart(cart_id, await self.repo.item_quantities(order_id))
        return True

    async def close_and_cancel(
        self,
        order_id: int,
        provider: PaymentProvider | None,
        changed_by: str | None,
        on_paid: Callable[[int], None],
    ) -> CheckoutSession | None:
        """Cancels an order waiting for payment, first making sure it can no longer be paid.

        If the customer has paid already (the webhook is late or lost), nothing is cancelled:
        the session goes through `mark_paid` and is returned. Otherwise returns None; the order
        is then cancelled, unless it had stopped waiting for payment meanwhile.

        `on_paid(order_id)` is called once, after commit, if this call made the order `paid`: the
        caller queues the `order_paid` mail there, without blocking its event loop.

        Raises PaymentProviderError, leaving the order as it is, if the session cannot be
        closed. Commits; no transaction is open while the provider is called.
        """
        session_id = await self.repo.get_checkout_session_id(order_id)
        if session_id is None:
            # Checkout may be saving one right now. It does so under the order row lock, so
            # look again while holding it, and cancel in the same transaction.
            await self.repo.lock_status(order_id)
            session_id = await self.repo.get_checkout_session_id(order_id)
        if session_id is not None:
            await self.session.commit()
            if provider is None:
                raise PaymentProviderError("no payment provider configured", kind="NotConfigured")
            session = await close_session(provider, session_id)
            if session.status == "complete":
                paid_now = await self.mark_paid(order_id, paid_session(session))
                await self.session.commit()
                if paid_now:
                    on_paid(order_id)
                return session
        await self.cancel_order(order_id, changed_by)
        await self.session.commit()
        return None

    async def list_overdue(
        self, limit: int = 50, after: tuple[datetime, int] | None = None
    ) -> list[tuple[datetime, int]]:
        """Orders the expiry job should settle now, as (expires_at, id)."""
        return await self.repo.list_overdue(limit, after)

    async def in_review(self, order_id: int) -> bool:
        """True if the order's payment waits for a person."""
        return await self.repo.get_payment_status(order_id) == "review"

    async def cancel_own(
        self,
        user_id: str,
        code: str,
        provider: PaymentProvider,
        on_paid: Callable[[int], None],
    ) -> OrderOut:
        """The customer cancels their unpaid order. Also succeeds if the `expired` webhook or
        the expiry job cancels it while this request is running."""
        order_id = await self.repo.find_own_order(user_id, code)
        if order_id is None:
            raise ORDER_NOT_FOUND
        if await self.repo.get_status(order_id) != "pending_payment":
            raise ORDER_NOT_CANCELLABLE
        try:
            completed = await self.close_and_cancel(order_id, provider, user_id, on_paid)
        except PaymentProviderError as e:
            # Only safe fields: the provider's message may echo the customer's email.
            log.warning(
                "order %s: could not close its session: %s (Stripe request %s)",
                order_id,
                e.kind,
                e.request_id,
            )
            raise PAYMENT_PROVIDER_ERROR from None
        if completed is not None:
            paid = completed.payment_status == "paid"
            raise ORDER_ALREADY_PAID if paid else ORDER_NOT_CANCELLABLE
        order = await self.get_detail(order_id)
        if order.status != "cancelled":
            raise ORDER_NOT_CANCELLABLE
        return order

    async def _price(
        self,
        lines: list[tuple[int, int]],
        variants: dict[int, Row],
        coupon_code: str | None,
        use_coupon: UseCoupon,
    ) -> tuple[OrderAmounts, int | None]:
        """The amounts of these cart lines and the id of the coupon applied, for both quote and
        checkout. The coupon is judged after the lines, and before the minimum total."""
        priced = _priced_lines(lines, variants)
        if coupon_code is None:
            return price_order(priced), None
        applied = await use_coupon(
            self.session, code=coupon_code, subtotal=subtotal_of(priced), now=datetime.now(UTC)
        )
        return price_order(priced, discount=applied.discount), applied.coupon_id

    async def quote(self, user_id: str, coupon_code: str | None = None) -> QuoteOut:
        """Amounts of the current cart, computed exactly like checkout. Locks and writes
        nothing, so the figures may differ from a checkout made later."""
        cart_id = await self.repo.find_cart(user_id)
        lines = await self.repo.cart_quantities(cart_id) if cart_id is not None else []
        if not lines:
            raise CART_EMPTY
        variants = await self.repo.get_variants(sorted(v for v, _ in lines))
        amounts, _ = await self._price(lines, variants, coupon_code, quote_coupon)
        return QuoteOut(
            subtotal=amounts.subtotal,
            discount=amounts.discount,
            shipping_fee=amounts.shipping_fee,
            total=amounts.total,
        )

    async def checkout(
        self, user_id: str, data: CheckoutIn, provider: PaymentProvider, frontend_url: str
    ) -> OrderOut:
        """Creates a `pending_payment` order from the user's cart, holds its stock, then opens
        its Stripe Checkout Session.

        Prices come from the DB, never from the client. The cart is left as it is: it is only
        trimmed once the order is paid (#64). Stripe is called only after the order commits, with
        no transaction open, so no lock is held while waiting for it. If the session cannot be
        created, the order is cancelled (stock returned) and the customer can order again. If the
        order was cancelled while the session was being created, the session is closed and no
        payment link is given out.
        """
        order_id = await self._create_order(user_id, data)
        request = await self._checkout_request(order_id, frontend_url)
        try:
            session = await provider.create_session(request)
        except PaymentProviderError as e:
            # Only safe fields: the provider's message may echo the customer's email.
            log.error(
                "Checkout Session failed for order %s: %s (Stripe request %s); order cancelled",
                order_id,
                e.kind,
                e.request_id,
            )
            # Stripe may still have created a session (timeout), but nobody has its URL, so
            # nobody can pay it; it expires on its own.
            await self.cancel_order(order_id, changed_by=None)
            await self.session.commit()
            raise PAYMENT_PROVIDER_ERROR from e
        # Under the order row lock: a cancel either sees the session or has already happened.
        if await self.repo.lock_status(order_id) != "pending_payment":
            await self.session.commit()
            await self._close_unused_session(order_id, provider, session.id)
            raise ORDER_CANCELLED
        await self.repo.set_checkout_session(order_id, session.id, session.url)
        await self.session.commit()
        return await self.get_detail(order_id)

    async def _close_unused_session(
        self, order_id: int, provider: PaymentProvider, session_id: str
    ) -> None:
        """Closes a session whose order was cancelled before it could be saved. Nobody has its
        URL and it expires on its own, so a failure is only logged."""
        try:
            await close_session(provider, session_id)
        except PaymentProviderError as e:
            log.error(
                "order %s: cancelled, but its session %s could not be closed: %s "
                "(Stripe request %s)",
                order_id,
                session_id,
                e.kind,
                e.request_id,
            )

    async def _checkout_request(self, order_id: int, frontend_url: str) -> CheckoutRequest:
        """What Stripe needs, read after the order committed. Ends the read transaction."""
        order = await self.repo.get_order(order_id)
        payment = await self.repo.get_payment(order_id)
        items = await self.repo.list_items(order_id)
        await self.session.commit()
        lines = (
            f"{i.product_name} ({i.variant_label}) x {i.quantity}"
            if i.variant_label
            else f"{i.product_name} x {i.quantity}"
            for i in items
        )
        return CheckoutRequest(
            order_id=order.id,
            order_code=order.code,
            amount=order.total,
            description=", ".join(lines),
            customer_email=order.contact_email,
            expires_at=order.expires_at,
            success_url=f"{frontend_url}/checkout/success?code={order.code}",
            cancel_url=f"{frontend_url}/checkout/cancel?code={order.code}",
            idempotency_key=str(payment.idempotency_key),
        )

    async def _create_order(self, user_id: str, data: CheckoutIn) -> int:
        """Transaction 1 of checkout: locks, checks, takes the stock and creates the order, its
        items, first history row and pending payment. Commits; returns the order id."""
        # Lock order: the cart first (same lock as every cart write, so a double submit runs
        # one after the other and an edit in progress finishes first), then the variants by
        # ascending id, then the coupon. lock_cart creates a missing cart; the rollback on error
        # removes it, along with the coupon use and the stock.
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
        amounts, coupon_id = await self._price(lines, variants, data.coupon_code, redeem_coupon)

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
                "coupon_id": coupon_id,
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
        return order_id

    async def get_own(self, user_id: str, code: str) -> OrderOut:
        """The user's order by code, any case. Someone else's order looks missing (404)."""
        order_id = await self.repo.find_own_order(user_id, code)
        if order_id is None:
            raise ORDER_NOT_FOUND
        return await self.get_detail(order_id)

    async def list_own(
        self, user_id: str, status: str | None, page: int, page_size: int
    ) -> OrderListOut:
        rows, total = await self.repo.list_own_orders(
            user_id, status, (page - 1) * page_size, page_size
        )
        return OrderListOut(
            items=[
                OrderSummaryOut(
                    code=r.code,
                    status=r.status,
                    total=r.total,
                    item_count=r.item_count,
                    created_at=r.created_at,
                )
                for r in rows
            ],
            page=page,
            page_size=page_size,
            total=total,
        )

    async def get_detail(self, order_id: int) -> OrderOut:
        order = await self.repo.get_order(order_id)
        if order is None:
            raise ORDER_NOT_FOUND
        payment = await self.repo.get_payment(order_id)
        # The payment page is offered only while the order can still be paid.
        payable = order.status == "pending_payment" and order.expires_at > datetime.now(UTC)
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
            payment=PaymentOut(
                status=payment.status,
                checkout_url=payment.checkout_url if payable else None,
                paid_at=payment.paid_at,
            ),
        )
