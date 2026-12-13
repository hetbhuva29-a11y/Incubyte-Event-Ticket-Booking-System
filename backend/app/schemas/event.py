import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, field_validator


def normalize_event_code(code: str) -> str:
    return code.strip().upper()


class EventCreateRequest(BaseModel):
    event_code: str = Field(min_length=2, max_length=64)
    name: str = Field(min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    venue: str = Field(min_length=2, max_length=150)
    category: str = Field(min_length=2, max_length=100)
    starts_at: datetime
    ticket_price: Decimal = Field(ge=Decimal("0.00"), max_digits=10, decimal_places=2)
    capacity: int = Field(ge=1, le=1_000_000)
    status: Literal["draft", "published"] = "published"

    @field_validator("event_code")
    @classmethod
    def clean_event_code(cls, v: str) -> str:
        cleaned = normalize_event_code(v)
        if not cleaned:
            raise ValueError("Event code must not be blank.")
        return cleaned

    @field_validator("starts_at")
    @classmethod
    def ensure_timezone_aware(cls, v: datetime) -> datetime:
        if v.tzinfo is None or v.utcoffset() is None:
            raise ValueError("starts_at must be timezone-aware.")
        return v.astimezone(UTC)


class EventUpdateRequest(BaseModel):
    event_code: str | None = Field(default=None, min_length=2, max_length=64)
    name: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    venue: str | None = Field(default=None, min_length=2, max_length=150)
    category: str | None = Field(default=None, min_length=2, max_length=100)
    starts_at: datetime | None = None
    ticket_price: Decimal | None = Field(
        default=None, ge=Decimal("0.00"), max_digits=10, decimal_places=2
    )
    capacity: int | None = Field(default=None, ge=1, le=1_000_000)
    status: Literal["draft", "published", "cancelled", "completed"] | None = None

    @field_validator("event_code")
    @classmethod
    def clean_event_code(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = normalize_event_code(v)
        if not cleaned:
            raise ValueError("Event code must not be blank.")
        return cleaned

    @field_validator("starts_at")
    @classmethod
    def ensure_timezone_aware(cls, v: datetime | None) -> datetime | None:
        if v is None:
            return None
        if v.tzinfo is None or v.utcoffset() is None:
            raise ValueError("starts_at must be timezone-aware.")
        return v.astimezone(UTC)


class AddSeatsRequest(BaseModel):
    seats: int = Field(ge=1, le=100_000)


class EventPublic(BaseModel):
    id: uuid.UUID
    event_code: str
    name: str
    description: str | None
    venue: str
    category: str
    starts_at: datetime
    ticket_price: str
    capacity: int
    available_seats: int
    status: str
    created_at: datetime
    updated_at: datetime
