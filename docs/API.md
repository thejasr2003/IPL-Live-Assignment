# API

Base URL: `http://localhost:4000`. All bodies are JSON. Every error has the same shape:

```json
{ "error": "Human-readable message", "details": { "field": "Per-field message" } }
```

`details` is only present for validation errors (400) and some conflicts (409).

**Authentication.** Register and log in both return a JWT. The browser receives it in an httpOnly
cookie (`ipl_token`) and sends it automatically, including on the WebSocket handshake. Other clients
send `Authorization: Bearer <token>`. Protected endpoints re-load the user from the database,
so a deleted user or a changed role takes effect immediately.

In the examples, `$TOKEN` is the `token` returned by login.

---

## Auth

### `POST /api/auth/register`
Creates an account and signs you in.

| | |
|---|---|
| Auth | none |
| Body | `{ "username": "rahul", "password": "rahul123" }`. Username: 3–20 characters, letters, numbers and `_`, case-insensitive. Password: 6–72 characters |
| 201 | `{ "user": { "id", "username", "role": "user", "subscriptions": [] }, "token": "<jwt>" }` + `Set-Cookie` |
| 400 | Invalid input, with `details.username` / `details.password` |
| 409 | `That username is taken` |

```bash
curl -s -X POST localhost:4000/api/auth/register -H 'Content-Type: application/json' \
  -d '{"username":"rahul","password":"rahul123"}'
```

### `POST /api/auth/login`
| | |
|---|---|
| Body | `{ "username", "password" }` |
| 200 | Same as register |
| 401 | `Wrong username or password`. The same message and timing whether or not the user exists |
| 429 | More than 10 attempts for one username in 5 minutes |

```bash
TOKEN=$(curl -s -X POST localhost:4000/api/auth/login -H 'Content-Type: application/json' \
  -d '{"username":"rahul","password":"rahul123"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).token')
```

### `POST /api/auth/logout`
Clears the cookie. `200 { "ok": true }`.

### `GET /api/me`
| | |
|---|---|
| Auth | required |
| 200 | `{ "user": { "id", "username", "role", "subscriptions": [{ "teamId", "fields": ["captain"] }] } }` |
| 401 | Missing, invalid or expired token |

```bash
curl -s localhost:4000/api/me -H "Authorization: Bearer $TOKEN"
```

---

## Teams

### `GET /api/teams`
Public. `200 { "teams": [ { "id", "name", "short", "captain", "headCoach", "homeGround", "titles", "wins", "losses", "points" } ] }`. All 10 teams, most titles first.

### `PATCH /api/admin/teams/:teamId`
Admin only. Updates any of `name, captain, headCoach, homeGround` (2–60 characters) and `titles, wins, losses, points` (integers 0–1000). `short` is the team's stable code and cannot be changed. Unknown keys are rejected.

Only fields whose value actually changes are written, all in **one** `$set`. The change stream then
creates the notifications: this endpoint never creates notifications itself.

| | |
|---|---|
| 200 | `{ "team": {...}, "changed": ["wins", "losses", "points"] }`. `changed: []` if nothing differed (no notification) |
| 400 | Invalid / unknown / empty body |
| 401 | Not logged in |
| 403 | Logged in but not an admin |
| 404 | Unknown team |

```bash
curl -s -X PATCH localhost:4000/api/admin/teams/<teamId> -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H 'Content-Type: application/json' -d '{"wins":10,"losses":5,"points":20}'
```

---

## Subscriptions

### `PUT /api/subscriptions/:teamId`
Follow a team, or change which fields you follow. Idempotent: calling it twice never creates two subscriptions.

| | |
|---|---|
| Auth | required |
| Body | optional. `{ "fields": ["captain", "headCoach"] }`. `[]` or no body = **Everything**. Allowed: `captain, headCoach, homeGround, titles, wins, losses, points` |
| 200 | `{ "user": {...} }` with the updated subscriptions |
| 400 | Unknown field |
| 404 | Unknown team |

```bash
curl -s -X PUT localhost:4000/api/subscriptions/<teamId> -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"fields":["captain"]}'
```

### `DELETE /api/subscriptions/:teamId`
Unfollow. Idempotent. `200 { "user": {...} }`.

---

## Notifications

### `GET /api/notifications?limit=50&before=<ISO date>`
Newest first. `limit` is 1–100 (default 50); `before` pages back in time.

```json
{
  "notifications": [
    {
      "id": "6760…",
      "teamId": "675f…",
      "teamShort": "RCB",
      "teamName": "Royal Challengers Bengaluru",
      "changes": [
        { "field": "wins", "value": 10 },
        { "field": "losses", "value": 5 },
        { "field": "points", "value": 20 }
      ],
      "read": false,
      "createdAt": "2026-12-19T10:15:02.120Z"
    }
  ],
  "unreadCount": 3,
  "total": 6
}
```

### `POST /api/notifications/read-all`
Marks all of the user's notifications as read. `200 { "updated": 3, "unreadCount": 0 }`.

---

## Live score (REST)

### `GET /api/score`
The current score, in the same format the WebSocket pushes: `{ "type": "score", "score": {...} }`, or `{ "type": "score.none" }` when no match is running.

---

## WebSocket: `/ws/notifications`

| | |
|---|---|
| URL | `ws://localhost:4000/ws/notifications` |
| Auth | The `ipl_token` cookie (browsers) or an `Authorization: Bearer <token>` header (other clients). Without a valid token the upgrade is refused with **401**. A browser `Origin` from another site is refused with **403** |
| Client → server | Nothing is required. The server only pushes |

Messages from the server:

```jsonc
// once, after connecting
{ "type": "hello", "userId": "675f…" }

// a new notification for this user (same shape as the REST API)
{ "type": "notification", "notification": { "id": "…", "teamShort": "RCB", "changes": [{ "field": "captain", "value": "Virat Kohli" }], "read": false, "createdAt": "…" } }

// a team changed: sent to every signed-in socket, so cards and charts update live
{ "type": "team.updated", "team": { "id": "…", "short": "RCB", "captain": "Virat Kohli", "...": "..." } }

// the token expired; the socket then closes with code 4001
{ "type": "session.expired" }
```

```bash
npx wscat -c ws://localhost:4000/ws/notifications -H "Authorization: Bearer $TOKEN"
```

## WebSocket: `/ws/score`

Public. A new connection immediately receives the current score, then one message per ball.

```json
{
  "type": "score",
  "score": {
    "matchId": "live",
    "status": "live",
    "battingTeam": { "short": "RCB", "name": "Royal Challengers Bengaluru" },
    "bowlingTeam": { "short": "CSK", "name": "Chennai Super Kings" },
    "runs": 117,
    "wickets": 3,
    "overs": "12.5",
    "totalOvers": 20,
    "runRate": 9.12,
    "batters": [
      { "name": "Liam Livingstone", "runs": 26, "balls": 18, "onStrike": true },
      { "name": "Jitesh Sharma", "runs": 9, "balls": 3, "onStrike": false }
    ],
    "bowler": { "name": "Khaleel Ahmed", "overs": "3.5", "runs": 44, "wickets": 2 },
    "thisOver": ["3", "W", "2", "6", "Wd", "1"],
    "lastBall": "1",
    "updatedAt": "2026-12-19T10:15:02.120Z"
  }
}
```

Ball labels: `"•"` dot ball, `"1"`–`"6"` runs, `"W"` wicket, `"Wd"` wide, `"Nb"` / `"Nb+4"` no-ball.
`status` is `live`, `innings_break` or `completed`. `{ "type": "score.none" }` means no match is running.
