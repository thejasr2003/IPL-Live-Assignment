# Design decisions

### 1. Notifications come only from a change stream, never from the API
**Chosen:** the admin endpoint does one `$set`; a change stream on `teams` creates every notification.
**Alternative:** create notifications inside the PATCH handler.
**Why:** the brief requires changes made *directly in MongoDB* to notify subscribers. If the API
also notified, there would be two code paths, and double notifications for API edits. With one path,
mongosh and API edits behave identically, and a multi-field `$set` is naturally one event, which
gives one grouped notification.
**Trade-off:** it needs a replica set (Atlas always is), and there's a delay of a few milliseconds
between the write and the push (about 80 ms locally, about 350 ms to Atlas over the internet).

### 2. Save first, then push
**Chosen:** write the notification to MongoDB, then send it over the socket.
**Why:** an offline user must find it at next login, and a push that fails (closed tab) loses nothing.
The client refetches on every reconnect, so anything sent while it was disconnected appears too.

### 3. Idempotency with `(user, eventId)` instead of exactly-once processing
**Chosen:** a unique index plus `$setOnInsert` upserts, and push only what was inserted.
**Why:** change streams with a saved resume token give at-least-once delivery. Making the write
idempotent is simpler and more robust than trying to make processing exactly-once.

### 4. Copy the new values into each notification
**Chosen:** each notification stores `teamShort`, `teamName` and `changes[{ field, value }]`.
**Alternative:** store only ids and look the team up when reading.
**Why:** a notification describes a moment ("captain became X"). Looking up the current team
would show the wrong value after the next change. It also makes reading the panel a single indexed query.

### 5. `ws` instead of Socket.IO
**Why:** two small endpoints with server-to-client JSON messages. `ws` is the standard, dependency-free
Node implementation. Reconnection (about 40 lines in `useSocket`) and heartbeats (in the hub) are
written out explicitly, where a reviewer can read them. Socket.IO would add its own protocol,
a client library and features we don't use (rooms, acknowledgements, long-polling fallback).

### 6. Next.js with a small custom server
**Chosen:** `server.ts` creates the HTTP server, hands normal requests to Next.js and handles WebSocket upgrades itself.
**Alternative:** a separate Express API next to a Next.js front end, or SSE from route handlers.
**Why:** route handlers can't keep a WebSocket open, and a change stream must run continuously,
not per request. One process keeps a single port, a single deployment and one command to start.
**Trade-off:** it can't be deployed to serverless platforms like Vercel. It runs on any Node host
(Render, Railway, Fly, a VM or a container).

### 7. JWT in an httpOnly cookie, plus Bearer for API clients
**Why:** the browser sends the cookie on the WebSocket handshake automatically, so the token is
never in a URL (URLs end up in logs and browser history) and page scripts can't read it (XSS can't steal it).
Because cookies are also sent cross-site, the hub checks the `Origin` header (blocks cross-site
WebSocket hijacking), and the cookie is `SameSite=Lax`. Scripts and curl use `Authorization: Bearer`.
**Hardening for production:** short-lived access tokens (15 min) with a rotating refresh token, a
server-side session list for revocation, `COOKIE_SECURE=true` behind HTTPS, and CSRF tokens if
non-JSON forms were ever added (JSON-only endpoints plus SameSite=Lax already block classic CSRF).

### 8. Field-level subscriptions stored as a list, `[]` meaning Everything
**Why:** "Everything" should automatically include fields added later. Storing every field
explicitly would silently miss new ones. The UI rule (pick a field while on Everything → only that
field; deselect the last field → back to Everything) keeps the state always valid.

### 9. Embedded subscriptions
At most 10 per user, always read with the user, updated atomically. The `subscriptions.team`
index serves the fan-out query. See [DATA_MODEL.md](DATA_MODEL.md).

### 10. The simulator writes the whole match document each ball
**Why:** the brief allows a simulator. Storing the full scoring state lets it resume after a
restart, keeps the change stream event self-contained (`fullDocument`), and the message size
stays around 1 KB. All the cricket rules are pure functions with unit tests.

### 11. Validation with zod, strict objects
Unknown keys are rejected (`{"captian": …}` returns 400 instead of a silent no-op), and every
error returns a per-field message the UI shows next to the input.
