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
    llm_provider: str = "fake"


@lru_cache
def get_settings() -> Settings:
    return Settings()
