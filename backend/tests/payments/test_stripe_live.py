"""AC24: a real Checkout Session in Stripe test mode. Runs only when STRIPE_SECRET_KEY holds a
test key (never in CI): `pytest -m stripe`."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest

from app.core.config import get_settings
from app.modules.orders.pricing import MIN_ORDER_TOTAL
from app.modules.payments.deps import TEST_KEY_PREFIXES
from app.modules.payments.provider import CheckoutRequest
from app.modules.payments.stripe_provider import StripePaymentProvider

KEY = get_settings().stripe_secret_key

pytestmark = [
    pytest.mark.stripe,
    pytest.mark.skipif(not KEY.startswith(TEST_KEY_PREFIXES), reason="no Stripe test key"),
]


async def test_real_session_in_vnd_then_expire():
    provider = StripePaymentProvider(KEY)
    code = f"BKTEST-{uuid.uuid4().hex[:6]}"
    request = CheckoutRequest(
        order_id=0,
        order_code=code,
        amount=1_234_567,
        description="Test x 1",
        customer_email="test@example.com",
        expires_at=datetime.now(UTC) + timedelta(minutes=35),
        success_url=f"http://localhost:5173/checkout/success?code={code}",
        cancel_url=f"http://localhost:5173/checkout/cancel?code={code}",
        idempotency_key=str(uuid.uuid4()),
    )

    session = await provider.create_session(request)

    assert session.url and session.url.startswith("https://checkout.stripe.com/")
    assert (session.status, session.currency, session.amount_total) == ("open", "vnd", 1_234_567)
    assert (await provider.expire_session(session.id)).status == "expired"


async def test_minimum_order_total_is_accepted():
    """A coupon can bring a total down to MIN_ORDER_TOTAL (#160): Stripe must still take it."""
    provider = StripePaymentProvider(KEY)
    code = f"BKTEST-{uuid.uuid4().hex[:6]}"
    request = CheckoutRequest(
        order_id=0,
        order_code=code,
        amount=MIN_ORDER_TOTAL,
        description="Test x 1",
        customer_email="test@example.com",
        expires_at=datetime.now(UTC) + timedelta(minutes=35),
        success_url=f"http://localhost:5173/checkout/success?code={code}",
        cancel_url=f"http://localhost:5173/checkout/cancel?code={code}",
        idempotency_key=str(uuid.uuid4()),
    )

    session = await provider.create_session(request)

    assert session.amount_total == 20_000
    assert (await provider.expire_session(session.id)).status == "expired"
