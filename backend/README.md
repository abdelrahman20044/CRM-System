# CRM — REST API

A Customer Relationship Management REST API built with Node.js, Express, and MongoDB. Features JWT authentication, role-based access control, deal pipeline management, Zod input validation, and dashboard analytics.

## Tech Stack

- **Runtime:** Node.js
- **Framework:** Express.js
- **Database:** MongoDB + Mongoose ODM
- **Auth:** JWT + bcryptjs + httpOnly cookies
- **Validation:** Zod (schema-based input validation on all endpoints)
- **Email:** Nodemailer
- **Security:** Helmet, rate limiting, XSS protection, NoSQL injection prevention, HPP
- **Testing:** Jest + Supertest
- **Deployment:** Vercel (Serverless)

## Features

- **Role-Based Access Control** — Four roles (`owner`, `admin`, `manager`, `sales_rep`) with hierarchical permissions.
- **Authentication** — Register (creates company + owner), login, forgot/reset password via email, update password.
- **Contact Management** — Full CRUD with lead source tracking and status pipeline.
- **Deal Management** — Sales pipeline with five stages (`lead` → `qualified` → `proposal` → `won` / `lost`), auto-timestamping on close.
- **Task Management** — Priority levels, status tracking, polymorphic linking to contacts or deals.
- **Dashboard Analytics** — Revenue totals, deal counts, and pipeline breakdown via MongoDB aggregation.
- **Activity Log** — Track calls, emails, meetings, notes, and system events linked to contacts, deals, or tasks.
- **Input Validation** — Zod schemas on every mutation endpoint with a reusable validation middleware.
- **API Features** — Filtering (with `gte/lte` operators), sorting, field selection, and pagination on all list endpoints.
- **Global Error Handling** — Centralized error controller with dev/production modes and Mongoose-specific error handling.
- **Automated Testing** — Integration and unit test suite with Jest & Supertest.

## Getting Started

### Prerequisites

