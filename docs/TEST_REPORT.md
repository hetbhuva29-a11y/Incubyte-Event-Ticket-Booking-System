# Test Report

## Summary

| Suite | Command | Result | Notes |
|---|---|---|---|
| Backend Lint | `ruff check app tests` | Passed (0 errors) | Checked after final backend edit |
| Backend Tests | `pytest -v` | 34 passed | Unit, API, Concurrency, N+1, Security |
| Frontend Build | `npm run build` | Passed | `tsc -b && vite build` |
| Frontend Tests | `npm test -- --run` | 3 passed | Vitest + React Testing Library |

## Test Environment

- **OS**: Windows
- **Python**: 3.13.5 (`pytest 8.4.2`, `ruff 0.17.7`)
- **Node.js**: v24.14.1 (`vitest 2.1.9`, `typescript ~5.6.2`)
- **Database**: Persistent file-based SQLite (`test_suite.db` with `PRAGMA foreign_keys=ON`, `WAL` mode) because `docker` and `psql` were not installed on the local host. PostgreSQL 16 validation is configured in `.github/workflows/ci.yml` via `TEST_DATABASE_URL`.

## Backend Test Coverage Breakdown (34 tests)

- `tests/api/test_health.py` (2 tests): `/health`, `/ready`, security headers, `X-Request-ID`.
- `tests/api/test_auth.py` (6 tests): registration, normalized duplicate email rejection, privilege escalation prevention, login, `/auth/me`, missing/malformed/expired/invalid-signature JWT rejection.
- `tests/api/test_events.py` (6 tests): admin create/customer forbidden, duplicate `event_code` on create & update, invalid price/capacity validation, search filters (name/venue/category/price) & pagination, `add-seats`, hard delete when no bookings exist.
- `tests/api/test_bookings.py` (7 tests): booking happy path & price snapshot immutability, invalid quantities/past/draft/sold-out rejection without inventory mutation, `Idempotency-Key` replay & payload conflict, owner-only cancellation & double-cancel prevention, cancel after event start rejection, archive-on-delete preserving booking history, transaction rollback on simulated DB failure.
- `tests/api/test_security.py` (4 tests): vertical privilege escalation, horizontal IDOR isolation, SQL-injection-like search input safety, auth rate limiting (`429`).
- `tests/concurrency/test_booking_concurrency.py` (3 tests): concurrent booking race never oversells, concurrent double-cancellation restores seats once, concurrent identical `Idempotency-Key` books once.
- `tests/performance/test_n_plus_one.py` (2 tests): bounded constant SQL statement count for `GET /api/events` (5 vs 25 items) and `GET /api/bookings/me` (3 vs 15 items).
- `tests/unit/test_booking_unit.py` (4 tests): email/code normalization, Argon2id hashing, JWT roundtrip, decimal price precision.

## Frontend Test Breakdown (3 tests)

- `src/test/App.test.tsx` (3 tests): upcoming events rendering from API, sold-out booking button disabled state, accessible login form labels.
