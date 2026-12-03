# Deccan Raisers Cricket Team

DRCT is an independent Bengaluru cricket club application with a public fixture and squad site and a role-controlled team portal. This repository is an AI-assisted development checkpoint. See [delivery status](docs/delivery-status.md) for confirmed features and open production work.

![DRCT public homepage with synthetic fixtures](docs/public-site.png)

## Run locally

Install Docker with Compose. From the repository directory, copy `.env.example` to `.env`. Set a unique PostgreSQL password and an admin bootstrap password of at least 16 characters and at most 72 UTF-8 bytes. Run `docker compose up --build` and open http://localhost:8080. Sign in as `admin` from the team portal. The bootstrap password creates the account on first start. Remove the bootstrap secret after provisioning. For branch development, use Java 21 and Maven in `backend`, and Node 22+ with `npm ci && npm run dev` in `frontend`. Vite forwards API requests to port 8080.

For a separate, fresh demonstration database, set `DRCT_PROFILES=demo` before Compose startup to load synthetic fixtures and squad data. Use a separate Compose project and database for each environment.

- Backend test suite and coverage report use `mvn -f backend/pom.xml verify`.
- Frontend type checking and bundling use `npm ci && npm run build` from `frontend`.
- On a freshly initialized disposable instance, run `python3 tests/smoke.py` with the configured bootstrap password in `DRCT_ADMIN_PASSWORD`.
- In `frontend`, run `npx playwright install chromium` and `npx playwright test` against the running local app with the same environment variable.
- An authenticated super admin can inspect OpenAPI at `/v3/api-docs` or Swagger UI at `/swagger-ui/index.html`.

## Architecture

```mermaid
flowchart TD
  B["Public site and portal"] --> S["Spring Security"]
  S --> T["Team and account APIs"]
  S --> L["Finance API"]
  T --> P[("PostgreSQL")]
  L --> F["Fee allocation and ledger"]
  F --> P
```

React queries the same-origin Spring Boot API. Flyway owns the schema. JDBC keeps financial locks, aggregates and append operations explicit. The modular monolith keeps fees and the associated financial postings in one transaction. If notifications become a separate worker, use an outbox so the committed ledger remains independent of delivery retries.

[Ledger design](docs/ledger.md) · [Operational notes](docs/operations.md) · [Portfolio walkthrough](docs/portfolio.md)
