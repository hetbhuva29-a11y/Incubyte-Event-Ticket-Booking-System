import hashlib
import json
import math
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from app.core.config import get_settings
from app.core.errors import ConflictError, ForbiddenError, NotFoundError
from app.models.booking import Booking
from app.models.idempotency import IdempotencyRecord
from app.models.user import User
from app.repositories.booking_repository import BookingRepository
from app.repositories.event_repository import EventRepository
from app.schemas.booking import BookingEventSummary, BookingPublic
from app.schemas.common import PaginatedResponse
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session


def _normalize_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _hash_request(event_id: uuid.UUID, quantity: int) -> str:
    payload = json.dumps({"event_id": str(event_id), "quantity": quantity}, sort_keys=True)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def to_booking_public(booking: Booking) -> BookingPublic:
    event_summary = None
    if booking.event is not None:
        event_summary = BookingEventSummary(
            id=booking.event.id,
            event_code=booking.event.event_code,
            name=booking.event.name,
            venue=booking.event.venue.name,
            category=booking.event.category.name,
            starts_at=_normalize_utc(booking.event.starts_at),  # type: ignore[arg-type]
            status=booking.event.status,
        )
    customer_name = None
    customer_email = None
    try:
        if booking.user is not None:
            customer_name = booking.user.full_name
            customer_email = booking.user.email
    except Exception:
        pass
    return BookingPublic(
        id=booking.id,
        receipt_number=f"RCP-{str(booking.id).split('-')[0].upper()}",
        user_id=booking.user_id,
        event_id=booking.event_id,
        quantity=booking.quantity,
        unit_price=f"{Decimal(booking.unit_price):.2f}",
        total_price=f"{Decimal(booking.total_price):.2f}",
        status=booking.status,
        booked_at=_normalize_utc(booking.booked_at),  # type: ignore[arg-type]
        cancelled_at=_normalize_utc(booking.cancelled_at),
        customer_name=customer_name,
        customer_email=customer_email,
        event=event_summary,
    )


