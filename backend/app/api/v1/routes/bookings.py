import uuid

from app.dependencies.auth import get_current_user
from app.dependencies.database import get_db
from app.models.user import User
from app.schemas.booking import BookingPublic
from app.schemas.common import PaginatedResponse
from app.services.booking_service import BookingService
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

router = APIRouter(prefix="/bookings", tags=["bookings"])


@router.get(
    "/me",
    response_model=PaginatedResponse[BookingPublic],
    status_code=status.HTTP_200_OK,
    summary="List the current authenticated user's bookings",
)
def get_my_bookings(
    page: int = Query(default=1, ge=1, le=1000),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedResponse[BookingPublic]:
    return BookingService(db).list_my_bookings(current_user, page=page, page_size=page_size)


@router.get(
    "/{booking_id}",
    response_model=BookingPublic,
    status_code=status.HTTP_200_OK,
    summary="Get a single booking receipt (Owner or Admin)",
)
def get_booking(
    booking_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BookingPublic:
    return BookingService(db).get_booking(booking_id, current_user)


@router.post(
    "/{booking_id}/cancel",
    response_model=BookingPublic,
    status_code=status.HTTP_200_OK,
    summary="Cancel a confirmed booking owned by the current user",
)
def cancel_booking(
    booking_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BookingPublic:
    return BookingService(db).cancel_booking(booking_id, current_user)
