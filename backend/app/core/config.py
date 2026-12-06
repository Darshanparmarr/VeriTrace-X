"""Application configuration, loaded from environment variables / .env.

Secrets never live in code. See `.env.example` at the repo root for the full list.
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Repo root = backend/..  (so a single .env at the root serves both tiers)
REPO_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(REPO_ROOT / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
        protected_namespaces=(),  # we use model_* field names deliberately
    )

    # ── App ──
    app_env: str = "development"
    api_v1_prefix: str = "/api/v1"
    project_name: str = "VeriTrace-X API"

    # ── Security ──
    secret_key: str = "dev-insecure-change-me"
    access_token_expire_minutes: int = 60
    jwt_algorithm: str = "HS256"

    # ── CORS ── comma-separated origins in env (e.g. "https://a.vercel.app,https://b").
    # Kept as a plain str so pydantic-settings does NOT try to JSON-decode it from the
    # env var (a list field would crash on a non-JSON value). Use cors_origin_list.
    cors_origins: str = "http://localhost:5173"

    # ── Database ──
    # Default to a zero-setup SQLite file at the repo root for local dev.
    database_url: str = f"sqlite:///{(REPO_ROOT / 'veritrace.db').as_posix()}"

    # ── Uploads ──
    max_upload_mb: int = 150
    upload_dir: str = (REPO_ROOT / "backend" / "uploads").as_posix()

    # ── Analysis ──
    # Max rows persisted per analysis (bounds DB + UI size and keeps it responsive).
    analysis_max_rows: int = 25000

    # ── Rate limiting ──
    rate_limit_enabled: bool = True

    # ── ML (wired in Phase 3) ──
    model_artifact_path: str = "ml/artifacts/model.joblib"
    model_metadata_path: str = "ml/artifacts/model_meta.json"

    # ── Blockchain ──
    blockchain_mode: str = "development"  # development | fabric

    @property
    def cors_origin_list(self) -> list[str]:
        """CORS origins as a list, split from the comma-separated string."""
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @field_validator("database_url", mode="before")
    @classmethod
    def _normalize_db_url(cls, v):
        # Managed hosts (Render/Heroku/Neon) hand out postgres:// or postgresql://
        # URLs that default to psycopg2. We use psycopg (v3) — rewrite the scheme.
        if isinstance(v, str):
            if v.startswith("postgres://"):
                return "postgresql+psycopg://" + v[len("postgres://"):]
            if v.startswith("postgresql://"):
                return "postgresql+psycopg://" + v[len("postgresql://"):]
        return v

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
