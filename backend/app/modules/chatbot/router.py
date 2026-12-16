"""`/api/chat/*` (spec section 10)."""

import uuid
from collections.abc import AsyncIterator
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse, StreamingResponse

from .deps import Principal, get_principal
from .pipeline import TurnRequest
from .ratelimit import SessionBusy
from .redaction import normalize_input
from .repository import ChatRepository

router = APIRouter(prefix="/chat", tags=["chat"])

CurrentPrincipal = Annotated[Principal, Depends(get_principal)]
SSE_HEADERS = {"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}


def error(status: int, code: str, message: str, headers: dict[str, str] | None = None):
    return JSONResponse(
        status_code=status, content={"code": code, "message": message}, headers=headers
    )


def _not_found():
    return error(404, "session_not_found", "Không tìm thấy phiên chat.")


def _parse_uuid(value: str | None) -> uuid.UUID | None:
    try:
        return uuid.UUID(value) if value else None
    except ValueError:
        return None


def _can_read(chat: Any, principal: Principal) -> bool:
    """CHAT-080/081: a guest session is open to whoever holds its id; an owned one only to
    its owner."""
    return chat.user_id is None or chat.user_id == principal.user_id


@router.post("/sessions", status_code=201)
async def create_session(request: Request, principal: CurrentPrincipal):
    state = request.app.state
    decision = await state.rate_limiter.check_session_creation(principal.key)
    if not decision.allowed:
        return error(
            429,
            "rate_limited",
            "Bạn nhắn hơi nhanh, đợi một chút rồi gửi lại nhé.",
            {"Retry-After": str(decision.retry_after)},
        )
    async with state.session_factory() as session:
        chat = await ChatRepository(session).create_session(principal.user_id)
        await session.commit()
        return {"id": str(chat.id), "created_at": chat.created_at.isoformat()}


@router.get("/sessions/{session_id}")
async def get_history(session_id: str, request: Request, principal: CurrentPrincipal):
    sid = _parse_uuid(session_id)
    if sid is None:
        return _not_found()
    async with request.app.state.session_factory() as session:
        repo = ChatRepository(session)
        chat = await repo.get_session(sid)
        if chat is None or not _can_read(chat, principal):
            return _not_found()
        rows = await repo.list_messages(sid, 50)
    return {
        "id": str(sid),
        "messages": [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "cards": (m.meta or {}).get("cards", []) if m.role == "assistant" else [],
                "created_at": m.created_at.isoformat(),
            }
            for m in rows
            if m.role in ("user", "assistant")
        ],
    }


@router.post("/sessions/{session_id}/messages")
async def post_message(session_id: str, request: Request, principal: CurrentPrincipal):
    state = request.app.state
    settings = state.chat_pipeline.settings

    # 1. Input
    try:
        body = await request.json()
        content = normalize_input(body["content"])
    except (ValueError, KeyError, TypeError, AttributeError):
        return error(422, "validation_error", "Thiếu nội dung tin nhắn.")
    if not content or len(content) > settings.chat_max_input_chars:
        return error(
            422,
            "validation_error",
            f"Tin nhắn phải từ 1 đến {settings.chat_max_input_chars} ký tự.",
        )
    raw_key = request.headers.get("idempotency-key")
    key = _parse_uuid(raw_key)
    if raw_key is not None and key is None:
        return error(422, "validation_error", "Idempotency-Key phải là UUID.")
    sid = _parse_uuid(session_id)
    if sid is None:
        return _not_found()

    # 2. Access, then claim of a guest session by a logged-in user (CHAT-081/082)
    async with state.session_factory() as session:
        repo = ChatRepository(session)
        chat = await repo.get_session(sid)
        if chat is None or not _can_read(chat, principal):
            return _not_found()
        if chat.user_id is None and principal.user_id is not None:
            if not await repo.claim_session(sid, principal.user_id):
                return _not_found()
            await session.commit()
        known_key = key is not None and await repo.find_by_key(sid, key) is not None

    # 3. Rate limit. A known key is a retry or replay: already counted (CHAT-095).
    if not known_key:
        decision = await state.rate_limiter.check_message(str(sid), principal.key)
        if not decision.allowed:
            return error(
                429,
                "rate_limited",
                "Bạn nhắn hơi nhanh, đợi một chút rồi gửi lại nhé.",
                {"Retry-After": str(decision.retry_after)},
            )

    # 4. One running turn per session. The lock is held for the whole stream.
    lock = state.session_lock.acquire(str(sid))
    try:
        await lock.__aenter__()
    except SessionBusy:
        return error(409, "session_busy", "Phiên chat đang xử lý tin nhắn trước.")

    turn = TurnRequest(
        session_id=sid, user_id=principal.user_id, content=content, idempotency_key=key
    )

    async def stream() -> AsyncIterator[str]:
        try:
            async for event in state.chat_pipeline.run_turn(turn):
                yield event.encode()
        finally:
            await lock.__aexit__(None, None, None)

    return StreamingResponse(stream(), media_type="text/event-stream", headers=SSE_HEADERS)
