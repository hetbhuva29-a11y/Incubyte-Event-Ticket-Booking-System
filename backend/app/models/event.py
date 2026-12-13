import uuid
from datetime import UTC, datetime
from decimal import Decimal

from app.db.base import Base
from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (
        CheckConstraint("ticket_price >= 0", name="non_negative_price"),
        CheckConstraint("capacity >= 0", name="non_negative_capacity"),
        CheckConstraint("available_seats >= 0", name="non_negative_available_seats"),
        CheckConstraint("available_seats <= capacity", name="available_le_capacity"),
        CheckConstraint(
            "status IN ('draft', 'published', 'cancelled', 'completed')",
            name="valid_event_status",
        ),
        Index("ix_events_status_starts_at", "status", "starts_at"),
        Index("ix_events_venue_starts_at", "venue_id", "starts_at"),
        Index("ix_events_category_starts_at", "category_id", "starts_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_code: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), index=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    venue_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("venues.id", ondelete="RESTRICT"), nullable=False
    )
    category_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("categories.id", ondelete="RESTRICT"), nullable=False
    )
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)
    ticket_price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    capacity: Mapped[int] = mapped_column(Integer, nullable=False)
    available_seats: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="published", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
        nullable=False,
    )

    venue: Mapped["Venue"] = relationship("Venue", back_populates="events", lazy="raise")
    category: Mapped["Category"] = relationship("Category", back_populates="events", lazy="raise")
    bookings: Mapped[list["Booking"]] = relationship(
        "Booking", back_populates="event", lazy="raise"
    )
