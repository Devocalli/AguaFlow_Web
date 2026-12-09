"""Conexión a Postgres (Neon en la nube, Docker en local) con psycopg 3.

Uso:
    with get_conn() as conn:          # commit al salir, rollback si hay error
        row = conn.execute("SELECT 1 AS x").fetchone()   # -> {"x": 1}
"""

import os
from contextlib import contextmanager

import psycopg
from psycopg.rows import dict_row


def database_url() -> str:
    url = os.environ.get("DATABASE_URL", "")
    if not url:
        raise RuntimeError("Falta DATABASE_URL")
    # Render/Heroku a veces entregan postgres:// ; psycopg acepta ambos.
    return url


@contextmanager
def get_conn():
    conn = psycopg.connect(database_url(), row_factory=dict_row, autocommit=False)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def run_sql_file(path: str) -> None:
    """Ejecuta un archivo .sql completo (schema/seed)."""
    with open(path, encoding="utf-8") as f:
        sql = f.read()
    with psycopg.connect(database_url(), autocommit=True) as conn:
        conn.execute(sql)
