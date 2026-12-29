from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.modules.coupons.models import Coupon

# Order state machine: see docs of #62 (spec "Máy trạng thái đơn").
ORDER_STATUSES = (
    "pending_payment",
    "paid",
    "processing",
    "shipping",
    "delivered",
    "cancelled",
    "refunding",
    "refunded",
)
_PENDING = text("status = 'pending_payment'")


def _in(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


class Order(Base):
    """Money is BIGINT VND. Amounts are computed from DB prices at checkout, never from the
    client."""

    __tablename__ = "orders"
    __table_args__ = (
        UniqueConstraint("code", name="uq_orders_code"),
        CheckConstraint(_in("status", ORDER_STATUSES), name="ck_orders_status"),
        CheckConstraint("subtotal >= 0", name="ck_orders_subtotal_nonneg"),
        CheckConstraint("discount >= 0 AND discount <= subtotal", name="ck_orders_discount_range"),
        CheckConstraint("shipping_fee >= 0", name="ck_orders_shipping_fee_nonneg"),
        CheckConstraint(
            "total = subtotal - discount + shipping_fee", name="ck_orders_total_matches"
        ),
        CheckConstraint("payment_method = 'stripe'", name="ck_orders_payment_method"),
        Index("ix_orders_user_id_created_at", "user_id", text("created_at DESC")),
        # At most one order waiting for payment per customer (stops double submits and one
        # customer holding the whole stock).
        Index("uq_orders_user_id_pending", "user_id", unique=True, postgresql_where=_PENDING),
        Index("ix_orders_pending_expires_at", "expires_at", postgresql_where=_PENDING),
        Index("ix_orders_status_created_at", "status", text("created_at DESC")),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    code: Mapped[str] = mapped_column(String(20))
    user_id: Mapped[str] = mapped_column(String(255), ForeignKey("users.id", ondelete="RESTRICT"))
    status: Mapped[str] = mapped_column(String(20))
    subtotal: Mapped[int] = mapped_column(BigInteger)
    discount: Mapped[int] = mapped_column(BigInteger, server_default=text("0"))
    shipping_fee: Mapped[int] = mapped_column(BigInteger)
    total: Mapped[int] = mapped_column(BigInteger)
    coupon_id: Mapped[int | None] = mapped_column(
        ForeignKey(Coupon.id, ondelete="RESTRICT", name="fk_orders_coupon_id_coupons")
    )
    contact_email: Mapped[str] = mapped_column(String(254))
    # {recipient, phone, line, ward, district, province}
    shipping_address: Mapped[dict[str, Any]] = mapped_column(JSONB)
    payment_method: Mapped[str] = mapped_column(String(20), server_default=text("'stripe'"))
    note: Mapped[str | None] = mapped_column(String(500))
    # Payment deadline: stock is held until then (35 minutes after creation).
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class OrderItem(Base):
    """Snapshot of what was bought. `variant_id` becomes NULL if the variant is deleted: the
    order stays readable, but cancelling it cannot return stock for that line."""

    __tablename__ = "order_items"
    __table_args__ = (
        CheckConstraint("unit_price >= 0", name="ck_order_items_unit_price_nonneg"),
        CheckConstraint("quantity > 0", name="ck_order_items_quantity_positive"),
        Index("ix_order_items_order_id", "order_id"),
        Index("ix_order_items_variant_id", "variant_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"))
    variant_id: Mapped[int | None] = mapped_column(
        ForeignKey("product_variants.id", ondelete="SET NULL")
    )
    sku: Mapped[str] = mapped_column(String(64))
    product_name: Mapped[str] = mapped_column(String(200))
    variant_label: Mapped[str] = mapped_column(String(200))
    unit_price: Mapped[int] = mapped_column(BigInteger)
    quantity: Mapped[int] = mapped_column(Integer)


class OrderStatusHistory(Base):
    """One row per status change; `from_status` is NULL on the row written at creation and
    `changed_by` is NULL for system changes (webhook, job)."""

    __tablename__ = "order_status_history"
    __table_args__ = (
        Index("ix_order_status_history_order_id_created_at", "order_id", "created_at", "id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"))
    from_status: Mapped[str | None] = mapped_column(String(20))
    to_status: Mapped[str] = mapped_column(String(20))
    changed_by: Mapped[str | None] = mapped_column(
        String(255), ForeignKey("users.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
