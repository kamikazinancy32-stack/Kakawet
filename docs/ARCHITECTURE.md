# Kakawet architecture guide

This guide explains **how Kakawet works and why it is built this way**. It is written for a frontend
developer who is learning backend development.

---

## 1. The big picture

```
┌──────────────────────────┐    HTTPS (JSON + cookies)    ┌──────────────────────────┐     SQL     ┌────────────┐
│  Angular app (browser)   │ ───────────────────────────▶ │  Express API (Node.js)   │ ──────────▶ │ PostgreSQL │
│  frontend/               │ ◀─────────────────────────── │  backend/                │ ◀────────── │            │
└──────────────────────────┘                              │   + background scheduler │             └────────────┘
                                                          └──────────────────────────┘
```

* **Angular** renders the pages. It never decides anything security-related; it only asks the API.
* **Express** receives HTTP requests, checks *who you are* (authentication) and *what you may do*
  (authorization), runs the business rules and talks to the database.
* **PostgreSQL** stores everything permanently. If the server restarts, nothing is lost.
* The **scheduler** lives inside the API process. Every few seconds it looks in the database for work
  that is due (closing registration, running draws). It does not depend on anyone having a browser open.

In development, Angular's dev server forwards every `/api/...` request to Express (see
`frontend/proxy.conf.json`). In production, nginx does the same (see `frontend/nginx.conf`). The
browser therefore sees **one origin**, which keeps cookies simple and secure.

---

## 2. Backend layers

```
backend/src/
├── server.ts            starts HTTP server + scheduler
├── app.ts               builds the Express app (middleware pipeline)
├── config/env.ts        reads & validates environment variables (Zod)
├── routes/index.ts      the URL map: every endpoint in one file
├── controllers/         thin: validate input → call a service → send JSON
├── services/            ALL business rules and authorization checks
│   ├── access.service.ts      "is this user a member/admin of this group?"
│   ├── draw.service.ts        the draw engine (exactly-once, transactional)
│   ├── lifecycle.service.ts   time-driven event status changes
│   ├── game-modes/            Secret Santa / White Elephant strategies
│   └── ...
├── validators/index.ts  Zod schemas for every request body
├── middleware/          auth (sessions), CSRF, rate limits, error handler
├── jobs/scheduler.ts    the background tick
├── utils/               crypto helpers, secure randomness, time zones
└── lib/                 Prisma client, logger
```

**Why thin controllers?** Business rules in services can be reused (the scheduler calls the same
services as HTTP routes) and tested without HTTP.

### A request's journey (example: `POST /api/groups/:groupId/invitations`)

1. `helmet` adds security headers; `cors` checks the origin.
2. `express.json` parses the body; `cookie-parser` reads cookies.
3. `csrfProtection` checks that the `X-XSRF-TOKEN` header matches the `XSRF-TOKEN` cookie.
4. `loadSession` turns the `kk_session` cookie into `req.user`.
5. The route's `requireAuth` rejects anonymous users with **401**.
6. The controller validates the body with Zod (**400** on bad input).
7. The service calls `requireGroupAdmin(groupId, userId)`: **404** if you aren't a member, **403** if
   you are a member but not an admin.
8. The service does the work and returns data; the controller sends it as JSON.
9. Any thrown error is turned into `{ "error": { "code", "message" } }` by the error handler.

---

## 3. Authentication & authorization

**Authentication** answers *"who are you?"*

* Passwords are hashed with **Argon2id** (slow on purpose, so stolen hashes are hard to crack).
* On login the server creates a random 256-bit **session token**, stores only its **SHA-256 hash** in
  the `sessions` table and sends the token in a cookie:
  * `HttpOnly`: page JavaScript cannot read it, so an XSS bug can't steal it.
  * `SameSite=Lax`: not sent with cross-site form posts.
  * `Secure` (production): only sent over HTTPS.
* Logging out deletes the session row, so the token becomes useless immediately. Changing your password
  signs out your other devices.

