from decimal import Decimal

from app.dependencies.auth import require_admin
from app.dependencies.database import get_db
from app.models.booking import Booking
from app.models.event import Event
from app.models.user import User
from app.schemas.admin import AdminOverviewResponse
from app.services.booking_service import to_booking_public
from fastapi import APIRouter, Depends
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session, selectinload

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get(
    "/overview",
    response_model=AdminOverviewResponse,
    summary="Get aggregated event and booking metrics (Admin only)",
)
def get_admin_overview(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminOverviewResponse:
    total_events = int(db.scalar(select(func.count(Event.id))) or 0)
    published_events = int(
        db.scalar(select(func.count(Event.id)).where(Event.status == "published")) or 0
    )
    total_capacity = int(db.scalar(select(func.coalesce(func.sum(Event.capacity), 0))) or 0)
    total_available_seats = int(
        db.scalar(select(func.coalesce(func.sum(Event.available_seats), 0))) or 0
    )

    confirmed_filter = Booking.status == "confirmed"
    total_confirmed_bookings = int(
        db.scalar(select(func.count(Booking.id)).where(confirmed_filter)) or 0
    )
    total_tickets_sold = int(
        db.scalar(select(func.coalesce(func.sum(Booking.quantity), 0)).where(confirmed_filter)) or 0
    )
    revenue_raw = db.scalar(
        select(func.coalesce(func.sum(Booking.total_price), 0)).where(confirmed_filter)
    )
    total_revenue = f"{Decimal(revenue_raw or 0):.2f}"

    recent_stmt = (
        select(Booking)
        .options(
            selectinload(Booking.user),
            selectinload(Booking.event).selectinload(Event.venue),
            selectinload(Booking.event).selectinload(Event.category),
        )
        .order_by(desc(Booking.booked_at), Booking.id)
        .limit(8)
    )
    recent = list(db.scalars(recent_stmt).all())

    return AdminOverviewResponse(
        total_events=total_events,
        published_events=published_events,
        total_capacity=total_capacity,
        total_available_seats=total_available_seats,
        total_confirmed_bookings=total_confirmed_bookings,
        total_tickets_sold=total_tickets_sold,
        total_revenue=total_revenue,
        recent_bookings=[to_booking_public(b) for b in recent],
    )
