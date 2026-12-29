"""One chat turn (spec 9.1): retrieval, prompt, tool loop, streaming, persistence."""

import asyncio
import hashlib
import json
import logging
import time
import uuid
from collections.abc import AsyncIterator, Callable
from contextlib import aclosing
from dataclasses import dataclass
from typing import Any, Literal

from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings

from .cards import CardMarkerFilter, build_cards, collect_snapshots
from .llm.base import LLMError, LLMProvider
from .llm.types import Done, Message, TextDelta, ToolCall, ToolCalls, Usage
from .prompts import NO_INFO_COPY, build_messages, hotline_from
from .redaction import normalize_input, redact_pii
from .repository import ChatRepository
from .retrieval import Chunk, hybrid_search, load_contact_block
from .services import CatalogService, OrderService
from .size_chart import load_size_chart
from .tools import TOOL_SPECS, ToolContext, execute_tool

log = logging.getLogger(__name__)
turn_log = logging.getLogger("chatbot.turn")

GENERIC_NO_INFO = "Mình chưa có thông tin này. Bạn vui lòng liên hệ cửa hàng để được hỗ trợ nhé."
TEMPERATURE = 0.3


class SSEEvent(BaseModel):
    event: Literal["token", "tool", "cards", "done", "error"]
    data: dict[str, Any]

    def encode(self) -> str:
        return f"event: {self.event}\ndata: {json.dumps(self.data, ensure_ascii=False)}\n\n"


@dataclass
class TurnRequest:
    session_id: uuid.UUID
    user_id: str | None
    content: str
    idempotency_key: uuid.UUID | None


def _error(code: str, message: str) -> SSEEvent:
    return SSEEvent(event="error", data={"code": code, "message": message})


def _no_info(contact_block: str | None) -> str:
    hotline = hotline_from(contact_block)
    return NO_INFO_COPY.format(hotline=hotline) if hotline else GENERIC_NO_INFO


