from app.schemas.booking import BookingPublic
from pydantic import BaseModel


class AdminOverviewResponse(BaseModel):
    total_events: int
    published_events: int
    total_capacity: int
    total_available_seats: int
    total_confirmed_bookings: int
    total_tickets_sold: int
    total_revenue: str
    recent_bookings: list[BookingPublic]
