from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_ENV = Path(__file__).resolve().parents[3] / ".env"  # repo-root .env, independent of cwd


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT_ENV, extra="ignore")

    database_url: str = "postgresql+asyncpg://bike:bike@localhost:5432/bike"
    redis_url: str = "redis://localhost:6379/0"
    jwt_secret: str = "change-me"
    jwt_secret_key: str = ""
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    frontend_url: str = "http://localhost:5173"
    google_client_id: str = ""
    facebook_app_id: str = ""
    facebook_app_secret: str = ""
    # Stripe test mode only: checkout answers 503 unless this is a sk_test_/rk_test_ key.
    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""

    # Mailtrap over SMTP. "sandbox" (username + password) catches the mails in a virtual inbox;
    # "sending" (API token + sender of a verified domain) delivers them. Unset = no mail is sent.
    mailtrap_mode: str = "sandbox"
    mailtrap_username: str = ""
    mailtrap_password: str = Field(default="", repr=False)
    mailtrap_api_token: str = Field(default="", repr=False)
    mailtrap_sender: str = ""

    # Limits on registration, which mails a link to any address typed in.
    register_rate_per_hour: int = Field(default=30, gt=0)  # per client IP
    register_email_per_day: int = Field(default=5, gt=0)  # per recipient address
    verification_mail_per_day: int = Field(default=120, gt=0)  # whole shop

    # cloudinary://<api_key>:<api_secret>@<cloud_name>; image upload is off without it.
    cloudinary_url: str = Field(default="", repr=False)

    def auth_secret(self) -> str:
        return self.jwt_secret_key or self.jwt_secret

    # Chat + tool calling. See handbook/decisions/0002-llm-provider-layer.md
    # fake | gemini | groq | cerebras | openrouter | openai | openai_compatible
    # (jina is embedding-only: use it as EMBED_PROVIDER)
    llm_provider: str = "fake"
    llm_model: str = ""
    llm_base_url: str = ""  # empty = preset of the provider
    llm_api_key: str = ""
    llm_max_retries: int = Field(default=2, ge=0)  # on 429 / 5xx / network errors
    chat_llm_first_event_timeout_s: float = Field(default=30, gt=0)  # wait for first stream event
    chat_llm_idle_timeout_s: float = Field(default=20, gt=0)  # max silence between stream events
    # Optional backup used when the primary is unavailable after retries (chat only).
    llm_fallback_provider: str = ""
    llm_fallback_model: str = ""
    llm_fallback_base_url: str = ""
    llm_fallback_api_key: str = ""

    # Embeddings: configured separately, because vector size must match kb_chunks.embedding.
    embed_provider: str = "fake"
    embed_model: str = ""
    embed_base_url: str = ""
    embed_api_key: str = ""  # empty = reuse LLM_API_KEY when EMBED_PROVIDER == LLM_PROVIDER
    embed_dimensions: int = Field(default=1024, gt=0)  # = kb_chunks.embedding column size
    embed_send_dimensions: bool = True  # false for models that reject `dimensions` (ada-002)

    # Chatbot limits and retrieval. See handbook/chatbot-spec.md (section 12).
    chat_max_input_chars: int = Field(default=500, gt=0)
    chat_history_messages: int = Field(default=8, gt=0)  # past messages sent to the model
    chat_max_output_tokens: int = Field(default=600, gt=0)
    chat_max_tool_rounds: int = Field(default=3, gt=0)
    chat_rate_per_min: int = Field(default=20, gt=0)  # per session
    chat_rate_per_hour: int = Field(default=60, gt=0)  # per principal (user id, or IP for guests)
    chat_sessions_per_hour: int = Field(default=10, gt=0)  # new sessions per principal
    chat_embed_timeout_s: float = Field(default=10, gt=0)  # query embedding
    chat_turn_timeout_s: float = Field(default=90, gt=0)  # whole turn
    rag_top_k: int = Field(default=8, gt=0)  # per retrieval branch
    rag_context_chunks: int = Field(default=5, gt=0)  # chunks put into the prompt
    rag_min_sim: float = Field(default=0.30, ge=0, le=1)  # cosine similarity floor


@lru_cache
def get_settings() -> Settings:
    return Settings()
