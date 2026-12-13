import uuid

from app.core.config import get_settings
from app.core.errors import ForbiddenError, UnauthorizedError
from app.core.security import auth_rate_limiter, decode_access_token
from app.dependencies.database import get_db
from app.models.user import User
from app.repositories.user_repository import UserRepository
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

bearer_scheme = HTTPBearer(auto_error=False)


def rate_limit_auth(request: Request) -> None:
    """Apply sliding-window rate limiting to authentication endpoints."""
    settings = get_settings()
    if not settings.rate_limit_enabled:
        return
    client_ip = request.client.host if request.client else "unknown"
    auth_rate_limiter.check(
        key=f"auth:{client_ip}",
        max_requests=settings.auth_rate_limit_max_requests,
        window_seconds=settings.auth_rate_limit_window_seconds,
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Resolve and validate the authenticated user from the Bearer JWT."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise UnauthorizedError(
            code="MISSING_TOKEN",
            message="Authentication credentials were not provided.",
        )

    payload = decode_access_token(credentials.credentials)
    try:
        user_id = uuid.UUID(str(payload["sub"]))
    except ValueError as exc:
        raise UnauthorizedError(
            code="INVALID_TOKEN",
            message="Invalid authentication token subject.",
        ) from exc

    user = UserRepository(db).get_by_id(user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError(
            code="USER_NOT_FOUND",
            message="Authenticated user not found or inactive.",
        )
    return user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    """Ensure the authenticated user holds the admin role."""
    role_names = {role.name for role in current_user.roles}
    if "admin" not in role_names:
        raise ForbiddenError(
            code="ADMIN_REQUIRED",
            message="Administrator privileges are required for this operation.",
        )
    return current_user
