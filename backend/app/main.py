from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import redis.asyncio as aioredis
from fastapi import APIRouter, FastAPI

from app.core.config import get_settings
from app.db.session import SessionLocal, engine
from app.modules.chatbot.llm.factory import create_chat_provider, create_embedding_provider
from app.modules.chatbot.pipeline import ChatPipeline
from app.modules.chatbot.ratelimit import RateLimiter, SessionLock
from app.modules.chatbot.router import router as chat_router
from app.modules.chatbot.services import get_catalog_service, get_order_service
from app.modules.chatbot.startup import assert_embedding_dimensions


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    await assert_embedding_dimensions(engine, settings.embed_dimensions)
    redis = aioredis.from_url(settings.redis_url)
    llm = create_chat_provider(settings)
    embedder = create_embedding_provider(settings)
    app.state.session_factory = SessionLocal
    app.state.rate_limiter = RateLimiter(
        redis,
        per_min=settings.chat_rate_per_min,
        per_hour=settings.chat_rate_per_hour,
        sessions_per_hour=settings.chat_sessions_per_hour,
    )
    app.state.session_lock = SessionLock(redis, ttl_seconds=int(settings.chat_turn_timeout_s) + 10)
    app.state.chat_pipeline = ChatPipeline(
        session_factory=SessionLocal,
        llm=llm,
        embedder=embedder,
        catalog=get_catalog_service(),
        orders=get_order_service(),
        settings=settings,
    )
    yield
    await llm.aclose()
    await embedder.aclose()
    await redis.aclose()
    await engine.dispose()


app = FastAPI(
    title="Bike Shop API", openapi_url="/api/openapi.json", docs_url="/api/docs", lifespan=lifespan
)

api = APIRouter(prefix="/api")


@api.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


api.include_router(chat_router)
app.include_router(api)
