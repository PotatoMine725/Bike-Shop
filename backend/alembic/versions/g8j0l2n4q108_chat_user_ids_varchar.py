"""Hold users.id (a UUID string) in chat_sessions.user_id and kb_documents.updated_by.

Existing numeric ids are kept as their text form, then rewritten to the user's new UUID using
`users_id_migration_map` (left by c3e5g7i9k103). A database that ran c3e5g7i9k103 before the
map existed has no table to read: its old numeric owners stay as they were.

Downgrade refuses to run while an owner or editor is a UUID: clearing it would turn signed-in
chats into guest chats for good.

Revision ID: g8j0l2n4q108
Revises: f7i9k1m3p107
"""

import sqlalchemy as sa
from alembic import op

revision = "g8j0l2n4q108"
down_revision = "f7i9k1m3p107"
branch_labels = None
depends_on = None


COLUMNS = (("chat_sessions", "user_id"), ("kb_documents", "updated_by"))
NOT_A_NUMBER = "!~ '^[0-9]{1,18}$'"


def upgrade() -> None:
    for table, column in COLUMNS:
        op.alter_column(
            table,
            column,
            existing_type=sa.BigInteger(),
            type_=sa.String(length=255),
            existing_nullable=True,
            postgresql_using=f"{column}::text",
        )
    if op.get_bind().scalar(sa.text("SELECT to_regclass('users_id_migration_map')")) is not None:
        for table, column in COLUMNS:
            op.execute(
                f"UPDATE {table} SET {column} = m.new_id FROM users_id_migration_map m "
                f"WHERE {table}.{column} = m.old_id"
            )
        op.execute("DROP TABLE users_id_migration_map")


def downgrade() -> None:
    for table, column in COLUMNS:
        uuid_rows = op.get_bind().scalar(
            sa.text(f"SELECT count(*) FROM {table} WHERE {column} {NOT_A_NUMBER}")
        )
        if uuid_rows:
            raise RuntimeError(
                f"Cannot downgrade: {uuid_rows} row(s) in {table}.{column} hold a UUID, which has "
                "no integer form. Clearing them would turn signed-in chats into guest chats "
                "for good. Delete those rows first if this is a throwaway database."
            )
    for table, column in COLUMNS:
        op.alter_column(
            table,
            column,
            existing_type=sa.String(length=255),
            type_=sa.BigInteger(),
            existing_nullable=True,
            postgresql_using=f"{column}::bigint",
        )
