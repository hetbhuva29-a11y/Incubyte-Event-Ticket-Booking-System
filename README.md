# StagePass — Event Ticket Booking System

A full-stack **Event Ticket Booking System** engineered as a modular monolith using **FastAPI**, **PostgreSQL**, **SQLAlchemy 2.x**, **Alembic**, and **React + TypeScript + Tailwind CSS**.

### Engineering Highlights

- **Zero-Oversell Atomic Inventory**: Ticket reservations use a single conditional `UPDATE ... WHERE available_seats >= :qty AND starts_at > :now AND status = 'published' RETURNING id, ticket_price` inside an explicit transaction — never an unsafe read-modify-write.
- **Idempotency & Retry Safety**: `POST /api/events/{id}/book` supports `Idempotency-Key` headers backed by a unique `(user_id, operation, idempotency_key)` constraint and SHA-256 payload fingerprinting (`409 IDEMPOTENCY_CONFLICT` on mismatched reuse).
- **Historical Price Snapshots & Safe Archival**: Bookings store `unit_price` and `total_price` at purchase time; later price edits or event archival (`DELETE /api/events/{id}` when bookings exist) preserve booking history.
- **N+1 Query Prevention**: List and detail endpoints use `selectinload()` with `lazy="raise"` on ORM relationships and automated SQL statement-count regression tests.
- **Security by Default**: Argon2id password hashing, JWT validation (`iss`, `aud`, `exp`), server-side RBAC (`admin` / `customer`), sliding-window auth rate limiting (`429`), request size limits (`413`), and horizontal/vertical IDOR test coverage.
- **Admin Operations Console & Printable Receipts**: Live revenue/utilization KPIs, per-event booking inspector, inline seat top-ups, and printable/downloadable ticket receipts (`RCP-XXXXXXXX`).

---

## 1. Project Overview & Scope

StagePass enables customers to browse and search upcoming events, reserve tickets with atomic inventory guarantees and idempotency protection, view their booking history, and cancel eligible reservations. Administrators can create, update, add seats to, and safely delete/archive events.

## 2. Features

- **Authentication & RBAC**: Customer registration, login, Argon2id password hashing (`pwdlib[argon2]`), JWT bearer tokens (`pyjwt`) with issuer/audience/expiry validation, and server-side `admin` / `customer` role enforcement.
- **Event Management**: Admin CRUD (`POST /api/events`, `PUT /api/events/{id}`, `DELETE /api/events/{id}`), atomic seat additions (`POST /api/events/{id}/add-seats`), normalized unique `event_code`, lifecycle states (`draft`, `published`, `cancelled`, `completed`), and audit logging (`audit_logs`).
- **Event Discovery & Search**: Upcoming published events (`GET /api/events`) and multi-filter search (`GET /api/events/search`) by `name`, `venue`, `category`, `date_from`/`date_to`, `min_price`/`max_price`, `only_available`, allowlisted sorting, and bounded pagination.
- **Atomic Booking Engine**: Conditional `UPDATE ... RETURNING` inventory reservation (`POST /api/events/{id}/book`), `Idempotency-Key` deduplication and conflict detection (`idempotency_records`), historical price snapshot (`unit_price`, `total_price`), owner-only cancellation (`POST /api/bookings/{id}/cancel`), and atomic seat restoration.
- **Observability & Hardening**: Structured JSON logging with `X-Request-ID` correlation, standardized error envelopes, sliding-window auth rate limiting, request payload size limits, security response headers, and `/health` + `/ready` probes.
- **React SPA**: Responsive Tailwind CSS interface with TanStack Query caching/invalidation, React Hook Form + Zod validation, customer booking flows, and admin event management.

## 3. Architecture Overview

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full modular monolith architecture, database schema, constraints, and concurrency design.

- **Backend**: `api/v1/routes` -> `services` -> `repositories` -> `models` + `core`
- **Frontend**: `pages` + `features/auth` + `components` + `lib/api-client.ts` + `schemas/forms.ts`

## 4. Technology Stack

- **Backend**: Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy 2.x, Alembic, PostgreSQL 16 (`psycopg`), Pytest, Ruff
- **Frontend**: React 18, TypeScript, Tailwind CSS v4, TanStack Query, React Hook Form, Zod, Vitest, Testing Library
- **Infrastructure**: Docker & Docker Compose, GitHub Actions CI

