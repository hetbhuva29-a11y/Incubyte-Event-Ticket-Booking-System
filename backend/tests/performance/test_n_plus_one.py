from datetime import UTC, datetime, timedelta
from decimal import Decimal

from app.models.category import Category
from app.models.event import Event
from app.models.venue import Venue
from sqlalchemy import event


def _count_queries(engine, fn):
    queries: list[str] = []

    def before_cursor_execute(_conn, _cursor, statement, _parameters, _context, _executemany):
        queries.append(statement)

    event.listen(engine, "before_cursor_execute", before_cursor_execute)
    try:
        result = fn()
    finally:
        event.remove(engine, "before_cursor_execute", before_cursor_execute)
    return result, queries


def _seed_events(db_session, count: int) -> list[Event]:
    venues = [Venue(name=f"Perf Venue {i}") for i in range(5)]
    categories = [Category(name=f"Perf Cat {i}", slug=f"perf-cat-{i}") for i in range(5)]
    db_session.add_all(venues + categories)
    db_session.flush()

    created: list[Event] = []
    for i in range(count):
        ev = Event(
            event_code=f"PERF-{i:04d}",
            name=f"Perf Event {i}",
            venue_id=venues[i % len(venues)].id,
            category_id=categories[i % len(categories)].id,
            starts_at=datetime.now(UTC) + timedelta(days=i + 1),
            ticket_price=Decimal("25.00"),
            capacity=100,
            available_seats=100,
            status="published",
        )
        db_session.add(ev)
        created.append(ev)
    db_session.commit()
    return created


def test_event_listing_has_no_n_plus_one_queries(client, db_session, test_engine) -> None:
    _seed_events(db_session, 25)

    resp_small, queries_small = _count_queries(
        test_engine, lambda: client.get("/api/events", params={"page_size": 5})
    )
    assert resp_small.status_code == 200
    assert len(resp_small.json()["items"]) == 5

    resp_large, queries_large = _count_queries(
        test_engine, lambda: client.get("/api/events", params={"page_size": 25})
    )
    assert resp_large.status_code == 200
    assert len(resp_large.json()["items"]) == 25

    # Query count must remain bounded and constant regardless of page size (no N+1)
    assert len(queries_small) <= 6
    assert len(queries_large) == len(queries_small)


def test_my_bookings_has_no_n_plus_one_queries(
    client, db_session, test_engine, customer_headers
) -> None:
    events = _seed_events(db_session, 15)
    for ev in events:
        book_resp = client.post(
            f"/api/events/{ev.id}/book",
            json={"quantity": 1},
            headers=customer_headers,
        )
        assert book_resp.status_code == 201

    resp_small, queries_small = _count_queries(
        test_engine,
        lambda: client.get("/api/bookings/me", params={"page_size": 3}, headers=customer_headers),
    )
    assert resp_small.status_code == 200
    assert len(resp_small.json()["items"]) == 3

    resp_large, queries_large = _count_queries(
        test_engine,
        lambda: client.get("/api/bookings/me", params={"page_size": 15}, headers=customer_headers),
    )
    assert resp_large.status_code == 200
    assert len(resp_large.json()["items"]) == 15

    assert len(queries_small) <= 10
    assert len(queries_large) <= len(queries_small) + 1
