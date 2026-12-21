from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration from environment variables (prefix ``MANZIL_``) or ``.env``."""

    model_config = SettingsConfigDict(env_file=".env", env_prefix="MANZIL_", extra="ignore")

    database_url: str = "sqlite:///./manzil.db"
    secret_key: str = "dev-only-secret-change-me-in-production-0123456789"
    token_minutes: int = 60 * 12
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]
    seed_demo_data: bool = True
    currency: str = "JOD"
    late_fee_rate: float = 0.05  # share of the installment charged once it is more than grace_days late
    grace_days: int = 5
    login_attempts: int = 8  # per e-mail within login_window_seconds
    login_window_seconds: int = 300

    ai_provider: str = "auto"  # auto | openai | mock
    openai_api_key: str | None = Field(default=None, validation_alias="OPENAI_API_KEY")
    openai_base_url: str = Field(default="https://api.openai.com/v1", validation_alias="OPENAI_BASE_URL")
    openai_model: str = "gpt-4o-mini"


@lru_cache
def get_settings() -> Settings:
    return Settings()
