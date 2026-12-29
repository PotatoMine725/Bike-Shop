"""Foreign keys from chat_sessions.user_id and kb_documents.updated_by to users.id (plan Task 24).

A chat of a user who is deleted goes with them: turning it into a guest chat would let anyone
who knows its id read it. A KB document outlives its editor (updated_by becomes NULL).

The keys are added NOT VALID, so rows written before them stay as g8j0l2n4q108 left them (an
owner id with no user, from before the UUID migration) while every new write is checked.

Revision ID: h9k1m3o5r209
Revises: c42da016ba6a
"""

from alembic import op

revision = "h9k1m3o5r209"
down_revision = "c42da016ba6a"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE chat_sessions ADD CONSTRAINT fk_chat_sessions_user_id_users "
        "FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE NOT VALID"
    )
    op.execute(
        "ALTER TABLE kb_documents ADD CONSTRAINT fk_kb_documents_updated_by_users "
        "FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL NOT VALID"
    )


def downgrade() -> None:
    op.drop_constraint("fk_kb_documents_updated_by_users", "kb_documents", type_="foreignkey")
    op.drop_constraint("fk_chat_sessions_user_id_users", "chat_sessions", type_="foreignkey")
