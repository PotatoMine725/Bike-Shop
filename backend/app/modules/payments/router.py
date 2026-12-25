import logging
from typing import Annotated

import stripe
from fastapi import APIRouter, BackgroundTasks, Depends, Header, Request
from pydantic import BaseModel
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.db.session import get_session
from app.modules.catalog.schemas import ErrorBody
from app.modules.chatbot.errors import ApiError
from app.modules.orders import notify
from app.modules.payments.deps import PAYMENT_NOT_CONFIGURED
from app.modules.payments.webhook import StripeWebhookService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/payments/stripe", tags=["payments"])

INVALID_SIGNATURE = ApiError(400, "invalid_signature", "Chữ ký webhook không hợp lệ.")
WEBHOOK_FAILED = ApiError(500, "internal_error", "Không xử lý được sự kiện, vui lòng gửi lại.")
PAYLOAD_TOO_LARGE = ApiError(413, "payload_too_large", "Nội dung webhook quá lớn.")

# The body has to be read before its signature can be checked, so anyone can send one. Stripe
# events are at most tens of KB; 1 MB leaves a wide margin.
MAX_BODY_BYTES = 1_048_576


class WebhookAck(BaseModel):
    received: bool = True


def _queue_paid_mail(order_id: int) -> None:
    try:
        notify.enqueue_order_email(order_id, "order_paid")
    except Exception:
        # The payment is saved and Stripe already has its answer; only the mail is lost.
        logger.exception("order %s: could not queue the order_paid mail", order_id)


async def _read_body(request: Request) -> bytes:
    """The raw body, refused as soon as it passes MAX_BODY_BYTES. The bytes are counted as
    they arrive: Content-Length may be missing (chunked) or wrong."""
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_BODY_BYTES:
        raise PAYLOAD_TOO_LARGE
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_BODY_BYTES:
            raise PAYLOAD_TOO_LARGE
    return bytes(body)


def _error(code: str) -> dict:
    return {"model": ErrorBody, "description": f"`code`: {code}"}


@router.post(
    "/webhook",
    responses={
        400: _error("invalid_signature"),
        413: _error("payload_too_large"),
        500: _error("internal_error"),
        503: _error("payment_not_configured"),
    },
)
async def stripe_webhook(
    request: Request,
    background_tasks: BackgroundTasks,
    session: Annotated[AsyncSession, Depends(get_session)],
    settings: Annotated[Settings, Depends(get_settings)],
    stripe_signature: Annotated[str | None, Header()] = None,
) -> WebhookAck:
    """Called by Stripe, not by users: trusted only through the signature, checked on the raw
    body. A 500 makes Stripe deliver the event again; nothing of it was saved."""
    if not settings.stripe_webhook_secret:
        raise PAYMENT_NOT_CONFIGURED
    body = await _read_body(request)
    try:
        event = stripe.Webhook.construct_event(
            body, stripe_signature, settings.stripe_webhook_secret
        )
    except (stripe.SignatureVerificationError, ValueError):
        raise INVALID_SIGNATURE from None
    obj = event.to_dict()["data"]["object"]
    try:
        paid_order_id = await StripeWebhookService(session).handle(event.id, event.type, obj)
        await session.commit()
    except SQLAlchemyError:
        await session.rollback()
        logger.exception("stripe event %s (%s) failed; Stripe will retry", event.id, event.type)
        raise WEBHOOK_FAILED from None
    if paid_order_id is not None:
        # After the response and off the event loop: a slow broker delays neither Stripe's
        # answer nor other requests. Added only after commit.
        background_tasks.add_task(_queue_paid_mail, paid_order_id)
    return WebhookAck()
