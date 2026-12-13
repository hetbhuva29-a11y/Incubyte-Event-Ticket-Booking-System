from collections.abc import Generator

from app.db.session import get_db_session
from sqlalchemy.orm import Session


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency that yields a SQLAlchemy Session."""
    yield from get_db_session()
