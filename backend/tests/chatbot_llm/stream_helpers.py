import asyncio
import json
from collections.abc import AsyncIterator, Callable

import httpx


def sse(*chunks: dict | str) -> bytes:
    """Encode chunks as an SSE body; a str chunk is sent verbatim after `data: `."""
    lines = []
    for chunk in chunks:
        payload = chunk if isinstance(chunk, str) else json.dumps(chunk, ensure_ascii=False)
        lines.append(f"data: {payload}\n\n")
    return "".join(lines).encode()


class Hanging(httpx.AsyncByteStream):
    """A response body that never produces a byte."""

    async def __aiter__(self) -> AsyncIterator[bytes]:
        await asyncio.sleep(3600)
        yield b""


def stream_client(handler: Callable[[httpx.Request], httpx.Response]) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def sse_response(body: bytes, status: int = 200) -> httpx.Response:
    return httpx.Response(status, content=body, headers={"content-type": "text/event-stream"})
