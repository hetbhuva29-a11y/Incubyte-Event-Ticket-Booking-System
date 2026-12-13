from datetime import UTC, datetime, timedelta


def _future_iso(days: int = 10) -> str:
    return (datetime.now(UTC) + timedelta(days=days)).isoformat()


def _past_iso(days: int = 2) -> str:
    return (datetime.now(UTC) - timedelta(days=days)).isoformat()


def test_admin_can_create_event_and_customer_cannot(
    client, admin_headers, customer_headers
) -> None:
    payload = {
        "event_code": " evt-2026-001 ",
        "name": "Jazz Night Live",
        "description": "An evening of live jazz.",
        "venue": "Grand Hall",
        "category": "Music",
        "starts_at": _future_iso(15),
        "ticket_price": "49.50",
        "capacity": 100,
    }

    unauth = client.post("/api/events", json=payload)
    assert unauth.status_code == 401

    cust = client.post("/api/events", json=payload, headers=customer_headers)
    assert cust.status_code == 403

    admin = client.post("/api/events", json=payload, headers=admin_headers)
    assert admin.status_code == 201
    data = admin.json()
    assert data["event_code"] == "EVT-2026-001"
    assert data["name"] == "Jazz Night Live"
    assert data["venue"] == "Grand Hall"
    assert data["category"] == "Music"
    assert data["ticket_price"] == "49.50"
    assert data["capacity"] == 100
    assert data["available_seats"] == 100
    assert data["status"] == "published"


def test_duplicate_event_code_rejected_on_create_and_update(client, admin_headers) -> None:
    base = {
        "event_code": "CONF-100",
        "name": "Tech Conf",
        "venue": "Convention Center",
        "category": "Conference",
        "starts_at": _future_iso(20),
        "ticket_price": "199.00",
        "capacity": 250,
    }
    assert client.post("/api/events", json=base, headers=admin_headers).status_code == 201

    dup = dict(base, event_code="conf-100", name="Another Conf")
    resp = client.post("/api/events", json=dup, headers=admin_headers)
    assert resp.status_code == 409
    assert resp.json()["error"]["code"] == "DUPLICATE_EVENT_CODE"

    second = dict(base, event_code="CONF-200", name="Second Conf")
    created2 = client.post("/api/events", json=second, headers=admin_headers)
    assert created2.status_code == 201
    event2_id = created2.json()["id"]

    upd = client.put(
        f"/api/events/{event2_id}",
        json={"event_code": "CONF-100"},
        headers=admin_headers,
    )
    assert upd.status_code == 409
    assert upd.json()["error"]["code"] == "DUPLICATE_EVENT_CODE"


def test_invalid_event_price_and_capacity_rejected(client, admin_headers) -> None:
    bad_price = {
        "event_code": "BAD-PRICE",
        "name": "Bad Price Event",
        "venue": "Hall A",
        "category": "Music",
        "starts_at": _future_iso(5),
        "ticket_price": "-10.00",
        "capacity": 10,
    }
    assert client.post("/api/events", json=bad_price, headers=admin_headers).status_code == 422

    bad_cap = dict(bad_price, event_code="BAD-CAP", ticket_price="10.00", capacity=0)
    assert client.post("/api/events", json=bad_cap, headers=admin_headers).status_code == 422


def test_list_and_search_events_filters_and_pagination(client, admin_headers) -> None:
    events = [
        {
            "event_code": "MUS-1",
            "name": "Rock Fest",
            "venue": "Stadium Alpha",
            "category": "Music",
            "starts_at": _future_iso(5),
            "ticket_price": "75.00",
            "capacity": 50,
        },
        {
            "event_code": "TECH-1",
            "name": "Python Summit",
            "venue": "Tech Hub",
            "category": "Conference",
            "starts_at": _future_iso(12),
            "ticket_price": "150.00",
            "capacity": 200,
        },
        {
            "event_code": "ART-PAST",
            "name": "Past Art Show",
            "venue": "Gallery One",
            "category": "Art",
            "starts_at": _past_iso(3),
            "ticket_price": "20.00",
            "capacity": 30,
        },
    ]
    for ev in events:
        assert client.post("/api/events", json=ev, headers=admin_headers).status_code == 201

    # Default listing returns upcoming events only
    listing = client.get("/api/events")
    assert listing.status_code == 200
    body = listing.json()
    assert body["total"] == 2
    assert [item["event_code"] for item in body["items"]] == ["MUS-1", "TECH-1"]

    # Search by name
    by_name = client.get("/api/events/search", params={"name": "rock"})
    assert by_name.status_code == 200
    assert [i["event_code"] for i in by_name.json()["items"]] == ["MUS-1"]

    # Search by venue
    by_venue = client.get("/api/events/search", params={"venue": "Tech Hub"})
    assert by_venue.status_code == 200
    assert [i["event_code"] for i in by_venue.json()["items"]] == ["TECH-1"]

    # Search by category
    by_cat = client.get("/api/events/search", params={"category": "Conference"})
    assert by_cat.status_code == 200
    assert [i["event_code"] for i in by_cat.json()["items"]] == ["TECH-1"]

    # Search by price range
    by_price = client.get("/api/events/search", params={"min_price": "50", "max_price": "100"})
    assert by_price.status_code == 200
    assert [i["event_code"] for i in by_price.json()["items"]] == ["MUS-1"]

    # Pagination
    page1 = client.get("/api/events", params={"page": 1, "page_size": 1})
    page2 = client.get("/api/events", params={"page": 2, "page_size": 1})
    assert page1.status_code == 200 and page2.status_code == 200
    assert len(page1.json()["items"]) == 1
    assert len(page2.json()["items"]) == 1
    assert page1.json()["items"][0]["id"] != page2.json()["items"][0]["id"]


def test_admin_add_seats_and_validation(client, admin_headers, customer_headers) -> None:
    created = client.post(
        "/api/events",
        json={
            "event_code": "SEAT-1",
            "name": "Theater Play",
            "venue": "Royal Theater",
            "category": "Theater",
            "starts_at": _future_iso(8),
            "ticket_price": "40.00",
            "capacity": 20,
        },
        headers=admin_headers,
    ).json()
    event_id = created["id"]

    # Customer cannot add seats
    assert (
        client.post(
            f"/api/events/{event_id}/add-seats",
            json={"seats": 10},
            headers=customer_headers,
        ).status_code
        == 403
    )

    # Invalid seat count rejected
    assert (
        client.post(
            f"/api/events/{event_id}/add-seats",
            json={"seats": 0},
            headers=admin_headers,
        ).status_code
        == 422
    )

    # Admin adds seats
    added = client.post(
        f"/api/events/{event_id}/add-seats",
        json={"seats": 15},
        headers=admin_headers,
    )
    assert added.status_code == 200
    assert added.json()["capacity"] == 35
    assert added.json()["available_seats"] == 35


def test_delete_event_without_bookings_hard_deletes(client, admin_headers) -> None:
    created = client.post(
        "/api/events",
        json={
            "event_code": "DEL-1",
            "name": "Temp Event",
            "venue": "Small Room",
            "category": "Meetup",
            "starts_at": _future_iso(10),
            "ticket_price": "0.00",
            "capacity": 10,
        },
        headers=admin_headers,
    ).json()
    event_id = created["id"]

    deleted = client.delete(f"/api/events/{event_id}", headers=admin_headers)
    assert deleted.status_code == 204
    assert client.get(f"/api/events/{event_id}").status_code == 404
