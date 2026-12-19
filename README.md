# 🎁 Kakawet

**Kakawet** is a gift-exchange web app for families, friends, workplaces and communities. Create a private
group, invite people with a link or code, run Secret Santa or White Elephant events with budgets and
wishlists, and let the server perform a fair, secret draw automatically at the time you choose.

> The secret stays a secret: each person sees only their own match. Group organisers can't see
> assignments, and neither can platform administrators.

---

## Contents

1. [Current status and handoff](#current-status-and-handoff)
2. [Features](#features)
3. [Technology stack](#technology-stack)
4. [Project structure](#project-structure)
5. [Prerequisites](#prerequisites)
6. [Getting started](#getting-started)
7. [Environment variables](#environment-variables)
8. [Database & Prisma](#database--prisma)
9. [Running tests](#running-tests)
10. [API overview](#api-overview)
11. [Deployment](#deployment)
12. [Optional integrations](#optional-integrations)
13. [Further reading](#further-reading)

---

## Current status and handoff

**Updated: 2026-12-19.** Kakawet is ready to run locally and has deployment configuration, but it
does not have a public deployment yet.

| Area | Status |
|---|---|
| Repository | `https://github.com/kamikazinancy32-stack/Kakawet`, branch `main` |
| Local app | Docker Compose stack verified at `http://localhost:8080` |
| Backend checks | 57 tests, typecheck, and production build passed |
| Frontend | Production build passed |
| Deployment config | Render Blueprint is in `render.yaml`; deployment preparation is on `main` |
| Public hosting | Not deployed; no Neon project or public Kakawet URL exists yet |

### Continue on another computer

Install Git and Docker Desktop, clone the repository, and start a fresh local stack from
PowerShell:

```powershell
git clone https://github.com/kamikazinancy32-stack/Kakawet.git
Set-Location Kakawet
docker compose --profile full up --build
```

Open `http://localhost:8080`. Stop the services with `docker compose --profile full down`. The local
PostgreSQL data is kept in a Docker volume on that computer; it is not copied by Git. Do not add
`-v` when stopping the stack unless you intentionally want to delete that local database.

### Remaining deployment steps

1. Create a **free** PostgreSQL project in [Neon](https://neon.com/), named `kakawet`. Choose
   Frankfurt if available to match the Render region.
2. In [Render](https://render.com/), create a **Blueprint** from
   `kamikazinancy32-stack/Kakawet`, branch `main`. Keep the `kakawet` web service on the **Free**
   plan; `render.yaml` uses Neon rather than creating a Render database.
3. In Render's environment-variable prompt, set `DATABASE_URL` to Neon's pooled connection string
   and `DATABASE_URL_UNPOOLED` to its direct connection string. Enter them only in Render's
   secret fields; never put credentials in this README, Git, or chat. Optional SMTP and Cloudinary
   fields can be left blank.
4. Apply the Blueprint and wait for the build and database migrations. Confirm `/api/health` reports
   healthy and the site loads before sharing the `onrender.com` URL.

The free Render service sleeps when idle and Neon can scale to zero, so the first request may be
slow and scheduled draws may be delayed while the service wakes. Review the [deployment
notes](#deployment) before inviting real users.

---

## Features

* **Accounts:** email + password registration, secure cookie sessions, profile, password change,
  "sign out other devices".
* **Groups:** many per user, roles per group (admin/member), invitation links **and** short codes
  (revocable, optional expiry and usage limits), optional join approval, archive/reopen.
* **Managed profiles:** admins can add children or relatives without email. They get a one-time code
  and must choose a private password at first sign-in, so the admin can never see their assignment.
* **Events:** custom names and dates (no hard-coded holidays), time zones, budgets, wishlist
  deadlines, auto-enrolment, statuses from *Draft* to *Exchange completed*.
* **Secure scheduled draw:** server-side, cryptographically random, runs exactly once at the chosen
  time (even if nobody is online), survives restarts, enforces an even participant count for Secret
  Santa.
* **Reveal experience:** a suspenseful animated reveal of the already-saved result, which never changes
  on refresh.
* **Private statuses:** "Your assignment: assigned / not yet" and "Has someone picked you?",
  never revealing *who*.
* **Wishlists:** items with description, price, link and image, reordering, deadline lock. Visible
  only to you and your secret giver.
* **Gift progress:** private tracker (Not started → Wrapped & ready).
* **White Elephant mode:** a public random turn order instead of secret pairs.
* **Notifications:** in-app, plus email when SMTP is configured.
* **Platform admin:** stats, user search, suspend/unsuspend, with no access to secrets.

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | Angular 22 (standalone components, Signals, `httpResource`, Reactive Forms, Router), TypeScript, Tailwind CSS 4 |
| Backend | Node.js 24, Express 5, TypeScript, Zod validation, Argon2id, Helmet, express-rate-limit, Pino logging |
| Database | PostgreSQL, Prisma 7 ORM + migrations |
| Tests | Vitest + Supertest against a real PostgreSQL test database |
| Tooling | Docker Compose (optional), Postman collection, embedded PostgreSQL for Docker-free development |

## Project structure

```
kakawet/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma          database models (read this first!)
│   │   └── migrations/            versioned SQL migrations
│   ├── src/
│   │   ├── config/                environment validation
│   │   ├── controllers/           HTTP layer (thin)
│   │   ├── middleware/            auth sessions, CSRF, rate limits, errors
│   │   ├── routes/                every endpoint in one file
│   │   ├── services/              business rules + authorization
│   │   │   └── game-modes/        Secret Santa & White Elephant strategies
│   │   ├── validators/            Zod request schemas
│   │   ├── jobs/                  background scheduler
│   │   ├── utils/                 crypto, secure randomness, time zones
│   │   └── lib/                   Prisma client, logger
│   ├── scripts/                   local Postgres, seed data, make-admin
│   └── tests/                     integration + unit tests
├── frontend/
│   └── src/app/
│       ├── core/                  API, auth store, guards, models
│       ├── shared/                design-system components
│       ├── layout/                app shell
│       └── features/              pages (auth, dashboard, groups, events, account, admin)
├── docs/
│   ├── ARCHITECTURE.md            how and why it works (start here)
│   ├── API.md                     endpoint reference
│   └── kakawet.postman_collection.json
├── docker-compose.yml
└── README.md
```

## Prerequisites

* **Node.js 22+** (developed with Node 24) and npm
* **PostgreSQL 15+**, from **any one** of:
  * nothing to install: `npm run db:local` downloads and runs a private PostgreSQL for you, or
  * Docker: `docker compose up -d db`, or
  * your own PostgreSQL installation.

## Getting started

### 1. Install dependencies

```bash
cd backend && npm install
cd ../frontend && npm install
```

### 2. Configure the backend

```bash
cd backend
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
```

The defaults work with `npm run db:local`. If you use Docker, change the port in `DATABASE_URL` and
`TEST_DATABASE_URL` to **5432**.

### 3. Start PostgreSQL

```bash
# Option A - no Docker (leave this terminal open)
cd backend && npm run db:local

# Option B - Docker
docker compose up -d db
```

### 4. Create the database tables

```bash
cd backend
npx prisma migrate deploy     # applies prisma/migrations/*
npm run db:seed               # optional: demo users + an event that draws in 15 minutes
```

### 5. Run the backend and the frontend (two terminals)

```bash
cd backend && npm run dev       # API on http://localhost:3000/api (auto-reloads)
cd frontend && npm start        # app on http://localhost:4200
```

Open **http://localhost:4200**. With the seed data you can sign in as `nancy@demo.kakawet` /
`kakawet-demo` (also `jean@`, `aline@`, `eric@`).

### Becoming a platform administrator

```bash
cd backend && npm run make-admin -- you@example.com
```

## Environment variables

All backend configuration lives in `backend/.env` (see `backend/.env.example`). The frontend has
**no secrets** and no environment files: it talks to `/api` on its own origin.

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | ✅ | PostgreSQL connection string |
| `DATABASE_URL_UNPOOLED` | | Optional direct connection string for Prisma migrations when `DATABASE_URL` uses a pooler |
| `TEST_DATABASE_URL` | for tests | A **separate** database used and wiped by `npm test` |
| `FRONTEND_URL` | ✅ | Where the Angular app is served (CORS + links in emails) |
| `PORT` | | API port (default 3000) |
| `SESSION_TTL_DAYS` | | Session lifetime (default 14) |
| `COOKIE_SECURE` | prod | `true` when served over HTTPS |
| `SCHEDULER_INTERVAL_SECONDS` | | How often due draws are checked (default 15) |
| `SCHEDULER_ENABLED` | | Set `false` to disable the scheduler in this process |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM` | optional | Email delivery. Without `SMTP_HOST`, emails are printed to the API log. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_UPLOAD_FOLDER` | optional | Wishlist image uploads. Without them, users paste image URLs. |

The server validates these at startup and refuses to start with a clear message if something is wrong.

## Database & Prisma

* The schema is in [`backend/prisma/schema.prisma`](backend/prisma/schema.prisma). It is heavily
  commented, and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#4-database-design) explains every
  relationship.
* **Never edit tables by hand.** Change `schema.prisma`, then create a migration:

```bash
npx prisma migrate dev --name describe_your_change   # creates + applies a new migration (development)
npx prisma migrate deploy                            # applies pending migrations (production / CI)
npx prisma generate                                  # regenerates the TypeScript client (runs on npm install)
npm run db:studio                                    # browse the data in a web UI
```

* Some guarantees are hand-written SQL `CHECK` constraints at the end of the first migration (for
  example *giver ≠ recipient* and *registration closes before the draw*).

## Running tests

```bash
cd backend
npm test                # 57 tests: unit + full HTTP integration against PostgreSQL
npm run typecheck
```

Tests use `TEST_DATABASE_URL` (a separate database, wiped between tests). The database must be
running (`npm run db:local` or Docker). They cover registration/login, sessions, CSRF, authorization,
group isolation, invitations (expiry, revocation, usage limits, codes), approval flow, managed profiles,
event date and budget validation, the even-participant rule, draw correctness (no self-assignment, no
duplicates, everyone included), unbiased randomness, assignment privacy (including admins and
managers), persistence, scheduled execution, exactly-once under concurrency, crash recovery,
wishlist CRUD and locking, gift-progress privacy, and White Elephant.

Frontend type checking and production build:

```bash
cd frontend && npx ng build
```

## API overview

All endpoints live under `/api`. See [`docs/API.md`](docs/API.md) for the full reference and examples,
or import [`docs/kakawet.postman_collection.json`](docs/kakawet.postman_collection.json) into Postman.

| Area | Main endpoints |
|---|---|
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| Groups | `GET/POST /groups`, `GET/PATCH /groups/:id`, members, managed profiles, invitations |
| Invitations | `GET /invitations/preview`, `POST /invitations/accept` |
| Events | `POST /groups/:id/events`, `GET/PATCH /events/:id`, publish, cancel, join, leave, participants |
| Secret match | `GET /events/:id/my-assignment`, `…/wishlist`, `…/progress`, `…/reveal` |
| Wishlist | `GET /events/:id/wishlist`, items CRUD, `PUT …/order` |
| Other | notifications, dashboard, uploads, platform admin |

## Deployment

**Recommended layout:** serve the Angular build and the API from the **same domain**, with a reverse
proxy sending `/api/*` to Node. This is what `frontend/nginx.conf` does.

### On Render with a free Neon database

The repo includes a [`render.yaml`](render.yaml) Blueprint. It creates **one free web service** (the
API also serves the Angular app, so site and API share one URL and the draw scheduler runs inside it).
The Blueprint expects an external database URL so you can use Neon’s free PostgreSQL plan instead of
Render’s short-lived free database.

1. Create a free PostgreSQL project at [Neon](https://neon.com/), then copy its pooled and direct
   connection strings. Set `DATABASE_URL` to the pooled URL and `DATABASE_URL_UNPOOLED` to the direct
   URL; keep both secret. The app uses the pooled URL and Prisma uses the direct URL for migrations.
2. Push the repo to GitHub.
3. On [render.com](https://render.com): **New → Blueprint**, select
   `kamikazinancy32-stack/Kakawet` on branch `main`, and keep the `kakawet` service on the **Free**
   plan. Apply the Blueprint and enter both Neon URLs when prompted.
4. Wait for the build and migrations, then verify `/api/health` and the landing page. Share the
   assigned `https://kakawet-xxxx.onrender.com` URL only after both are working.
5. Optional: create the platform admin from the service's **Shell** tab:
   `cd backend && npm run make-admin -- you@example.com` (register that account on the site first).

Free-tier caveats: Render’s free web service sleeps after about 15 minutes without visits, so scheduled
draws can be delayed until it wakes. Neon’s free database has storage and compute quotas and scales to
zero while idle; the first request after it pauses can be slower. This is free for small groups, but it
does not provide an always-on, backed-up production service. Supabase is another free PostgreSQL
option (500 MB; projects pause after a week of inactivity). Check each provider’s current limits
before inviting people. Configure SMTP if participants need invitation and event emails.

**Single-server mode** works on any Node host: build the frontend, then start the backend with
`STATIC_DIR=../frontend/dist/frontend/browser`.

### With Docker Compose

```bash
docker compose --profile full up --build
# → http://localhost:8080
```

This builds the API image (which runs `prisma migrate deploy` on start) and an nginx image serving
Angular and proxying `/api`. The default Compose database is local PostgreSQL. To use a remote
PostgreSQL database instead, place `DATABASE_URL` and (if pooled) `DATABASE_URL_UNPOOLED` in a
root-level, untracked `.env` file beside `docker-compose.yml`; Compose passes them to the API.

### Manual / PaaS checklist

1. Provision PostgreSQL and set `DATABASE_URL`.
2. Backend: `npm ci && npm run build && npx prisma migrate deploy && npm start`.
3. Frontend: `npx ng build` and serve `frontend/dist/frontend/browser/` as static files, routing unknown
   paths to `index.html`.
4. Proxy `/api` to the backend on the same domain.
5. Set `NODE_ENV=production`, `COOKIE_SECURE=true` (HTTPS), and `FRONTEND_URL` to the public URL.
6. Scaling out: running several API instances is safe for draws (atomic job claims). Move rate-limit
   counters to a shared store such as Redis.

## Optional integrations

* **Email:** set the `SMTP_*` variables (any provider: Postmark, SendGrid SMTP, Mailgun, Gmail app
  password…). Used for invitations, "draw completed" and "draw blocked" messages. Emails never contain
  who you're gifting.
* **Cloudinary:** set the `CLOUDINARY_*` variables to enable image uploads on wishlist items. The
  browser uploads directly to Cloudinary using a short-lived signature from the API; the secret never
  reaches the browser.

## Further reading

* [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): authentication, authorization, database design,
  the draw engine, privacy guarantees, frontend structure.
* [`docs/API.md`](docs/API.md): endpoint reference.

### Troubleshooting

* **`npm run db:local` is slow on Windows:** antivirus scanning of `backend/.pgdata` can slow
  PostgreSQL down. Adding that folder as an exclusion helps.
* **"Invalid environment configuration" on startup:** check `backend/.env` against `.env.example`.
* **403 `CSRF_TOKEN_INVALID` in Postman:** call *Health* first, and keep the collection's
  pre-request script.
