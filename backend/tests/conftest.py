import os
import tempfile
from pathlib import Path

import pytest

_DB = Path(tempfile.mkdtemp()) / "test.db"
os.environ["MANZIL_DATABASE_URL"] = f"sqlite:///{_DB.as_posix()}"
os.environ["MANZIL_AI_PROVIDER"] = "mock"
os.environ.pop("OPENAI_API_KEY", None)

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

PASSWORD = "manzil12345"


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


def login(client, email: str) -> dict:
    r = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="session")
def admin(client):
    return login(client, "admin@manzil.dev")


@pytest.fixture(scope="session")
def agent(client):
    return login(client, "agent@manzil.dev")


@pytest.fixture(scope="session")
def owner(client):
    return login(client, "owner@manzil.dev")


@pytest.fixture(scope="session")
def other_owner(client):
    return login(client, "huda@manzil.dev")


@pytest.fixture(scope="session")
def tenant(client):
    return login(client, "tenant@manzil.dev")
