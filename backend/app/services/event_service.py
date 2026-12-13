import math
import uuid
from datetime import UTC, datetime
from decimal import Decimal

from app.core.errors import BadRequestError, ConflictError, NotFoundError
from app.models.audit_log import AuditLog
from app.models.event import Event
from app.models.user import User
from app.repositories.event_repository import EventRepository
from app.schemas.common import PaginatedResponse
from app.schemas.event import (
    AddSeatsRequest,
    EventCreateRequest,
    EventPublic,
    EventUpdateRequest,
)
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session


def _normalize_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def to_event_public(event: Event) -> EventPublic:
    return EventPublic(
        id=event.id,
        event_code=event.event_code,
        name=event.name,
        description=event.description,
        venue=event.venue.name,
        category=event.category.name,
        starts_at=_normalize_utc(event.starts_at),
        ticket_price=f"{Decimal(event.ticket_price):.2f}",
        capacity=event.capacity,
        available_seats=event.available_seats,
        status=event.status,
        created_at=_normalize_utc(event.created_at),
        updated_at=_normalize_utc(event.updated_at),
    )


class EventService:
    """Business logic for event management, search, seat addition, and lifecycle."""

    def __init__(self, session: Session) -> None:
        self.session = session
        self.repo = EventRepository(session)

    def _record_audit(self, actor: User, action: str, event_id: uuid.UUID, details: dict) -> None:
        self.session.add(
            AuditLog(
                actor_user_id=actor.id,
                action=action,
                resource_type="event",
                resource_id=str(event_id),
                details=details,
            )
        )

    def create_event(self, payload: EventCreateRequest, actor: User) -> EventPublic:
        if self.repo.get_by_code(payload.event_code) is not None:
            raise ConflictError(
                code="DUPLICATE_EVENT_CODE",
                message=f"An event with code '{payload.event_code}' already exists.",
            )

        venue = self.repo.get_or_create_venue(payload.venue)
        category = self.repo.get_or_create_category(payload.category)

        event = Event(
            event_code=payload.event_code,
            name=payload.name.strip(),
            description=payload.description.strip() if payload.description else None,
            venue_id=venue.id,
            category_id=category.id,
            starts_at=payload.starts_at,
            ticket_price=payload.ticket_price,
            capacity=payload.capacity,
            available_seats=payload.capacity,
            status=payload.status,
        )
        try:
            self.session.add(event)
            self.session.flush()
            self._record_audit(
                actor,
                "event.create",
                event.id,
                {"event_code": event.event_code, "capacity": event.capacity},
            )
            self.session.commit()
        except IntegrityError as exc:
            self.session.rollback()
            raise ConflictError(
                code="DUPLICATE_EVENT_CODE",
                message=f"An event with code '{payload.event_code}' already exists.",
            ) from exc

        created = self.repo.get_by_id(event.id)
        assert created is not None
        return to_event_public(created)

    def get_event(self, event_id: uuid.UUID, is_admin: bool = False) -> EventPublic:
        event = self.repo.get_by_id(event_id)
        if event is None or (not is_admin and event.status != "published"):
            raise NotFoundError(code="EVENT_NOT_FOUND", message="Event not found.")
        return to_event_public(event)

    def list_events(
        self,
        *,
        name: str | None = None,
        venue: str | None = None,
        category: str | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
        min_price: Decimal | None = None,
        max_price: Decimal | None = None,
        only_available: bool = False,
        include_past: bool = False,
        include_all_statuses: bool = False,
        sort_by: str = "starts_at",
        sort_order: str = "asc",
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedResponse[EventPublic]:
        if min_price is not None and max_price is not None and min_price > max_price:
            raise BadRequestError(
                code="INVALID_PRICE_RANGE",
                message="min_price cannot be greater than max_price.",
            )
        if date_from is not None and date_to is not None and date_from > date_to:
            raise BadRequestError(
                code="INVALID_DATE_RANGE",
                message="date_from cannot be after date_to.",
            )

        items, total = self.repo.list_events(
            name=name,
            venue=venue,
            category=category,
            date_from=date_from,
            date_to=date_to,
            min_price=min_price,
            max_price=max_price,
            only_available=only_available,
            include_past=include_past,
            include_all_statuses=include_all_statuses,
            sort_by=sort_by,
            sort_order=sort_order,
            page=page,
            page_size=page_size,
        )
        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 0
        return PaginatedResponse[EventPublic](
            items=[to_event_public(ev) for ev in items],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def update_event(
        self, event_id: uuid.UUID, payload: EventUpdateRequest, actor: User
    ) -> EventPublic:
        event = self.repo.get_by_id(event_id)
        if event is None:
            raise NotFoundError(code="EVENT_NOT_FOUND", message="Event not found.")

        if payload.event_code and payload.event_code != event.event_code:
            if self.repo.get_by_code(payload.event_code) is not None:
                raise ConflictError(
                    code="DUPLICATE_EVENT_CODE",
                    message=f"An event with code '{payload.event_code}' already exists.",
                )
            event.event_code = payload.event_code

        if payload.name is not None:
            event.name = payload.name.strip()
        if payload.description is not None:
            event.description = payload.description.strip() or None
        if payload.venue is not None:
            event.venue_id = self.repo.get_or_create_venue(payload.venue).id
        if payload.category is not None:
            event.category_id = self.repo.get_or_create_category(payload.category).id
        if payload.starts_at is not None:
            event.starts_at = payload.starts_at
        if payload.ticket_price is not None:
            event.ticket_price = payload.ticket_price
        if payload.capacity is not None:
            booked_seats = event.capacity - event.available_seats
            if payload.capacity < booked_seats:
                raise ConflictError(
                    code="CAPACITY_BELOW_BOOKED",
                    message=f"Capacity cannot be less than already booked seats ({booked_seats}).",
                )
            event.capacity = payload.capacity
            event.available_seats = payload.capacity - booked_seats
        if payload.status is not None:
            event.status = payload.status

        event.updated_at = datetime.now(UTC)
        try:
            self._record_audit(
                actor,
                "event.update",
                event.id,
                {"event_code": event.event_code, "status": event.status},
            )
            self.session.commit()
        except IntegrityError as exc:
            self.session.rollback()
            raise ConflictError(
                code="DUPLICATE_EVENT_CODE",
                message="Event code conflicts with an existing event.",
            ) from exc

        updated = self.repo.get_by_id(event.id)
        assert updated is not None
        return to_event_public(updated)

    def add_seats(self, event_id: uuid.UUID, payload: AddSeatsRequest, actor: User) -> EventPublic:
        existing = self.repo.get_by_id(event_id)
        if existing is None:
            raise NotFoundError(code="EVENT_NOT_FOUND", message="Event not found.")
        if existing.status not in ("draft", "published"):
            raise ConflictError(
                code="INVALID_EVENT_STATE",
                message="Seats cannot be added to a cancelled or completed event.",
            )

        updated = self.repo.atomic_add_seats(event_id, payload.seats)
        if updated is None:
            self.session.rollback()
            raise ConflictError(
                code="INVALID_EVENT_STATE",
                message="Seats cannot be added in the event's current state.",
            )

        self._record_audit(
            actor,
            "event.add_seats",
            event_id,
            {"seats_added": payload.seats, "new_capacity": updated.capacity},
        )
        self.session.commit()
        refreshed = self.repo.get_by_id(event_id)
        assert refreshed is not None
        return to_event_public(refreshed)

    def delete_or_archive_event(self, event_id: uuid.UUID, actor: User) -> EventPublic | None:
        event = self.repo.get_by_id(event_id)
        if event is None:
            raise NotFoundError(code="EVENT_NOT_FOUND", message="Event not found.")

        if self.repo.has_bookings(event_id):
            if event.status == "cancelled":
                raise ConflictError(
                    code="EVENT_ALREADY_CANCELLED",
                    message="Event has booking history and is already cancelled/archived.",
                )
            event.status = "cancelled"
            event.updated_at = datetime.now(UTC)
            self._record_audit(
                actor,
                "event.archive",
                event_id,
                {"reason": "preserved_booking_history"},
            )
            self.session.commit()
            refreshed = self.repo.get_by_id(event_id)
            assert refreshed is not None
            return to_event_public(refreshed)

        self._record_audit(
            actor,
            "event.delete",
            event_id,
            {"event_code": event.event_code},
        )
        self.session.delete(event)
        self.session.commit()
        return None
