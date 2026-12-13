from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from app.core.security import hash_password
from app.models.booking import Booking
from app.models.category import Category
from app.models.event import Event
from app.models.role import Role
from app.models.user import User
from app.models.venue import Venue
from app.services.booking_service import BookingService


def _seed_event_and_users(db_session, capacity: int = 5, num_users: int = 10):
    customer_role = db_session.query(Role).filter(Role.name == "customer").one()
    venue = Venue(name="Concurrency Arena")
    category = Category(name="Concerts", slug="concerts")
    db_session.add_all([venue, category])
    db_session.flush()

    event = Event(
        event_code="CONC-001",
        name="High Demand Concert",
        venue_id=venue.id,
        category_id=category.id,
        starts_at=datetime.now(UTC) + timedelta(days=5),
        ticket_price=Decimal("100.00"),
        capacity=capacity,
        available_seats=capacity,
        status="published",
    )
    db_session.add(event)

    users = []
    for i in range(num_users):
        u = User(
            email=f"racer{i}@example.com",
            full_name=f"Racer {i}",
            password_hash=hash_password("Pass1234!"),
            roles=[customer_role],
        )
        db_session.add(u)
        users.append(u)

    db_session.commit()
    return event.id, [u.id for u in users]


def test_concurrent_bookings_never_oversell(db_session, db_session_factory) -> None:
    event_id, user_ids = _seed_event_and_users(db_session, capacity=5, num_users=12)

    def attempt_book(uid):
        session = db_session_factory()
        try:
            user = session.get(User, uid)
            assert user is not None
            BookingService(session).book_tickets(event_id, quantity=2, user=user)
            return "booked"
        except Exception:
            return "rejected"
        finally:
            session.close()

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(attempt_book, user_ids))

    booked_count = sum(1 for r in results if r == "booked")
    assert booked_count == 2  # 2 * 2 = 4 seats booked out of 5

    verify_session = db_session_factory()
    try:
        ev = verify_session.get(Event, event_id)
        assert ev is not None
        assert ev.available_seats == 1
        assert ev.available_seats >= 0
        total_booked = sum(
            b.quantity
            for b in verify_session.query(Booking)
            .filter(Booking.event_id == event_id, Booking.status == "confirmed")
            .all()
        )
        assert total_booked + ev.available_seats == ev.capacity
    finally:
        verify_session.close()


def test_concurrent_double_cancellation_restores_once(db_session, db_session_factory) -> None:
    event_id, user_ids = _seed_event_and_users(db_session, capacity=10, num_users=1)
    user_id = user_ids[0]

    setup_session = db_session_factory()
    try:
        user = setup_session.get(User, user_id)
        booking = BookingService(setup_session).book_tickets(event_id, quantity=3, user=user)
        booking_id = booking.id
    finally:
        setup_session.close()

    def attempt_cancel(_idx: int):
        session = db_session_factory()
        try:
            user = session.get(User, user_id)
            BookingService(session).cancel_booking(booking_id, user=user)
            return "cancelled"
        except Exception:
            return "rejected"
        finally:
            session.close()

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(attempt_cancel, range(4)))

    assert results.count("cancelled") == 1
    assert results.count("rejected") == 3

    verify_session = db_session_factory()
    try:
        ev = verify_session.get(Event, event_id)
        assert ev is not None
        assert ev.available_seats == 10
    finally:
        verify_session.close()


def test_concurrent_identical_idempotency_keys_book_once(db_session, db_session_factory) -> None:
    event_id, user_ids = _seed_event_and_users(db_session, capacity=10, num_users=1)
    user_id = user_ids[0]

    def attempt_book(_idx: int):
        session = db_session_factory()
        try:
            user = session.get(User, user_id)
            res = BookingService(session).book_tickets(
                event_id, quantity=2, user=user, idempotency_key="same-key-999"
            )
            return str(res.id)
        finally:
            session.close()

    with ThreadPoolExecutor(max_workers=4) as pool:
        booking_ids = list(pool.map(attempt_book, range(4)))

    assert len(set(booking_ids)) == 1

    verify_session = db_session_factory()
    try:
        ev = verify_session.get(Event, event_id)
        assert ev is not None
        assert ev.available_seats == 8
    finally:
        verify_session.close()
