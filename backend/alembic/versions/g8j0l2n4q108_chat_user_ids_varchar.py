"""Hold users.id (a UUID string) in chat_sessions.user_id and kb_documents.updated_by.

Existing numeric ids are kept as their text form. Downgrade keeps ids that are numbers and
sets the rest (UUIDs) to NULL: an owner or editor that cannot be expressed as an integer is
dropped, so those sessions become guest sessions.

Revision ID: g8j0l2n4q108
Revises: f7i9k1m3p107
"""

import sqlalchemy as sa
from alembic import op

revision = "g8j0l2n4q108"
down_revision = "f7i9k1m3p107"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for table, column in (("chat_sessions", "user_id"), ("kb_documents", "updated_by")):
        op.alter_column(
            table,
            column,
            existing_type=sa.BigInteger(),
            type_=sa.String(length=255),
            existing_nullable=True,
            postgresql_using=f"{column}::text",
        )


def downgrade() -> None:
    for table, column in (("chat_sessions", "user_id"), ("kb_documents", "updated_by")):
        op.alter_column(
            table,
            column,
            existing_type=sa.String(length=255),
            type_=sa.BigInteger(),
            existing_nullable=True,
            postgresql_using=f"CASE WHEN {column} ~ '^[0-9]{{1,18}}$' THEN {column}::bigint END",
        )
