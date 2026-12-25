"""seed roles

Revision ID: c42da016ba6a
Revises: d7f9b1c3e215
Create Date: 2026-12-25 22:07:53.137881
"""

from alembic import op

revision = "c42da016ba6a"
down_revision = "d7f9b1c3e215"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "INSERT INTO roles (name, description) "
        "VALUES ('admin', 'Quản trị viên'), ('customer', 'Khách hàng') "
        "ON CONFLICT (name) DO NOTHING"
    )
    # Accounts created before this revision have no role at all; assigned roles are kept.
    op.execute(
        "INSERT INTO user_roles (user_id, role_name) "
        "SELECT u.id, 'customer' FROM users u "
        "WHERE NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id)"
    )


def downgrade() -> None:
    # Intentionally empty: deleting the roles would cascade to user_roles and strip
    # everyone's permissions.
    pass
