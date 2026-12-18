"""Add Facebook identity to users.

Revision ID: e6h8j0k2n106
Revises: d5g7i9k1m105
"""

import sqlalchemy as sa
from alembic import op

revision = "e6h8j0k2n106"
down_revision = "d5g7i9k1m105"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS facebook_id VARCHAR(255)")
    op.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_users_facebook_id_not_null "
        "ON users (facebook_id) WHERE facebook_id IS NOT NULL"
    )


def downgrade() -> None:
    op.execute(
        "DO $$ BEGIN "
        "IF EXISTS (SELECT 1 FROM users WHERE facebook_id IS NOT NULL) "
        "THEN RAISE EXCEPTION "
        "'Facebook-linked users exist; refusing destructive downgrade'; "
        "END IF; END $$"
    )
    op.drop_index("uq_users_facebook_id_not_null", table_name="users")
    op.drop_column("users", "facebook_id")
