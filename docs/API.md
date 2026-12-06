# Kakawet REST API

Base URL: `/api` (in development `http://localhost:4200/api` via the Angular proxy, or
`http://localhost:3000/api` directly).

## Conventions

* JSON in, JSON out. Dates are ISO-8601 strings in UTC.
* **Authentication:** the `kk_session` HTTP-only cookie, set by `/auth/login` or `/auth/register`.
* **CSRF:** every `POST`/`PUT`/`PATCH`/`DELETE` must send header `X-XSRF-TOKEN` equal to the
  `XSRF-TOKEN` cookie (the server sets that cookie on any request; Angular sends the header automatically).
* **Errors** always look like this:

```json
{ "error": { "code": "ODD_PARTICIPANT_COUNT", "message": "There are currently 7 participants. An even number is required for this exchange. Please add or remove a participant before drawing." } }
```

| Status | Meaning |
|--------|---------|
| 400 | Invalid input or rule violation (`VALIDATION_ERROR`, `INVALID_TIMELINE`, `WISHLIST_LOCKED`, …) |
| 401 | Not signed in (`UNAUTHENTICATED`, `INVALID_CREDENTIALS`) |
| 403 | Signed in but not allowed (`FORBIDDEN`, `CSRF_TOKEN_INVALID`, `PASSWORD_SETUP_REQUIRED`) |
| 404 | Doesn't exist **or you're not allowed to know it exists** |
| 409 | Conflict (`EMAIL_TAKEN`, `ALREADY_JOINED`) |
| 429 | Rate limited |

## Auth & account

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/auth/register` | `{ email, password, displayName }` | 201 `{ user }` + session cookie |
| POST | `/auth/login` | `{ identifier, password }` | identifier = email **or** managed-profile username |
| POST | `/auth/logout` | – | 204, deletes the session |
| GET | `/auth/me` | – | `{ user }` |
| POST | `/auth/set-password` | `{ newPassword }` | managed profiles' first sign-in |
| PATCH | `/users/me` | `{ displayName?, avatarUrl?, emailNotifications? }` | |
| POST | `/users/me/password` | `{ currentPassword, newPassword }` | signs out other sessions |
| POST | `/users/me/sign-out-others` | – | `{ signedOut: n }` |
| GET | `/dashboard` | – | groups, upcoming events, **my** assignments, unread count |
| GET | `/me/assignments` | – | my assignments across events (recipient shown only after I revealed it) |

Example: register

```http
POST /api/auth/register
Content-Type: application/json
X-XSRF-TOKEN: 3q2-…

{ "email": "nancy@example.com", "password": "correct-horse-battery", "displayName": "Nancy" }
```
```json
{ "user": { "id": "4c1…", "email": "nancy@example.com", "displayName": "Nancy", "accountType": "STANDARD", "platformRole": "USER", "mustSetPassword": false, "...": "..." } }
```

## Groups

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/groups` | any | my groups (with my role) |
| POST | `/groups` | any | `{ name, description?, requireApproval? }`; creator becomes ADMIN |
| GET | `/groups/:groupId` | member | |
| PATCH | `/groups/:groupId` | admin | |
| POST | `/groups/:groupId/archive` · `/reopen` | admin | archived groups are read-only |
| POST | `/groups/:groupId/leave` | member | last admin can't leave |
| GET | `/groups/:groupId/members` | member | admins also see PENDING members |
| POST | `/groups/:groupId/members/:membershipId/approve` | admin | |
| PATCH | `/groups/:groupId/members/:membershipId` | admin | `{ role: "ADMIN" \| "MEMBER" }` |
| DELETE | `/groups/:groupId/members/:membershipId` | admin | |
| POST | `/groups/:groupId/managed-profiles` | admin | `{ displayName }` → `{ username, accessCode }` **shown once** |
| POST | `/groups/:groupId/managed-profiles/:userId/reset-code` | admin | new one-time code, signs the profile out |

