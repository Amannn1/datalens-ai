# FastAPI application bootstrap, middleware, migrations, and router registration.

from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import BACKEND_DIR, get_settings
from app.database.session import engine
from app.api.v1.auth import router as auth_router
from app.api.v1.datasets import router as datasets_router
from app.api.v1.chat import router as chat_router
from app.api.v1.jobs_reports import router as jobs_reports_router
from app.api.v1.workspace import router as workspace_router


settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Fail fast when the database is unreachable or its migration head is stale.
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
        try:
            current_revision = connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar_one_or_none()
        except SQLAlchemyError as exc:
            raise RuntimeError(
                "Database migrations are missing; run `alembic upgrade head` from backend."
            ) from exc
    migration_config = Config(str(BACKEND_DIR / "alembic.ini"))
    migration_config.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    migration_head = ScriptDirectory.from_config(migration_config).get_current_head()
    if current_revision != migration_head:
        raise RuntimeError(
            "Database schema is not at the latest migration; run `alembic upgrade head` from backend."
        )
    yield


app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan)
# CORS is limited to configured origins while allowing the browser app's API calls.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router, prefix=settings.api_prefix)
app.include_router(datasets_router, prefix=settings.api_prefix)
app.include_router(chat_router, prefix=settings.api_prefix)
app.include_router(jobs_reports_router, prefix=settings.api_prefix)
app.include_router(workspace_router, prefix=settings.api_prefix)


@app.get("/health")
def health() -> dict[str, str]:
    # Lightweight readiness check used by local and container orchestration.
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database is unavailable",
        ) from exc
    return {"status": "ok", "database": "connected"}