**Why not JWT?** Database sessions can be revoked instantly (logout, suspension, password change) and
are easier to reason about. The cost, one indexed lookup per request, is negligible.

**CSRF protection.** Because cookies are sent automatically, another website could try to make your
browser call our API. We use the *double-submit cookie* pattern: the API sets a readable `XSRF-TOKEN`
cookie, and Angular's `HttpClient` copies it into the `X-XSRF-TOKEN` header for every
POST/PUT/PATCH/DELETE. Other websites can't read our cookie, so they can't forge the header.

**Authorization** answers *"may you do this?"* It is always enforced in services
(`access.service.ts`), never only in Angular:

| Who                     | Can                                                                 | Cannot                                       |
|-------------------------|---------------------------------------------------------------------|----------------------------------------------|
| Anonymous               | Preview an invitation                                               | Anything else                                |
| Group member            | See the group, join events, manage **own** wishlist, see **own** match | See other people's matches or wishlists      |
| Group admin             | Invite, approve/remove members, create & manage events, managed profiles | **See any assignment** (no endpoint exists) |
| Platform admin          | Stats, find users, suspend accounts                                 | See assignments, wishlists or gift progress  |

Outsiders asking for a private group get **404 Not Found** (not 403), so they can't even confirm that
the group exists.

---

## 4. Database design

### Entity-relationship overview

```
User ─┬─< Session
      ├─< GroupMember >─ Group ─┬─< Invitation
      │                         ├─< ManagedProfile >─ User (the child)
      │                         └─< Event ─┬─ DrawJob (1:1)
      │                                    ├─< WhiteElephantTurn
      │                                    └─< Assignment
      ├─< EventParticipant >─ Event
      │        ├── Wishlist (1:1) ─< WishlistItem
      │        ├── Assignment as giver (1:1)  ── GiftProgress (1:1)
      │        └── Assignment as recipient (1:1)
      ├─< Notification
      └─< AuditLog
```

`A ─< B` means "one A has many B". `>─<` through a middle table is many-to-many.

### Why these relationships?

* **User ↔ Group is many-to-many** (you can be in your family *and* your office group), so it goes
  through `GroupMember`, which also stores your **role in that group**. You can be an admin in one
  group and a plain member in another.
* **User ↔ Event is many-to-many** through `EventParticipant`. Wishlists, assignments and turn orders
  point at the participant row, not the user, so the same person has a separate wishlist per event.
* **Assignment** links two participants of the same event. The database itself guarantees the draw
  rules:
  * `UNIQUE (eventId, giverId)`: you give exactly one gift per event.
  * `UNIQUE (eventId, recipientId)`: you receive exactly one gift per event.
  * `CHECK (giverId <> recipientId)`: nobody draws themselves.
  * Composite foreign keys `(eventId, giverId) → event_participants(eventId, id)` ensure both people
    belong to **this** event.
* **ManagedProfile** links a child's `User` to the admin who created it (for code resets only).
* **Invitation** stores only *hashes* of the link token and the short code.
* **DrawJob** is the database-backed job that makes the draw reliable (see below).
* **AuditLog** records important actions without ever storing who drew whom.

All timestamps are stored in **UTC**. Each event also stores its IANA `timezone` (e.g.
`Africa/Kigali`). The organiser types wall-clock times in that zone and the backend converts them
(`utils/time.ts`).

Indexes exist on every foreign key used for lookups and on the scheduler's queries
(`events(status, registrationClosesAt)`, `draw_jobs(status, runAt)`, …).

Schema changes are made with **Prisma migrations** (`prisma/migrations/*`), never by editing the
database by hand. Hand-written `CHECK` constraints live at the end of the initial migration.

---

## 5. Event lifecycle

