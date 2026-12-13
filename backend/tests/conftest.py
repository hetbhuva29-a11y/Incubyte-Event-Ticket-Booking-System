import os
from collections.abc import Generator
from pathlib import Path

import pytest
from app.core.config import get_settings
from app.core.security import auth_rate_limiter, create_access_token, hash_password
from app.db.base import Base
from app.dependencies.database import get_db
from app.main import create_app
from app.models.role import Role
from app.models.user import User
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker


def _build_test_engine():
    test_db_url = os.environ.get("TEST_DATABASE_URL")
    if not test_db_url:
        db_path = Path(__file__).resolve().parent.parent / "test_suite.db"
        if db_path.exists():
            db_path.unlink()
        test_db_url = f"sqlite:///{db_path.as_posix()}"

    is_sqlite = test_db_url.startswith("sqlite")
    connect_args = {"check_same_thread": False, "timeout": 30} if is_sqlite else {}
    engine = create_engine(test_db_url, connect_args=connect_args, pool_pre_ping=True)

    if is_sqlite:

        @event.listens_for(engine, "connect")
        def _set_sqlite_pragmas(dbapi_connection, _connection_record) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA busy_timeout=10000")
            cursor.close()

    return engine, test_db_url


@pytest.fixture(scope="session")
def test_engine():
    engine, test_db_url = _build_test_engine()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)
    engine.dispose()
    if test_db_url.startswith("sqlite:///"):
        db_file = Path(test_db_url.replace("sqlite:///", ""))
        for suffix in ("", "-wal", "-shm"):
            p = Path(f"{db_file}{suffix}")
            if p.exists():
                p.unlink(missing_ok=True)


@pytest.fixture(autouse=True)
def reset_db(test_engine) -> Generator[None, None, None]:
    """Reset table contents and seed base roles before each test."""
    auth_rate_limiter.reset()
    with test_engine.begin() as conn:
        for table in reversed(Base.metadata.sorted_tables):
            conn.execute(table.delete())
        conn.execute(
            Role.__table__.insert(),
            [
                {"name": "admin", "description": "Administrator role"},
                {"name": "customer", "description": "Customer role"},
            ],
        )
    yield


@pytest.fixture
def db_session_factory(test_engine):
    return sessionmaker(bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False)


@pytest.fixture
def db_session(db_session_factory) -> Generator[Session, None, None]:
    session = db_session_factory()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def client(db_session_factory) -> Generator[TestClient, None, None]:
    get_settings.cache_clear()
    app = create_app()

    def override_get_db() -> Generator[Session, None, None]:
        session = db_session_factory()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
def customer_user(db_session: Session) -> User:
    role = db_session.query(Role).filter(Role.name == "customer").one()
    user = User(
        email="customer@example.com",
        full_name="Test Customer",
        password_hash=hash_password("CustomerPass123!"),
        roles=[role],
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture
def admin_user(db_session: Session) -> User:
    role = db_session.query(Role).filter(Role.name == "admin").one()
    user = User(
        email="admin@example.com",
        full_name="Test Admin",
        password_hash=hash_password("AdminPass123!"),
        roles=[role],
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture
def customer_headers(customer_user: User) -> dict[str, str]:
    token = create_access_token(str(customer_user.id), ["customer"])
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def admin_headers(admin_user: User) -> dict[str, str]:
    token = create_access_token(str(admin_user.id), ["admin"])
    return {"Authorization": f"Bearer {token}"}
