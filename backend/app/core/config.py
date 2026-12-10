# Environment-backed application settings shared by backend services.

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parents[2]


# Centralizes environment variables, provider settings, storage limits, and API defaults.
class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8-sig",
        extra="ignore",
    )

    app_name: str = "DataLens AI"
    app_env: str = "development"
    secret_key: str = "development-only-change-me"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 120
    api_prefix: str = "/api/v1"
    database_url: str = "postgresql+psycopg://analyst:analyst@localhost:5432/ai_analyst"
    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str | None = None
    celery_result_backend: str | None = None
    upload_dir: str = "./storage"
    max_upload_size_mb: int = 100
    allowed_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.1-flash-lite"
    ollama_base_url: str = ""
    ollama_model: str = "llama3.1"

    @property
    def allowed_origin_list(self) -> list[str]:
        # Convert the comma-separated CORS setting into FastAPI's expected list.
        return [item.strip() for item in self.allowed_origins.split(",") if item.strip()]


@lru_cache
def get_settings() -> Settings:
    # Cache one settings instance so every request uses the same configuration snapshot.
    return Settings()
