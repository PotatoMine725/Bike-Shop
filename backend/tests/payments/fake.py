from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field, replace

from app.modules.payments.provider import (
    CheckoutRequest,
    CheckoutSession,
    PaymentProviderError,
    Refund,
)


@dataclass
class FakePaymentProvider:
    """Records calls instead of calling Stripe. Like Stripe, a repeated idempotency key returns
    the session created the first time, and only an `open` session can be expired. `error` makes
    every call fail, `broken` only the calls about those session ids; `during_call` runs while a
    call is "in flight" (to look at the DB at that moment), `before_expire` just before an expiry
    (e.g. the customer pays there, with `pay`).

    Refunds: new ones get `refund_status`; a repeated key returns the same refund; an intent
    already refunded in full (`charged`) refuses another. `fail_refund` fails a create before
    Stripe gets it, `lose_answer` after the refund exists."""

    error: PaymentProviderError | None = None
    during_call: Callable[[], Awaitable[None]] | None = None
    before_expire: Callable[[str], Awaitable[None]] | None = None
    broken: set[str] = field(default_factory=set)
    created: list[CheckoutRequest] = field(default_factory=list)
    retrieved: list[str] = field(default_factory=list)
    expired: list[str] = field(default_factory=list)
    sessions: dict[str, CheckoutSession] = field(default_factory=dict)
    refunds: list[Refund] = field(default_factory=list)
    refund_status: str = "succeeded"
    charged: int = 1_150_000
    fail_refund: PaymentProviderError | None = None
    lose_answer: bool = False
    refund_requests: list[tuple[str, dict[str, str], str]] = field(default_factory=list)
    listed: list[str] = field(default_factory=list)
    _by_key: dict[str, str] = field(default_factory=dict)
    _refunds_by_key: dict[str, Refund] = field(default_factory=dict)

    @staticmethod
    def url(session_id: str) -> str:
        return f"https://checkout.stripe.com/c/pay/{session_id}"

    async def _enter(self, session_id: str | None = None) -> None:
        if self.during_call is not None:
            await self.during_call()
        if self.error is not None:
            raise self.error
        if session_id in self.broken:
            raise PaymentProviderError("broken session")

    def open_session(self, session_id: str, order_id: int, amount: int) -> CheckoutSession:
        """Puts a session Stripe already has, for an order inserted straight into the DB."""
        self.sessions[session_id] = CheckoutSession(
            id=session_id,
            url=self.url(session_id),
            status="open",
            payment_status="unpaid",
            amount_total=amount,
            currency="vnd",
            payment_intent_id=None,
            order_id=str(order_id),
        )
        return self.sessions[session_id]

    def pay(self, session_id: str) -> None:
        """The customer pays on the Stripe page."""
        self.sessions[session_id] = replace(
            self.sessions[session_id],
            status="complete",
            payment_status="paid",
            payment_intent_id=f"pi_{session_id}",
        )

    async def create_session(self, request: CheckoutRequest) -> CheckoutSession:
        self.created.append(request)
        await self._enter()
        if request.idempotency_key in self._by_key:
            return self.sessions[self._by_key[request.idempotency_key]]
        session_id = f"cs_test_fake_{len(self.sessions) + 1}"
        session = CheckoutSession(
            id=session_id,
            url=self.url(session_id),
            status="open",
            payment_status="unpaid",
            amount_total=request.amount,
            currency="vnd",
            payment_intent_id=None,
            order_id=str(request.order_id),
        )
        self.sessions[session_id] = session
        self._by_key[request.idempotency_key] = session_id
        return session

    async def retrieve_session(self, session_id: str) -> CheckoutSession:
        self.retrieved.append(session_id)
        await self._enter(session_id)
        return self.sessions[session_id]

    async def expire_session(self, session_id: str) -> CheckoutSession:
        self.expired.append(session_id)
        await self._enter(session_id)
        if self.before_expire is not None:
            await self.before_expire(session_id)
        if self.sessions[session_id].status != "open":
            raise PaymentProviderError("only open sessions can be expired")
        self.sessions[session_id] = replace(self.sessions[session_id], status="expired")
        return self.sessions[session_id]

    def add_refund(
        self,
        payment_intent_id: str,
        *,
        status: str | None = None,
        amount: int | None = None,
        metadata: dict[str, str] | None = None,
    ) -> Refund:
        """A refund Stripe already has (e.g. made on the Dashboard)."""
        refund = Refund(
            id=f"re_test_fake_{len(self.refunds) + 1}",
            status=status or self.refund_status,
            amount=self.charged if amount is None else amount,
            payment_intent_id=payment_intent_id,
            metadata=dict(metadata or {}),
        )
        self.refunds.append(refund)
        return refund

    async def create_refund(
        self, payment_intent_id: str, metadata: dict[str, str], idempotency_key: str
    ) -> Refund:
        self.refund_requests.append((payment_intent_id, metadata, idempotency_key))
        await self._enter()
        if self.fail_refund is not None:
            raise self.fail_refund
        if idempotency_key in self._refunds_by_key:
            return self._refunds_by_key[idempotency_key]
        live = self._refunds_of(payment_intent_id)
        if sum(r.amount for r in live if r.status not in ("failed", "canceled")) >= self.charged:
            raise PaymentProviderError(
                "already refunded",
                kind="InvalidRequestError",
                code="charge_already_refunded",
                rejected=True,
            )
        refund = self.add_refund(payment_intent_id, metadata=metadata)
        self._refunds_by_key[idempotency_key] = refund
        if self.lose_answer:
            self.lose_answer = False
            raise PaymentProviderError("timed out", kind="APIConnectionError")
        return refund

    async def list_refunds(self, payment_intent_id: str) -> list[Refund]:
        self.listed.append(payment_intent_id)
        await self._enter()
        return self._refunds_of(payment_intent_id)

    def _refunds_of(self, payment_intent_id: str) -> list[Refund]:
        # Newest first, like Stripe.
        return [r for r in reversed(self.refunds) if r.payment_intent_id == payment_intent_id]
