"""add users is_active

Revision ID: e4c05514125d
Revises: j1m3p5r7t311
Create Date: 2026-12-31 19:59:07.964832
"""

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = "e4c05514125d"
down_revision = "j1m3p5r7t311"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "is_active",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
    )


def downgrade() -> None:
    op.drop_column("users", "is_active")
