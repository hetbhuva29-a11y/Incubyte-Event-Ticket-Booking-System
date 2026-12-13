import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal

from app.core.security import decode_access_token
from app.dependencies.auth import bearer_scheme, get_current_user, require_admin
from app.dependencies.database import get_db
from app.models.user import User
from app.repositories.user_repository import UserRepository
from app.schemas.booking import BookingPublic, BookTicketsRequest
from app.schemas.common import PaginatedResponse
from app.schemas.event import (
    AddSeatsRequest,
    EventCreateRequest,
    EventPublic,
    EventUpdateRequest,
)
from app.services.booking_service import BookingService
from app.services.event_service import EventService
from fastapi import APIRouter, Depends, Header, Query, Response, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

router = APIRouter(prefix="/events", tags=["events"])


def _optional_is_admin(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> bool:
    if credentials is None or credentials.scheme.lower() != "bearer":
        return False
    try:
        payload = decode_access_token(credentials.credentials)
        user_id = uuid.UUID(str(payload["sub"]))
    except Exception:
        return False
    user = UserRepository(db).get_by_id(user_id)
    if user is None or not user.is_active:
        return False
    return any(role.name == "admin" for role in user.roles)


@router.post(
    "",
    response_model=EventPublic,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new event (Admin only)",
)
def create_event(
    payload: EventCreateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> EventPublic:
    return EventService(db).create_event(payload, admin)


@router.get(
    "",
    response_model=PaginatedResponse[EventPublic],
    status_code=status.HTTP_200_OK,
    summary="List upcoming published events (Admin may pass include_past/include_all_statuses)",
)
def list_events(
    page: int = Query(default=1, ge=1, le=1000),
    page_size: int = Query(default=20, ge=1, le=100),
    include_past: bool = Query(default=False),
    include_all_statuses: bool = Query(default=False),
    is_admin: bool = Depends(_optional_is_admin),
    db: Session = Depends(get_db),
) -> PaginatedResponse[EventPublic]:
    return EventService(db).list_events(
        include_past=include_past if is_admin else False,
        include_all_statuses=include_all_statuses if is_admin else False,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/search",
    response_model=PaginatedResponse[EventPublic],
    status_code=status.HTTP_200_OK,
    summary="Search and filter upcoming events",
)
def search_events(
    name: str | None = Query(default=None, max_length=200),
    venue: str | None = Query(default=None, max_length=150),
    category: str | None = Query(default=None, max_length=100),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    min_price: Decimal | None = Query(default=None, ge=Decimal("0.00")),
    max_price: Decimal | None = Query(default=None, ge=Decimal("0.00")),
    only_available: bool = Query(default=False),
    include_past: bool = Query(default=False),
    sort_by: Literal["starts_at", "ticket_price", "name"] = Query(default="starts_at"),
    sort_order: Literal["asc", "desc"] = Query(default="asc"),
    page: int = Query(default=1, ge=1, le=1000),
    page_size: int = Query(default=20, ge=1, le=100),
    is_admin: bool = Depends(_optional_is_admin),
    db: Session = Depends(get_db),
) -> PaginatedResponse[EventPublic]:
    return EventService(db).list_events(
        name=name,
        venue=venue,
        category=category,
        date_from=date_from,
        date_to=date_to,
        min_price=min_price,
        max_price=max_price,
        only_available=only_available,
        include_past=include_past if is_admin else False,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/{event_id}",
    response_model=EventPublic,
    status_code=status.HTTP_200_OK,
    summary="Get event details",
)
def get_event(
    event_id: uuid.UUID,
    is_admin: bool = Depends(_optional_is_admin),
    db: Session = Depends(get_db),
) -> EventPublic:
    return EventService(db).get_event(event_id, is_admin=is_admin)


@router.get(
    "/{event_id}/bookings",
    response_model=PaginatedResponse[BookingPublic],
    status_code=status.HTTP_200_OK,
    summary="List bookings for a specific event (Admin only)",
)
def list_event_bookings(
    event_id: uuid.UUID,
    page: int = Query(default=1, ge=1, le=1000),
    page_size: int = Query(default=50, ge=1, le=100),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PaginatedResponse[BookingPublic]:
    return BookingService(db).list_event_bookings(event_id, page=page, page_size=page_size)


@router.put(
    "/{event_id}",
    response_model=EventPublic,
    status_code=status.HTTP_200_OK,
    summary="Update event details (Admin only)",
)
def update_event(
    event_id: uuid.UUID,
    payload: EventUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> EventPublic:
    return EventService(db).update_event(event_id, payload, admin)


@router.post(
    "/{event_id}/book",
    response_model=BookingPublic,
    status_code=status.HTTP_201_CREATED,
    summary="Book tickets for an upcoming published event",
)
def book_event_tickets(
    event_id: uuid.UUID,
    payload: BookTicketsRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key", max_length=128),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BookingPublic:
    return BookingService(db).book_tickets(
        event_id,
        quantity=payload.quantity,
        user=current_user,
        idempotency_key=idempotency_key,
    )


@router.post(
    "/{event_id}/add-seats",
    response_model=EventPublic,
    status_code=status.HTTP_200_OK,
    summary="Atomically add seats to an event (Admin only)",
)
def add_seats(
    event_id: uuid.UUID,
    payload: AddSeatsRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> EventPublic:
    return EventService(db).add_seats(event_id, payload, admin)


@router.delete(
    "/{event_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an event with no bookings, or archive/cancel it if bookings exist (Admin only)",
)
def delete_event(
    event_id: uuid.UUID,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    archived = EventService(db).delete_or_archive_event(event_id, admin)
    if archived is None:
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    return Response(
        content=archived.model_dump_json(),
        media_type="application/json",
        status_code=status.HTTP_200_OK,
    )
