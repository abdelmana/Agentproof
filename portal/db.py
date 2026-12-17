"""Connexion SQLite (WAL : l'API et le processus d'essai écrivent en parallèle)."""
from contextlib import contextmanager
from datetime import datetime, timezone

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from . import settings


class Base(DeclarativeBase):
    pass


def utcnow():
    """Heure UTC sans fuseau (stockage SQLite) ; l'API la sérialise avec le suffixe Z."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


engine = create_engine(f"sqlite:///{settings.data_dir() / 'portail.db'}", connect_args={"timeout": 15})


@event.listens_for(engine, "connect")
def _pragmas(dbapi_conn, _record):
    cur = dbapi_conn.cursor()
    cur.execute("PRAGMA journal_mode=WAL")
    cur.execute("PRAGMA busy_timeout=5000")
    cur.execute("PRAGMA foreign_keys=ON")
    cur.close()


SessionLocal = sessionmaker(engine, expire_on_commit=False)


@contextmanager
def session_scope():
    session = SessionLocal()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def get_session():
    """Dépendance FastAPI."""
    with session_scope() as session:
        yield session


# Colonnes ajoutées après la première version : (table, colonne, DDL). Ajoutées au démarrage si absentes.
ADDED_COLUMNS = [("agents", "provider", "VARCHAR(40) NOT NULL DEFAULT ''")]


def init():
    from . import models  # noqa: F401  (enregistre les tables)
    Base.metadata.create_all(engine)
    with engine.begin() as conn:
        for table, column, ddl in ADDED_COLUMNS:
            existing = {row[1] for row in conn.exec_driver_sql(f"PRAGMA table_info({table})")}
            if column not in existing:
                conn.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")