class BookingService:
    """Transactional booking and cancellation engine."""

    def __init__(self, session: Session) -> None:
        self.session = session
        self.bookings = BookingRepository(session)
        self.events = EventRepository(session)

    def book_tickets(
        self,
        event_id: uuid.UUID,
        *,
        quantity: int,
        user: User,
        idempotency_key: str | None = None,
    ) -> BookingPublic:
        cleaned_key = idempotency_key.strip() if idempotency_key else None
        req_hash = _hash_request(event_id, quantity)

        if cleaned_key:
            existing_record = self.bookings.get_idempotency_record(
                user.id, "book_tickets", cleaned_key
            )
            if existing_record is not None:
                if existing_record.request_hash != req_hash:
                    raise ConflictError(
                        code="IDEMPOTENCY_CONFLICT",
                        message="Idempotency-Key reused with a different booking payload.",
                    )
                return BookingPublic.model_validate(existing_record.response_body)

        now = datetime.now(UTC)
        decremented = self.bookings.atomic_decrement_seats(event_id, quantity, now)
        if decremented is None:
            self.session.rollback()
            event = self.events.get_by_id(event_id)
            if event is None:
                raise NotFoundError(code="EVENT_NOT_FOUND", message="Event not found.")
            if event.status != "published":
                raise ConflictError(
                    code="EVENT_NOT_BOOKABLE",
                    message="This event is not open for booking.",
                )
            if _normalize_utc(event.starts_at) <= now:  # type: ignore[operator]
                raise ConflictError(
                    code="EVENT_ALREADY_STARTED",
                    message="Past or already-started events cannot be booked.",
                )
            raise ConflictError(
                code="INSUFFICIENT_SEATS",
                message="The requested number of tickets is not available.",
                details={"available_seats": event.available_seats},
            )

        _, unit_price = decremented
        total_price = (unit_price * quantity).quantize(Decimal("0.01"))

        try:
            booking = self.bookings.create_booking(
                user_id=user.id,
                event_id=event_id,
                quantity=quantity,
                unit_price=unit_price,
                total_price=total_price,
                booked_at=now,
            )
            loaded = self.bookings.get_by_id_with_event(booking.id)
            assert loaded is not None
            response_dto = to_booking_public(loaded)

            if cleaned_key:
                ttl = get_settings().idempotency_ttl_hours
                record = IdempotencyRecord(
                    user_id=user.id,
                    operation="book_tickets",
                    idempotency_key=cleaned_key,
                    request_hash=req_hash,
                    response_status=201,
                    response_body=response_dto.model_dump(mode="json"),
                    expires_at=now + timedelta(hours=ttl),
                )
                self.bookings.create_idempotency_record(record)

            self.session.commit()
            return response_dto
        except IntegrityError as exc:
            self.session.rollback()
            if cleaned_key:
                committed = self.bookings.get_idempotency_record(
                    user.id, "book_tickets", cleaned_key
                )
                if committed is not None:
                    if committed.request_hash != req_hash:
                        raise ConflictError(
                            code="IDEMPOTENCY_CONFLICT",
                            message="Idempotency-Key reused with a different booking payload.",
                        ) from exc
                    return BookingPublic.model_validate(committed.response_body)
            raise
        except Exception:
            self.session.rollback()
            raise

    def get_booking(self, booking_id: uuid.UUID, user: User) -> BookingPublic:
        booking = self.bookings.get_by_id_with_event(booking_id)
        if booking is None:
            raise NotFoundError(code="BOOKING_NOT_FOUND", message="Booking not found.")
        is_admin = any(role.name == "admin" for role in user.roles)
        if booking.user_id != user.id and not is_admin:
            raise ForbiddenError(
                code="FORBIDDEN",
                message="You can only view your own bookings.",
            )
        return to_booking_public(booking)

    def list_event_bookings(
        self, event_id: uuid.UUID, page: int = 1, page_size: int = 50
    ) -> PaginatedResponse[BookingPublic]:
        if self.events.get_by_id(event_id) is None:
            raise NotFoundError(code="EVENT_NOT_FOUND", message="Event not found.")
        items, total = self.bookings.list_event_bookings(event_id, page=page, page_size=page_size)
        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 0
        return PaginatedResponse[BookingPublic](
            items=[to_booking_public(b) for b in items],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def list_my_bookings(
        self, user: User, page: int = 1, page_size: int = 20
    ) -> PaginatedResponse[BookingPublic]:
        items, total = self.bookings.list_user_bookings(user.id, page=page, page_size=page_size)
        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 0
        return PaginatedResponse[BookingPublic](
            items=[to_booking_public(b) for b in items],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def cancel_booking(self, booking_id: uuid.UUID, user: User) -> BookingPublic:
        booking = self.bookings.get_by_id_with_event(booking_id)
        if booking is None:
            raise NotFoundError(code="BOOKING_NOT_FOUND", message="Booking not found.")
        if booking.user_id != user.id:
            raise ForbiddenError(
                code="FORBIDDEN",
                message="You can only cancel your own bookings.",
            )

        now = datetime.now(UTC)
        event_starts_at = _normalize_utc(booking.event.starts_at)
        assert event_starts_at is not None
        if event_starts_at <= now:
            raise ConflictError(
                code="EVENT_ALREADY_STARTED",
                message="Bookings cannot be cancelled after the event has started.",
            )

        try:
            transitioned = self.bookings.atomic_mark_cancelled(booking_id, user.id, now)
            if transitioned is None:
                self.session.rollback()
                raise ConflictError(
                    code="ALREADY_CANCELLED",
                    message="This booking has already been cancelled.",
                )

            event_id, quantity = transitioned
            self.bookings.atomic_restore_seats(event_id, quantity, now)
            self.session.commit()
        except Exception:
            self.session.rollback()
            raise

        refreshed = self.bookings.get_by_id_with_event(booking_id)
        assert refreshed is not None
        return to_booking_public(refreshed)
