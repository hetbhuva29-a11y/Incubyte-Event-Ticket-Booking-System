from datetime import UTC, datetime, timedelta
from unittest.mock import patch

from app.core.security import create_access_token, hash_password
from app.models.role import Role
from app.models.user import User


def _create_event(client, admin_headers, **overrides) -> dict:
    payload = {
        "event_code": "BOOK-EVT-1",
        "name": "Symphony Night",
        "venue": "Philharmonic Hall",
        "category": "Music",
        "starts_at": (datetime.now(UTC) + timedelta(days=10)).isoformat(),
        "ticket_price": "50.00",
        "capacity": 10,
        "status": "published",
    }
    payload.update(overrides)
    resp = client.post("/api/events", json=payload, headers=admin_headers)
    assert resp.status_code == 201, resp.text
    return resp.json()


def test_booking_happy_path_and_price_snapshot(client, admin_headers, customer_headers) -> None:
    event = _create_event(client, admin_headers, ticket_price="45.25", capacity=10)
    event_id = event["id"]

    book_resp = client.post(
        f"/api/events/{event_id}/book",
        json={"quantity": 3},
        headers=customer_headers,
    )
    assert book_resp.status_code == 201
    booking = book_resp.json()
    assert booking["quantity"] == 3
    assert booking["unit_price"] == "45.25"
    assert booking["total_price"] == "135.75"
    assert booking["status"] == "confirmed"

    # Inventory decremented
    ev_after = client.get(f"/api/events/{event_id}").json()
    assert ev_after["available_seats"] == 7

    # Updating event price must NOT alter historical booking total
    upd = client.put(
        f"/api/events/{event_id}",
        json={"ticket_price": "99.00"},
        headers=admin_headers,
    )
    assert upd.status_code == 200

    my_bookings = client.get("/api/bookings/me", headers=customer_headers).json()
    assert my_bookings["total"] == 1
    assert my_bookings["items"][0]["unit_price"] == "45.25"
    assert my_bookings["items"][0]["total_price"] == "135.75"


def test_booking_validation_and_invalid_states_leave_inventory_unchanged(
    client, admin_headers, customer_headers
) -> None:
    upcoming = _create_event(client, admin_headers, event_code="UP-1", capacity=5)
    past = _create_event(
        client,
        admin_headers,
        event_code="PAST-1",
        starts_at=(datetime.now(UTC) - timedelta(hours=2)).isoformat(),
        capacity=5,
    )
    draft = _create_event(client, admin_headers, event_code="DRAFT-1", status="draft", capacity=5)

    # Zero, negative, decimal quantities rejected
    for bad_qty in (0, -2, 1.5, "abc"):
        r = client.post(
            f"/api/events/{upcoming['id']}/book",
            json={"quantity": bad_qty},
            headers=customer_headers,
        )
        assert r.status_code == 422

    # Exceeding available seats rejected
    over = client.post(
        f"/api/events/{upcoming['id']}/book",
        json={"quantity": 6},
        headers=customer_headers,
    )
    assert over.status_code == 409
    assert over.json()["error"]["code"] == "INSUFFICIENT_SEATS"
    assert client.get(f"/api/events/{upcoming['id']}").json()["available_seats"] == 5

    # Past event rejected
    past_resp = client.post(
        f"/api/events/{past['id']}/book",
        json={"quantity": 1},
        headers=customer_headers,
    )
    assert past_resp.status_code == 409
    assert past_resp.json()["error"]["code"] == "EVENT_ALREADY_STARTED"

    # Draft event rejected
    draft_resp = client.post(
        f"/api/events/{draft['id']}/book",
        json={"quantity": 1},
        headers=customer_headers,
    )
    assert draft_resp.status_code == 409
    assert draft_resp.json()["error"]["code"] == "EVENT_NOT_BOOKABLE"


def test_idempotency_key_replay_and_conflict(client, admin_headers, customer_headers) -> None:
    event = _create_event(client, admin_headers, event_code="IDEM-1", capacity=10)
    headers = {**customer_headers, "Idempotency-Key": "order-abc-123"}

    first = client.post(f"/api/events/{event['id']}/book", json={"quantity": 2}, headers=headers)
    assert first.status_code == 201

    # Same key + same payload returns original booking without double-decrementing seats
    replay = client.post(f"/api/events/{event['id']}/book", json={"quantity": 2}, headers=headers)
    assert replay.status_code == 201
    assert replay.json()["id"] == first.json()["id"]
    assert client.get(f"/api/events/{event['id']}").json()["available_seats"] == 8

    # Same key + different payload returns 409 conflict
    conflict = client.post(f"/api/events/{event['id']}/book", json={"quantity": 3}, headers=headers)
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "IDEMPOTENCY_CONFLICT"


