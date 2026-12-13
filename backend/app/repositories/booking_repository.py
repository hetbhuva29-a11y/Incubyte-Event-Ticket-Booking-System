import uuid
from datetime import UTC, datetime
from decimal import Decimal

from app.models.booking import Booking
from app.models.event import Event
from app.models.idempotency import IdempotencyRecord
from sqlalchemy import desc, func, select, update
from sqlalchemy.orm import Session, selectinload


class BookingRepository:
    """Data-access operations for atomic ticket bookings, cancellations, and idempotency."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def get_idempotency_record(
        self, user_id: uuid.UUID, operation: str, key: str
    ) -> IdempotencyRecord | None:
        stmt = select(IdempotencyRecord).where(
            IdempotencyRecord.user_id == user_id,
            IdempotencyRecord.operation == operation,
            IdempotencyRecord.idempotency_key == key,
            IdempotencyRecord.expires_at > datetime.now(UTC),
        )
        return self.session.scalar(stmt)

    def create_idempotency_record(self, record: IdempotencyRecord) -> IdempotencyRecord:
        self.session.add(record)
        self.session.flush()
        return record

    def atomic_decrement_seats(
        self, event_id: uuid.UUID, quantity: int, now: datetime
    ) -> tuple[uuid.UUID, Decimal] | None:
        stmt = (
            update(Event)
            .where(
                Event.id == event_id,
                Event.status == "published",
                Event.starts_at > now,
                Event.available_seats >= quantity,
            )
            .values(
                available_seats=Event.available_seats - quantity,
                updated_at=now,
            )
            .returning(Event.id, Event.ticket_price)
        )
        row = self.session.execute(stmt).first()
        if row is None:
            return None
        return row[0], Decimal(row[1])

    def create_booking(
        self,
        *,
        user_id: uuid.UUID,
        event_id: uuid.UUID,
        quantity: int,
        unit_price: Decimal,
        total_price: Decimal,
        booked_at: datetime,
    ) -> Booking:
        booking = Booking(
            user_id=user_id,
            event_id=event_id,
            quantity=quantity,
            unit_price=unit_price,
            total_price=total_price,
            status="confirmed",
            booked_at=booked_at,
        )
        self.session.add(booking)
        self.session.flush()
        return booking

    def get_by_id_with_event(self, booking_id: uuid.UUID) -> Booking | None:
        stmt = (
            select(Booking)
            .options(
                selectinload(Booking.user),
                selectinload(Booking.event).selectinload(Event.venue),
                selectinload(Booking.event).selectinload(Event.category),
            )
            .where(Booking.id == booking_id)
        )
        return self.session.scalar(stmt)

    def list_user_bookings(
        self, user_id: uuid.UUID, page: int = 1, page_size: int = 20
    ) -> tuple[list[Booking], int]:
        count_stmt = select(func.count(Booking.id)).where(Booking.user_id == user_id)
        total = int(self.session.scalar(count_stmt) or 0)

        stmt = (
            select(Booking)
            .options(
                selectinload(Booking.user),
                selectinload(Booking.event).selectinload(Event.venue),
                selectinload(Booking.event).selectinload(Event.category),
            )
            .where(Booking.user_id == user_id)
            .order_by(desc(Booking.booked_at), Booking.id)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        items = list(self.session.scalars(stmt).all())
        return items, total

    def list_event_bookings(
        self, event_id: uuid.UUID, page: int = 1, page_size: int = 50
    ) -> tuple[list[Booking], int]:
        count_stmt = select(func.count(Booking.id)).where(Booking.event_id == event_id)
        total = int(self.session.scalar(count_stmt) or 0)

        stmt = (
            select(Booking)
            .options(
                selectinload(Booking.user),
                selectinload(Booking.event).selectinload(Event.venue),
                selectinload(Booking.event).selectinload(Event.category),
            )
            .where(Booking.event_id == event_id)
            .order_by(desc(Booking.booked_at), Booking.id)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        items = list(self.session.scalars(stmt).all())
        return items, total

    def atomic_mark_cancelled(
        self, booking_id: uuid.UUID, user_id: uuid.UUID, now: datetime
    ) -> tuple[uuid.UUID, int] | None:
        stmt = (
            update(Booking)
            .where(
                Booking.id == booking_id,
                Booking.user_id == user_id,
                Booking.status == "confirmed",
            )
            .values(
                status="cancelled",
                cancelled_at=now,
            )
            .returning(Booking.event_id, Booking.quantity)
        )
        row = self.session.execute(stmt).first()
        if row is None:
            return None
        return row[0], int(row[1])

    def atomic_restore_seats(self, event_id: uuid.UUID, quantity: int, now: datetime) -> None:
        stmt = (
            update(Event)
            .where(Event.id == event_id)
            .values(
                available_seats=Event.available_seats + quantity,
                updated_at=now,
            )
        )
        self.session.execute(stmt)
