"""Add Google identity fields to users.

Revision ID: d5g7i9k1m105
Revises: d4f6h8j0k104
"""

import sqlalchemy as sa
from alembic import op

revision = "d5g7i9k1m105"
down_revision = "d4f6h8j0k104"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(255)")
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub VARCHAR(255)")
    op.execute("ALTER TABLE users ALTER COLUMN password DROP NOT NULL")
    op.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_not_null "
        "ON users (email) WHERE email IS NOT NULL"
    )
    op.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_users_google_sub_not_null "
        "ON users (google_sub) WHERE google_sub IS NOT NULL"
    )


def downgrade() -> None:
    op.execute(
        "DO $$ BEGIN "
        "IF EXISTS (SELECT 1 FROM users WHERE google_sub IS NOT NULL OR password IS NULL) "
        "THEN RAISE EXCEPTION "
        "'Google-linked or passwordless users exist; refusing destructive downgrade'; "
        "END IF; END $$"
    )
    op.drop_index("uq_users_google_sub_not_null", table_name="users")
    op.drop_index("uq_users_email_not_null", table_name="users")
    op.alter_column(
        "users",
        "password",
        existing_type=sa.String(length=255),
        nullable=False,
    )
    op.drop_column("users", "google_sub")
    op.drop_column("users", "email")
