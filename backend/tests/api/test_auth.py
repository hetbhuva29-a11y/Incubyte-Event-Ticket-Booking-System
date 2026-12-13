from datetime import UTC, datetime, timedelta

import jwt
from app.core.config import get_settings


def test_register_customer_success(client) -> None:
    response = client.post(
        "/api/auth/register",
        json={
            "email": "  Alice@Example.COM ",
            "full_name": "Alice Smith",
            "password": "StrongPassword123!",
        },
    )
    assert response.status_code == 201
    data = response.json()
    assert data["token_type"] == "bearer"
    assert isinstance(data["access_token"], str) and len(data["access_token"]) > 20
    assert data["user"]["email"] == "alice@example.com"
    assert data["user"]["full_name"] == "Alice Smith"
    assert data["user"]["roles"] == ["customer"]
    assert "password_hash" not in data["user"]


def test_register_duplicate_normalized_email_rejected(client) -> None:
    payload = {
        "email": "bob@example.com",
        "full_name": "Bob One",
        "password": "StrongPassword123!",
    }
    first = client.post("/api/auth/register", json=payload)
    assert first.status_code == 201

    second = client.post(
        "/api/auth/register",
        json={
            "email": "BOB@EXAMPLE.COM",
            "full_name": "Bob Two",
            "password": "AnotherPassword123!",
        },
    )
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "EMAIL_ALREADY_EXISTS"


def test_register_cannot_assign_admin_role(client) -> None:
    response = client.post(
        "/api/auth/register",
        json={
            "email": "hacker@example.com",
            "full_name": "Sneaky User",
            "password": "StrongPassword123!",
            "roles": ["admin"],
            "role": "admin",
            "is_admin": True,
        },
    )
    assert response.status_code == 201
    assert response.json()["user"]["roles"] == ["customer"]


def test_login_success_and_me_endpoint(client) -> None:
    client.post(
        "/api/auth/register",
        json={
            "email": "carol@example.com",
            "full_name": "Carol Danvers",
            "password": "StrongPassword123!",
        },
    )

    login_resp = client.post(
        "/api/auth/login",
        json={"email": "CAROL@example.com", "password": "StrongPassword123!"},
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]

    me_resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "carol@example.com"
    assert me_resp.json()["roles"] == ["customer"]


def test_login_invalid_credentials_rejected(client) -> None:
    client.post(
        "/api/auth/register",
        json={
            "email": "dave@example.com",
            "full_name": "Dave",
            "password": "StrongPassword123!",
        },
    )

    wrong_pw = client.post(
        "/api/auth/login",
        json={"email": "dave@example.com", "password": "WrongPassword123!"},
    )
    assert wrong_pw.status_code == 401
    assert wrong_pw.json()["error"]["code"] == "INVALID_CREDENTIALS"

    unknown = client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": "StrongPassword123!"},
    )
    assert unknown.status_code == 401
    assert unknown.json()["error"]["code"] == "INVALID_CREDENTIALS"


def test_protected_route_rejects_missing_malformed_and_expired_tokens(client) -> None:
    assert client.get("/api/auth/me").status_code == 401
    assert (
        client.get("/api/auth/me", headers={"Authorization": "Bearer not.a.jwt"}).status_code == 401
    )

    settings = get_settings()
    expired_token = jwt.encode(
        {
            "sub": "00000000-0000-0000-0000-000000000001",
            "roles": ["customer"],
            "iss": settings.jwt_issuer,
            "aud": settings.jwt_audience,
            "exp": datetime.now(UTC) - timedelta(minutes=5),
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    expired_resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired_token}"})
    assert expired_resp.status_code == 401

    bad_sig_token = jwt.encode(
        {
            "sub": "00000000-0000-0000-0000-000000000001",
            "roles": ["customer"],
            "iss": settings.jwt_issuer,
            "aud": settings.jwt_audience,
            "exp": datetime.now(UTC) + timedelta(minutes=15),
        },
        "wrong-secret-key-at-least-32-characters-long",
        algorithm=settings.jwt_algorithm,
    )
    bad_sig_resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {bad_sig_token}"})
    assert bad_sig_resp.status_code == 401
