import os
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[3]
ENV_FILE = ROOT_DIR / ".env"
IS_VERCEL = bool(os.environ.get("VERCEL"))


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env."""

    APP_NAME: str = "MoodPulse AI"
    SECRET_KEY: str = "moodpulse-local-dev-secret-key-change-in-production"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440
    DATABASE_URL: str = (
        "sqlite:////tmp/moodpulse.db"
        if IS_VERCEL
        else f"sqlite:///{(ROOT_DIR / 'backend' / 'moodpulse.db').as_posix()}"
    )
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"
    COOKIE_SECURE: bool = IS_VERCEL
    COOKIE_NAME: str = "moodpulse_access_token"

    TRANSFORMER_MODEL: str = "distilbert-base-uncased-finetuned-sst-2-english"
    TRANSFORMER_NEUTRAL_THRESHOLD: float = 0.65
    ENABLE_TRANSFORMER: bool = not IS_VERCEL

    MAX_CSV_SIZE_BYTES: int = 5 * 1024 * 1024  # 5 MB

    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE) if ENV_FILE.exists() else None,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


settings = Settings()
