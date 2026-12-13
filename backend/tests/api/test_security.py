from datetime import UTC, datetime, timedelta

from app.core.config import get_settings
from app.core.security import create_access_token, hash_password
from app.models.role import Role
from app.models.user import User


def test_vertical_privilege_escalation_blocked(client, admin_headers, customer_headers) -> None:
    event = client.post(
        "/api/events",
        json={
            "event_code": "SEC-1",
            "name": "Security Summit",
            "venue": "Vault Hall",
            "category": "Tech",
            "starts_at": (datetime.now(UTC) + timedelta(days=5)).isoformat(),
            "ticket_price": "100.00",
            "capacity": 50,
        },
        headers=admin_headers,
    ).json()

    event_id = event["id"]
    assert (
        client.put(
            f"/api/events/{event_id}", json={"name": "Hacked"}, headers=customer_headers
        ).status_code
        == 403
    )
    assert client.delete(f"/api/events/{event_id}", headers=customer_headers).status_code == 403
    assert (
        client.post(
            f"/api/events/{event_id}/add-seats", json={"seats": 10}, headers=customer_headers
        ).status_code
        == 403
    )


def test_horizontal_idor_bookings_isolated(
    client, db_session, admin_headers, customer_headers
) -> None:
    event = client.post(
        "/api/events",
        json={
            "event_code": "IDOR-1",
            "name": "Private Concert",
            "venue": "Hall B",
            "category": "Music",
            "starts_at": (datetime.now(UTC) + timedelta(days=5)).isoformat(),
            "ticket_price": "50.00",
            "capacity": 20,
        },
        headers=admin_headers,
    ).json()

    booking = client.post(
        f"/api/events/{event['id']}/book",
        json={"quantity": 2},
        headers=customer_headers,
    ).json()

    # Second customer
    role = db_session.query(Role).filter(Role.name == "customer").one()
    user_b = User(
        email="userb@example.com",
        full_name="User B",
        password_hash=hash_password("UserBPass123!"),
        roles=[role],
    )
    db_session.add(user_b)
    db_session.commit()
    db_session.refresh(user_b)
    user_b_headers = {
        "Authorization": f"Bearer {create_access_token(str(user_b.id), ['customer'])}"
    }

    # User B sees 0 bookings
    assert client.get("/api/bookings/me", headers=user_b_headers).json()["total"] == 0
    # User B cannot cancel User A's booking
    assert (
        client.post(f"/api/bookings/{booking['id']}/cancel", headers=user_b_headers).status_code
        == 403
    )


def test_sql_injection_like_search_input_safe(client) -> None:
    resp = client.get(
        "/api/events/search",
        params={"name": "'; DROP TABLE events; --", "venue": "' OR '1'='1"},
    )
    assert resp.status_code == 200
    assert resp.json()["items"] == []


def test_auth_rate_limiting_returns_429(client) -> None:
    limit = get_settings().auth_rate_limit_max_requests
    for _ in range(limit):
        r = client.post(
            "/api/auth/login",
            json={"email": "nobody@example.com", "password": "bad"},
        )
        assert r.status_code == 401

    blocked = client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": "bad"},
    )
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"
