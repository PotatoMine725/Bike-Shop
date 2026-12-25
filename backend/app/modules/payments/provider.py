"""Payment provider interface. The app talks to Stripe only through this, so tests use a fake."""

from dataclasses import dataclass
from datetime import datetime
from typing import Protocol


class PaymentProviderError(Exception):
    """The provider refused the request, or did not answer (after the SDK's retries).

    `kind` (error class) and `request_id` (to look the call up on the Stripe dashboard) are safe
    to log; the message may echo request data such as the customer's email, so it is not.
    """

    def __init__(
        self, message: str, *, kind: str | None = None, request_id: str | None = None
    ) -> None:
        super().__init__(message)
        self.kind = kind
        self.request_id = request_id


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


@dataclass(frozen=True)
class PaidSession:
    """What a completed Checkout Session says was paid, to check against the order."""

    session_id: str
    payment_status: str | None
    amount_total: int | None
    currency: str | None
    order_id: str | None  # metadata.order_id
    payment_intent_id: str | None


class PaymentProvider(Protocol):
    async def create_session(self, request: CheckoutRequest) -> CheckoutSession: ...

    async def retrieve_session(self, session_id: str) -> CheckoutSession: ...

    async def expire_session(self, session_id: str) -> CheckoutSession: ...
