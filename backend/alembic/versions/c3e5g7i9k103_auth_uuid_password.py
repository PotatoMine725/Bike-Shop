"""Adapt auth users to UUID IDs and password column.

Revision ID: c3e5g7i9k103
Revises: b2d4f6h8j102
"""

import sqlalchemy as sa
from alembic import op

revision = "c3e5g7i9k103"
down_revision = "b2d4f6h8j102"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_table("user_roles")
    op.execute("ALTER TABLE users DROP CONSTRAINT users_pkey")
    op.execute("ALTER TABLE users ALTER COLUMN id TYPE VARCHAR(255) USING id::text")
    op.execute("ALTER TABLE users ADD PRIMARY KEY (id)")
    op.alter_column("users", "password_hash", new_column_name="password")
    op.create_table(
        "user_roles",
        sa.Column("user_id", sa.String(length=255), nullable=False),
        sa.Column("role_name", sa.String(length=255), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["role_name"], ["roles.name"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "role_name"),
    )


def downgrade() -> None:
    op.drop_table("user_roles")
    op.execute("ALTER TABLE users DROP CONSTRAINT users_pkey")
    op.execute("ALTER TABLE users ALTER COLUMN id TYPE BIGINT USING id::bigint")
    op.execute("ALTER TABLE users ADD PRIMARY KEY (id)")
    op.alter_column("users", "password", new_column_name="password_hash")
    op.create_table(
        "user_roles",
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("role_name", sa.String(length=255), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["role_name"], ["roles.name"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "role_name"),
    )
