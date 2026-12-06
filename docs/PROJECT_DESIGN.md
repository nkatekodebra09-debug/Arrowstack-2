# Project Requirements and Design

This document defines the scope and acceptance criteria before implementation. The three projects are progressive, separate services in one repository; shared JWT verification keeps authentication consistent without coupling the services to one process.

## Shared requirements

### Users and stakeholders

- **API consumer:** registers, authenticates, and calls authorized endpoints.
- **Operations/admin user:** manages catalog and inventory, views operational metrics, and provisions the first admin account.
- **Developer/operator:** configures PostgreSQL and secrets, runs services and workers, and reviews logs and tests.

### Shared inputs and outputs

- Inputs: JSON requests, bearer JWTs, PostgreSQL connection settings, and simulated integration settings.
- Outputs: JSON responses with appropriate HTTP status codes, structured JSON logs, persisted data/audit records where specified, and test results.
- Every error response uses `{ "error": { "code": "...", "message": "...", "requestId": "..." } }`. Internal details and credentials are not returned to callers.
- Logs include request or job identifiers when available and never include passwords, bearer tokens, or notification contents.

### Cross-project security

- Project 1 issues short-lived HS256 JWTs. Projects 2 and 3 verify them with the same `JWT_SECRET`.
- Passwords are stored as bcrypt hashes. Public registration cannot select a privileged role.
- Customer passwords require 12-128 characters and at most 72 UTF-8 bytes (bcrypt's input limit); API payloads are size-limited and validated before database operations.
- Secrets are loaded from `.env` for local development and must be supplied through a secret manager in deployment.
- TLS termination, key rotation, distributed identity, and production deployment are outside this local internship implementation.

## Project 1 - Secure Order Processing API

### Problem and scope

Provide a REST API for customers, products, stock, and orders. Creating or cancelling an order must update stock and write audit events atomically. This is the foundation project and owns user registration and token issuance.

### Components and data model

- Controllers: translate HTTP requests/responses and call services/models.
- Models: isolate SQL access for users, customers, products, orders, and audit events.
- Shared middleware: JWT authentication/authorization, validation, request context, and structured errors.
- Services: transactions and business rules for registration, inventory changes, order creation, and cancellation.
- PostgreSQL schema `secure_orders`:
  - `users`: unique email, bcrypt password hash, `customer` or `admin` role.
  - `customers`: one profile per customer user.
  - `products`: unique SKU, name, non-negative price and stock quantity.
  - `orders`: owning customer, status, total, timestamps.
  - `order_items`: product, quantity, and price snapshot per order.
  - `audit_events`: actor, event type, entity, timestamp, and non-sensitive JSON metadata.

### API contract

All paths below are under `/api/v1`. Except registration, login, and health, requests require `Authorization: Bearer <token>`.

| Method and path | Access | Behavior |
|---|---|---|
| `POST /auth/register` | Public | Validate and create a customer profile; return `201`. |
| `POST /auth/login` | Public | Verify credentials; return a short-lived access token. |
| `GET /products` | Authenticated | List products. |
| `POST /products` | Admin | Create a product; return `201`. |
| `PATCH /products/:id` | Admin | Update product name/price. |
| `PATCH /products/:id/inventory` | Admin | Apply a validated stock adjustment and audit it. |
| `GET /customers/me` | Customer | Return the caller's profile. |
| `GET /customers` | Admin | List customer profiles. |
| `POST /orders` | Customer | Atomically reserve inventory and create an order. |
| `GET /orders` | Customer/Admin | Customers see their orders; admins see all. |
| `GET /orders/:id` | Owner/Admin | Return one authorized order and its items. |
| `POST /orders/:id/cancel` | Owner/Admin | Cancel a placed order and restore stock atomically. |

### Acceptance criteria

- Invalid, missing, or malformed fields return `400`; duplicate email/SKU returns `409`.
- Missing/invalid token returns `401`; insufficient role or ownership returns `403` (or `404` when avoiding resource disclosure).
- Stock never becomes negative. An order exceeding available stock makes no order, stock, or audit changes.
- Order and cancellation state, stock, and audit records commit or roll back together.
- Public registration always creates a customer role; only the seed command provisions an admin.
- Tests cover authentication, validation, authorization, duplicate records, stock contention/insufficiency, and transaction rollback.

## Project 2 - Notification & Job Processing Service

### Problem and scope

Accept authenticated notification requests, persist them as jobs, process asynchronously, retry transient failures, and expose job status and basic metrics. Delivery is simulated; this project never sends actual email or SMS.

### Components and data model

- Express API accepts jobs and checks owner/admin access.
- Controllers, routes, and a job model separate HTTP behavior from queue persistence; shared root middleware provides authentication and errors.
- PostgreSQL schema `notification_service` acts as a durable queue. Workers claim jobs using `FOR UPDATE SKIP LOCKED` so multiple workers do not claim the same job.
- `jobs`: owner, channel, recipient, non-sensitive message payload, status, attempts, max attempts, next attempt time, last error, and timestamps.
- `audit_events`: job lifecycle event, actor/worker identifier, job ID, timestamp, and safe metadata.
- A separate worker process claims, simulates delivery, and records completion or retry.

### API contract

All paths below are under `/api/v1` and require a bearer token.

| Method and path | Access | Behavior |
|---|---|---|
| `POST /jobs` | Customer/Admin | Validate and enqueue an email/SMS simulation; return `202` and job ID. |
| `GET /jobs/:id` | Owner/Admin | Return status, attempts, and timestamps; never return secret data. |
| `GET /jobs` | Owner/Admin | List the caller's jobs, or all jobs for admin, with bounded pagination. |
| `GET /metrics` | Admin | Return counts by status and recent throughput summary. |

### Retry and failure policy

- A job has at most three delivery attempts.
- Transient failures are rescheduled with exponential backoff (1 second, then 2 seconds); the final failure sets status `failed`.
- A worker crash after claiming a job is recovered by reclaiming stale `processing` jobs after a configurable lease timeout.
- Delivery is at-least-once. A real provider integration would need an idempotency key and provider-specific delivery guarantees.
- Metrics are database-derived snapshots, not a time-series monitoring system.

### Acceptance criteria

- Valid requests are persisted before returning `202`; invalid requests are not queued.
- A worker moves jobs through pending/processing to completed or failed, records attempts, and retries up to the configured cap.
- A worker crash does not leave a job permanently stuck in `processing`.
- Owners cannot read other users' jobs; only admins can view aggregate metrics.
- Tests cover success, retry, exhausted retries, validation, authorization, and stale-job recovery.

## Project 3 - Partner Integration Gateway

### Problem and scope

Provide one authenticated, normalized read endpoint over two simulated partner APIs. The gateway handles inconsistent partner payloads, timeout/unavailability, local caching, request rate limiting, and safe audit logs.

### Components

- Gateway Express app exposes the consumer API and OpenAPI specification.
- Controllers, routes, a gateway service, and partner adapters separate HTTP behavior, caching/normalization, and partner I/O; common auth/error middleware is shared across services.
- Two simulated partner adapters call only configured mock/local services; no real external partners are contacted.
- Normalizer maps differing partner-specific fields to a stable response.
- In-memory TTL cache avoids repeat partner calls; in-memory per-client rate limiter protects the endpoint.
- Audit logs record request ID, partner, outcome, and cache status, not tokens or response secrets.

### API contract

| Method and path | Access | Behavior |
|---|---|---|
| `GET /health` | Public | Liveness response. |
| `GET /api/v1/partners/:partnerId/items/:itemId` | Customer/Admin | Fetch and normalize one item from `alpha` or `beta`; cache successful responses. |
| `GET /openapi.yaml` | Public | Serve the gateway's OpenAPI 3 specification. |
| `GET /api/v1/admin/cache` | Admin | Report in-memory cache entry count. |

Normalized success response: `{ "data": { "id": "...", "name": "...", "price": 0, "currency": "USD", "source": "alpha" }, "meta": { "cached": false, "requestId": "..." } }`.

### Acceptance criteria

- Each simulated partner uses a different response shape, but clients receive the same normalized shape.
- Unknown partner/item returns a structured `404`; timeout returns `504`; partner connection/server failure returns `502`.
- A successful response is served from cache until its TTL expires; errors are not cached.
- Requests are rate-limited per client and return `429` with a structured error.
- Tests cover both partner formats, invalid inputs, authentication, rate limiting, caching, timeout, and partner failure.

## Technical decisions and constraints

1. **One repository, three services:** Project 1 remains at the root to preserve the starter; Projects 2 and 3 live in `projects/`. This is a repository layout choice, not an additional project.
2. **PostgreSQL-backed queue instead of Redis/RabbitMQ:** PostgreSQL is already part of Project 1 and supports durable job claims and `SKIP LOCKED`. A dedicated broker is a future scale improvement, not a required hidden dependency.
3. **In-memory gateway cache/rate limiter:** Suitable for a single-process demo with no extra infrastructure. State is lost on restart and not shared across instances; use Redis before horizontal scaling.
4. **Simulated delivery and partners:** No live email/SMS or unauthorized partner calls are made.
5. **No production claims:** TLS, secrets management, migrations/rollbacks across deployed environments, distributed rate limits, dashboards, and provider idempotency remain deployment concerns.

## Delivery checklist

- [x] Confirm scope, API contracts, schemas, acceptance criteria, and design decisions.
- [x] Implement and test Project 1.
- [x] Implement and test Project 2 API and worker.
- [x] Implement and test Project 3 gateway and simulated partners; publish OpenAPI.
- [x] Run test suite and syntax checks; record actual results.
- [x] Record known limitations and dated work-log entries.
