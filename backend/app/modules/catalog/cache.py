"""Redis cache for the category tree and brand list (TTL 5 minutes).

Redis trouble never fails a request: on any Redis error the caller reads the database.
Whoever edits categories or brands (admin CRUD) must call `invalidate_catalog_cache`.
"""

import json
import logging
from collections.abc import Awaitable, Callable
from typing import Any

from redis.exceptions import RedisError

logger = logging.getLogger(__name__)

TTL_SECONDS = 300
# Bump the suffix when the cached JSON shape changes so old entries are never read.
CATEGORIES_KEY = "catalog:categories:v1"
BRANDS_KEY = "catalog:brands:v1"


async def cached_json(redis, key: str, load: Callable[[], Awaitable[Any]]) -> Any:
    """Return the cached JSON value of `key`, else `load()` it and store it for 5 minutes."""
    if redis is not None:
        try:
            hit = await redis.get(key)
            if hit is not None:
                return json.loads(hit)
        except (RedisError, OSError, TimeoutError):
            logger.warning("catalog cache read failed for %s", key, exc_info=True)
    value = await load()
    if redis is not None:
        try:
            await redis.set(key, json.dumps(value), ex=TTL_SECONDS)
        except (RedisError, OSError, TimeoutError):
            logger.warning("catalog cache write failed for %s", key, exc_info=True)
    return value


async def invalidate_catalog_cache(redis) -> None:
    await redis.delete(CATEGORIES_KEY, BRANDS_KEY)
