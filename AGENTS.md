
# AGENTS.md

## Project overview
Pijacai is a web application for managing beverage production batches,raw materials, inventory, quality control and traceability.

- Frontend: React 19, TypeScript, Vite.
- Backend: Python, FastAPI.
- Database: PostgreSQL.
- ORM/migrations: SQLAlchemy, Alembic.
- Environment: Docker Compose.

## Project structure
- `frontend/` – React and TypeScript application.
- `frontend/tests/` – frontend tests.
- `backend/app/` – backend application code.
- `backend/alembic/` – database migration configuration and versions.
- `backend/tests/` – backend tests.
- `docs/` – project documentation (user stories, data model, ADRs, wireframes).
- `docs/specs/` – feature specs (`NNN-<name>/spec.md`, `plan.md`, `tasks.md`). 
- `.agents/skills/` – repeatable agent workflows (one directory per skill).
- `.github/workflows/` – CI/CD workflows.
- `docker-compose.yml` – local development environment.
- `.env.example` – environment variable template.
- `README.md` – setup and project overview.

Read the relevant documentation before implementing changes.

## Documentation (read before changing code)
Read `README.md` first for setup and project conventions.
Then read the relevant parts of `docs/`:
- User stories: before implementing a feature, to get acceptance criteria.
- Data model: before touching models, schemas or migrations.
- Architecture and solution design: before adding modules or endpoints.
- ADRs: before any architectural change. Do not contradict an ADR
  without discussing it with the user first.
- Wireframes: before building or changing UI.

Do not contradict an existing ADR without discussing the change.

## Development setup
Run commands from the repository root unless stated otherwise.

- Create local config: `cp .env.example .env`
- Start everything: `docker compose up --build`
- Stop: `docker compose down`

Frontend: http://localhost:5174
Backend API docs: http://localhost:8001/docs
PostgreSQL: localhost:5433

Docker must be running. If it is not available, say so; do not guess results.

## Seed data
There is no self-registration. Only an administrator can create users, so an admin must exist first.

- Create admin: `docker compose exec backend python -m app.seed`
  This is INTERACTIVE: it prompts for name, email and password.
  Do not run it yourself and never write passwords anywhere;
  ask the user to run it.

Optional test data (local development only, run only when a task needs it):
- `docker compose exec backend python -m app.seed_inventory`
- `docker compose exec backend python -m app.seed_production`
- `docker compose exec backend python -m app.seed_lines`
- `docker compose exec backend python -m app.seed_quality`

## Frontend commands (run from `frontend/`)
- Install: `npm ci`
- Dev server: `npm run dev`
- Lint: `npm run lint`
- Build + TypeScript check: `npm run build`
- Tests: `npm test`
- Coverage: `npm run test:coverage`

## Backend commands (run from `backend/`)
- Install dev dependencies: `pip install -r requirements-dev.txt`
- Install runtime dependencies: `pip install -r requirements.txt`
- Lint: `ruff check .`
- Tests: `pytest`
- CI coverage: `pytest --cov=app --cov-report=xml --cov-report=term`

## Coding conventions
- Follow the existing architecture and patterns.
- Use TypeScript types; avoid unnecessary `any`.
- Use the existing React component and hook conventions.
- Follow existing Python naming and FastAPI patterns.
- Use snake_case for Python identifiers.
- Use PascalCase for React components and TypeScript types.
- Keep changes focused and avoid unrelated refactoring.
- Follow existing error handling and validation patterns.
- Reuse existing utilities and shared components.
- Add or update tests for behavior changes.
- Follow Ruff and ESLint rules.
- Code comments and user-facing messages are in Slovenian; each file starts
  with a one-line header comment (`# — ...` / `// — ...`).
- Quantities are integers in thousandths (`frontend/src/quantities.ts`); never floats.
- Dates use Europe/Ljubljana (`frontend/src/dates.ts`).
- New pages go in `frontend/src/pages/` and must be registered in
  `frontend/src/navigation.ts` with their allowed roles.
- CORS allows only GET and POST (`backend/app/main.py`).

## Skills
Skills live in `.agents/skills/<name>/SKILL.md`. Use them when the task matches:
- `add-api-endpoint` – adding a new FastAPI endpoint.
- `write-tests` – writing tests following project conventions.
If a skill is wrong or incomplete, tell the user and suggest a fix to it.

## Feature workflow (spec-driven)
For new user stories:
1. `docs/specs/NNN-<name>/spec.md` – requirements and acceptance criteria.
2. `plan.md` – technical plan. STOP and wait for user review.
3. `tasks.md` – plan split into tasks.
4. Implement tasks with tests, then open a PR.

## Mandatory verification
Before reporting a task as complete:
1. Run frontend lint and backend lint.
2. Run relevant frontend and backend tests.
3. Run the frontend build when frontend code changes.
4. Report any command that could not be run, and why.

Never claim tests passed unless they were actually executed. A hook/plugin may auto-format edited files; it does not replace the steps above.

## Git workflow
- Never commit directly to `main`; it is protected.
- Work on a feature branch: `feature/<short-name>` (or `fix/<short-name>`).
- Stage only files related to the change: `git add <files>`, not `git add .`.
- Commit only after lint and tests pass. Use short, descriptive messages.
- Merge into `main` only via pull request, and only when CI is green
  (lint, tests and build must pass).
- The agent opens PRs but never merges them; the user reviews and merges.
- Never rewrite shared history: no `git push --force`, no `git reset --hard` on shared branches.

## MCP
MCP servers are configured in `opencode.json`.
Tokens come from environment variables; never write secrets into config files.

## Protected files and operations
Do not modify without explicit user approval:
- `backend/alembic/versions/` and `backend/alembic.ini` – migrations.
- `.github/workflows/` – CI/CD.
- `.env`, `.env.example` and other environment configuration.
- `docker-compose.yml` – infrastructure.
- Dependency files (`package.json`, `package-lock.json`, `requirements*.txt`):
  propose changes, do not apply them silently.
- Configuration files(`eslint.config.js`, `tsconfig.json`, `pyproject.toml` and `opencode.json`)
- Production deployment configuration and secrets.

Do not run destructive database operations or reset volumes
(`docker compose down -v`, dropping tables) without approval.

When a task requires changing a protected file, explain why and ask first.

## Agent safety
Tool-level restrictions are configured in `opencode.json`:
- Reading `.env` files and private keys is denied.
- Dangerous commands are denied: `rm -rf`, `git push --force`.
Never expose, overwrite or commit credentials or secrets.
