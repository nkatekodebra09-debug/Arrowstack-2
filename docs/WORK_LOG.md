# Work Log

## 2026-12-05

### Completed

- Defined the three project scopes, actors, API contracts, schemas, measurable acceptance criteria, constraints, and explicit architecture decisions in `PROJECT_DESIGN.md`.
- Implemented Project 1 registration/login, role-based access, product/customer/order APIs, inventory adjustment, transactional stock reservation/cancellation, audit events, JSON request logging, migrations, and admin provisioning.
- Implemented Project 2 authenticated job submission/status/metrics APIs, durable PostgreSQL queue claims, a separate simulated worker, exponential retries, terminal failure, and stale-worker lease recovery.
- Implemented Project 3 authenticated partner gateway, alpha/beta response normalization, configured HTTP adapters with timeouts, an in-memory TTL/LRU cache, per-user/IP rate limiting, simulated partners, and OpenAPI 3 documentation.
- Separated the projects into controllers, models/adapters, services, routes, validation, and middleware; shared authentication, error, and request-context middleware is reused across services.
- Added `.env.example` and setup/run/test documentation. No local credentials were copied into the example file.
- Applied both database migrations to the configured local PostgreSQL database. The migrations create isolated schemas and do not drop existing tables.

### Validation evidence

- `npm test`: 10 tests passed, 0 failed.
- `npm run test:integration`: passed against the configured PostgreSQL database. Exercised Project 1 registration, admin authorization, duplicate SKU handling, inventory guard, order stock contention, insufficient stock, cancellation and restoration; Project 2 job completion, owner access, metrics authorization, three-attempt failure, and stale-lease recovery; and Project 3 both partner formats, caching, auth, OpenAPI, unavailable partner, and timeout.
- `npm run check`: syntax-checked all 54 JavaScript files after the layer refactor.
- `npm audit`: 0 known vulnerabilities after updating Zod and Nodemon.
- Integration test records were cleaned up after validation.

### Decisions and known limitations

- PostgreSQL `SKIP LOCKED` is used instead of Redis/RabbitMQ for the durable queue; this keeps the demo operable with the available database.
- Notification delivery and partner APIs are simulations; no messages or requests are sent to real external systems.
- Gateway cache and rate limits are process-local and reset on restart. A multi-instance deployment needs shared storage such as Redis.
- The project is a local-development/internship implementation, not a production deployment. TLS, key rotation, distributed rate limiting, provider idempotency, and production observability are not implemented.
- The running API services require a private `JWT_SECRET` of at least 32 characters in `.env`; set it locally before starting them. `npm run test:integration` uses a temporary in-process test key and does not persist it.
