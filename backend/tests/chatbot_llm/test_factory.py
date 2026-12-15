import pytest

from app.core.config import Settings
from app.modules.chatbot.llm.base import LLMError
from app.modules.chatbot.llm.factory import create_chat_provider, create_embedding_provider
from app.modules.chatbot.llm.fake import FakeProvider
from app.modules.chatbot.llm.fallback import FallbackProvider
from app.modules.chatbot.llm.gemini import GeminiProvider
from app.modules.chatbot.llm.openai_compat import OpenAICompatibleProvider
from app.modules.chatbot.llm.types import Message


def settings(**kw) -> Settings:
    return Settings(_env_file=None, **kw)


def test_defaults_are_fake_with_1024_dim():
    s = settings()
    assert s.llm_provider == "fake"
    assert s.embed_provider == "fake"
    assert s.embed_dimensions == 1024
    assert isinstance(create_chat_provider(s), FakeProvider)
    assert isinstance(create_embedding_provider(s), FakeProvider)


def test_gemini_provider():
    p = create_chat_provider(
        settings(llm_provider="gemini", llm_model="gemini-flash", llm_api_key="k")
    )
    assert isinstance(p, GeminiProvider)
    assert p.config.base_url == "https://generativelanguage.googleapis.com/v1beta"


@pytest.mark.parametrize(
    ("name", "host"),
    [
        ("groq", "api.groq.com"),
        ("cerebras", "api.cerebras.ai"),
        ("openrouter", "openrouter.ai"),
        ("openai", "api.openai.com"),
    ],
)
def test_openai_compatible_presets(name, host):
    p = create_chat_provider(settings(llm_provider=name, llm_model="m", llm_api_key="k"))
    assert isinstance(p, OpenAICompatibleProvider)
    assert host in p.config.base_url


def test_explicit_base_url_overrides_preset():
    p = create_chat_provider(
        settings(llm_provider="groq", llm_model="m", llm_api_key="k", llm_base_url="http://x/v1")
    )
    assert p.config.base_url == "http://x/v1"


def test_generic_openai_compatible_requires_base_url():
    with pytest.raises(LLMError, match="LLM_BASE_URL"):
        create_chat_provider(settings(llm_provider="openai_compatible", llm_model="m"))


def test_unknown_provider_lists_choices():
    with pytest.raises(LLMError, match="gemini"):
        create_chat_provider(settings(llm_provider="nope"))


def test_real_provider_requires_model_and_key():
    with pytest.raises(LLMError, match="LLM_MODEL"):
        create_chat_provider(settings(llm_provider="gemini", llm_api_key="k"))
    with pytest.raises(LLMError, match="LLM_API_KEY"):
        create_chat_provider(settings(llm_provider="gemini", llm_model="m"))


def test_embed_config_is_independent_from_chat():
    s = settings(
        llm_provider="groq",
        llm_model="llama",
        llm_api_key="chat-key",
        embed_provider="gemini",
        embed_model="gemini-embedding-001",
        embed_api_key="embed-key",
        embed_dimensions=768,
    )
    chat, emb = create_chat_provider(s), create_embedding_provider(s)
    assert isinstance(chat, OpenAICompatibleProvider)
    assert isinstance(emb, GeminiProvider)
    assert emb.config.api_key == "embed-key"
    assert emb.config.model == "gemini-embedding-001"
    assert emb.config.dimensions == 768


def test_embed_key_falls_back_to_llm_key_only_for_same_provider():
    same = settings(
        llm_provider="gemini",
        llm_model="m",
        llm_api_key="shared",
        embed_provider="gemini",
        embed_model="e",
    )
    assert create_embedding_provider(same).config.api_key == "shared"

    other = settings(
        llm_provider="groq",
        llm_model="m",
        llm_api_key="groq-key",
        embed_provider="gemini",
        embed_model="e",
    )
    with pytest.raises(LLMError, match="EMBED_API_KEY"):
        create_embedding_provider(other)


