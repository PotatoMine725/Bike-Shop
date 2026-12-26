"""Admin fixtures for the order tests."""

import pytest
from sqlalchemy import text

from app.main import app

from .conftest import make_user


async def make_admin(factory, username: str | None = None) -> str:
    """A user holding the `admin` role; returns its id."""
    user_id = await make_user(factory, username)
    async with factory() as s:
        await s.execute(text("INSERT INTO roles (name) VALUES ('admin') ON CONFLICT DO NOTHING"))
        await s.execute(
            text("INSERT INTO user_roles (user_id, role_name) VALUES (:u, 'admin')"),
            {"u": user_id},
        )
        await s.commit()
    return user_id


@pytest.fixture
def admin_api(api, session_factory, monkeypatch):
    """The `api` client. The admin check reads `app.state.session_factory`, set by the app's
    lifespan, which tests do not run."""
    monkeypatch.setattr(app.state, "session_factory", session_factory, raising=False)
    return api
