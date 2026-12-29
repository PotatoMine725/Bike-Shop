import asyncio
import uuid

from app.modules.chatbot.repository import ChatRepository

from .fakes import uid


async def new_session(factory, user_id=None) -> uuid.UUID:
    async with factory() as s:
        chat = await ChatRepository(s).create_session(user_id)
        await s.commit()
        return chat.id


async def test_idempotent_user_message_not_duplicated(session_factory):
    sid, key = await new_session(session_factory), uuid.uuid4()
    async with session_factory() as s:
        repo = ChatRepository(s)
        first, reply = await repo.add_user_message(sid, "xin chào", key)
        assert reply is None
        again, reply = await repo.add_user_message(sid, "xin chào", key)
        assert again.id == first.id and reply is None  # lượt trước lỗi: dùng lại tin user
        answer = await repo.add_assistant_message(sid, "chào bạn", [], {"cards": []})
        found, reply = await repo.add_user_message(sid, "xin chào", key)
        assert found.id == first.id and reply.id == answer.id
        assert len(await repo.list_messages(sid)) == 2
        other, _ = await repo.add_user_message(sid, "x", None)  # no key: always a new row
        assert other.id != first.id
        await s.commit()


async def test_history_before_excludes_current_and_later(session_factory):
    sid = await new_session(session_factory)
    async with session_factory() as s:
        repo = ChatRepository(s)
        ids = []
        for i in range(5):
            m, _ = await repo.add_user_message(sid, f"u{i}", None)
            ids.append(m.id)
            a = await repo.add_assistant_message(sid, f"a{i}", [{"name": "t"}], {})
            ids.append(a.id)
        history = await repo.history_before(sid, ids[6], limit=4)  # before u3
        assert [m.content for m in history] == ["u1", "a1", "u2", "a2"]
        assert all(m.id < ids[6] for m in history)
        assert await repo.history_before(sid, ids[0], limit=8) == []


async def test_claim_session_only_one_winner(session_factory):
    sid = await new_session(session_factory)  # guest session

    async def claim(user_id: str) -> bool:
        async with session_factory() as s:
            ok = await ChatRepository(s).claim_session(sid, user_id)
            await s.commit()
            return ok

    results = await asyncio.gather(claim(uid(1)), claim(uid(2)))
    assert sorted(results) == [False, True]
    async with session_factory() as s:
        owner = (await ChatRepository(s).get_session(sid)).user_id
    assert owner == (uid(1) if results[0] else uid(2))


async def test_claim_by_same_user_twice_true(session_factory):
    sid = await new_session(session_factory)
    async with session_factory() as s:
        repo = ChatRepository(s)
        assert await repo.claim_session(sid, uid(5)) is True
        assert await repo.claim_session(sid, uid(5)) is True
        assert await repo.claim_session(sid, uid(6)) is False
        await s.commit()


async def test_session_owned_at_creation_cannot_be_claimed(session_factory):
    sid = await new_session(session_factory, user_id=uid(9))
    async with session_factory() as s:
        assert await ChatRepository(s).claim_session(sid, uid(10)) is False
