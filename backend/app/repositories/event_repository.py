import re
import uuid
from datetime import UTC, datetime
from decimal import Decimal

from app.models.booking import Booking
from app.models.category import Category
from app.models.event import Event
from app.models.venue import Venue
from sqlalchemy import asc, desc, func, select, update
from sqlalchemy.orm import Session, selectinload


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.strip().lower()).strip("-")
    return slug or "category"


class EventRepository:
    """Data-access operations for events, venues, and categories."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def get_or_create_venue(self, name: str) -> Venue:
        cleaned = name.strip()
        venue = self.session.scalar(select(Venue).where(func.lower(Venue.name) == cleaned.lower()))
        if venue is None:
            venue = Venue(name=cleaned)
            self.session.add(venue)
            self.session.flush()
        return venue

    def get_or_create_category(self, name: str) -> Category:
        cleaned = name.strip()
        slug = _slugify(cleaned)
        category = self.session.scalar(
            select(Category).where(
                (func.lower(Category.name) == cleaned.lower()) | (Category.slug == slug)
            )
        )
        if category is None:
            category = Category(name=cleaned, slug=slug)
            self.session.add(category)
            self.session.flush()
        return category

    def get_by_id(self, event_id: uuid.UUID) -> Event | None:
        stmt = (
            select(Event)
            .options(selectinload(Event.venue), selectinload(Event.category))
            .where(Event.id == event_id)
        )
        return self.session.scalar(stmt)

    def get_by_code(self, event_code: str) -> Event | None:
        stmt = (
            select(Event)
            .options(selectinload(Event.venue), selectinload(Event.category))
            .where(Event.event_code == event_code)
        )
        return self.session.scalar(stmt)

    def has_bookings(self, event_id: uuid.UUID) -> bool:
        stmt = select(func.count(Booking.id)).where(Booking.event_id == event_id)
        return (self.session.scalar(stmt) or 0) > 0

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
    ) -> tuple[list[Event], int]:
        stmt = (
            select(Event)
            .join(Event.venue)
            .join(Event.category)
            .options(selectinload(Event.venue), selectinload(Event.category))
        )

        if not include_all_statuses:
            stmt = stmt.where(Event.status == "published")

        if not include_past:
            stmt = stmt.where(Event.starts_at > datetime.now(UTC))

        if name:
            stmt = stmt.where(Event.name.ilike(f"%{name.strip()}%"))
        if venue:
            stmt = stmt.where(Venue.name.ilike(f"%{venue.strip()}%"))
        if category:
            stmt = stmt.where(Category.name.ilike(f"%{category.strip()}%"))
        if date_from:
            stmt = stmt.where(Event.starts_at >= date_from.astimezone(UTC))
        if date_to:
            stmt = stmt.where(Event.starts_at <= date_to.astimezone(UTC))
        if min_price is not None:
            stmt = stmt.where(Event.ticket_price >= min_price)
        if max_price is not None:
            stmt = stmt.where(Event.ticket_price <= max_price)
        if only_available:
            stmt = stmt.where(Event.available_seats > 0)

        count_stmt = select(func.count()).select_from(stmt.with_only_columns(Event.id).subquery())
        total = int(self.session.scalar(count_stmt) or 0)

        sort_column_map = {
            "starts_at": Event.starts_at,
            "ticket_price": Event.ticket_price,
            "name": Event.name,
        }
        sort_col = sort_column_map.get(sort_by, Event.starts_at)
        order_fn = desc if sort_order == "desc" else asc

        stmt = (
            stmt.order_by(order_fn(sort_col), asc(Event.id))
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        items = list(self.session.scalars(stmt).all())
        return items, total

    def atomic_add_seats(self, event_id: uuid.UUID, seats: int) -> Event | None:
        stmt = (
            update(Event)
            .where(
                Event.id == event_id,
                Event.status.in_(["draft", "published"]),
            )
            .values(
                capacity=Event.capacity + seats,
                available_seats=Event.available_seats + seats,
                updated_at=datetime.now(UTC),
            )
            .returning(Event.id)
        )
        updated_id = self.session.scalar(stmt)
        if updated_id is None:
            return None
        return self.get_by_id(updated_id)
