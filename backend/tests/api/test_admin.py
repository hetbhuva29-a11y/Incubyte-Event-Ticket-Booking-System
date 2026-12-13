from datetime import UTC, datetime, timedelta


def test_admin_overview_and_event_bookings_and_receipt(
    client, admin_headers, customer_headers
) -> None:
    # Customer cannot access admin overview
    assert client.get("/api/admin/overview", headers=customer_headers).status_code == 403

    ev = client.post(
        "/api/events",
        json={
            "event_code": "ADM-01",
            "name": "Design Systems Live",
            "venue": "Auditorium A",
            "category": "Conference",
            "starts_at": (datetime.now(UTC) + timedelta(days=12)).isoformat(),
            "ticket_price": "80.00",
            "capacity": 50,
        },
        headers=admin_headers,
    ).json()

    booking = client.post(
        f"/api/events/{ev['id']}/book",
        json={"quantity": 2},
        headers=customer_headers,
    ).json()
    assert booking["receipt_number"].startswith("RCP-")
    assert booking["customer_email"] == "customer@example.com"

    # Receipt endpoint works for owner and admin
    receipt_resp = client.get(f"/api/bookings/{booking['id']}", headers=customer_headers)
    assert receipt_resp.status_code == 200
    assert receipt_resp.json()["receipt_number"] == booking["receipt_number"]

    # Admin overview reflects real metrics
    overview = client.get("/api/admin/overview", headers=admin_headers)
    assert overview.status_code == 200
    ov = overview.json()
    assert ov["total_events"] == 1
    assert ov["published_events"] == 1
    assert ov["total_capacity"] == 50
    assert ov["total_available_seats"] == 48
    assert ov["total_confirmed_bookings"] == 1
    assert ov["total_tickets_sold"] == 2
    assert ov["total_revenue"] == "160.00"
    assert len(ov["recent_bookings"]) == 1

    # Admin can inspect bookings for a specific event
    ev_bookings = client.get(f"/api/events/{ev['id']}/bookings", headers=admin_headers)
    assert ev_bookings.status_code == 200
    assert ev_bookings.json()["total"] == 1
    assert ev_bookings.json()["items"][0]["customer_email"] == "customer@example.com"
