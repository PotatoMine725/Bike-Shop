"""Provider-neutral data types shared by every LLM adapter."""

from typing import Any, Literal

from pydantic import BaseModel, Field


class ToolSpec(BaseModel):
    """A tool, defined once as JSON Schema. Adapters convert it to their own format."""

    name: str
    description: str = ""
    parameters: dict[str, Any] = Field(default_factory=lambda: {"type": "object", "properties": {}})


class ToolCall(BaseModel):
    id: str
    name: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    # Opaque and private to the adapter that produced it (CHAT-090). Gemini 3.x signs the function
    # call it makes and rejects the next request unless the signature comes back. Nothing but that
    # adapter may read, rewrite, copy or store it; callers pass the ToolCall object on unchanged.
    thought_signature: str | None = Field(default=None, repr=False)


class Message(BaseModel):
    role: Literal["system", "user", "assistant", "tool"]
    content: str = ""
    tool_calls: list[ToolCall] = Field(default_factory=list)  # assistant only
    tool_call_id: str | None = None  # tool only
    name: str | None = None  # tool only: name of the tool that produced `content`


class Usage(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


class ChatResponse(BaseModel):
    message: Message
    usage: Usage = Field(default_factory=Usage)
    finish_reason: str = "stop"  # "stop" | "tool_calls" | "length" | other


class TextDelta(BaseModel):
    """A piece of the answer text."""

    text: str


class ToolCalls(BaseModel):
    """All tool calls of this response, arguments complete. Always yielded right before `Done`."""

    calls: list[ToolCall]


class Done(BaseModel):
    usage: Usage = Field(default_factory=Usage)
    finish_reason: str = "stop"


StreamEvent = TextDelta | ToolCalls | Done


class ProviderConfig(BaseModel):
    model: str
    base_url: str
    api_key: str = ""
    dimensions: int | None = None  # embedding size; must match the pgvector column
    send_dimensions: bool = True  # False for models that reject the `dimensions` parameter
    timeout: float = 60.0
    max_retries: int = 2  # extra attempts on 429 / 5xx / network errors
    retry_base_delay: float = 1.0  # seconds; doubles each attempt
    first_event_timeout: float = 30.0  # streaming: max wait for the first byte
    idle_timeout: float = 20.0  # streaming: max silence between two chunks
