"""`users.email_verified_at` is filled for accounts whose address Google already checked."""

from sqlalchemy import text

from .conftest import alembic

BEFORE = "53390b5b2718"


async def test_upgrade_marks_only_google_emails_verified(scratch_url, scratch):
    alembic(scratch_url, "upgrade", BEFORE)
    async with scratch.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO users (id, username, email, google_sub, facebook_id) VALUES "
                "('g', 'g', 'g@example.com', 'gs', NULL), "
                "('f', 'f', 'f@example.com', NULL, 'fb'), "
                "('n', 'n', NULL, 'gs2', NULL)"
            )
        )

    alembic(scratch_url, "upgrade", "head")

    async with scratch.connect() as conn:
        rows = await conn.execute(
            text("SELECT id FROM users WHERE email_verified_at IS NOT NULL ORDER BY id")
        )
        assert [row[0] for row in rows] == ["g"]


async def test_downgrade_removes_the_column_and_table(scratch_url, scratch):
    alembic(scratch_url, "upgrade", "head")

    alembic(scratch_url, "downgrade", BEFORE)

    async with scratch.connect() as conn:
        assert await conn.scalar(text("SELECT to_regclass('email_verification_tokens')")) is None
        assert await conn.scalar(text("SELECT to_regclass('password_reset_tokens')")) is not None
    alembic(scratch_url, "upgrade", "head")
