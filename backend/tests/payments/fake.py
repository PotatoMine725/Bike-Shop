from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

from app.modules.payments.provider import CheckoutRequest, CheckoutSession, PaymentProviderError


@dataclass
class FakePaymentProvider:
    """Records calls instead of calling Stripe. Like Stripe, a repeated idempotency key returns
    the session created the first time. `error` makes every call fail; `during_call` runs while a
    call is "in flight" (to look at the DB at that moment)."""

    error: PaymentProviderError | None = None
    during_call: Callable[[], Awaitable[None]] | None = None
    created: list[CheckoutRequest] = field(default_factory=list)
    expired: list[str] = field(default_factory=list)
    sessions: dict[str, CheckoutSession] = field(default_factory=dict)
    _by_key: dict[str, str] = field(default_factory=dict)

    @staticmethod
    def url(session_id: str) -> str:
        return f"https://checkout.stripe.com/c/pay/{session_id}"

    async def _enter(self) -> None:
        if self.during_call is not None:
            await self.during_call()
        if self.error is not None:
            raise self.error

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
        )
        self.sessions[session_id] = session
        self._by_key[request.idempotency_key] = session_id
        return session

    async def retrieve_session(self, session_id: str) -> CheckoutSession:
        await self._enter()
        return self.sessions[session_id]

    async def expire_session(self, session_id: str) -> CheckoutSession:
        self.expired.append(session_id)
        await self._enter()
        s = self.sessions[session_id]
        self.sessions[session_id] = CheckoutSession(**{**s.__dict__, "status": "expired"})
        return self.sessions[session_id]