```
DRAFT ──publish──▶ REGISTRATION_OPEN ──(close time)──▶ SCHEDULED ──(draw time)──▶ DRAW_COMPLETED ──(exchange time)──▶ EXCHANGE_COMPLETED
                                            │               ▲
                                            ▼               │ organiser adds/removes someone
                                  REGISTRATION_CLOSED ──────┘
                                  (e.g. odd number of participants)

Anything before DRAW_COMPLETED ──cancel──▶ CANCELLED
```

* Drafts are visible to group admins only.
* Members can join or leave only while registration is open.
* When registration closes, the participant count is validated. Secret Santa requires an **even
  number ≥ 2**. If it's invalid the event shows the exact problem, admins are notified, and they can
  add or remove participants. The event becomes `SCHEDULED` as soon as it is valid again.
* Extending the registration close date re-opens registration.

---

## 6. The draw engine (`services/draw.service.ts`)

1. **Scheduled, not clicked.** Publishing an event creates a `DrawJob` with `runAt = drawAt`. There is
   no "draw now" button for anyone.
2. **Claimed atomically.** A worker runs
   `UPDATE draw_jobs SET status='RUNNING' WHERE id=? AND status IN ('PENDING', …)`. If two servers
   try at once, the database lets only one succeed; the other gets 0 rows and skips.
3. **Locked & re-validated.** Inside one transaction the event row is locked (`SELECT … FOR UPDATE`),
   the participant count is checked again, and the draw runs.
4. **Fair randomness.** `generateDerangement` shuffles with `crypto.randomInt` (Fisher–Yates) and
   retries until nobody has themselves. Every valid arrangement is equally likely.
5. **All-or-nothing.** All assignments are inserted in a single statement in the same transaction as
   the status change. A crash mid-way rolls everything back.
6. **Exactly once.** If anything re-runs (retry, restart, second server), it sees existing assignments
   and simply marks the job done. The unique constraints make a second set physically impossible.
7. **Crash recovery.** A job stuck in `RUNNING` for more than 5 minutes (its server died) is reclaimed.
   Unexpected errors are retried with exponential back-off, up to 5 attempts, then admins are notified.

### Privacy of assignments (`services/assignment.service.ts`)

* Every query filters by **the caller's participant id as giver**.
* "Have I been picked?" is computed as `COUNT(*) WHERE recipientId = me` and returned as a boolean.
  The giver is never selected.
* There is no route that lists assignments. Tests check that admin-visible responses contain no
  assignment data.
* Logs record only event ids and counts.

### White Elephant

A separate strategy (`game-modes/white-elephant.ts`). The "draw" produces a public random **turn
order** stored in `white_elephant_turns`. The assignments table is never touched. Odd numbers of
players are allowed. Adding a new mode means adding a new strategy file.

---

## 7. Managed profiles (children)

1. An admin creates a profile → the server generates a `username` and a one-time **access code**.
2. The child signs in with them and **must choose a private password** (`mustSetPassword`). Until then
   every API route except "set password" answers `403 PASSWORD_SETUP_REQUIRED`.
3. Setting the password invalidates the access code and the child's other sessions.
4. If the child forgets, an admin can issue a new code. This signs the child out everywhere.

Result: the admin never knows the child's real password, so they can't sign in later and peek at the
child's assignment.

---

## 8. Frontend structure

```
frontend/src/app/
├── core/       API wrapper, auth store (signals), guards, interceptor, models, formatting
├── shared/     design-system components (avatar, badges, countdown, empty states, toasts…)
├── layout/     the signed-in shell (top bar / mobile tab bar)
└── features/   one folder per area: auth, dashboard, groups, events, account, admin
```

* **Signals** hold state (`AuthStore.user`, `UiService.toasts`, component-level `busy` flags).
* **`httpResource`** loads data as signals (`value()`, `isLoading()`, `error()`).
* **Writes** go through `Api` (`POST/PATCH/PUT/DELETE`) using async/await.
* **Reactive Forms** with validators give instant feedback. The server re-validates everything anyway.
* **Route guards** only improve navigation; the API is the real gatekeeper.
* The reveal page **animates toward the result already saved by the server**. It never picks anyone.
