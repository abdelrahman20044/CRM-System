# CRM-System

A Customer Relationship Management REST API built with Node.js, Express, and MongoDB. Features JWT authentication, role-based access control, deal pipeline management, Zod input validation, and dashboard analytics.

[OpenAPI 3.1](openapi.json) · [Backend CI](https://github.com/abdelrahman20044/CRM-System/actions/workflows/backend-ci.yml)

A team registers a company, adds members, qualifies contacts, links opportunities, assigns follow-ups and records calls or meetings. Representatives work their own pipeline. Managers can inspect team outcomes across currencies without treating a signed deal as a payment.

## Tech Stack

- **Runtime:** Node.js
- **Framework:** Express.js
- **Database:** MongoDB + Mongoose ODM
- **Auth:** JWT + bcryptjs + httpOnly cookies
- **Validation:** Zod (schema-based validation on mutations)
- **Email:** Nodemailer
- **Security:** Helmet, rate limiting, XSS protection, NoSQL injection prevention, HPP
- **Testing:** Jest + Supertest
- **Deployment:** Standalone Node.js or Docker

## Features

- **Role-Based Access Control** — Four roles (`owner`, `admin`, `manager`, `sales_rep`) with hierarchical permissions.
- **Authentication** — Register (creates company + owner), login, forgot/reset password via email, update password.
- **Contact Management** — Full CRUD with lead source tracking and status pipeline.
- **Deal Management** — Sales pipeline with five stages (`lead` → `qualified` → `proposal` → `won` / `lost`), auto-timestamping on close.
- **Task Management** — Priority levels, status tracking, polymorphic linking to contacts or deals.
- **Dashboard Analytics** — Current pipeline, won value, win rate and verified sales-cycle duration via MongoDB aggregation.
- **Deal history** — Transactional, read-only stage events with per-deal ordering.
- **Activity Log** — Track calls, emails, meetings, notes, and manual activity labels linked to contacts, deals, or tasks.
- **Input Validation** — Zod schemas on every mutation endpoint with a reusable validation middleware.
- **API Features** — Filtering (with `gte/lte` operators), sorting, field selection, and pagination on resource lists.
- **Global Error Handling** — Centralized error controller with safe client messages and Mongoose-specific error handling.
- **Automated Testing** — Integration and unit test suite with Jest & Supertest.

## Getting Started

### Prerequisites

- Node.js 22.12+ (CI and Docker use Node 22)
- A MongoDB replica set (local, Docker Compose, or [MongoDB Atlas](https://www.mongodb.com/atlas)) for transactional writes, stage history and consistent dashboard reads

### Installation

```bash
cd CRM-System
npm ci --engine-strict
cp .env.example config.env
```

### Environment Variables

In PowerShell, use `Copy-Item .env.example config.env` for the copy step. Edit the private `config.env` file at the repository root:

```env
NODE_ENV=development
PORT=3000
DATABASE=mongodb://127.0.0.1:27017/crm?replicaSet=rs0
JWT_SECRET=replace-with-a-random-secret
EXPIRES_IN=90d
JWT_COOKIE_EXPIRES_IN=90

TRUST_PROXY_HOPS=0
EMAIL_FROM=crm@example.com
EMAIL_HOST=smtp.example.com
EMAIL_PORT=587
EMAIL_USERNAME=
EMAIL_PASSWORD=

FRONTEND_URL=http://localhost:5173
```

Replace the placeholder with a random JWT secret of at least 32 characters. Use `openssl rand -hex 32`. Leave both SMTP credentials empty to disable recovery delivery. To enable it, set the full SMTP group including `EMAIL_FROM` and a trusted `FRONTEND_URL` (HTTPS in production). Delivery requires TLS. For Atlas, use your cluster URI in `DATABASE`. If it contains a `<db_password>` placeholder, `src/config/db.js` substitutes `DATABASE_PASSWORD`.

### Upgrade an existing database

Back up the target, stop writers and check that `DATABASE` selects the intended database. Run `npm run migrate:contacts` with index management permissions before starting the upgraded API. For an existing Compose database start only MongoDB, using `docker compose up -d --wait mongo`, and use the loopback URI with `&directConnection=true` from the host.

The migration checks company IDs, canonical lowercase emails, duplicates and index definitions. It builds and verifies a named unique `{company:1,email:1}` index restricted to string emails before dropping the known sparse predecessor. Unknown definitions or conflicting data require manual review. Reruns are safe. No records are rewritten. Fresh databases build required indexes at startup. Startup fails before listening on invalid configuration, connection failure or unresolved indexes. Allow time for index builds.

### Local Node.js startup

Start MongoDB as described in [Database and origin configuration](#database-and-origin-configuration), then run from the repository root so `server.js` can load `./config.env`:

```bash
npm start
```

`npm start` runs `nodemon server.js`, which restarts on file changes. `node server.js` runs once without watching. With `NODE_ENV=development`, the app listens on `PORT` (3000 by default).

Check database connectivity at `GET http://localhost:3000/health`. Resource endpoints use the `/api/v1` prefix.

### Docker startup

With Docker running, copy and edit `config.env` as described above, keep `PORT=3000`, and run:

```bash
docker compose up -d --build --wait
curl http://localhost:3000/health
```

Compose sets `NODE_ENV=production` and overrides `DATABASE` with the single-node `rs0` replica set on the `mongo` service. The Dockerfile installs production dependencies and runs `node server.js` as a non-root user. The API and MongoDB are published on loopback ports 3000 and 27017 for local use. Use the Bearer token for HTTP requests to this stack because production cookies require HTTPS. Run `docker compose down` to stop the services and keep the MongoDB volume.

For a standalone production process, supply private environment variables, set `NODE_ENV=production`, and run `npm run start:prod`.

### Synthetic demo

1. Start the local replica set. Use `NODE_ENV=development` and set `DATABASE=mongodb://127.0.0.1:27017/crm-demo?replicaSet=rs0` in private `config.env`. Append `&directConnection=true` when using the Compose MongoDB from the host.
2. Set a private, disposable `SEED_PASSWORD` (12–72 ASCII characters) and run `npm run seed`. Start the local API with `npm start`. The Compose backend uses its own `crm` database, so use just the Mongo service for this example.
3. POST `{"email":"owner1@example.test","password":"<your local seed password>"}` to `/api/v1/auth/login`. Try `sales_rep1@example.test` for the narrower scope or `owner2@example.test` for the other tenant. Replace the example token below with the login token.

```bash
curl -H "Authorization: Bearer $TOKEN" http://localhost:3000/api/v1/deals
curl -H "Authorization: Bearer $TOKEN" 'http://localhost:3000/api/v1/dashboard/stats?from=2025-01-01&to=2025-02-01'
```

The two teams use deterministic IDs, January 2025 fixtures and all four roles. A single transaction inserts the sample rows and a demo marker. Conflicts abort the insert. Subsequent runs skip this version, preserving edits and the original password. Remove the seed password from your environment after seeding.

### Tests and formatting

From the repository root, `npm test -- __tests__/unit` runs database-free unit tests. Full `npm test` and `npm run test:watch` require a disposable MongoDB replica set.

**Integration tests delete their disposable database.** Export `TEST_DATABASE=mongodb://127.0.0.1:27017/crm-test?replicaSet=rs0` explicitly before `npm test`. In PowerShell, use `$env:TEST_DATABASE = 'mongodb://127.0.0.1:27017/crm-test?replicaSet=rs0'`. For a disposable Compose replica set, add `&directConnection=true` because the member advertises its service hostname. The test runner only accepts local `crm-test` URIs and supplies its own JWT settings.

The full CI suite also runs a standalone MongoDB on loopback port 27018 to verify safe registration rejection and existing-user access. Locally, supply `STANDALONE_TEST_DATABASE=mongodb://127.0.0.1:27018/crm-standalone-test` to run those two tests. The runner requires this exact disposable database name; without the variable, only that standalone-specific suite is skipped. CI always sets both database variables. Password-reset integration tests use `smtp-server` on an ephemeral loopback port and `openssl` to generate a temporary certificate. They never forward mail to an external server or use production SMTP credentials.

Run `npm run coverage` for Jest coverage and open-handle detection without forced exit. CI uses strict engines, checks the overridden Jest and nodemon dependency tree, exercises file watching, audits both dependency sets, scans history, validates OpenAPI, runs the suites, repeats migration and seed commands, captures plans, builds the Docker image and tests the Compose API. Contract validation tools are installed separately on the runner.

Use `npm run explain` with the loopback `TEST_DATABASE` above. It creates and drops a randomly named benchmark database, with 10,000 rows per business collection and matching history. It compares the same representative queries before and after adding disposable candidates. The measured list indexes start with company and assignee (performer for activities), then creation time descending and ID ascending. The task index also includes status before time. Fresh databases use the extended indexes. Upgrades leave preexisting shorter deal and task indexes for operator review. Extra indexes require disk and writes. Inspect the winning cursor, keys, documents, sort and index bytes. Timings are single-run observations. Aggregation cursor statistics do not separately measure every nested history lookup.

## Database and origin configuration

Registration checks replica-set/mongos session support before writing, then commits company and owner in a single MongoDB transaction. Standalone MongoDB returns 503 for registration without creating either record and supports existing-user login and basic reads. Transaction-dependent operations return 503. Password reset stores a token hash for ten minutes and atomically consumes the token with the password update. Expired, superseded and replayed tokens are rejected, including concurrent replay. Resetting or updating a password invalidates existing JWTs even when issued in the same second. Legacy JWTs remain valid only at session version zero until expiry. Password or email changes and account deactivation increment the version and clear pending recovery credentials. Reactivation requires fresh login. Recovery always returns a generic 200 for valid requests, including undeliverable mail. Synchronous SMTP latency can still vary. Verify the deployed database supports transactions before deploying. Compose initializes `rs0` automatically without deleting existing data. Back up any existing volume before upgrading its MongoDB version.

For a native disposable development database, start `mongod --replSet rs0 --bind_ip 127.0.0.1 --dbpath <local-data-directory>`, then run `mongosh --eval 'rs.initiate()'`. Wait for `db.hello().isWritablePrimary` before registering. Use the replica set's advertised hostname in your URI. Do not expose this unauthenticated development replica set publicly.

| Variable                           | Purpose / safe example                                                                         |
| ---------------------------------- | ---------------------------------------------------------------------------------------------- |
| `NODE_ENV`                         | `development` locally, `production` on deployed servers                                        |
| `PORT`                             | Standalone listener, `3000`                                                                    |
| `DATABASE`                         | Application URI, `mongodb://127.0.0.1:27017/crm?replicaSet=rs0`                                |
| `DATABASE_PASSWORD`                | Optional replacement for `<db_password>` in an Atlas URI; URL-encode reserved characters       |
| `JWT_SECRET`                       | Set your own random secret, e.g. output of `openssl rand -hex 32`; never commit it             |
| `EXPIRES_IN`                       | JWT lifetime, `90d`                                                                            |
| `JWT_COOKIE_EXPIRES_IN`            | Cookie lifetime in days, `90`                                                                  |
| `FRONTEND_URL`                     | Exact browser client origin and base URL for password-reset links, default `http://localhost:5173` |
| `CORS_ORIGINS`                     | Optional comma-separated exact additional origins, e.g. `https://specific-preview.example.com` |
| `EMAIL_HOST`, `EMAIL_PORT`         | SMTP host/port, `smtp.example.com`, `587`                                                      |
| `EMAIL_USERNAME`, `EMAIL_PASSWORD` | SMTP account credentials; certificate verification is enabled                                  |
| `TEST_DATABASE`                    | Tests only: local disposable database named `crm-test`; never derived from `DATABASE`          |
| `STANDALONE_TEST_DATABASE`         | Optional local standalone MongoDB fixture for compatibility tests, database `crm-standalone-test` |

Set `TRUST_PROXY_HOPS` to 0 for direct connections. Only set 1–5 behind a fixed, trusted proxy chain that replaces forwarded addresses and prevents direct access. Limits are per IP and per process. Registration allows 5 attempts per 15 minutes, login and password change share 20, and recovery initiation and redemption share 10.

CORS trusts `http://localhost:5173` outside production, `FRONTEND_URL`, and exact entries in `CORS_ORIGINS`. Include the scheme and any non-default port, and omit trailing slashes. API clients can send requests without an `Origin` header. Normal requests and preflights share the same CORS policy.

## Workflow and ownership

Express routes apply authentication, role checks and Zod schemas before controllers issue scoped Mongoose operations. Shared helpers coordinate relationship checks and transactions. Each user belongs to one company. Login email is globally unique, while contact email is optional and unique within a company. A deal has one contact and one assignee. Tasks and activities can refer to one business record.

| Action | Owner | Admin | Manager | Sales rep |
| --- | --- | --- | --- | --- |
| Contacts, deals, tasks, reports and stage history | Company | Company | Company | Assigned |
| Activities | Company | Company | Company | Performed |
| Assign contacts or deals | Yes | Yes | No | No |
| Assign tasks | Yes | Yes | Yes | No |
| Delete business records | Yes | Yes | No | No |
| List users | Yes | Yes | No | No |
| Create, edit or reactivate members | Yes | Below admin | No | No |
| Deactivate non-owner members | Yes | No | No | No |

- New business records use the caller as assignee or performer. Creating a link requires direct access to the target. An assigned deal exposes only the related contact's ID, name and status, even if the contact later has a different assignee. Direct contact access stays scoped. Users retain historical assignments on deactivation. Reassign active work manually.
- PATCH accepts a nonempty set of writable fields. Stage and assignment have dedicated endpoints. A task can change status through either edit path. Repeating a state preserves timestamps. Reopening clears the current timestamp. Switch between won and lost, or completed and canceled, only via an open state.
- A transaction writes the referenced parent version to conflict with concurrent deletes or deactivations. Referenced records return 409. Delete removes unreferenced tasks and contacts. Eligible deals are archived, keeping history and the contact reference. Archived deals disappear from API reads and reports and still prevent contact removal. Manual activities can be edited and removed. No cascading deletion occurs.
- History accepts `page` and `limit` in ascending sequence order. Sequence zero records API creation with its actor and timestamp. Existing deals expose an undated baseline with null actor until the first real change stores it alongside the transition. A unique company/deal/sequence index orders events. Every subsequent stage change commits the deal and event together. Manual activity labels never count as history. This protects API writes, not direct database edits.

## API Endpoints

### Authentication

Registration and login return a JWT in the response body. Pass it as `Authorization: Bearer <token>` on protected requests. Same-site browser clients can also send the HTTP-only JWT cookie issued by the API.

| Method | Endpoint                            | Description                | Auth |
| ------ | ----------------------------------- | -------------------------- | ---- |
| POST   | `/api/v1/auth/register`             | Register company + owner   | No   |
| POST   | `/api/v1/auth/login`                | Login                      | No   |
| POST   | `/api/v1/auth/forgotPassword`       | Send reset token via email | No   |
| PATCH  | `/api/v1/auth/resetPassword/:token` | Reset password             | No   |
| GET    | `/api/v1/auth/me`                   | Get current user           | Yes  |
| PATCH  | `/api/v1/auth/updatePassword`       | Update password            | Yes  |

### Users (Owner/Admin only)

| Method | Endpoint                     | Description                                           |
| ------ | ---------------------------- | ----------------------------------------------------- |
| GET    | `/api/v1/users`              | List all company users                                |
| GET    | `/api/v1/users/:id`          | Get user by ID                                        |
| POST   | `/api/v1/users`              | Create team member                                    |
| PATCH  | `/api/v1/users/:id`          | Update user                                           |
| DELETE | `/api/v1/users/:id`          | Deactivate user (Owner only; cannot deactivate owner) |
| PATCH  | `/api/v1/users/:id/activate` | Reactivate user                                       |

Inactive team members are visible to company owners/admins and can be reactivated. Only owners deactivate members; an owner cannot be demoted/deactivated. Admins cannot create, edit, promote, or reactivate admins/owners.

### Contacts

| Method | Endpoint                      | Description                    |
| ------ | ----------------------------- | ------------------------------ |
| GET    | `/api/v1/contacts`            | List contacts                  |
| GET    | `/api/v1/contacts/:id`        | Get contact                    |
| POST   | `/api/v1/contacts`            | Create contact                 |
| PATCH  | `/api/v1/contacts/:id`        | Update contact                 |
| DELETE | `/api/v1/contacts/:id`        | Delete contact (Owner/Admin)   |
| PATCH  | `/api/v1/contacts/:id/assign` | Reassign contact (Owner/Admin) |

### Deals

| Method | Endpoint                   | Description                 |
| ------ | -------------------------- | --------------------------- |
| GET    | `/api/v1/deals`            | List deals                  |
| GET    | `/api/v1/deals/:id`        | Get deal                    |
| POST   | `/api/v1/deals`            | Create deal                 |
| PATCH  | `/api/v1/deals/:id`        | Update deal                 |
| DELETE | `/api/v1/deals/:id`        | Archive deal (Owner/Admin)   |
| GET    | `/api/v1/deals/:id/history` | Ordered stage history |
| PATCH  | `/api/v1/deals/:id/stage`  | Change deal stage           |
| PATCH  | `/api/v1/deals/:id/assign` | Reassign deal (Owner/Admin) |

### Tasks

| Method | Endpoint                   | Description                         |
| ------ | -------------------------- | ----------------------------------- |
| GET    | `/api/v1/tasks`            | List tasks                          |
| GET    | `/api/v1/tasks/:id`        | Get task                            |
| POST   | `/api/v1/tasks`            | Create task                         |
| PATCH  | `/api/v1/tasks/:id`        | Update task                         |
| DELETE | `/api/v1/tasks/:id`        | Delete task (Owner/Admin)           |
| PATCH  | `/api/v1/tasks/:id/status` | Change task status                  |
| PATCH  | `/api/v1/tasks/:id/assign` | Reassign task (Owner/Admin/Manager) |

### Activities

| Method | Endpoint                 | Description                                           |
| ------ | ------------------------ | ----------------------------------------------------- |
| GET    | `/api/v1/activities`     | List activities (filter by `relatedTo` & `relatedId`) |
| GET    | `/api/v1/activities/:id` | Get activity                                          |
| POST   | `/api/v1/activities`     | Log an activity                                       |
| PATCH  | `/api/v1/activities/:id` | Update activity                                       |
| DELETE | `/api/v1/activities/:id` | Delete activity (Owner/Admin)                         |

### Dashboard

| Method | Endpoint                     | Description                              |
| ------ | ---------------------------- | ---------------------------------------- |
| GET    | `/api/v1/dashboard/stats`    | Sales and workload summary |
| GET    | `/api/v1/dashboard/pipeline` | Pipeline by stage and currency              |

Both endpoints accept optional `from` (inclusive) and `to` (exclusive) ISO dates or timestamps with offsets. Date-only bounds are UTC midnight. Each resource uses its own creation time. These are current outcomes of creation cohorts, with current assignees and current values. They cannot reconstruct earlier pipeline amounts or salesperson attribution.

- Open pipeline includes lead, qualified and proposal. Won value is the sum of currently won deals, distinct from recognized revenue or cash collected. Reopened deals leave the win count and reenter open pipeline. Win rate is won / (won + lost), a fraction or null when none closed.
- `openByCurrency` and `wonByCurrency` replace mixed-currency totals. Won average is the mean in that currency. Pipeline rows contain stage, currency, count and totalValue. Empty groups produce empty arrays. API writes accept EGP, USD, EUR, GBP, AED and SAR, nonnegative values up to 9,999,999,999,999.99 and at most two decimals. Existing numeric storage stays unchanged. Aggregation converts numeric text to Decimal128, returns decimal strings, and rounds averages to cents using ties-to-even. Legacy currency labels stay separate. No FX conversion occurs.
- Overdue tasks are pending or in progress with due date before the reported cutoff. Stats read a single snapshot. Average sales cycle is elapsed days from recorded open creation through the latest recorded current win, including reopened time. The sample excludes legacy baselines, initial terminal creations and incomplete histories. With no eligible wins, the mean is null and sample size zero.

### Operational checks

Deploy the API over HTTPS with private environment variables and a transaction-capable MongoDB deployment. If you enable password-reset email, set `FRONTEND_URL` to the browser client origin so links open the client's `/reset-password/:token` page. The client submits the new password to `PATCH /api/v1/auth/resetPassword/:token`.

Before changing production, confirm the database's actual topology and session support with a read-only check in an authorized MongoDB session:

```javascript
const hello = db.hello();
printjson({
  version: db.version(),
  replicaSet: Boolean(hello.setName),
  mongos: hello.msg === "isdbgrid",
  maxWireVersion: hello.maxWireVersion,
  logicalSessionTimeoutMinutes: hello.logicalSessionTimeoutMinutes,
});
```

Share only these fields when requesting support. The API health check verifies connectivity, while the topology check verifies transaction prerequisites. Verify production SMTP delivery separately with an authorized account. The isolated SMTP tests cover application behavior and TLS certificate rejection.

### Query Parameters

All resource endpoints require authentication and scope data to the current company. Sales reps see their assigned contacts/deals/tasks and their own activities (`performedBy`); managers, admins and owners see their company scope. Related records must exist in the same authorized scope. Supply `relatedTo` and `relatedId` together for task/activity links. Assignment targets must be active company members.

Resource lists allow exact filters and up to three sort fields from the resource's OpenAPI parameters. Range operators apply to dates and deal values. The default sort is newest first, always with an ascending ID tie-break. Pages are 1–1000 with 1–100 rows (default 100). Unknown filters, raw regexes, repeated keys and mixed inclusion/exclusion projections return 400.

Examples across resources:

```
?page=1&limit=10          # Pagination
?sort=-createdAt,value     # Sorting (- for descending)
?fields=name,email,status  # Field selection
?status=new                # Filtering
?value[gte]=1000           # Advanced filtering (gte, gt, lte, lt)
```

Errors use `{status,message}`. Expect 400 for invalid input or duplicate values, 401 for missing or invalid credentials, 403 for forbidden actions, 404 for inaccessible or absent resources, 409 for state or relationship conflicts, 413 for oversized bodies, 429 for throttling and 503 for unsupported transactions. Unexpected errors return a generic 500.

## Project Structure

```
CRM-System/
├── openapi.json              # HTTP contracts
├── scripts/                  # Contact migration, seed and query measurements
├── server.js                  # Entry point, DB connection, process handlers
├── .env.example               # Environment variable template
├── Dockerfile                 # Production API image
├── docker-compose.yml         # Local API and MongoDB replica set
├── .github/workflows/         # Backend CI and Compose smoke test
├── jest.config.js             # Jest test configuration
└── src/
    ├── app.js                 # Express app, middleware stack, routes
    ├── config/
    │   ├── environment.js     # Configuration validation
    │   ├── indexes.js         # Readiness and migration
    │   ├── db.js              # MongoDB connection (singleton pattern)
    │   └── cors.js            # Exact browser origin allowlist
    ├── models/
    │   ├── Company.js         # Company model
    │   ├── User.js            # User with roles, password hashing, reset tokens
    │   ├── Contact.js         # Lead/contact with source and status tracking
    │   ├── DealStageHistory.js # Authoritative stage events
    │   ├── Deal.js            # Sales deal with pipeline stages
    │   ├── Task.js            # Task with priority, polymorphic relations
    │   └── Activity.js        # Activity log with polymorphic entity linking
    ├── controllers/
    │   ├── authController.js  # Register, login, forgot/reset/update password
    │   ├── userController.js  # Team member CRUD
    │   ├── contactController.js
    │   ├── dealController.js  # Includes stage change and assignment
    │   ├── taskController.js
    │   ├── activityController.js
    │   ├── dashboardController.js  # Aggregation-based analytics
    │   └── errorController.js # Global error handler (dev/prod)
    ├── routes/
    │   ├── authRoutes.js
    │   ├── userRoutes.js
    │   ├── contactRoutes.js
    │   ├── dealRoutes.js
    │   ├── taskRoutes.js
    │   ├── activityRoutes.js
    │   └── dashboardRoutes.js
    ├── middlewares/
    │   ├── auth.js            # JWT verification + role restriction
    │   └── validate.js        # Reusable Zod validation middleware
    ├── validators/            # Zod schemas per resource
    │   ├── authValidator.js
    │   ├── contactValidator.js
    │   ├── dealValidator.js
    │   ├── taskValidator.js
    │   ├── activityValidator.js
    │   └── userValidator.js
    └── utils/
        ├── transaction.js     # Snapshot transaction boundary
        ├── dealHistory.js     # Creation, baseline and transitions
        ├── sales.js           # Cohorts and aggregation pipelines
        ├── apiFeatures.js     # Filter, sort, paginate, field select
        ├── appError.js        # Custom operational error class
        ├── buildfilter.js     # Company + role-based query builder
        ├── catchAsync.js      # Async error wrapper
        ├── email.js           # Nodemailer transporter
        └── validateRelated.js # Check linked records within the authorized scope

__tests__/
├── setup.js                   # Test environment bootstrap
├── helpers/                   # Isolated SMTP test fixture
├── integration/               # Auth, CRM workflows, tenant isolation, and MongoDB compatibility
└── unit/                      # Query helpers, error handling, database, email, and HTTP behavior
```

## Security

- **Helmet** — Secure HTTP headers
- **Rate Limiting** — 300 requests per hour per IP
- **XSS Protection** — Input sanitization
- **NoSQL Injection Prevention** — Query sanitization
- **HPP** — HTTP parameter pollution protection
- **bcrypt** — Password hashing (salt rounds: 12)
- **httpOnly Cookies** — JWT stored securely (HTTPS-only in production)
- **CORS** — Origin whitelist with credentials support
- **Zod Validation** — Schema-based input validation on all mutation endpoints

## License

ISC