- Node.js 22.12+ (CI and Docker use Node 22)
- MongoDB (local or [MongoDB Atlas](https://www.mongodb.com/atlas))

### Installation

```bash
git clone https://github.com/abdelrahman20044/CRM.git
cd CRM/backend
npm ci
cp .env.example config.env
```

### Environment Variables

In PowerShell, use `Copy-Item .env.example config.env` for the copy step. Edit this private file in `backend/`:

```env
NODE_ENV=development
PORT=3000
DATABASE=mongodb://127.0.0.1:27017/crm?replicaSet=rs0
JWT_SECRET=your-secret-key-here
EXPIRES_IN=90d
JWT_COOKIE_EXPIRES_IN=90

EMAIL_HOST=smtp.mailtrap.io
EMAIL_PORT=2525
EMAIL_USERNAME=your-mailtrap-username
EMAIL_PASSWORD=your-mailtrap-password

FRONTEND_URL=http://localhost:5173
```

Replace the JWT and SMTP placeholders. For Atlas, use your cluster URI in `DATABASE`; a `<db_password>` placeholder is replaced using `DATABASE_PASSWORD` by `src/config/db.js`.

### Local Node.js startup

Run from `CRM/backend` so `server.js` can load `./config.env`:

```bash
npm start
```

`npm start` runs `nodemon server.js`, which restarts on file changes. `node server.js` runs once without watching. With `NODE_ENV=development`, the app listens on `PORT` (3000 by default).

### Docker and Vercel startup

- **Local Docker:** from the repository root, run `docker compose up --build` with Docker's engine running and `backend/config.env` present. Compose starts the backend and a single-node MongoDB replica set, sets `NODE_ENV=production`, and overrides `DATABASE` to use the `mongo` service with `replicaSet=rs0`. The Dockerfile runs `node server.js` after installing production dependencies; it does not use nodemon. Keep `PORT=3000`. Start the frontend separately. See the [root setup instructions](../README.md#run-with-docker-alternative) for port and shutdown details.
- **Vercel:** `vercel.json` routes requests to `server.js` using `@vercel/node`. The file exports the Express app; Vercel handles the HTTP listener. When imported, `server.js` skips `app.listen()`, and request middleware establishes the database connection. Set private environment variables in Vercel.
- **Standalone production:** set `NODE_ENV=production` in private `config.env` or the process environment and run `npm run start:prod`. This runs Node directly and opens the listener. Vercel imports the same file and continues to supply its own listener.

### Tests and formatting

From `CRM/backend`, `npm test -- __tests__/unit` runs database-free unit tests. Full `npm test` and `npm run test:watch` require a disposable MongoDB replica set.

**Integration tests delete their disposable database.** Set `TEST_DATABASE=mongodb://127.0.0.1:27017/crm-test?replicaSet=rs0` explicitly before `npm test`. Only local `crm-test` URIs are accepted; application `DATABASE` is never used. JWT settings are supplied by the helper. Run `npm test -- __tests__/unit` without MongoDB. See the [root test setup](../README.md#-testing) for host access to Compose MongoDB and CI details.

The full CI suite also runs a standalone MongoDB on loopback port 27018 to verify safe registration rejection and existing-user access. Locally, supply `STANDALONE_TEST_DATABASE=mongodb://127.0.0.1:27018/crm-standalone-test` to run those two tests. The runner requires this exact disposable database name; without the variable, only that standalone-specific suite is skipped. CI always sets both database variables. Password-reset integration tests use `smtp-server` on an ephemeral loopback port and `openssl` to generate a temporary certificate. They never forward mail to an external server or use production SMTP credentials.

## Database and origin configuration

Registration checks replica-set/mongos session support before writing, then commits company and owner in a single MongoDB transaction. Use an Atlas replica set or a local replica set; standalone MongoDB returns 503 for registration without creating either record. Existing login/CRUD contracts remain unchanged. Password reset retains its existing API, stores a token hash for ten minutes, and atomically consumes the token with the password update; expired, superseded and replayed tokens are rejected, including concurrent replay. Resetting or updating a password invalidates existing JWTs even when issued in the same second; newly issued JWTs remain valid. Legacy JWTs remain supported until password changes or normal expiry. Verify the deployed database supports transactions before merging/deploying. Compose initializes `rs0` automatically without deleting existing data. Back up any existing volume before upgrading its MongoDB version.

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
| `FRONTEND_URL`                     | Exact trusted frontend origin and password reset destination, `http://localhost:5173` locally  |
| `CORS_ORIGINS`                     | Optional comma-separated exact additional origins, e.g. `https://specific-preview.example.com` |
| `EMAIL_HOST`, `EMAIL_PORT`         | SMTP host/port, `smtp.example.com`, `587`                                                      |
| `EMAIL_USERNAME`, `EMAIL_PASSWORD` | SMTP account credentials; certificate verification is enabled                                  |
| `TEST_DATABASE`                    | Tests only: local disposable database named `crm-test`; never derived from `DATABASE`          |

CORS trusts localhost port 5173, both existing repository demo origins (`https://crm-c7zo.vercel.app` and `https://crm-wine-gamma.vercel.app`), `FRONTEND_URL`, and exact entries in `CORS_ORIGINS`. Include the scheme and port, omit trailing slashes, and list individual Vercel previews explicitly. Requests with no Origin remain supported for API clients. One policy handles normal requests and preflights; credentials are allowed only for these origins.

## API Endpoints

### Authentication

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
| DELETE | `/api/v1/deals/:id`        | Delete deal (Owner/Admin)   |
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
| GET    | `/api/v1/dashboard/stats`    | Summary stats (contacts, deals, revenue) |
| GET    | `/api/v1/dashboard/pipeline` | Pipeline breakdown by stage              |

### Production readiness

Set the backend Vercel project's root directory to `backend` and the frontend project's root directory to `frontend` as in the existing split deployment. Vercel imports `server.js`; direct Node/Docker execution opens its own listener. Configure private backend variables in Vercel and set frontend `VITE_API_URL` to the deployed backend URL including `/api/v1`. The frontend sends Bearer tokens and uses the existing auth response fields and `/reset-password/:token` route. `FRONTEND_URL` must be the frontend origin (no `/api/v1`) so password-reset emails open the right application; list any additional preview origins explicitly in `CORS_ORIGINS`.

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

Share only these fields when requesting support; do not share connection strings, passwords, host lists or customer records. A successful API health check establishes connectivity, not transaction support. Verify private Vercel variables and production SMTP delivery separately using an authorized account. An isolated SMTP test verifies application behavior and certificate rejection but does not prove a production provider will accept the configured sender. Never disable TLS certificate verification to repair mail delivery.

### Query Parameters

All resource endpoints require Bearer authentication and scope data to the current company. Sales reps see their assigned contacts/deals/tasks and their own activities (`performedBy`); managers, admins and owners see their company scope. Related records must exist in the same authorized scope. Supply `relatedTo` and `relatedId` together for task/activity links. Assignment targets must be active company members.

All list endpoints support:

```
?page=1&limit=10          # Pagination
?sort=-createdAt,value     # Sorting (- for descending)
?fields=name,email,status  # Field selection
?status=new                # Filtering
?value[gte]=1000           # Advanced filtering (gte, gt, lte, lt)
```

## Project Structure

```
backend/
├── server.js                  # Entry point, DB connection, process handlers
├── config.env                 # Environment variables (not in repo)
├── vercel.json                # Vercel serverless deployment config
├── jest.config.js             # Jest test configuration
└── src/
    ├── app.js                 # Express app, middleware stack, routes
    ├── config/
    │   └── db.js              # MongoDB connection (singleton pattern)
    ├── models/
    │   ├── Company.js         # Company model
    │   ├── User.js            # User with roles, password hashing, reset tokens
    │   ├── Contact.js         # Lead/contact with source and status tracking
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
        ├── apiFeatures.js     # Filter, sort, paginate, field select
        ├── appError.js        # Custom operational error class
        ├── buildfilter.js     # Company + role-based query builder
        ├── catchAsync.js      # Async error wrapper
        └── email.js           # Nodemailer transporter

__tests__/
├── setup.js                   # Test environment bootstrap
├── integration/
│   ├── auth.test.js
│   ├── contacts.test.js
│   ├── deals.test.js
│   └── tasks.test.js
└── unit/
    ├── apiFeatures.test.js
    ├── appError.test.js
    └── buildFilter.test.js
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
