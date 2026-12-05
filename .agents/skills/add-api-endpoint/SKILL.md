---
name: add-api-endpoint
description: Use when adding or changing a FastAPI endpoint in the Pijacai backend (router in backend/app/api/, Pydantic schemas, SQLAlchemy models, role checks and API tests). Not for frontend-only work or for creating migrations.
---

# Add API endpoint

## Reference implementation
Use the "batches" feature as the pattern. Read first:
- `backend/app/api/batches.py` – router, role checks, error handling
- `backend/app/schemas/batches.py` – request/response schemas
- `backend/app/models/batches.py` – SQLAlchemy model
- `backend/tests/test_batches.py` – test pattern
- `backend/app/main.py` – routers are registered here (once, per new router)

Do not invent a new service layer unless the reference already has one.

## Steps
1. Read the user story and acceptance criteria in `docs/` and the spec in `docs/specs/`.
2. Read the reference files, then the module you are changing.
3. Choose the allowed roles (`warehouse`, `planner`, `operator`, `quality`,
   `admin`) and enforce them with `require_roles(...)` as in `batches.py`.
   Compare with `frontend/src/navigation.ts`.
4. Add schemas, then the endpoint. For a new domain create `api/<name>.py`
   and `schemas/<name>.py`, and register the router in `main.py`.
5. Use the existing DB session (`Depends(get_db)`) and transaction pattern.
6. Use `HTTPException` with Slovenian messages: 404 not found, 409 state
   conflict, 422 invalid input; 401/403 come from the auth dependencies.
7. Write tests with the `write-tests` skill, in the same step as the endpoint.
8. Add every new route to `backend/tests/test_roles.py`.
9. Run lint and tests (Verification).

## Project-specific rules
- Quantities: backend uses `Decimal` (`numeric(12,3)`, max 3 decimals) via the
  `Quantity` type in `schemas/inventory.py`; never floats. Only the frontend
  converts to integer thousandths (`quantities.ts`).
- Each new file starts with a one-line header comment in the existing style;
  comments and user-facing messages are in Slovenian.
- CORS in `main.py` allows only `GET` and `POST`; use only those methods.
- Do not change the `RequestValidationError` handler in `main.py`: it hides
  input values on purpose (passwords).
- Never log or return passwords or tokens.

## Transactions and conflicts
- One operation = one transaction; on error roll back, no partial writes.
- Lock rows that are changed concurrently (`with_for_update`).
- Map unique-constraint violations (`IntegrityError`, SQLSTATE `23505`) to
  `409` after rollback; the database is the last line of defence.
- Avoid N+1 queries; use `selectinload`/`joinedload` as in `orders.py`.

## Stop and ask the user before
- creating, editing or applying migrations or changing the schema;
- adding a dependency to `requirements*.txt`;
- changing `main.py` beyond registering a router.

## Verification
Backend runs in Docker; code is baked into the image (no volume), so after
code changes the backend must be rebuilt (ask the user). Run:

    docker compose exec backend ruff check .
    docker compose exec backend pytest 

Report skipped tests and anything that could not be run.

## Done when
- The endpoint follows the reference, enforces roles and is in `test_roles.py`.
- Tests for success, invalid input, 401/403 and business-rule violations pass.
- Lint and tests were actually run and the results reported.
- `/docs` shows correct schemas.