async def test_fake_provider_is_deterministic_and_respects_dimension():
    p = create_embedding_provider(settings(embed_dimensions=8))
    a, b = await p.embed(["xe đạp", "xe đạp"])
    assert a == b
    assert len(a) == 8
    chat = await create_chat_provider(settings()).chat([Message(role="user", content="hi")])
    assert chat.message.role == "assistant"
    assert "hi" in chat.message.content


def test_embed_dimensions_must_be_positive():
    with pytest.raises(ValueError):
        settings(embed_dimensions=0)
    with pytest.raises(ValueError):
        settings(embed_dimensions=-5)


def test_provider_names_are_normalised_for_shared_key():
    s = settings(
        llm_provider="Gemini",
        llm_model="m",
        llm_api_key="shared",
        embed_provider=" gemini ",
        embed_model="e",
    )
    assert create_embedding_provider(s).config.api_key == "shared"


def test_jina_is_embedding_only():
    with pytest.raises(LLMError, match="embedding"):
        create_chat_provider(settings(llm_provider="jina", llm_model="m", llm_api_key="k"))
    p = create_embedding_provider(
        settings(embed_provider="jina", embed_model="jina-embeddings-v3", embed_api_key="k")
    )
    assert isinstance(p, OpenAICompatibleProvider)


def test_custom_endpoint_may_have_no_api_key():
    p = create_chat_provider(
        settings(
            llm_provider="openai_compatible", llm_model="m", llm_base_url="http://ollama:11434/v1"
        )
    )
    assert isinstance(p, OpenAICompatibleProvider)


def test_send_dimensions_flag_reaches_config():
    s = settings(
        embed_provider="openai",
        embed_model="text-embedding-ada-002",
        embed_api_key="k",
        embed_send_dimensions=False,
    )
    assert create_embedding_provider(s).config.send_dimensions is False


async def test_aclose_is_part_of_the_interface():
    await create_chat_provider(settings()).aclose()
    p = create_chat_provider(settings(llm_provider="groq", llm_model="m", llm_api_key="k"))
    await p.aclose()


def test_github_provider_was_removed():
    with pytest.raises(LLMError, match="Unknown"):
        create_chat_provider(settings(llm_provider="github", llm_model="m", llm_api_key="k"))


def test_no_fallback_by_default():
    p = create_chat_provider(settings(llm_provider="gemini", llm_model="m", llm_api_key="k"))
    assert isinstance(p, GeminiProvider)


def test_fallback_wraps_primary():
    p = create_chat_provider(
        settings(
            llm_provider="gemini",
            llm_model="flash",
            llm_api_key="gk",
            llm_fallback_provider="groq",
            llm_fallback_model="openai/gpt-oss-120b",
            llm_fallback_api_key="qk",
        )
    )
    assert isinstance(p, FallbackProvider)
    assert isinstance(p.primary, GeminiProvider)
    assert isinstance(p.fallback, OpenAICompatibleProvider)
    assert "api.groq.com" in p.fallback.config.base_url
    assert p.fallback.config.model == "openai/gpt-oss-120b"
    assert p.fallback.config.api_key == "qk"


def test_fallback_requires_its_own_model_and_key():
    base = dict(llm_provider="gemini", llm_model="m", llm_api_key="k", llm_fallback_provider="groq")
    with pytest.raises(LLMError, match="LLM_FALLBACK_MODEL"):
        create_chat_provider(settings(**base, llm_fallback_api_key="q"))
    with pytest.raises(LLMError, match="LLM_FALLBACK_API_KEY"):
        create_chat_provider(settings(**base, llm_fallback_model="m2"))


def test_retry_settings_reach_config():
    p = create_chat_provider(
        settings(llm_provider="groq", llm_model="m", llm_api_key="k", llm_max_retries=5)
    )
    assert p.config.max_retries == 5
    with pytest.raises(ValueError):
        settings(llm_max_retries=-1)
