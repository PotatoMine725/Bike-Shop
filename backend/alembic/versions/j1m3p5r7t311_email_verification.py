"""Email verification: users.email_verified_at and email_verification_tokens (issue #195).

Addresses that came from Google were checked by Google, so those accounts start as verified.

Revision ID: j1m3p5r7t311
Revises: 53390b5b2718
"""

import sqlalchemy as sa
from alembic import op

revision = "j1m3p5r7t311"
down_revision = "53390b5b2718"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("email_verified_at", sa.DateTime(timezone=True)))
    op.execute(
        "UPDATE users SET email_verified_at = now() "
        "WHERE google_sub IS NOT NULL AND email IS NOT NULL"
    )
    op.create_table(
        "email_verification_tokens",
        sa.Column("id", sa.String(length=255), nullable=False),
        sa.Column("user_id", sa.String(length=255), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("expiry_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True)),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token_hash"),
    )
    op.create_index(
        op.f("ix_email_verification_tokens_user_id"), "email_verification_tokens", ["user_id"]
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_email_verification_tokens_user_id"), table_name="email_verification_tokens"
    )
    op.drop_table("email_verification_tokens")
    op.drop_column("users", "email_verified_at")
