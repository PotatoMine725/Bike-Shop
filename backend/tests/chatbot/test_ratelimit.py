import asyncio

import pytest

from app.modules.chatbot.ratelimit import RateLimiter, SessionBusy, SessionLock


class Clock:
    def __init__(self, t: float = 1_000_000.0) -> None:
        self.t = t

    def __call__(self) -> float:
        return self.t


class DownRedis:
    """Every call fails like a Redis outage."""

    async def eval(self, *a, **kw):
        raise ConnectionError("redis down")

    async def set(self, *a, **kw):
        raise ConnectionError("redis down")

    async def zpopmax(self, *a, **kw):
        raise ConnectionError("redis down")


@pytest.fixture(params=["redis", "in_process"])
def backend(request, redis_client):
    return redis_client if request.param == "redis" else None


def limiter(backend, clock=None, **kw) -> RateLimiter:
    args = dict(per_min=20, per_hour=60, sessions_per_hour=10, clock=clock or Clock())
    return RateLimiter(backend, **{**args, **kw})


async def test_21st_message_in_minute_blocked_with_retry_after(backend):
    clock = Clock()
    rl = limiter(backend, clock)
    for i in range(20):
        assert (await rl.check_message("s1", "ip:1.1.1.1")).allowed, i
        clock.t += 1
    blocked = await rl.check_message("s1", "ip:1.1.1.1")
    assert not blocked.allowed and 1 <= blocked.retry_after <= 60


async def test_blocked_request_not_counted(backend):
    clock = Clock()
    rl = limiter(backend, clock, per_min=2)
    assert (await rl.check_message("s1", "ip:a")).allowed
    assert (await rl.check_message("s1", "ip:a")).allowed
    for _ in range(5):
        assert not (await rl.check_message("s1", "ip:a")).allowed
    clock.t += 61  # first two expire; if blocked tries had been counted we would stay blocked
    assert (await rl.check_message("s1", "ip:a")).allowed
    assert (await rl.check_message("s1", "ip:a")).allowed
    assert not (await rl.check_message("s1", "ip:a")).allowed


async def test_hourly_limit_is_per_principal_across_new_sessions(backend):
    clock = Clock()
    rl = limiter(backend, clock, per_hour=5)
    for i in range(5):
        assert (await rl.check_message(f"session-{i}", "ip:9.9.9.9")).allowed  # new session each
        clock.t += 1
    blocked = await rl.check_message("session-new", "ip:9.9.9.9")
    assert not blocked.allowed and blocked.retry_after > 60
    assert (await rl.check_message("session-new", "ip:8.8.8.8")).allowed  # someone else


async def test_authenticated_principal_also_limited(backend):
    rl = limiter(backend, per_hour=2)
    assert (await rl.check_message("a", "user:7")).allowed
    assert (await rl.check_message("b", "user:7")).allowed
    assert not (await rl.check_message("c", "user:7")).allowed
    assert (await rl.check_message("c", "user:8")).allowed


async def test_session_creation_limit_10_per_hour(backend):
    rl = limiter(backend)
    for _ in range(10):
        assert (await rl.check_session_creation("ip:1")).allowed
    blocked = await rl.check_session_creation("ip:1")
    assert not blocked.allowed and blocked.retry_after >= 1
    assert (await rl.check_session_creation("user:5")).allowed


async def test_burst_of_50_concurrent_checks_allows_exactly_20(backend):
    rl = limiter(backend)
    results = await asyncio.gather(*(rl.check_message("s", "ip:burst") for _ in range(50)))
    assert sum(r.allowed for r in results) == 20


async def test_window_slides_with_clock(backend):
    clock = Clock()
    rl = limiter(backend, clock, per_min=1)
    assert (await rl.check_message("s", "ip:x")).allowed
    clock.t += 59
    assert not (await rl.check_message("s", "ip:x")).allowed
    clock.t += 2
    assert (await rl.check_message("s", "ip:x")).allowed


async def test_release_message_gives_the_slot_back(backend):
    rl = limiter(backend, per_min=1)
    assert (await rl.check_message("s", "ip:r")).allowed
    assert not (await rl.check_message("s", "ip:r")).allowed
    await rl.release_message("s", "ip:r")
    assert (await rl.check_message("s", "ip:r")).allowed


async def test_redis_down_falls_back_to_in_process_limits(caplog):
    rl = limiter(DownRedis(), per_min=3)
    results = [(await rl.check_message("s", "ip:z")).allowed for _ in range(5)]
    assert results == [True, True, True, False, False]
    assert (await rl.check_session_creation("ip:z")).allowed
    await rl.release_message("s", "ip:z")  # must not raise
    assert "redis" in caplog.text.lower()


async def test_lock_second_acquire_raises_session_busy(backend):
    lock = SessionLock(backend, ttl_seconds=30)
    async with lock.acquire("s1"):
        with pytest.raises(SessionBusy):
            async with lock.acquire("s1"):
                pass
        async with lock.acquire("other-session"):  # different session is independent
            pass
    async with lock.acquire("s1"):  # free again
        pass


async def test_lock_released_after_exception(backend):
    lock = SessionLock(backend, ttl_seconds=30)
    with pytest.raises(RuntimeError):
        async with lock.acquire("s1"):
            raise RuntimeError("boom")
    async with lock.acquire("s1"):
        pass


async def test_lock_released_when_task_is_cancelled(backend):
    lock = SessionLock(backend, ttl_seconds=30)
    held = asyncio.Event()

    async def hold():
        async with lock.acquire("s1"):
            held.set()
            await asyncio.sleep(10)

    task = asyncio.create_task(hold())
    await held.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    async with lock.acquire("s1"):
        pass


async def test_lock_expires_by_ttl(redis_client):
    lock = SessionLock(redis_client, ttl_seconds=1)
    cm = lock.acquire("s1")
    await cm.__aenter__()  # never released: simulates a crashed worker
    await asyncio.sleep(1.2)
    async with lock.acquire("s1"):
        pass


async def test_in_process_lock_expires_by_ttl():
    clock = Clock()
    lock = SessionLock(None, ttl_seconds=5, clock=clock)
    cm = lock.acquire("s1")
    await cm.__aenter__()
    clock.t += 6
    async with lock.acquire("s1"):
        pass


async def test_lock_falls_back_when_redis_down():
    lock = SessionLock(DownRedis(), ttl_seconds=30)
    async with lock.acquire("s1"):
        with pytest.raises(SessionBusy):
            async with lock.acquire("s1"):
                pass


async def test_release_gives_back_only_the_named_window(backend):
    rl = limiter(backend)
    windows = [("t:a", 60_000, 1), ("t:b", 60_000, 1)]
    assert (await rl.check(windows)).allowed
    await rl.release(["t:a"])
    assert (await rl.check([("t:a", 60_000, 1)])).allowed
    assert not (await rl.check([("t:b", 60_000, 1)])).allowed
