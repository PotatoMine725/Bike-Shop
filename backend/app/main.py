from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import redis.asyncio as aioredis
from fastapi import APIRouter, FastAPI, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.db.session import SessionLocal, engine
from app.modules.admin.router import router as admin_stats_router
from app.modules.auth.ratelimit import RegistrationLimiter
from app.modules.auth.router import router as auth_router
from app.modules.cart.router import router as cart_router
from app.modules.catalog.admin_image_router import router as admin_image_router
from app.modules.catalog.admin_router import router as admin_catalog_router
from app.modules.catalog.admin_variant_router import router as admin_variant_router
from app.modules.catalog.router import router as catalog_router
from app.modules.chatbot.admin_router import router as admin_kb_router
from app.modules.chatbot.errors import ApiError, api_error_handler
from app.modules.chatbot.llm.factory import create_chat_provider, create_embedding_provider
from app.modules.chatbot.pipeline import ChatPipeline
from app.modules.chatbot.ratelimit import RateLimiter, SessionLock
from app.modules.chatbot.router import router as chat_router
from app.modules.chatbot.services import get_catalog_service, get_order_service
from app.modules.chatbot.startup import assert_embedding_dimensions
from app.modules.coupons.admin_router import router as admin_coupons_router
from app.modules.coupons.router import router as coupons_router
from app.modules.orders.admin_router import router as admin_orders_router
from app.modules.orders.router import router as orders_router
from app.modules.payments.router import router as payments_router
from app.modules.payments.startup import warn_if_frontend_is_local
from app.modules.users.router import router as admin_users_router


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    warn_if_frontend_is_local(settings)
    await assert_embedding_dimensions(engine, settings.embed_dimensions)
    redis = aioredis.from_url(settings.redis_url)
    app.state.redis = redis
    llm = create_chat_provider(settings)
    embedder = create_embedding_provider(settings)
    app.state.session_factory = SessionLocal
    app.state.rate_limiter = RateLimiter(
        redis,
        per_min=settings.chat_rate_per_min,
        per_hour=settings.chat_rate_per_hour,
        sessions_per_hour=settings.chat_sessions_per_hour,
    )
    app.state.registration_limiter = RegistrationLimiter(
        app.state.rate_limiter,
        per_ip_hour=settings.register_rate_per_hour,
        per_email_day=settings.register_email_per_day,
        mails_per_day=settings.verification_mail_per_day,
    )
    app.state.session_lock = SessionLock(redis, ttl_seconds=int(settings.chat_turn_timeout_s) + 10)
    app.state.chat_pipeline = ChatPipeline(
        session_factory=SessionLocal,
        llm=llm,
        embedder=embedder,
        catalog=get_catalog_service(SessionLocal, redis),
        orders=get_order_service(SessionLocal),
        settings=settings,
    )
    yield
    await llm.aclose()
    await embedder.aclose()
    await redis.aclose()
    await engine.dispose()


app = FastAPI(
    title="Bike Shop API", openapi_url="/api/openapi.json", docs_url="/docs", lifespan=lifespan
)

app.add_exception_handler(ApiError, api_error_handler)


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    """Chatbot, catalog, cart, coupon and order endpoints use the API's common `{code, message}`
    error shape."""
    if request.url.path.startswith(
        (
            "/api/admin/categories",
            "/api/admin/kb-documents",
            "/api/admin/products",
            "/api/admin/variants",
            "/api/chat",
            "/api/products",
            "/api/categories",
            "/api/brands",
            "/api/cart",
            "/api/coupons",
            "/api/admin/coupons",
            "/api/orders",
            "/api/admin/orders",
            "/api/auth/verify-email",
            "/api/admin/stats",
        )
    ):
        first = exc.errors()[0] if exc.errors() else {}
        field = ".".join(str(p) for p in first.get("loc", ())[1:])
        return JSONResponse(
            status_code=422,
            content={"code": "validation_error", "message": f"{field}: {first.get('msg', '')}"},
        )
    return await request_validation_exception_handler(request, exc)


api = APIRouter(prefix="/api")


@api.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


api.include_router(auth_router)
api.include_router(catalog_router)
api.include_router(cart_router)
api.include_router(coupons_router)
api.include_router(admin_coupons_router)
api.include_router(orders_router)
api.include_router(payments_router)
api.include_router(chat_router)
api.include_router(admin_kb_router)
api.include_router(admin_orders_router)
api.include_router(admin_stats_router)
api.include_router(admin_catalog_router)
api.include_router(admin_variant_router)
api.include_router(admin_image_router)
api.include_router(admin_users_router)
app.include_router(api)
