# SQLAlchemy engine, declarative base, and request-scoped session helpers.

from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings


settings = get_settings()
is_sqlite = settings.database_url.startswith("sqlite")
# SQLite needs check_same_thread=False plus a generous lock wait timeout for concurrent UI calls.
connect_args = {"check_same_thread": False, "timeout": 30} if is_sqlite else {}
engine = create_engine(settings.database_url, pool_pre_ping=True, connect_args=connect_args)

if is_sqlite:
    @event.listens_for(engine, "connect")
    def _configure_sqlite_connection(dbapi_conn, _connection_record) -> None:
        # Enable WAL mode so concurrent reads/writes do not block across multi-second LLM turns.
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.execute("PRAGMA busy_timeout=30000")
        cursor.close()

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


class Base(DeclarativeBase):
    # SQLAlchemy models inherit from this declarative registry.
    pass


def get_db() -> Generator[Session, None, None]:
    # Yield one session per request and always close it after the endpoint finishes.
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
