"""SQLAlchemy database setup and session management (SQLite & PostgreSQL ready)."""

from __future__ import annotations

from typing import Generator

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings


class Base(DeclarativeBase):
    """Base declarative class for all WARROOM AI ORM models."""


def _build_engine():
    settings = get_settings()
    db_url = settings.DATABASE_URL
    # Vercel/Neon commonly supplies postgresql://, while SQLAlchemy needs an
    # explicit driver URL when psycopg 3 is used.
    if db_url.startswith("postgres://"):
        db_url = "postgresql+psycopg://" + db_url.removeprefix("postgres://")
    elif db_url.startswith("postgresql://"):
        db_url = "postgresql+psycopg://" + db_url.removeprefix("postgresql://")
    is_sqlite = db_url.startswith("sqlite")

    engine_kwargs: dict = {
        "pool_pre_ping": True,
        "future": True,
    }
    if is_sqlite:
        engine_kwargs["connect_args"] = {"check_same_thread": False}

    eng = create_engine(db_url, **engine_kwargs)

    if is_sqlite:
        @event.listens_for(eng, "connect")
        def _enable_sqlite_fk(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return eng


engine = _build_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


def init_db() -> None:
    """Create all database tables and apply non-destructive schema migrations."""
    from app import models  # noqa: F401

    Base.metadata.create_all(bind=engine)

    # Ensure pre-auth existing tasks table gains nullable user_id column cleanly
    inspector = inspect(engine)
    if "tasks" in inspector.get_table_names():
        columns = {col["name"] for col in inspector.get_columns("tasks")}
        if "user_id" not in columns:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE tasks ADD COLUMN user_id VARCHAR(36)"))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_tasks_user_id ON tasks (user_id)"))


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a transactional database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
