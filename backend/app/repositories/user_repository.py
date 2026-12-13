import uuid

from app.models.role import Role
from app.models.user import User
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload


class UserRepository:
    """Data-access operations for users and roles."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def get_by_email(self, normalized_email: str) -> User | None:
        stmt = select(User).options(selectinload(User.roles)).where(User.email == normalized_email)
        return self.session.scalar(stmt)

    def get_by_id(self, user_id: uuid.UUID) -> User | None:
        stmt = select(User).options(selectinload(User.roles)).where(User.id == user_id)
        return self.session.scalar(stmt)

    def get_or_create_role(self, name: str, description: str | None = None) -> Role:
        role = self.session.scalar(select(Role).where(Role.name == name))
        if role is None:
            role = Role(name=name, description=description)
            self.session.add(role)
            self.session.flush()
        return role

    def create_user(
        self,
        email: str,
        full_name: str,
        password_hash: str,
        role_names: list[str],
    ) -> User:
        roles = [self.get_or_create_role(r) for r in role_names]
        user = User(
            email=email,
            full_name=full_name,
            password_hash=password_hash,
            roles=roles,
        )
        self.session.add(user)
        self.session.flush()
        return user
