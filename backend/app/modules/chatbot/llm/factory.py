"""Build providers from Settings. The only place that knows which adapter a name maps to."""

import httpx

from app.core.config import Settings

from .base import LLMError, LLMProvider
from .fake import FakeProvider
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
    "github": "https://models.github.ai/inference",
    "jina": "https://api.jina.ai/v1",  # embeddings only
    "openai_compatible": "",  # custom endpoint: base URL is mandatory, API key optional
}
EMBEDDING_ONLY = {"jina"}
KEYLESS_OK = {"openai_compatible"}  # self-hosted endpoints may need no key

PROVIDER_NAMES = ["fake", "gemini", *OPENAI_COMPATIBLE_PRESETS]


def create_chat_provider(
    settings: Settings, client: httpx.AsyncClient | None = None
) -> LLMProvider:
    return _build(
        "LLM",
        settings.llm_provider,
        model=settings.llm_model,
        base_url=settings.llm_base_url,
        api_key=settings.llm_api_key,
        dimensions=None,
        send_dimensions=True,
        client=client,
    )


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
    client: httpx.AsyncClient | None,
) -> LLMProvider:
    name = _norm(provider)
    if name == "fake":
        return FakeProvider(dimensions=dimensions or 1024)
    if name != "gemini" and name not in OPENAI_COMPATIBLE_PRESETS:
        raise LLMError(
            f"Unknown {prefix}_PROVIDER '{provider}'. Choose one of: {', '.join(PROVIDER_NAMES)}"
        )

    if prefix == "LLM" and name in EMBEDDING_ONLY:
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
    )
    cls = GeminiProvider if name == "gemini" else OpenAICompatibleProvider
    return cls(config, client=client)


def _norm(provider: str) -> str:
    return provider.strip().lower()
