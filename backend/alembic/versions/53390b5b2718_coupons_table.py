"""coupons table and orders.coupon_id foreign key

Revision ID: 53390b5b2718
Revises: d7f9b1c3e215
Create Date: 2026-12-25
"""

import sqlalchemy as sa
from alembic import op

revision = "53390b5b2718"
down_revision = "d7f9b1c3e215"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "coupons",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("type", sa.String(length=10), nullable=False),
        sa.Column("value", sa.BigInteger(), nullable=False),
        sa.Column("min_order", sa.BigInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("max_uses", sa.Integer(), nullable=True),
        sa.Column("used_count", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("code = upper(code)", name="ck_coupons_code_upper"),
        sa.CheckConstraint("type IN ('percent', 'fixed')", name="ck_coupons_type"),
        sa.CheckConstraint(
            "(type <> 'percent' OR value BETWEEN 1 AND 100) AND (type <> 'fixed' OR value > 0)",
            name="ck_coupons_value",
        ),
        sa.CheckConstraint("min_order >= 0", name="ck_coupons_min_order"),
        sa.CheckConstraint("max_uses >= 1", name="ck_coupons_max_uses"),
        sa.CheckConstraint("used_count >= 0", name="ck_coupons_used_count"),
        sa.CheckConstraint("expires_at > starts_at", name="ck_coupons_period"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code", name="uq_coupons_code"),
    )
    op.create_foreign_key(
        "fk_orders_coupon_id_coupons",
        "orders",
        "coupons",
        ["coupon_id"],
        ["id"],
        ondelete="RESTRICT",
    )


def downgrade() -> None:
    # Without the coupons the ids mean nothing, and they would break the next upgrade.
    op.execute("UPDATE orders SET coupon_id = NULL WHERE coupon_id IS NOT NULL")
    op.drop_constraint("fk_orders_coupon_id_coupons", "orders", type_="foreignkey")
    op.drop_table("coupons")
