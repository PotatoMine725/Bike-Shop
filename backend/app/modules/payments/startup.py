"""Checks of the payment settings when the API starts."""

import logging
from urllib.parse import urlsplit

from app.core.config import Settings

logger = logging.getLogger(__name__)

LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


def warn_if_frontend_is_local(settings: Settings) -> None:
    """Stripe sends customers back to `FRONTEND_URL` after paying: warns if a Stripe key is set
    while it still points to this machine. Never fails; developers see it too."""
    host = urlsplit(settings.frontend_url).hostname
    if settings.stripe_secret_key and host in LOCAL_HOSTS:
        logger.warning(
            "STRIPE_SECRET_KEY is set but FRONTEND_URL points to %s: customers return there "
            "after paying",
            host,
        )
