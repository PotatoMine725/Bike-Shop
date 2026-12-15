from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_ENV = Path(__file__).resolve().parents[3] / ".env"  # repo-root .env, independent of cwd


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT_ENV, extra="ignore")

    database_url: str = "postgresql+asyncpg://bike:bike@localhost:5432/bike"
    redis_url: str = "redis://localhost:6379/0"
    jwt_secret: str = "change-me"
    frontend_url: str = "http://localhost:5173"

    # Chat + tool calling. See handbook/decisions/0002-llm-provider-layer.md
    llm_provider: str = (
        "fake"  # fake | gemini | groq | cerebras | openrouter | github | openai | openai_compatible
    )
    llm_model: str = ""
    llm_base_url: str = ""  # empty = preset of the provider
    llm_api_key: str = ""

    # Embeddings: configured separately, because vector size must match kb_chunks.embedding.
    embed_provider: str = "fake"
    embed_model: str = ""
    embed_base_url: str = ""
    embed_api_key: str = ""  # empty = reuse LLM_API_KEY when EMBED_PROVIDER == LLM_PROVIDER
    embed_dimensions: int = 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
