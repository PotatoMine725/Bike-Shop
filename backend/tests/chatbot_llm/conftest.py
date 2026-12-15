import json
from collections.abc import Callable
from typing import Any

import httpx
import pytest

from app.modules.chatbot.llm.types import ToolSpec


class Recorder:
    """Mock HTTP transport that records requests and replies with a canned JSON body."""

    def __init__(self, body: Any, status: int = 200) -> None:
        self.body = body
        self.status = status
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return httpx.Response(self.status, json=self.body)

    @property
    def last(self) -> httpx.Request:
        return self.requests[-1]

    @property
    def payload(self) -> dict[str, Any]:
        return json.loads(self.last.content)


@pytest.fixture
def make_client() -> Callable[[Recorder], httpx.AsyncClient]:
    def _make(recorder: Recorder) -> httpx.AsyncClient:
        return httpx.AsyncClient(transport=httpx.MockTransport(recorder))

    return _make


@pytest.fixture
def stock_tool() -> ToolSpec:
    return ToolSpec(
        name="check_stock",
        description="Check stock of a product",
        parameters={
            "type": "object",
            "properties": {"product_id": {"type": "integer"}},
            "required": ["product_id"],
            "additionalProperties": False,
        },
    )
