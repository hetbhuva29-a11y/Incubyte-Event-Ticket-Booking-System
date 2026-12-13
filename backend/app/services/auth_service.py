from app.core.errors import ConflictError, UnauthorizedError
from app.core.security import (
    create_access_token,
    hash_password,
    normalize_email,
    verify_password,
)
from app.models.user import User
from app.repositories.user_repository import UserRepository
from app.schemas.auth import AuthResponse, LoginRequest, RegisterRequest, UserPublic
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session


def to_user_public(user: User) -> UserPublic:
    return UserPublic(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        roles=sorted(role.name for role in user.roles),
        is_active=user.is_active,
        created_at=user.created_at,
    )


class AuthService:
    """Business logic for user registration and authentication."""

    def __init__(self, session: Session) -> None:
        self.session = session
        self.users = UserRepository(session)

    def register_customer(self, payload: RegisterRequest) -> AuthResponse:
        email = normalize_email(payload.email)
        existing = self.users.get_by_email(email)
        if existing is not None:
            raise ConflictError(
                code="EMAIL_ALREADY_EXISTS",
                message="An account with this email already exists.",
            )

        pw_hash = hash_password(payload.password)
        try:
            user = self.users.create_user(
                email=email,
                full_name=payload.full_name.strip(),
                password_hash=pw_hash,
                role_names=["customer"],
            )
            self.session.commit()
            self.session.refresh(user)
        except IntegrityError as exc:
            self.session.rollback()
            raise ConflictError(
                code="EMAIL_ALREADY_EXISTS",
                message="An account with this email already exists.",
            ) from exc

        roles = sorted(role.name for role in user.roles)
        token = create_access_token(str(user.id), roles)
        return AuthResponse(access_token=token, user=to_user_public(user))

    def login(self, payload: LoginRequest) -> AuthResponse:
        email = normalize_email(payload.email)
        user = self.users.get_by_email(email)
        if user is None or not verify_password(payload.password, user.password_hash):
            raise UnauthorizedError(
                code="INVALID_CREDENTIALS",
                message="Invalid email or password.",
            )
        if not user.is_active:
            raise UnauthorizedError(
                code="ACCOUNT_DISABLED",
                message="This account is disabled.",
            )

        roles = sorted(role.name for role in user.roles)
        token = create_access_token(str(user.id), roles)
        return AuthResponse(access_token=token, user=to_user_public(user))
