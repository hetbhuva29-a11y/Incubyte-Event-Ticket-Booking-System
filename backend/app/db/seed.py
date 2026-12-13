"""Seed an initial admin user and sample upcoming events for local development."""

import os
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from app.core.security import hash_password, normalize_email
from app.db.session import SessionLocal
from app.models.event import Event
from app.repositories.event_repository import EventRepository
from app.repositories.user_repository import UserRepository


def run_seed() -> None:
    admin_email = normalize_email(os.environ.get("SEED_ADMIN_EMAIL", "admin@eventbooking.local"))
    admin_password = os.environ.get("SEED_ADMIN_PASSWORD", "AdminPass123!")

    with SessionLocal() as session:
        user_repo = UserRepository(session)
        event_repo = EventRepository(session)

        user_repo.get_or_create_role("admin", "Administrator role")
        user_repo.get_or_create_role("customer", "Customer role")

        if user_repo.get_by_email(admin_email) is None:
            user_repo.create_user(
                email=admin_email,
                full_name="System Administrator",
                password_hash=hash_password(admin_password),
                role_names=["admin"],
            )

        sample_events = [
            {
                "event_code": "SYMPH-2026",
                "name": "Midnight Symphony Orchestra",
                "description": "A candlelit evening of classical masterworks.",
                "venue": "Grand Philharmonic Hall",
                "category": "Music",
                "days_ahead": 7,
                "price": Decimal("79.00"),
                "capacity": 120,
            },
            {
                "event_code": "PYCONF-2026",
                "name": "Python & FastAPI Engineering Summit",
                "description": (
                    "Full-day technical conference on backend architecture and Postgres."
                ),
                "venue": "Metro Convention Center",
                "category": "Conference",
                "days_ahead": 14,
                "price": Decimal("149.00"),
                "capacity": 250,
            },
            {
                "event_code": "COMEDY-2026",
                "name": "Downtown Stand-Up Showcase",
                "description": "Top touring comedians live on stage.",
                "venue": "The Laugh Factory",
                "category": "Comedy",
                "days_ahead": 21,
                "price": Decimal("35.00"),
                "capacity": 80,
            },
        ]

        for item in sample_events:
            if event_repo.get_by_code(str(item["event_code"])) is None:
                venue = event_repo.get_or_create_venue(str(item["venue"]))
                category = event_repo.get_or_create_category(str(item["category"]))
                ev = Event(
                    event_code=str(item["event_code"]),
                    name=str(item["name"]),
                    description=str(item["description"]),
                    venue_id=venue.id,
                    category_id=category.id,
                    starts_at=datetime.now(UTC) + timedelta(days=int(item["days_ahead"])),  # type: ignore[arg-type]
                    ticket_price=item["price"],  # type: ignore[arg-type]
                    capacity=int(item["capacity"]),  # type: ignore[arg-type]
                    available_seats=int(item["capacity"]),  # type: ignore[arg-type]
                    status="published",
                )
                session.add(ev)

        session.commit()
        print("Seed completed successfully.")


if __name__ == "__main__":
    run_seed()
