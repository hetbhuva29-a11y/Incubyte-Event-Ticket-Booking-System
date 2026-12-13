import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class BookTicketsRequest(BaseModel):
    quantity: int = Field(ge=1, le=100)


class BookingEventSummary(BaseModel):
    id: uuid.UUID
    event_code: str
    name: str
    venue: str
    category: str
    starts_at: datetime
    status: str


class BookingPublic(BaseModel):
    id: uuid.UUID
    receipt_number: str
    user_id: uuid.UUID
    event_id: uuid.UUID
    quantity: int
    unit_price: str
    total_price: str
    status: str
    booked_at: datetime
    cancelled_at: datetime | None
    customer_name: str | None = None
    customer_email: str | None = None
    event: BookingEventSummary | None = None
