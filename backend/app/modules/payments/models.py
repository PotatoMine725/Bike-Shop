import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

PAYMENT_STATUSES = ("pending", "paid", "cancelled", "refunded", "review")


class Payment(Base):
    """Exactly one row per order, and one Stripe Checkout Session per order (never recreated).

    `idempotency_key` is a random UUID, not `order-<id>`: the team shares one Stripe test
    account and local DBs get reset, so id-based keys would collide. `status = review` means
    real money arrived but the data does not match; a person checks it on the Stripe dashboard.
    """

    __tablename__ = "payments"
    __table_args__ = (
        UniqueConstraint("order_id", name="uq_payments_order_id"),
        UniqueConstraint("stripe_session_id", name="uq_payments_stripe_session_id"),
        UniqueConstraint("stripe_payment_intent_id", name="uq_payments_stripe_payment_intent_id"),
        UniqueConstraint("stripe_refund_id", name="uq_payments_stripe_refund_id"),
        CheckConstraint(
            f"status IN ({', '.join(repr(s) for s in PAYMENT_STATUSES)})",
            name="ck_payments_status",
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"))
    provider: Mapped[str] = mapped_column(String(20))
    amount: Mapped[int] = mapped_column(BigInteger)
    currency: Mapped[str] = mapped_column(String(3))
    status: Mapped[str] = mapped_column(String(20))
    idempotency_key: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    stripe_session_id: Mapped[str | None] = mapped_column(String(255))
    checkout_url: Mapped[str | None] = mapped_column(Text)
    stripe_payment_intent_id: Mapped[str | None] = mapped_column(String(255))
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    refund_idempotency_key: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    stripe_refund_id: Mapped[str | None] = mapped_column(String(255))
    refunded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # amount_mismatch | currency_mismatch | paid_after_cancel | refund_mismatch |
    # refund_failed_after_refunded
    review_reason: Mapped[str | None] = mapped_column(String(50))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StripeEvent(Base):
    """Webhook events already processed (Stripe may send one twice)."""

    __tablename__ = "stripe_events"

    event_id: Mapped[str] = mapped_column(String(255), primary_key=True)
    type: Mapped[str] = mapped_column(String(100))
    processed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
