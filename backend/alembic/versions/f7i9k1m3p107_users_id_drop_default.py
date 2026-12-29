"""Drop the integer default left on users.id by databases that ran the old c3e5g7i9k103.

Old c3e5g7i9k103 changed users.id to VARCHAR but kept DEFAULT nextval('users_id_seq'), so an
insert without an id got "1", "2"... instead of a UUID. A no-op where c3e5g7i9k103 already ran
in its fixed form. Roles that old migration dropped cannot be restored. No downgrade work: the
default only ever belonged to the integer column, which c3e5g7i9k103's downgrade recreates.

Revision ID: f7i9k1m3p107
Revises: b2d4f6a8c012
"""

from alembic import op

revision = "f7i9k1m3p107"
down_revision = "b2d4f6a8c012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE users ALTER COLUMN id DROP DEFAULT")
    op.execute("DROP SEQUENCE IF EXISTS users_id_seq")


def downgrade() -> None:
    pass
