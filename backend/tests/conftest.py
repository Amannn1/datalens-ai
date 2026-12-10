# Shared pytest fixtures for isolated database-backed API tests.

import os
import shutil
import tempfile
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

_TEST_UPLOAD_DIR = os.path.join(tempfile.gettempdir(), "ai_analyst_test_storage")
os.environ["DATABASE_URL"] = "sqlite:///" + os.path.join(tempfile.gettempdir(), "ai_analyst_test.db")
os.environ["SECRET_KEY"] = "test-secret-key"
os.environ["UPLOAD_DIR"] = _TEST_UPLOAD_DIR
os.environ["GEMINI_API_KEY"] = ""
os.environ["OLLAMA_BASE_URL"] = ""

from app.core.config import get_settings
get_settings.cache_clear()

from app.database.session import Base, get_db
from app.main import app
import app.api.v1.datasets as datasets_module
import app.api.v1.jobs_reports as jobs_reports_module


engine = create_engine(os.environ["DATABASE_URL"], connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


@pytest.fixture(autouse=True)
def reset_database(monkeypatch):
    monkeypatch.setattr(datasets_module, "enqueue_task", lambda *args, **kwargs: False)
    monkeypatch.setattr(jobs_reports_module, "enqueue_task", lambda *args, **kwargs: False)
    Base.metadata.drop_all(bind=engine)
    with engine.begin() as connection:
        connection.execute(text("DROP TABLE IF EXISTS alembic_version"))
    Base.metadata.create_all(bind=engine)
    with engine.begin() as connection:
        connection.execute(text("CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL)"))
        connection.execute(
            text("INSERT INTO alembic_version (version_num) VALUES ('20261205_001')")
        )
    yield
    Base.metadata.drop_all(bind=engine)
    shutil.rmtree(_TEST_UPLOAD_DIR, ignore_errors=True)


@pytest.fixture
def db():
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def client(db):
    def override_db():
        try:
            yield db
        finally:
            pass

    app.dependency_overrides[get_db] = override_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
def auth_headers(client):
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "analyst@example.com", "password": "strongpass123", "display_name": "Analyst"},
    )
    assert response.status_code == 201
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "analyst@example.com", "password": "strongpass123"},
    )
    token = login.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