## Invitations

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/groups/:groupId/invitations` | admin | never includes tokens/codes |
| POST | `/groups/:groupId/invitations` | admin | `{ label?, email?, expiresInDays?, maxUses? }` → `{ invitation, link, token, code }` **shown once** |
| DELETE | `/groups/:groupId/invitations/:invitationId` | admin | revoke |
| GET | `/invitations/preview?token=…` or `?code=…` | anyone | group name/description |
| POST | `/invitations/accept` | signed in | `{ token }` or `{ code }` → `{ groupId, status: "ACTIVE" \| "PENDING" }` |

## Events

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/groups/:groupId/events` | member | drafts only for admins |
| POST | `/groups/:groupId/events` | admin | see body below; created as DRAFT |
| GET | `/events/:eventId` | member | event + my participation + draw readiness |
| PATCH | `/events/:eventId` | admin | any subset of the create fields |
| POST | `/events/:eventId/publish` | admin | DRAFT → REGISTRATION_OPEN, schedules the draw |
| POST | `/events/:eventId/cancel` | admin | |
| GET | `/events/:eventId/participants` | member | names + "has wishlist", never assignments |
| POST | `/events/:eventId/join` · `/leave` | member | only while registration is open |
| POST | `/events/:eventId/participants` | admin | `{ userId }`, to fix the count before the draw |
| DELETE | `/events/:eventId/participants/:participantId` | admin | before the draw |

Create-event body (times are **wall-clock in `timezone`**, the server converts to UTC):

```json
{
  "name": "Christmas Gift Exchange",
  "description": "Family dinner at grandma's",
  "gameMode": "SECRET_SANTA",
  "timezone": "Africa/Kigali",
  "registrationOpensAt": "2026-12-01T08:00",
  "registrationClosesAt": "2026-12-15T20:00",
  "drawAt": "2026-12-16T18:00",
  "exchangeAt": "2026-12-25T12:00",
  "wishlistDeadline": null,
  "currency": "RWF",
  "budgetMinCents": 1000000,
  "budgetMaxCents": 2000000,
  "wishlistRequired": true,
  "autoEnrollMembers": false
}
```

Rules: `registrationOpensAt < registrationClosesAt ≤ drawAt < exchangeAt`, registration must close in
the future, `budgetMin ≤ budgetMax`.

## My assignment (private; there is no "all assignments" endpoint)

| Method | Path | Notes |
|---|---|---|
| GET | `/events/:eventId/my-assignment` | `{ assigned, picked, revealed, recipient, progress, budget…, exchangeAt }` |
| POST | `/events/:eventId/my-assignment/reveal` | remembers that I watched the reveal |
| GET | `/events/:eventId/my-assignment/wishlist` | my **recipient's** wishlist |
| PUT | `/events/:eventId/my-assignment/progress` | `{ status, note? }`, private gift tracking |
| GET | `/events/:eventId/turn-order` | White Elephant turn order |

Example response before/after the draw:

```json
{ "assigned": false, "picked": false, "recipient": null, "revealed": false, "drawAt": "2026-12-16T16:00:00.000Z", "...": "..." }
{ "assigned": true,  "picked": true,  "recipient": { "displayName": "Jean", "avatarUrl": null }, "revealed": false, "...": "..." }
```

## My wishlist

| Method | Path | Body |
|---|---|---|
| GET | `/events/:eventId/wishlist` | – |
| POST | `/events/:eventId/wishlist/items` | `{ name, description?, imageUrl?, priceCents?, url? }` |
| PATCH | `/events/:eventId/wishlist/items/:itemId` | any subset |
| DELETE | `/events/:eventId/wishlist/items/:itemId` | – |
| PUT | `/events/:eventId/wishlist/order` | `{ itemIds: [...] }`, all my item ids in the new order |

Editable until `wishlistDeadline` (or the exchange date).

## Notifications, uploads, platform admin

| Method | Path | Notes |
|---|---|---|
| GET | `/notifications` | `{ items, unreadCount }` |
| POST | `/notifications/:id/read` · `/notifications/read-all` | |
| GET | `/uploads/config` | `{ enabled }`: is Cloudinary configured? |
| POST | `/uploads/signature` | signed params for a direct browser → Cloudinary upload |
| GET | `/admin/stats` · `/admin/users?q=&page=` · `/admin/groups?page=` | platform admins only |
| POST | `/admin/users/:userId/suspend` · `/unsuspend` | platform admins only |

## Testing with Postman

Import `docs/kakawet.postman_collection.json`. Its collection-level pre-request script copies the
`XSRF-TOKEN` cookie into the `X-XSRF-TOKEN` header automatically. Call **Health** first so the cookie
exists, then **Register** or **Login**.