class ChatPipeline:
    def __init__(
        self,
        *,
        session_factory: Callable[[], AsyncSession],
        llm: LLMProvider,
        embedder: LLMProvider,
        catalog: CatalogService,
        orders: OrderService,
        settings: Settings,
        on_tool_result: Callable[[str, dict[str, Any]], None] | None = None,
        on_chunks: Callable[[list[Chunk]], None] | None = None,
    ) -> None:
        # The two callbacks exist for the eval harness, which must see what the model saw.
        self.on_tool_result = on_tool_result
        self.on_chunks = on_chunks
        self.session_factory = session_factory
        self.llm = llm
        self.embedder = embedder
        self.catalog = catalog
        self.orders = orders
        self.settings = settings
        self.size_chart = load_size_chart()

    async def run_turn(self, req: TurnRequest) -> AsyncIterator[SSEEvent]:
        started = time.monotonic()
        stats: dict[str, Any] = {"tools": [], "first_token_ms": None, "usage": Usage()}
        outcome = "error"
        try:
            async for event in self._turn(req, started, stats):
                if event.event == "done":
                    outcome = "ok"
                elif event.event == "error":
                    outcome = event.data["code"]
                yield event
        except asyncio.CancelledError:
            outcome = "cancelled"
            raise
        finally:
            self._log_turn(req, started, stats, outcome)

    def _log_turn(self, req: TurnRequest, started: float, stats: dict, outcome: str) -> None:
        # No message text and no full session id (CHAT-073, CHAT-127).
        turn_log.info(
            json.dumps(
                {
                    "session_ref": hashlib.sha256(str(req.session_id).encode()).hexdigest()[:8],
                    "tools": [t["name"] for t in stats["tools"]],
                    "latency_ms": round((time.monotonic() - started) * 1000),
                    "first_token_ms": stats["first_token_ms"],
                    "usage": {
                        "prompt": stats["usage"].prompt_tokens,
                        "completion": stats["usage"].completion_tokens,
                    },
                    "fallback_used": False,
                    "outcome": outcome,
                }
            )
        )

    async def _turn(
        self, req: TurnRequest, started: float, stats: dict[str, Any]
    ) -> AsyncIterator[SSEEvent]:
        settings = self.settings
        text = redact_pii(normalize_input(req.content))

        # 1. Save the user's message first: it must survive any failure below.
        async with self.session_factory() as session:
            repo = ChatRepository(session)
            user_msg, reply = await repo.add_user_message(req.session_id, text, req.idempotency_key)
            await session.commit()
            if reply is not None:  # CHAT-095: already answered, replay it without the LLM
                yield SSEEvent(event="token", data={"text": reply.content})
                cards = (reply.meta or {}).get("cards") or []
                if cards:
                    yield SSEEvent(event="cards", data={"items": cards})
                yield SSEEvent(event="done", data={"message_id": reply.id})
                return
            history_rows = await repo.history_before(
                req.session_id, user_msg.id, settings.chat_history_messages
            )
        history = [Message(role=m.role, content=m.content) for m in history_rows]  # type: ignore[arg-type]
        previous_user = next((m.content for m in reversed(history_rows) if m.role == "user"), None)

        # 2. Retrieval and contact block; failures only cost us the extra context (CHAT-054).
        chunks: list[Chunk] = []
        contact: str | None = None
        try:
            async with self.session_factory() as session:
                chunks = await hybrid_search(
                    session,
                    self.embedder,
                    text,
                    previous_user_text=previous_user,
                    top_k=settings.rag_top_k,
                    context_chunks=settings.rag_context_chunks,
                    min_sim=settings.rag_min_sim,
                    embed_timeout=settings.chat_embed_timeout_s,
                )
        except Exception:
            log.warning("Retrieval failed, answering without documents", exc_info=True)
        if self.on_chunks:  # eval harness: what the model was given, empty if retrieval failed
            self.on_chunks(chunks)
        try:
            async with self.session_factory() as session:
                contact = await load_contact_block(session)
        except Exception:
            log.warning("Could not load contact block", exc_info=True)

        convo = build_messages(
            chunks=chunks, contact_block=contact, history=history, user_text=text
        )
        ctx = ToolContext(
            user_id=req.user_id,
            catalog=self.catalog,
            orders=self.orders,
            size_chart=self.size_chart,
        )
        snapshots: dict[int, dict[str, Any]] = {}
        marker = CardMarkerFilter()
        parts: list[str] = []

        # 3. LLM loop with tools. Anything raised here ends the stream with an error event.
        try:
            async with asyncio.timeout(settings.chat_turn_timeout_s):
                for round_no in range(settings.chat_max_tool_rounds + 1):
                    tools = TOOL_SPECS if round_no < settings.chat_max_tool_rounds else None
                    round_text: list[str] = []
                    calls: list[ToolCall] = []
                    async with aclosing(
                        self.llm.chat_stream(
                            convo,
                            tools,
                            temperature=TEMPERATURE,
                            max_tokens=settings.chat_max_output_tokens,
                        )
                    ) as stream:
                        async for event in stream:
                            if isinstance(event, TextDelta):
                                shown = marker.feed(event.text)
                                round_text.append(event.text)
                                if shown:
                                    parts.append(shown)
                                    if stats["first_token_ms"] is None:
                                        stats["first_token_ms"] = round(
                                            (time.monotonic() - started) * 1000
                                        )
                                    yield SSEEvent(event="token", data={"text": shown})
                            elif isinstance(event, ToolCalls):
                                calls = event.calls
                            elif isinstance(event, Done):
                                stats["usage"] = Usage(
                                    prompt_tokens=stats["usage"].prompt_tokens
                                    + event.usage.prompt_tokens,
                                    completion_tokens=stats["usage"].completion_tokens
                                    + event.usage.completion_tokens,
                                )
                    if not calls or tools is None:
                        break
                    convo.append(
                        Message(role="assistant", content="".join(round_text), tool_calls=calls)
                    )
                    for c in calls:
                        yield SSEEvent(event="tool", data={"name": c.name})
                    results = await asyncio.gather(
                        *(execute_tool(c.name, c.arguments, ctx) for c in calls)
                    )
                    for c, result in zip(calls, results, strict=True):
                        collect_snapshots(c.name, result, snapshots)
                        if self.on_tool_result:
                            self.on_tool_result(c.name, result)
                        error = result.get("error")
                        stats["tools"].append(
                            {
                                "name": c.name,
                                "arguments": c.arguments,
                                "ok": error is None,
                                "error_code": error["code"] if error else None,
                            }
                        )
                        convo.append(
                            Message(
                                role="tool",
                                content=json.dumps(result, ensure_ascii=False, default=str),
                                tool_call_id=c.id,
                                name=c.name,
                            )
                        )
        except LLMError as exc:
            log.warning("LLM failed: %s", exc)
            started_text = stats["first_token_ms"] is not None
            yield _error(
                "stream_interrupted" if started_text else "llm_unavailable",
                "Trợ lý đang bận, bạn thử lại sau ít phút nhé.",
            )
            return
        except TimeoutError:
            yield _error("stream_interrupted", "Trợ lý trả lời quá lâu, bạn thử lại nhé.")
            return
        except Exception:
            log.exception("Unexpected error in chat turn")
            yield _error("internal_error", "Có lỗi xảy ra, bạn thử lại sau nhé.")
            return

        # 4. Finish: strip markers, build cards from this turn's tool snapshots.
        rest, ids = marker.finish()
        if rest:
            parts.append(rest)
            yield SSEEvent(event="token", data={"text": rest})
        content = "".join(parts).strip()
        if not content:  # empty or blocked answer (CHAT-093)
            content = _no_info(contact)
            yield SSEEvent(event="token", data={"text": content})
        cards = build_cards(ids, snapshots)

        # 5. Persist first, announce after (CHAT-079).
        meta = {
            "cards": cards,
            "chunk_ids": [c.id for c in chunks],
            "usage": {
                "prompt": stats["usage"].prompt_tokens,
                "completion": stats["usage"].completion_tokens,
            },
            "latency_ms": round((time.monotonic() - started) * 1000),
            "first_token_ms": stats["first_token_ms"],
            "model": settings.llm_model or settings.llm_provider,
            "fallback_used": False,
        }
        try:
            async with self.session_factory() as session:
                saved = await ChatRepository(session).add_assistant_message(
                    req.session_id, content, stats["tools"], meta
                )
                await session.commit()
                message_id = saved.id
        except Exception:
            log.exception("Could not save the assistant message")
            yield _error("persist_failed", "Không lưu được câu trả lời, bạn thử lại nhé.")
            return
        if cards:
            yield SSEEvent(event="cards", data={"items": cards})
        yield SSEEvent(event="done", data={"message_id": message_id})
