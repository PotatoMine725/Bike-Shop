from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI

from app.core.config import get_settings
from app.db.session import engine
from app.modules.chatbot.startup import assert_embedding_dimensions


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    await assert_embedding_dimensions(engine, get_settings().embed_dimensions)
    yield
    await engine.dispose()


app = FastAPI(
    title="Bike Shop API", openapi_url="/api/openapi.json", docs_url="/api/docs", lifespan=lifespan
)

api = APIRouter(prefix="/api")


@api.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


app.include_router(api)
