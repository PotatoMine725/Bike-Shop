from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    Integer,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Coupon(Base):
    """Money is BIGINT VND. `used_count` counts uses held by unpaid orders plus uses of paid
    orders; `redeem_coupon` keeps it within `max_uses`."""

    __tablename__ = "coupons"
    __table_args__ = (
        UniqueConstraint("code", name="uq_coupons_code"),
        CheckConstraint("code = upper(code)", name="ck_coupons_code_upper"),
        CheckConstraint("type IN ('percent', 'fixed')", name="ck_coupons_type"),
        CheckConstraint(
            "(type <> 'percent' OR value BETWEEN 1 AND 100) AND (type <> 'fixed' OR value > 0)",
            name="ck_coupons_value",
        ),
        CheckConstraint("min_order >= 0", name="ck_coupons_min_order"),
        CheckConstraint("max_uses >= 1", name="ck_coupons_max_uses"),
        CheckConstraint("used_count >= 0", name="ck_coupons_used_count"),
        CheckConstraint("expires_at > starts_at", name="ck_coupons_period"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    code: Mapped[str] = mapped_column(String(32))
    type: Mapped[str] = mapped_column(String(10))  # percent | fixed
    value: Mapped[int] = mapped_column(BigInteger)  # percentage, or VND
    min_order: Mapped[int] = mapped_column(BigInteger, server_default=text("0"))
    max_uses: Mapped[int | None] = mapped_column(Integer)  # NULL: unlimited
    used_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