## 5. Prerequisites

- **Docker & Docker Compose** (recommended for PostgreSQL 16)
- Or locally: **Python 3.11+**, **Node.js 20+**, **PostgreSQL 16**

## 6. Environment Variables

Copy `.env.example` to `.env` and adjust values as needed:

| Variable | Purpose | Default |
|---|---|---|
| `DATABASE_URL` | SQLAlchemy database URL | `postgresql+psycopg://postgres:postgres@localhost:5432/event_booking` |
| `TEST_DATABASE_URL` | Dedicated test database URL | `postgresql+psycopg://postgres:postgres@localhost:5432/event_booking_test` |
| `JWT_SECRET_KEY` | Signing key for JWT access tokens | *(change in production)* |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | JWT expiration window | `60` |
| `CORS_ORIGINS` | Comma-separated allowed origins | `http://localhost:5173,http://127.0.0.1:5173` |
| `RATE_LIMIT_ENABLED` | Enable auth rate limiting | `true` |
| `VITE_API_BASE_URL` | Frontend API base URL | `http://localhost:8000` |

## 7. Local Setup Instructions

### Option A: Docker Compose (PostgreSQL + Backend + Frontend)

```bash
cp .env.example .env
docker compose up --build
```

### Option B: Manual Local Setup

**Backend:**
```bash
cd backend
python -m venv .venv
# Windows: .\.venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
python -m app.db.seed
uvicorn app.main:app --reload --port 8000
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev
```

## 8. Database Creation, Migrations & Demo Admin

```bash
cd backend
alembic upgrade head
python -m app.db.seed
```

Seeded demo admin credentials (overridable via `.env`):
- **Email**: `admin@eventbooking.com`
- **Password**: `AdminPass123!`

## 9. Test Commands

**Backend (Ruff + Pytest):**
```bash
cd backend
ruff check app tests
pytest -v
```

**Frontend (TypeScript + Build + Vitest):**
```bash
cd frontend
npm run build
npm test -- --run
```

See [docs/TEST_REPORT.md](docs/TEST_REPORT.md) for the full test report and environment notes.

## 10. API Documentation

When the backend is running, interactive OpenAPI documentation is available at:
- Swagger UI: `http://localhost:8000/docs`
- ReDoc: `http://localhost:8000/redoc`
- OpenAPI JSON: `http://localhost:8000/openapi.json`

Required endpoints (`/api/...`, also aliased under `/api/v1/...`):
- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- `POST /api/events`, `GET /api/events`, `GET /api/events/search`, `GET /api/events/{id}`, `PUT /api/events/{id}`, `DELETE /api/events/{id}`, `POST /api/events/{id}/add-seats`, `POST /api/events/{id}/book`
- `GET /api/bookings/me`, `POST /api/bookings/{id}/cancel`
- `GET /health`, `GET /ready`

## 11. Known Limitations & Future Improvements

- **Local host without Docker/PostgreSQL**: In environments without Docker or PostgreSQL installed, local test runs fall back to a persistent file-based SQLite database (`test_suite.db`) unless `TEST_DATABASE_URL` is set to PostgreSQL. CI (`.github/workflows/ci.yml`) runs against a `postgres:16-alpine` service container.
- **In-memory rate limiter**: The sliding-window rate limiter is per-process; multi-worker deployments should back it with Redis.
- **No payment gateway / seat maps**: Intentionally excluded per assessment non-goals.

## 12. My AI Usage

- **AI Tools Used**: Antigravity coding agent.
- **How AI Assisted**:
  - Scaffolding the modular monolith layout, SQLAlchemy 2.x models, Alembic configuration, and React + TypeScript + Tailwind UI.
  - Implementing atomic conditional `UPDATE ... RETURNING` booking/cancellation queries, `Idempotency-Key` deduplication, and N+1 query-count tests.
  - Writing unit, API, concurrency, security, and frontend component tests.
- **Verification**:
  - Ran `ruff check app tests` (0 errors), `pytest -v` (34 passed), `npm run build` (`tsc -b && vite build`), and `npm test -- --run` (3 passed).
  - Unedited session prompt records are stored in `prompts/`.
