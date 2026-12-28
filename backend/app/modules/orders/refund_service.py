"""Full refunds through Stripe (#67). `refunding` covers the time Stripe has not answered yet;
status changes go through `OrderService`, which also locks the order row."""

import logging
import uuid
from collections.abc import Callable
from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.chatbot.errors import ApiError
from app.modules.orders.admin_service import AdminOrderService
from app.modules.orders.repository import OrderRepository
from app.modules.orders.schemas import AdminOrderOut
from app.modules.orders.service import ORDER_NOT_FOUND, PAYMENT_PROVIDER_ERROR, OrderService
from app.modules.payments.provider import PaymentProvider, PaymentProviderError, Refund

log = logging.getLogger(__name__)

ORDER_NOT_REFUNDABLE = ApiError(
    409, "order_not_refundable", "Chỉ hoàn tiền được đơn đã thanh toán và chưa giao."
)
REFUNDABLE = ("paid", "processing")
# Stripe has the refund but has not moved the money yet; the webhook will say how it ends.
UNDECIDED = ("pending", "requires_action", None)
# The refund will never pay.
DEAD = ("failed", "canceled")
ALREADY_REFUNDED = "charge_already_refunded"


@dataclass(frozen=True)
class Attempt:
    """One try at refunding an order; `key` is its Stripe idempotency key."""

    order_id: int
    order_code: str
    payment_intent_id: str
    key: str

    def metadata(self) -> dict[str, str]:
        return {
            "order_id": str(self.order_id),
            "order_code": self.order_code,
            "refund_key": self.key,
        }


