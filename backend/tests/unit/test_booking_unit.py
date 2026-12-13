from decimal import Decimal

import pytest
from app.core.errors import UnauthorizedError
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    normalize_email,
    verify_password,
)
from app.schemas.event import normalize_event_code


def test_normalize_email_and_event_code() -> None:
    assert normalize_email("  User.Name@Example.COM ") == "user.name@example.com"
    assert normalize_event_code(" evt-2026-a ") == "EVT-2026-A"


def test_password_hashing_uses_argon2_and_verifies() -> None:
    hashed = hash_password("MySecretPassword123!")
    assert hashed.startswith("$argon2")
    assert verify_password("MySecretPassword123!", hashed) is True
    assert verify_password("WrongPassword", hashed) is False


def test_jwt_roundtrip_and_invalid_token_rejection() -> None:
    token = create_access_token("user-123", ["customer"])
    payload = decode_access_token(token)
    assert payload["sub"] == "user-123"
    assert payload["roles"] == ["customer"]

    with pytest.raises(UnauthorizedError):
        decode_access_token("tampered.token.value")


def test_decimal_price_precision() -> None:
    unit_price = Decimal("19.99")
    total = (unit_price * 3).quantize(Decimal("0.01"))
    assert total == Decimal("59.97")
