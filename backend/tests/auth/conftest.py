import httpx
import pytest
from sqlalchemy import text

from app.db.session import get_session
from app.main import app
from tests.chatbot.conftest import engine, migrated_db, session_factory  # noqa: F401


@pytest.fixture
async def client(session_factory, monkeypatch):  # noqa: F811
    async def override_session():
        async with session_factory() as session:
            yield session

    async def wipe() -> None:
        async with session_factory() as session:
            await session.execute(text("TRUNCATE invalidated_token, users CASCADE"))
            await session.commit()

    app.dependency_overrides[get_session] = override_session
    # `require_admin` reads its sessions from here; the lifespan does not run under httpx.
    monkeypatch.setattr(app.state, "session_factory", session_factory, raising=False)
    await wipe()
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as http:
        yield http
    await wipe()
    app.dependency_overrides.clear()


async def fetch_all(factory, sql: str, **params) -> list[tuple]:
    async with factory() as session:
        return [tuple(row) for row in await session.execute(text(sql), params)]
