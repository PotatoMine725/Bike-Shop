"""Adapt auth users to UUID IDs and password column.

Existing users keep their roles: ids are rewritten to random UUIDs in `users` and `user_roles`.
Downgrade numbers the users 1..n again (UUIDs have no integer form), so ids change.

Revision ID: c3e5g7i9k103
Revises: b2d4f6h8j102
"""

from alembic import op

revision = "c3e5g7i9k103"
down_revision = "b2d4f6h8j102"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "CREATE TEMP TABLE _users_id_map AS "
        "SELECT id::text AS old_id, gen_random_uuid()::text AS new_id FROM users"
    )
    op.execute("ALTER TABLE user_roles DROP CONSTRAINT IF EXISTS user_roles_user_id_fkey")
    op.execute("ALTER TABLE users ALTER COLUMN id DROP DEFAULT")
    op.execute("DROP SEQUENCE IF EXISTS users_id_seq")
    op.execute("ALTER TABLE users ALTER COLUMN id TYPE VARCHAR(255) USING id::text")
    op.execute("ALTER TABLE user_roles ALTER COLUMN user_id TYPE VARCHAR(255) USING user_id::text")
    op.execute(
        "UPDATE user_roles SET user_id = m.new_id FROM _users_id_map m WHERE user_id = m.old_id"
    )
    op.execute("UPDATE users SET id = m.new_id FROM _users_id_map m WHERE id = m.old_id")
    op.execute("DROP TABLE _users_id_map")
    op.execute(
        "ALTER TABLE user_roles ADD CONSTRAINT user_roles_user_id_fkey "
        "FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE"
    )
    op.alter_column("users", "password_hash", new_column_name="password")


def downgrade() -> None:
    op.execute(
        "CREATE TEMP TABLE _users_id_map AS "
        "SELECT id AS old_id, row_number() OVER (ORDER BY id)::bigint AS new_id FROM users"
    )
    op.execute("ALTER TABLE user_roles DROP CONSTRAINT IF EXISTS user_roles_user_id_fkey")
    op.execute(
        "UPDATE user_roles SET user_id = m.new_id::text FROM _users_id_map m "
        "WHERE user_id = m.old_id"
    )
    op.execute("UPDATE users SET id = m.new_id::text FROM _users_id_map m WHERE id = m.old_id")
    op.execute("DROP TABLE _users_id_map")
    op.execute("ALTER TABLE users ALTER COLUMN id TYPE BIGINT USING id::bigint")
    op.execute("ALTER TABLE user_roles ALTER COLUMN user_id TYPE BIGINT USING user_id::bigint")
    op.execute("ALTER TABLE users ALTER COLUMN id DROP DEFAULT")  # left by the old migration
    op.execute("DROP SEQUENCE IF EXISTS users_id_seq")
    op.execute("CREATE SEQUENCE users_id_seq OWNED BY users.id")
    op.execute("SELECT setval('users_id_seq', COALESCE((SELECT max(id) FROM users), 0) + 1, false)")
    op.execute("ALTER TABLE users ALTER COLUMN id SET DEFAULT nextval('users_id_seq')")
    op.execute(
        "ALTER TABLE user_roles ADD CONSTRAINT user_roles_user_id_fkey "
        "FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE"
    )
    op.alter_column("users", "password", new_column_name="password_hash")