def test_cancel_booking_owner_only_and_double_cancel_prevention(
    client, db_session, admin_headers, customer_headers
) -> None:
    event = _create_event(client, admin_headers, event_code="CANC-1", capacity=10)
    booking = client.post(
        f"/api/events/{event['id']}/book",
        json={"quantity": 4},
        headers=customer_headers,
    ).json()
    assert client.get(f"/api/events/{event['id']}").json()["available_seats"] == 6

    # Another user cannot cancel someone else's booking
    role = db_session.query(Role).filter(Role.name == "customer").one()
    other_user = User(
        email="other@example.com",
        full_name="Other User",
        password_hash=hash_password("OtherPass123!"),
        roles=[role],
    )
    db_session.add(other_user)
    db_session.commit()
    db_session.refresh(other_user)
    other_headers = {
        "Authorization": f"Bearer {create_access_token(str(other_user.id), ['customer'])}"
    }

    forbidden = client.post(f"/api/bookings/{booking['id']}/cancel", headers=other_headers)
    assert forbidden.status_code == 403

    # Owner cancels successfully and restores seats
    cancelled = client.post(f"/api/bookings/{booking['id']}/cancel", headers=customer_headers)
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert client.get(f"/api/events/{event['id']}").json()["available_seats"] == 10

    # Double cancellation rejected and does not restore seats twice
    second = client.post(f"/api/bookings/{booking['id']}/cancel", headers=customer_headers)
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "ALREADY_CANCELLED"
    assert client.get(f"/api/events/{event['id']}").json()["available_seats"] == 10


def test_cancel_after_event_start_rejected(client, admin_headers, customer_headers) -> None:
    event = _create_event(
        client,
        admin_headers,
        event_code="SOON-1",
        starts_at=(datetime.now(UTC) + timedelta(minutes=5)).isoformat(),
        capacity=5,
    )
    booking = client.post(
        f"/api/events/{event['id']}/book",
        json={"quantity": 2},
        headers=customer_headers,
    ).json()

    # Move event start time into the past
    upd = client.put(
        f"/api/events/{event['id']}",
        json={"starts_at": (datetime.now(UTC) - timedelta(minutes=1)).isoformat()},
        headers=admin_headers,
    )
    assert upd.status_code == 200

    resp = client.post(f"/api/bookings/{booking['id']}/cancel", headers=customer_headers)
    assert resp.status_code == 409
    assert resp.json()["error"]["code"] == "EVENT_ALREADY_STARTED"


def test_delete_event_with_bookings_archives_instead_of_losing_history(
    client, admin_headers, customer_headers
) -> None:
    event = _create_event(client, admin_headers, event_code="HIST-1", capacity=10)
    client.post(
        f"/api/events/{event['id']}/book",
        json={"quantity": 2},
        headers=customer_headers,
    )

    resp = client.delete(f"/api/events/{event['id']}", headers=admin_headers)
    assert resp.status_code == 200
    assert resp.json()["status"] == "cancelled"

    my_bookings = client.get("/api/bookings/me", headers=customer_headers).json()
    assert my_bookings["total"] == 1
    assert my_bookings["items"][0]["event"]["event_code"] == "HIST-1"


def test_booking_rolls_back_inventory_if_booking_insert_fails(
    client, admin_headers, customer_headers
) -> None:
    from fastapi.testclient import TestClient

    event = _create_event(client, admin_headers, event_code="ROLLBACK-1", capacity=10)
    non_raising_client = TestClient(client.app, raise_server_exceptions=False)

    with patch(
        "app.repositories.booking_repository.BookingRepository.create_booking",
        side_effect=RuntimeError("Simulated DB failure"),
    ):
        resp = non_raising_client.post(
            f"/api/events/{event['id']}/book",
            json={"quantity": 3},
            headers=customer_headers,
        )
        assert resp.status_code == 500
        assert resp.json()["error"]["code"] == "INTERNAL_SERVER_ERROR"

    # Inventory must remain untouched
    assert client.get(f"/api/events/{event['id']}").json()["available_seats"] == 10
