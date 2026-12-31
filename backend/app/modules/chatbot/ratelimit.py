"""Rate limits and the per-session turn lock (CHAT-084, CHAT-094, CHAT-097).

Redis is the shared store: sliding windows in sorted sets, updated by one Lua script so the
check and the count happen atomically across workers. If Redis is unreachable the same limits
are enforced in-process: weaker (per worker) but never open."""

import asyncio
import logging
import math
import time
import uuid
from collections import defaultdict
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Any

log = logging.getLogger(__name__)

# KEYS: one sorted set per window. ARGV: now_ms, member, then (window_ms, limit) per key.
# Blocks (and records nothing) if any window is full; else records in all. Returns {allowed,
# retry_after_ms}.
_CHECK_LUA = """
local now = tonumber(ARGV[1])
local blocked, wait = false, 0
for i = 1, #KEYS do
  local w, lim = tonumber(ARGV[1 + 2 * i]), tonumber(ARGV[2 + 2 * i])
  redis.call('ZREMRANGEBYSCORE', KEYS[i], 0, now - w)
  if redis.call('ZCARD', KEYS[i]) >= lim then
    local oldest = redis.call('ZRANGE', KEYS[i], 0, 0, 'WITHSCORES')
    local need = tonumber(oldest[2]) + w - now
    if need > wait then wait = need end
    blocked = true
  end
end
if blocked then return {0, wait} end
for i = 1, #KEYS do
  redis.call('ZADD', KEYS[i], now, ARGV[2])
  redis.call('PEXPIRE', KEYS[i], tonumber(ARGV[1 + 2 * i]) + 1000)
end
return {1, 0}
"""
_UNLOCK_LUA = """
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0
"""
MINUTE_MS = 60_000
HOUR_MS = 3_600_000


@dataclass
class Decision:
    allowed: bool
    retry_after: int = 0  # seconds, >= 1 when blocked


class SessionBusy(Exception):
    """A turn is already running in this session."""


class RateLimiter:
    def __init__(
        self,
        redis: Any | None,
        *,
        per_min: int,
        per_hour: int,
        sessions_per_hour: int,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self.redis = redis
        self.per_min, self.per_hour, self.sessions_per_hour = per_min, per_hour, sessions_per_hour
        self.clock = clock
        self._local: dict[str, list[int]] = defaultdict(list)
        self._local_lock = asyncio.Lock()

    async def check_message(self, session_id: str, principal: str) -> Decision:
        return await self.check(
            [
                (f"chat:rl:min:{session_id}", MINUTE_MS, self.per_min),
                (f"chat:rl:hour:{principal}", HOUR_MS, self.per_hour),
            ]
        )

    async def check_session_creation(self, principal: str) -> Decision:
        return await self.check([(f"chat:rl:sess:{principal}", HOUR_MS, self.sessions_per_hour)])

    async def check_password_reset(self, key: str) -> Decision:
        return await self._check([(f"auth:rl:pwd_reset:{key}", HOUR_MS, 5)])

    async def release_message(self, session_id: str, principal: str) -> None:
        """Give back the slot of a turn that turned out to be an idempotent replay."""
        await self.release([f"chat:rl:min:{session_id}", f"chat:rl:hour:{principal}"])

    async def release(self, keys: list[str]) -> None:
        """Give back the newest slot of each window."""
        if self.redis is not None:
            try:
                for key in keys:
                    await self.redis.zpopmax(key)
                return
            except Exception as exc:
                self._warn(exc)
        async with self._local_lock:
            for key in keys:
                if self._local[key]:
                    self._local[key].pop()

    async def check(self, windows: list[tuple[str, int, int]]) -> Decision:
        now = int(self.clock() * 1000)
        if self.redis is not None:
            try:
                args: list[Any] = [now, f"{now}:{uuid.uuid4().hex}"]
                for _, window, limit in windows:
                    args += [window, limit]
                allowed, wait_ms = await self.redis.eval(
                    _CHECK_LUA, len(windows), *(k for k, _, _ in windows), *args
                )
                return self._decision(int(allowed), int(wait_ms))
            except Exception as exc:
                self._warn(exc)
        return await self._check_local(windows, now)

    async def _check_local(self, windows: list[tuple[str, int, int]], now: int) -> Decision:
        async with self._local_lock:  # no await inside: check + record is atomic
            wait = 0
            blocked = False
            for key, window, limit in windows:
                hits = [t for t in self._local[key] if t > now - window]
                self._local[key] = hits
                if len(hits) >= limit:
                    blocked = True
                    wait = max(wait, hits[0] + window - now)
            if blocked:
                return self._decision(0, wait)
            for key, _, _ in windows:
                self._local[key].append(now)
            return self._decision(1, 0)

    @staticmethod
    def _decision(allowed: int, wait_ms: int) -> Decision:
        if allowed:
            return Decision(True, 0)
        return Decision(False, max(1, math.ceil(wait_ms / 1000)))

    @staticmethod
    def _warn(exc: Exception) -> None:
        log.warning("Redis unavailable (%r): rate limiting in-process instead", exc)


class SessionLock:
    """One running turn per chat session. The lock expires on its own (`ttl_seconds`), so a
    crashed worker cannot block a session forever."""

    def __init__(
        self,
        redis: Any | None,
        ttl_seconds: int,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.redis = redis
        self.ttl = ttl_seconds
        self.clock = clock
        self._local: dict[str, float] = {}  # session id -> expiry

    @asynccontextmanager
    async def acquire(self, session_id: str) -> AsyncIterator[None]:
        key, token = f"chat:lock:{session_id}", uuid.uuid4().hex
        use_redis = False
        if self.redis is not None:
            try:
                if not await self.redis.set(key, token, nx=True, ex=self.ttl):
                    raise SessionBusy(session_id)
                use_redis = True
            except SessionBusy:
                raise
            except Exception as exc:
                log.warning("Redis unavailable (%r): locking sessions in-process instead", exc)
        if not use_redis:
            now = self.clock()
            if self._local.get(session_id, 0) > now:
                raise SessionBusy(session_id)
            self._local[session_id] = now + self.ttl
        try:
            yield
        finally:
            if use_redis:
                try:
                    await asyncio.shield(self.redis.eval(_UNLOCK_LUA, 1, key, token))
                except Exception as exc:  # TTL will clean up
                    log.warning("Could not release session lock (%r)", exc)
            else:
                self._local.pop(session_id, None)
