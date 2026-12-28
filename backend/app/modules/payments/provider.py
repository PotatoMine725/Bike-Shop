"""Payment provider interface. The app talks to Stripe only through this, so tests use a fake."""

from dataclasses import dataclass
from datetime import datetime
from typing import Protocol


class PaymentProviderError(Exception):
    """The provider refused the request, or did not answer (after the SDK's retries).

    `kind` (error class) and `request_id` (to look the call up on the Stripe dashboard) are safe
    to log; the message may echo request data such as the customer's email, so it is not.
    `code` is the provider's error code. `rejected` means the provider clearly refused and did
    nothing; otherwise the request may or may not have been carried out.
    """

    def __init__(
        self,
        message: str,
        *,
        kind: str | None = None,
        request_id: str | None = None,
        code: str | None = None,
        rejected: bool = False,
    ) -> None:
        super().__init__(message)
        self.kind = kind
        self.request_id = request_id
        self.code = code
        self.rejected = rejected


@dataclass(frozen=True)
class CheckoutRequest:
    """One hosted payment page for one order, paid in VND."""

    order_id: int
    order_code: str
    amount: int  # VND, zero-decimal
    description: str
    customer_email: str
    expires_at: datetime
    success_url: str
    cancel_url: str
    idempotency_key: str


@dataclass(frozen=True)
class CheckoutSession:
    id: str
    url: str | None
    status: str | None  # open | complete | expired
    payment_status: str | None  # paid | unpaid | no_payment_required
    amount_total: int | None
    currency: str | None
    payment_intent_id: str | None
    order_id: str | None = None  # metadata.order_id


@dataclass(frozen=True)
class PaidSession:
    """What a completed Checkout Session says was paid, to check against the order."""

    session_id: str
    payment_status: str | None
    amount_total: int | None
    currency: str | None
    order_id: str | None  # metadata.order_id
    payment_intent_id: str | None


@dataclass(frozen=True)
class Refund:
    id: str
    status: str | None  # pending | requires_action | succeeded | failed | canceled
    amount: int
    payment_intent_id: str | None
    metadata: dict[str, str]


class PaymentProvider(Protocol):
    async def create_session(self, request: CheckoutRequest) -> CheckoutSession: ...

    async def retrieve_session(self, session_id: str) -> CheckoutSession: ...

    async def create_refund(
        self, payment_intent_id: str, metadata: dict[str, str], idempotency_key: str
    ) -> Refund:
        """Refunds everything that was charged."""
        ...

    async def list_refunds(self, payment_intent_id: str) -> list[Refund]: ...

    async def expire_session(self, session_id: str) -> CheckoutSession: ...


def paid_session(session: CheckoutSession) -> PaidSession:
    return PaidSession(
        session_id=session.id,
        payment_status=session.payment_status,
        amount_total=session.amount_total,
        currency=session.currency,
        order_id=session.order_id,
        payment_intent_id=session.payment_intent_id,
    )


async def close_session(provider: PaymentProvider, session_id: str) -> CheckoutSession:
    """Makes sure the session cannot be paid from now on, and returns its final state:
    `expired`, or `complete` if the customer got there first.

    Raises PaymentProviderError if the provider did not answer or the session is still `open`;
    the order must then be left as it is. Call it with no transaction open.
    """
    session = await provider.retrieve_session(session_id)
    if session.status != "open":
        return session
    try:
        session = await provider.expire_session(session_id)
    except PaymentProviderError:
        # Expiry is refused when the customer has just paid: look again.
        session = await provider.retrieve_session(session_id)
        if session.status == "open":
            raise
        return session
    if session.status == "open":
        raise PaymentProviderError("session still open after expiry", kind="StillOpen")
    return session
