# Architecture & Database Design

## Modular Monolith Structure

The backend is structured as a modular monolith with inward-pointing dependencies:

1. **API / Router Layer (`app/api/v1/routes/`)**: HTTP request parsing, status codes, dependency injection (`get_current_user`, `require_admin`, `get_db`), and response mapping. Zero business logic.
2. **Schema Layer (`app/schemas/`)**: Pydantic v2 request/response contracts with strict input validation (timezone-aware UTC timestamps, non-negative decimal prices, positive integer quantities, normalized event codes).
3. **Service Layer (`app/services/`)**: Transaction boundaries, business rules, idempotency checks, audit logging, and error mapping.
4. **Repository Layer (`app/repositories/`)**: Explicit SQLAlchemy 2.x queries, atomic conditional `UPDATE ... RETURNING` statements, and `selectinload()` eager loading to prevent N+1 queries.
5. **Model Layer (`app/models/`)**: Normalized SQLAlchemy ORM entities with database-level `CheckConstraint`, `UniqueConstraint`, `ForeignKey`, and composite indexes.
6. **Core Layer (`app/core/`)**: `pydantic-settings` configuration, Argon2id password hashing, JWT issuance/validation, sliding-window rate limiter, structured JSON logging, and standardized error envelopes.

## Database Schema & Invariants

- `users`, `roles`, `user_roles`: Normalized RBAC (`admin`, `customer`). Emails are normalized to lowercase and enforced unique.
- `venues`, `categories`: Normalized lookup tables referenced by `events` via `ON DELETE RESTRICT`.
- `events`: Stores `event_code` (unique uppercase), `ticket_price` (`NUMERIC(10, 2)`), `capacity`, `available_seats`, `starts_at` (timezone-aware UTC), and `status` (`draft`, `published`, `cancelled`, `completed`).
  - Database constraints: `ticket_price >= 0`, `capacity >= 0`, `available_seats >= 0`, `available_seats <= capacity`.
  - Composite indexes: `(status, starts_at)`, `(venue_id, starts_at)`, `(category_id, starts_at)`.
- `bookings`: Stores `user_id`, `event_id`, `quantity`, `unit_price` (price snapshot at booking time), `total_price`, `status` (`confirmed`, `cancelled`), `booked_at`, `cancelled_at`.
  - Database constraints: `quantity >= 1`, `unit_price >= 0`, `total_price >= 0`.
  - Composite index: `(user_id, booked_at)` for `GET /api/bookings/me`.
- `idempotency_records`: Unique on `(user_id, operation, idempotency_key)` with `request_hash` (SHA-256) and `expires_at`.
- `audit_logs`: Records admin mutations (`event.create`, `event.update`, `event.add_seats`, `event.archive`, `event.delete`).

## Atomic Booking & Cancellation

### Booking (`POST /api/events/{id}/book`)
1. If `Idempotency-Key` is provided, check `idempotency_records` for `(user_id, "book_tickets", key)`. Matching payload hash replays the stored `201` response; differing payload hash returns `409 IDEMPOTENCY_CONFLICT`.
2. Execute an atomic conditional update:
   ```sql
   UPDATE events
   SET available_seats = available_seats - :qty, updated_at = :now
   WHERE id = :event_id AND status = 'published' AND starts_at > :now AND available_seats >= :qty
   RETURNING id, ticket_price;
   ```
3. If zero rows are returned, roll back and inspect the event to return `404` or `409` (`EVENT_NOT_BOOKABLE`, `EVENT_ALREADY_STARTED`, or `INSUFFICIENT_SEATS`) without modifying inventory.
4. Insert `bookings` with `unit_price` and `total_price = unit_price * quantity`, optionally insert `idempotency_records`, and commit in one transaction. Any failure rolls back the inventory decrement.

### Cancellation (`POST /api/bookings/{id}/cancel`)
1. Verify booking exists (`404`), belongs to the authenticated user (`403`), and event has not started (`409`).
2. Atomically transition status:
   ```sql
   UPDATE bookings
   SET status = 'cancelled', cancelled_at = :now
   WHERE id = :booking_id AND user_id = :user_id AND status = 'confirmed'
   RETURNING event_id, quantity;
   ```
3. Only if 1 row transitioned, atomically increment `events.available_seats` by `quantity` and commit both together. Concurrent double-cancellations never restore seats twice.
