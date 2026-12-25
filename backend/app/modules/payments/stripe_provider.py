"""PaymentProvider on Stripe Checkout (stripe-python 17.x). The SDK is synchronous, so each call
runs in a worker thread."""

import asyncio
from typing import Any

import stripe

from app.modules.payments.provider import CheckoutRequest, CheckoutSession, PaymentProviderError

DESCRIPTION_MAX = 250


def build_session_params(req: CheckoutRequest) -> dict[str, Any]:
    """Checkout Session parameters for an order: a single line for the order total, so the
    amount Stripe charges always equals `orders.total` (Stripe refuses negative lines)."""
    metadata = {"order_id": str(req.order_id), "order_code": req.order_code}
    return {
        "mode": "payment",
        "line_items": [
            {
                "quantity": 1,
                "price_data": {
                    "currency": "vnd",
                    "unit_amount": req.amount,
                    "product_data": {
                        "name": f"Đơn hàng {req.order_code}",
                        "description": req.description[:DESCRIPTION_MAX],
                    },
                },
            }
        ],
        # Not `payment_method_types`: API version 2026-09-30 removed it (400 if sent).
        "allowed_payment_method_types": ["card"],
        "customer_email": req.customer_email,
        "client_reference_id": req.order_code,
        "metadata": metadata,
        "payment_intent_data": {"metadata": metadata},
        "expires_at": int(req.expires_at.timestamp()),
        "success_url": req.success_url,
        "cancel_url": req.cancel_url,
        "locale": "vi",
        # Keep the customer paying in VND.
        "adaptive_pricing": {"enabled": False},
    }


def _session(s: Any) -> CheckoutSession:
    intent = s.payment_intent
    return CheckoutSession(
        id=s.id,
        url=s.url,
        status=s.status,
        payment_status=s.payment_status,
        amount_total=s.amount_total,
        currency=s.currency,
        payment_intent_id=intent if isinstance(intent, str) or intent is None else intent.id,
        # A StripeObject is not a dict: read the metadata by attribute.
        order_id=getattr(getattr(s, "metadata", None), "order_id", None),
    )


class StripePaymentProvider:
    max_network_retries = 2
    timeout_s = 10

    def __init__(self, api_key: str, *, client: Any = None) -> None:
        self._sessions = (
            client
            or stripe.StripeClient(
                api_key,
                max_network_retries=self.max_network_retries,
                http_client=stripe.RequestsClient(timeout=self.timeout_s),
            )
        ).v1.checkout.sessions

    async def _call(self, fn, *args, **kwargs) -> CheckoutSession:
        try:
            return _session(await asyncio.to_thread(fn, *args, **kwargs))
        except stripe.StripeError as e:
            raise PaymentProviderError(
                str(e), kind=type(e).__name__, request_id=getattr(e, "request_id", None)
            ) from e

    async def create_session(self, request: CheckoutRequest) -> CheckoutSession:
        return await self._call(
            self._sessions.create,
            params=build_session_params(request),
            options={"idempotency_key": request.idempotency_key},
        )

    async def retrieve_session(self, session_id: str) -> CheckoutSession:
        return await self._call(self._sessions.retrieve, session_id)

    async def expire_session(self, session_id: str) -> CheckoutSession:
        return await self._call(self._sessions.expire, session_id)
