# Arrowstack Backend Internship

This repository contains exactly three progressive backend projects:

1. **Secure Order Processing API** - the root application (`src/`).
2. **Notification & Job Processing Service** - `projects/notification-service/`.
3. **Partner Integration Gateway** - `projects/partner-gateway/`.

The requirements, endpoint contracts, schema designs, acceptance criteria, constraints, and design decisions are in [docs/PROJECT_DESIGN.md](./docs/PROJECT_DESIGN.md). The implementation and validation log is in [docs/WORK_LOG.md](./docs/WORK_LOG.md).

Project 2's OpenAPI 3.1 contract is available at [projects/notification-service/openapi.yaml](./projects/notification-service/openapi.yaml) and while running at `http://localhost:5001/openapi.yaml`.

## Application structure

- `src/controllers/`, `src/models/`, `src/services/`, `src/routes/`, and `src/middleware/` separate Project 1 HTTP handling, SQL access, business workflows, endpoint wiring, and cross-cutting request concerns.
- Projects 2 and 3 have their own controllers, models/adapters, services, routes, and validation; they reuse Project 1's shared authentication, validation, error-response, and request-context middleware.
- Project 3 keeps its rate-limit middleware local because it is specific to the gateway.

## Requirements

- Node.js 20 or newer.
- PostgreSQL 15 or newer.
- Install packages with `npm install`.
- If `.env` does not exist, copy `.env.example` to `.env`; otherwise preserve it and add any missing settings. Set the PostgreSQL credentials and a private JWT secret of at least 32 characters. Generate one locally with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` and do not share or commit it. Keep `.env` out of version control.
- The database named by `DB_NAME` must already exist. PostgreSQL database names are case-sensitive when created with quoted identifiers; match the exact name in your local server.

## Database setup

Apply the idempotent SQL migrations to the selected database:

```powershell
npm run db:migrate
```

Migrations create separate `secure_orders` and `notification_service` schemas; they do not drop existing tables. The gateway uses an in-memory cache and does not require database tables.

## Run the projects

Start each service in its own terminal from the repository root:

```powershell
npm run dev                 # Project 1, http://localhost:5000
npm run notification:dev    # Project 2 API, http://localhost:5001
npm run notification:worker # Project 2 background worker
npm run gateway:dev         # Project 3 gateway, http://localhost:5002
npm run partners:mock       # Project 3 simulated partners, http://localhost:5100
```

Register a customer at `POST /api/v1/auth/register` on Project 1 and sign in at `POST /api/v1/auth/login`. The returned bearer token is used by all three services. Project 1 admin operations require an admin token; create the initial admin using `npm run seed:admin` after setting `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`.

Each API exposes `GET /health`. Project 1 also retains `GET /db-test` as a database connectivity check.

## Validation

```powershell
npm test
npm run test:integration
npm run check
```

`npm test` runs isolated automated tests. `npm run test:integration` exercises the APIs against the configured PostgreSQL database and local partner simulator, then deletes its temporary records; apply migrations first. `npm run check` runs JavaScript syntax checks.

## Security notes

- Never commit `.env`, passwords, signing keys, or live tokens.
- The notification sender and partner APIs are simulations. No real email, SMS, or third-party system is contacted.
- The gateway cache and rate limits are process-local. Deployments with multiple gateway instances need shared Redis-backed storage.
- See the design document for other operational limits and acceptance criteria.
