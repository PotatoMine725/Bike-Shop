from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field, replace

from app.modules.payments.provider import CheckoutRequest, CheckoutSession, PaymentProviderError


@dataclass
class FakePaymentProvider:
    """Records calls instead of calling Stripe. Like Stripe, a repeated idempotency key returns
    the session created the first time, and only an `open` session can be expired. `error` makes
    every call fail, `broken` only the calls about those session ids; `during_call` runs while a
    call is "in flight" (to look at the DB at that moment), `before_expire` just before an expiry
    (e.g. the customer pays there, with `pay`)."""

    error: PaymentProviderError | None = None
    during_call: Callable[[], Awaitable[None]] | None = None
    before_expire: Callable[[str], Awaitable[None]] | None = None
    broken: set[str] = field(default_factory=set)
    created: list[CheckoutRequest] = field(default_factory=list)
    retrieved: list[str] = field(default_factory=list)
    expired: list[str] = field(default_factory=list)
    sessions: dict[str, CheckoutSession] = field(default_factory=dict)
    _by_key: dict[str, str] = field(default_factory=dict)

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