class RefundService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = OrderRepository(session)

    async def refund_order(
        self,
        order_id: int,
        admin_id: str,
        provider: PaymentProvider,
        on_refunded: Callable[[int], None],
    ) -> AdminOrderOut:
        """Refunds everything the customer paid. No transaction is open while Stripe is called.

        A refund Stripe already has is used instead of making a second one. If Stripe does not
        answer, the order stays `refunding` and calling this again carries on with the same key.

        `on_refunded(order_id)` is called once, after commit, if this call made the order
        `refunded`: the caller queues the mail there.
        """
        attempt = await self.start(order_id, admin_id)
        try:
            refund = await self._find_or_create(attempt, admin_id, provider)
        except PaymentProviderError as e:
            # Only safe fields: the provider's message may echo request data.
            log.warning(
                "order %s: refund failed: %s %s (Stripe request %s)",
                order_id,
                e.kind,
                e.code,
                e.request_id,
            )
            raise PAYMENT_PROVIDER_ERROR from None
        await self._apply(attempt, refund, admin_id, on_refunded)
        return await AdminOrderService(self.session).get(order_id)

    async def _find_or_create(
        self, attempt: Attempt, admin_id: str, provider: PaymentProvider
    ) -> Refund:
        """The refund to apply: one Stripe has already, else a new one."""
        found = await self._find(attempt, admin_id, provider)
        if found is not None:
            return found
        try:
            return await provider.create_refund(
                attempt.payment_intent_id, attempt.metadata(), attempt.key
            )
        except PaymentProviderError as e:
            if e.code == ALREADY_REFUNDED:
                # Refunded since we looked. Never go back to `paid`: the money may be gone.
                found = await self._find(attempt, admin_id, provider)
                if found is not None:
                    return found
            elif e.rejected:
                await self.revert(attempt.order_id, attempt.key, None, admin_id)
                await self.session.commit()
            raise

    async def _find(
        self, attempt: Attempt, admin_id: str, provider: PaymentProvider
    ) -> Refund | None:
        """An existing refund of the whole payment, ours or made on the Dashboard; None if
        there is none. Raises if this attempt's refund already failed, or if only a part was
        refunded."""
        refunds = await provider.list_refunds(attempt.payment_intent_id)
        for refund in refunds:
            if refund.status in DEAD and refund.metadata.get("refund_key") == attempt.key:
                # We missed its webhook. Stripe would replay the old answer for this key.
                await self.revert(attempt.order_id, attempt.key, refund.id, admin_id)
                await self.session.commit()
                raise PAYMENT_PROVIDER_ERROR
        live = [r for r in refunds if r.status not in DEAD]
        if not live:
            return None
        amount = (await self.repo.get_refund_state(attempt.order_id)).amount
        await self.session.commit()
        for refund in live:
            if refund.amount == amount:
                return refund
        # A refund without `amount` would pay back the rest: a person has to decide.
        if await self.revert(attempt.order_id, attempt.key, None, admin_id):
            await self.repo.set_payment_review(attempt.order_id, "refund_mismatch")
            log.error("order %s: partly refunded outside the shop", attempt.order_id)
        await self.session.commit()
        raise ORDER_NOT_REFUNDABLE

    async def apply_event(self, order_id: int, refund: Refund) -> bool:
        """Applies what a webhook says about a refund of this order's payment. True if the
        order has just become `refunded`. Calls no one; the caller commits."""
        status = await self.repo.lock_status(order_id)
        state = await self.repo.get_refund_state(order_id)
        key = state.refund_idempotency_key and str(state.refund_idempotency_key)
        refund_key = refund.metadata.get("refund_key")
        known = refund.id == state.stripe_refund_id
        if refund.status in DEAD:
            if status == "refunding" and (known or refund_key == key):
                await self.revert(order_id, key, refund.id, None)
            elif status == "refunded" and known:
                # The stock is back on sale and the customer was told: a person has to act.
                await self.repo.set_payment_review(order_id, "refund_failed_after_refunded")
                log.error("order %s: refund %s failed after it succeeded", order_id, refund.id)
        elif refund.amount != state.amount:
            await self.repo.set_payment_review(order_id, "refund_mismatch")
            log.error("order %s: refund %s is not for the whole payment", order_id, refund.id)
        elif status == "refunding":
            if refund_key is not None and refund_key != key:
                return False  # an earlier attempt, arriving late
            if refund.status == "succeeded":
                return await self.finish(order_id, refund.id, None)
            if state.stripe_refund_id is None:
                await self.repo.set_refund_id(order_id, refund.id)
        elif not known and status != "refunded":
            await self.repo.set_payment_review(order_id, "refund_mismatch")
            log.error("order %s: refund %s was made outside the shop", order_id, refund.id)
        return False

    async def start(self, order_id: int, admin_id: str) -> Attempt:
        """Moves the order to `refunding` with a new idempotency key, or finds the key of
        an unanswered attempt. Commits."""
        status = await self.repo.lock_status(order_id)
        if status is None:
            raise ORDER_NOT_FOUND
        state = await self.repo.get_refund_state(order_id)
        # A click again, after Stripe did not answer: carry on with the same key.
        retry = (
            status == "refunding"
            and state.stripe_refund_id is None
            and state.refund_idempotency_key is not None
        )
        if not (retry or status in REFUNDABLE) or state.stripe_payment_intent_id is None:
            raise ORDER_NOT_REFUNDABLE
        key = state.refund_idempotency_key
        if not retry:
            orders = OrderService(self.session)
            await orders.change_status(order_id, REFUNDABLE, "refunding", admin_id)
            key = uuid.uuid4()
            await self.repo.start_refund(order_id, key)
        await self.session.commit()
        return Attempt(order_id, state.code, state.stripe_payment_intent_id, str(key))

    async def finish(self, order_id: int, refund_id: str, changed_by: str | None) -> bool:
        """The money went back: returns the stock (once) and marks the payment `refunded`.
        False if the order was not `refunding`. The caller commits."""
        orders = OrderService(self.session)
        if not await orders.change_status(order_id, ["refunding"], "refunded", changed_by):
            return False
        await self.repo.add_stock(await self.repo.item_quantities(order_id))
        await self.repo.set_payment_refunded(order_id, refund_id)
        return True

    async def revert(
        self, order_id: int, refund_key: str, refund_id: str | None, changed_by: str | None
    ) -> bool:
        """The attempt `refund_key` did not pay: the order goes back to what it was. False if
        it is not the attempt under way. The caller commits."""
        if not await self._is_current(order_id, refund_key):
            return False
        previous = await self.repo.status_before_refunding(order_id)
        await OrderService(self.session).change_status(
            order_id, ["refunding"], previous, changed_by
        )
        await self.repo.clear_refund_key(order_id, refund_id)
        return True

    async def _is_current(self, order_id: int, refund_key: str) -> bool:
        """Whether the order is `refunding` for this very attempt. Locks the order."""
        if await self.repo.lock_status(order_id) != "refunding":
            return False
        state = await self.repo.get_refund_state(order_id)
        return str(state.refund_idempotency_key) == refund_key

    async def _apply(
        self,
        attempt: Attempt,
        refund: Refund,
        admin_id: str,
        on_refunded: Callable[[int], None],
    ) -> None:
        """Records what Stripe answered, unless the order has moved on meanwhile (a webhook,
        or a newer attempt). Commits."""
        if refund.status in DEAD:
            await self.revert(attempt.order_id, attempt.key, refund.id, admin_id)
            await self.session.commit()
            raise PAYMENT_PROVIDER_ERROR
        refunded = False
        if await self._is_current(attempt.order_id, attempt.key):
            if refund.status == "succeeded":
                refunded = await self.finish(attempt.order_id, refund.id, admin_id)
            elif refund.status in UNDECIDED:
                await self.repo.set_refund_id(attempt.order_id, refund.id)
        await self.session.commit()
        if refunded:
            on_refunded(attempt.order_id)
