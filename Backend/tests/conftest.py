"""Pruebas contra un Postgres real.

- Si existe TEST_DATABASE_URL se usa esa base (se BORRA y se recrea el esquema).
- Si no, se levanta un Postgres embebido con `pgserver` (pip install pgserver),
  así no hace falta Docker para correr `pytest`.
"""

import os
import pathlib
import sys
import tempfile

import psycopg
import pytest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

_server = None


def _db_url():
    global _server
    url = os.environ.get("TEST_DATABASE_URL")
    if url:
        return url
    import pgserver  # noqa: WPS433

    _server = pgserver.get_server(tempfile.mkdtemp(prefix="aguaflow_pg_"), cleanup_mode="stop")
    return _server.get_uri()


def _reset(url):
    with psycopg.connect(url, autocommit=True) as conn:
        conn.execute(
            "DROP TABLE IF EXISTS ratings, negotiation_log, order_members, orders, providers, households CASCADE"
        )
        for name in ("schema.sql", "seed.sql"):
            conn.execute((ROOT / "database" / name).read_text(encoding="utf-8"))


@pytest.fixture(scope="session")
def db_url():
    url = _db_url()
    os.environ["DATABASE_URL"] = url
    os.environ["ALLOW_DEV_AUTH"] = "1"
    os.environ.pop("GEMINI_API_KEY", None)
    os.environ.pop("INIT_DB_ON_START", None)
    os.environ["PAYMENT_MODE"] = "mixed"
    os.environ["TANGEM_VERIFY"] = "0"
    yield url
    if _server is not None:
        _server.cleanup()


@pytest.fixture()
def client(db_url):
    _reset(db_url)
    import app as app_module

    os.environ.pop("GEMINI_API_KEY", None)  # load_dotenv() de app.py puede traerla del .env
    flask_app = app_module.create_app()
    flask_app.testing = True
    return flask_app.test_client()


def as_user(user_id):
    return {"X-User-Id": user_id}
