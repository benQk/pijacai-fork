---
name: write-tests
description: Use when adding or fixing automated tests in Pijacai, including pytest tests for FastAPI endpoints and backend logic and Vitest tests for frontend API clients, components and pages. Also use for regression tests when fixing a bug.
---

# Write tests

## Reference tests
- Backend: `backend/tests/test_batches.py` and `backend/tests/conftest.py`
  (fixtures such as `inventory_db`, `TestClient`, `create_access_token`)
- Frontend: `frontend/src/tests/batches-api.test.tsx`

Reuse existing fixtures, mocks and helpers; do not add testing libraries.

## Steps
1. Read the user story, spec and acceptance criteria; list the behaviours to verify.
2. Read the reference test and existing tests of the module.
3. Write the test. For a bug fix, write a test that fails first, then fix the code.
4. Run only the new tests, then the full suites.

## Backend (pytest, `backend/tests/`)
- File name `test_<domain>.py`; follow `test_batches.py`.
- Cover: success, invalid input (422), missing/invalid/expired/inactive login
  (401), wrong role (403, test every role), business-rule violations, and the
  database state after each rejected call (nothing changed).
- When you add routes, update `backend/tests/test_roles.py`.
- Integration tests use `inventory_db` and run only with `--postgres`.
  Without it they are skipped: always state how many were skipped.
- Never use production data or real credentials.

## Frontend (Vitest, `frontend/src/tests/`)
- File name `<module>.test.tsx`; mock the API as in the reference test.
- Test what the user sees: loading, success, error states, interactions.
- Page access rules: use `canAccess` from `frontend/src/navigation.ts`.

## Domain rules to test
- Backend quantities are `Decimal` with max 3 decimals: test 0, negative and
  4-decimal values. Frontend converts to integer thousandths (`quantities.ts`).
- Dates use Europe/Ljubljana (`dates.ts`): use fixed dates or fake timers,
  include a case near midnight.

## Rules
- Do not weaken or delete existing assertions to make a test pass.
- Do not skip failing tests without a reason and the user's approval.
- Do not change production code to fit a wrong test; report the mismatch.
- Tests must be independent, deterministic and repeatable.

## Running tests
Backend runs in Docker with code baked into the image, so new test files
need a rebuild (ask the user). Dev dependencies are not in the image:
`docker compose exec backend pip install -r requirements-dev.txt`.

    docker compose exec backend pytest tests/test_<domain>.py -q --postgres
    docker compose exec backend pytest --postgres
    docker compose exec backend ruff check .
    cd frontend && npm test -- <module>

Never claim tests passed unless they were run; report skipped tests.

## Done when
- Each acceptance criterion has at least one test.
- New tests follow the reference style and fixtures.
- Lint and full suites were run and the results reported honestly.