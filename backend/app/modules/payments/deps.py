from typing import Annotated

from fastapi import Depends

from app.core.config import Settings, get_settings
from app.modules.chatbot.errors import ApiError
from app.modules.payments.provider import PaymentProvider
from app.modules.payments.stripe_provider import StripePaymentProvider

PAYMENT_NOT_CONFIGURED = ApiError(
    503, "payment_not_configured", "Thanh toán trực tuyến chưa sẵn sàng."
)
TEST_KEY_PREFIXES = ("sk_test_", "rk_test_")


def get_payment_provider(
    settings: Annotated[Settings, Depends(get_settings)],
) -> PaymentProvider:
    """Stripe in test mode, or 503 before anything touches the DB. A live key is refused too:
    this project must never take real money."""
    if not settings.stripe_secret_key.startswith(TEST_KEY_PREFIXES):
        raise PAYMENT_NOT_CONFIGURED
    return StripePaymentProvider(settings.stripe_secret_key)


def get_optional_payment_provider(
    settings: Annotated[Settings, Depends(get_settings)],
) -> PaymentProvider | None:
    """None without a test key, for work that only sometimes needs Stripe: then only orders
    that never got a session can be cancelled."""
    try:
        return get_payment_provider(settings)
    except ApiError:
        return None
