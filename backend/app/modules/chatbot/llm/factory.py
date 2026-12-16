"""Build providers from Settings. The only place that knows which adapter a name maps to."""

import httpx

from app.core.config import Settings

from .base import LLMError, LLMProvider
from .fake import FakeProvider
from .fallback import FallbackProvider
from .gemini import GeminiProvider
from .openai_compat import OpenAICompatibleProvider
from .types import ProviderConfig

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta"

# Names that speak the OpenAI wire format, with a default base URL each.
OPENAI_COMPATIBLE_PRESETS = {
    "openai": "https://api.openai.com/v1",
    "groq": "https://api.groq.com/openai/v1",
    "cerebras": "https://api.cerebras.ai/v1",
    "openrouter": "https://openrouter.ai/api/v1",
    "jina": "https://api.jina.ai/v1",  # embeddings only
    "openai_compatible": "",  # custom endpoint: base URL is mandatory, API key optional
}
EMBEDDING_ONLY = {"jina"}
KEYLESS_OK = {"openai_compatible"}  # self-hosted endpoints may need no key

PROVIDER_NAMES = ["fake", "gemini", *OPENAI_COMPATIBLE_PRESETS]


def create_chat_provider(
    settings: Settings, client: httpx.AsyncClient | None = None
) -> LLMProvider:
    stream_timeouts = (settings.chat_llm_first_event_timeout_s, settings.chat_llm_idle_timeout_s)
    primary = _build(
        "LLM",
        settings.llm_provider,
        model=settings.llm_model,
        base_url=settings.llm_base_url,
        api_key=settings.llm_api_key,
        dimensions=None,
        send_dimensions=True,
        max_retries=settings.llm_max_retries,
        stream_timeouts=stream_timeouts,
        client=client,
    )
    if not settings.llm_fallback_provider.strip():
        return primary
    fallback = _build(
        "LLM_FALLBACK",
        settings.llm_fallback_provider,
        model=settings.llm_fallback_model,
        base_url=settings.llm_fallback_base_url,
        api_key=settings.llm_fallback_api_key,
        dimensions=None,
        send_dimensions=True,
        max_retries=settings.llm_max_retries,
        stream_timeouts=stream_timeouts,
        client=client,
    )
    return FallbackProvider(primary, fallback)


def create_embedding_provider(
    settings: Settings, client: httpx.AsyncClient | None = None
) -> LLMProvider:
    api_key = settings.embed_api_key
    if not api_key and _norm(settings.embed_provider) == _norm(settings.llm_provider):
        api_key = settings.llm_api_key  # same vendor: one key is enough
    return _build(
        "EMBED",
        settings.embed_provider,
        model=settings.embed_model,
        base_url=settings.embed_base_url,
        api_key=api_key,
        dimensions=settings.embed_dimensions,
        send_dimensions=settings.embed_send_dimensions,
        max_retries=settings.llm_max_retries,
        client=client,
    )


def _build(
    prefix: str,
    provider: str,
    *,
    model: str,
    base_url: str,
    api_key: str,
    dimensions: int | None,
    send_dimensions: bool,
    max_retries: int,
    client: httpx.AsyncClient | None,
    stream_timeouts: tuple[float, float] | None = None,  # (first event, idle); chat only
) -> LLMProvider:
    name = _norm(provider)
    if name == "fake":
        return FakeProvider(dimensions=dimensions or 1024)
    if name != "gemini" and name not in OPENAI_COMPATIBLE_PRESETS:
        raise LLMError(
            f"Unknown {prefix}_PROVIDER '{provider}'. Choose one of: {', '.join(PROVIDER_NAMES)}"
        )

    if prefix != "EMBED" and name in EMBEDDING_ONLY:
        raise LLMError(f"'{name}' only provides embeddings; use it as EMBED_PROVIDER")

    url = base_url or (GEMINI_URL if name == "gemini" else OPENAI_COMPATIBLE_PRESETS[name])
    if not url:
        raise LLMError(f"{prefix}_BASE_URL is required for provider '{name}'")
    if not model:
        raise LLMError(f"{prefix}_MODEL is required for provider '{name}'")
    if not api_key and name not in KEYLESS_OK:
        raise LLMError(f"{prefix}_API_KEY is required for provider '{name}'")

    config = ProviderConfig(
        model=model,
        base_url=url,
        api_key=api_key,
        dimensions=dimensions,
        send_dimensions=send_dimensions,
        max_retries=max_retries,
        **(
            {"first_event_timeout": stream_timeouts[0], "idle_timeout": stream_timeouts[1]}
            if stream_timeouts
            else {}
        ),
    )
    cls = GeminiProvider if name == "gemini" else OpenAICompatibleProvider
    return cls(config, client=client)


def _norm(provider: str) -> str:
    return provider.strip().lower()
