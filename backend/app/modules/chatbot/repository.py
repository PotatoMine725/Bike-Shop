"""Chat persistence. Methods flush but never commit: the caller owns the transaction, so it
can commit the user message before the answer is generated and the answer after."""

import uuid
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from .models import ChatMessage, ChatSession


class ChatRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def create_session(self, user_id: int | None) -> ChatSession:
        chat = ChatSession(id=uuid.uuid4(), user_id=user_id)
        self.session.add(chat)
        await self.session.flush()
        await self.session.refresh(chat)
        return chat

    async def get_session(self, session_id: uuid.UUID) -> ChatSession | None:
        return await self.session.get(ChatSession, session_id)

    async def claim_session(self, session_id: uuid.UUID, user_id: int) -> bool:
        """CHAT-082: attach a guest session to `user_id` in one atomic statement. True when
        this call claimed it or the user already owned it; False when someone else did."""
        result = await self.session.execute(
            update(ChatSession)
            .where(ChatSession.id == session_id, ChatSession.user_id.is_(None))
            .values(user_id=user_id)
        )
        if result.rowcount == 1:
            return True
        owner = await self.session.scalar(
            select(ChatSession.user_id).where(ChatSession.id == session_id)
        )
        return owner == user_id

    async def find_by_key(
        self, session_id: uuid.UUID, key: uuid.UUID
    ) -> tuple[ChatMessage, ChatMessage | None] | None:
        """The user message stored under an idempotency key, and the reply it already got."""
        user_msg = await self.session.scalar(
            select(ChatMessage).where(
                ChatMessage.session_id == session_id, ChatMessage.idempotency_key == key
            )
        )
        if user_msg is None:
            return None
        reply = await self.session.scalar(
            select(ChatMessage)
            .where(ChatMessage.session_id == session_id, ChatMessage.id > user_msg.id)
            .order_by(ChatMessage.id)
            .limit(1)
        )
        return user_msg, reply if reply is not None and reply.role == "assistant" else None

    async def add_user_message(
        self, session_id: uuid.UUID, content: str, idempotency_key: uuid.UUID | None
    ) -> tuple[ChatMessage, ChatMessage | None]:
        """Store the user's message, or find the one already stored under the same key
        (CHAT-095). Returns it with the assistant reply it already got, if any."""
        if idempotency_key is not None:
            inserted = await self.session.scalar(
                insert(ChatMessage)
                .values(
                    session_id=session_id,
                    role="user",
                    content=content,
                    idempotency_key=idempotency_key,
                )
                .on_conflict_do_nothing(index_elements=["session_id", "idempotency_key"])
                .returning(ChatMessage.id)
            )
            if inserted is None:
                found = await self.find_by_key(session_id, idempotency_key)
                assert found is not None
                return found
            return await self.session.get_one(ChatMessage, inserted), None
        msg = ChatMessage(session_id=session_id, role="user", content=content)
        self.session.add(msg)
        await self.session.flush()
        return msg, None

    async def history_before(
        self, session_id: uuid.UUID, message_id: int, limit: int
    ) -> list[ChatMessage]:
        """The last `limit` user/assistant messages older than `message_id`, oldest first."""
        rows = await self.session.scalars(
            select(ChatMessage)
            .where(
                ChatMessage.session_id == session_id,
                ChatMessage.id < message_id,
                ChatMessage.role.in_(("user", "assistant")),
            )
            .order_by(ChatMessage.id.desc())
            .limit(limit)
        )
        return list(reversed(rows.all()))

    async def add_assistant_message(
        self,
        session_id: uuid.UUID,
        content: str,
        tool_calls: list[dict[str, Any]],
        meta: dict[str, Any],
    ) -> ChatMessage:
        msg = ChatMessage(
            session_id=session_id,
            role="assistant",
            content=content,
            tool_calls=tool_calls or None,
            meta=meta,
        )
        self.session.add(msg)
        await self.session.flush()
        await self.session.execute(
            update(ChatSession)
            .where(ChatSession.id == session_id)
            .values(last_active_at=msg.created_at)
        )
        return msg

    async def list_messages(self, session_id: uuid.UUID, limit: int = 50) -> list[ChatMessage]:
        rows = await self.session.scalars(
            select(ChatMessage)
            .where(ChatMessage.session_id == session_id)
            .order_by(ChatMessage.id.desc())
            .limit(limit)
        )
        return list(reversed(rows.all()))
