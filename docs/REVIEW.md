# Architecture review

A review of the design against the brief: how each requirement is met, and where it could break.

## Requirement → implementation

| # | Requirement | Where |
|---|---|---|
| 1 | Register / log in, token auth | `src/app/api/auth/{register,login,logout}/route.ts`, `src/lib/auth.ts` (`signToken`, `verifyToken`, `tokenFromHeaders`), `src/lib/http.ts` (`requireUser`) |
| 2 | 10 teams with all fields | `src/models/Team.ts`, `scripts/data/teams.ts`, `scripts/seed.ts` |
| 3 | Subscribe / unsubscribe, persisted | `src/app/api/subscriptions/[teamId]/route.ts` (`PUT`, `DELETE`), `src/models/User.ts` (`subscriptions`) |
| 4 | Real-time push | `src/realtime/hub.ts` (`sendToUser`), `src/hooks/useSocket.ts`, `src/components/Dashboard.tsx` |
| 5 | Saved, returned at next login | `src/realtime/teamWatcher.ts` (`handleTeamChange`: save, then push), `src/app/api/notifications/route.ts` |
| 6 | Unread by default, mark all read | `src/models/Notification.ts` (`read: false`), `src/app/api/notifications/read-all/route.ts` |
| 7 | Protected admin endpoint, direct DB changes notify | `src/app/api/admin/teams/[teamId]/route.ts` (`requireAdmin`, one `$set`), `src/realtime/teamWatcher.ts` (change stream) |
| 8 | One update → ONE grouped notification | `src/lib/notify.ts` (`extractChanges`), one event → one document per user |
| 9 | Live score WebSocket | `scripts/simulate-match.ts`, `src/lib/cricket.ts`, `src/models/Match.ts` (`toScoreDTO`), `src/realtime/matchWatcher.ts` |
| 10 | Field-level subscriptions | `src/lib/notify.ts` (`changesForSubscriber`), `src/components/FieldChips.tsx` (`nextFields`) |

## Risks and how they are handled

| Risk | Severity | Scenario | Handling | Status |
|---|---|---|---|---|
| Changes missed while the server is down | High | Admin edits in mongosh during a deploy | Resume token in `meta`, saved after every event and every ~5 s while idle; the stream resumes from it | Done; proven by `npm run test:restart` |
| Duplicate notifications on replay | High | Crash after saving notifications, before saving the token | Unique `(user, eventId)` index + `$setOnInsert` upsert; only real inserts are pushed | Done; `verify` checks for duplicates |
| Event order | Medium | Two quick edits arrive out of order | Events are processed strictly one at a time in stream order | Done |
| Stream dies (network, failover) | High | Atlas primary election | `watchForever` reopens with backoff 1 s → 30 s from the last token | Done |
| Resume token too old | Medium | Server down longer than the oplog window | Detects codes 260/280/286, clears the token, starts from now, logs a warning | Done; production should alert (SCALING.md) |
| Several tabs per user | Medium | Same user in two windows | Hub keeps a `Set` of sockets per user; every tab receives the push | Done; `verify` checks a second tab |
| JWT expires while a socket is open | Medium | Socket open for days | Hub closes the socket at `exp` (code 4001, `session.expired`); client goes to login | Done |
| Cross-site WebSocket hijacking | High | A malicious site opens a socket with the user's cookie | `Origin` must match `Host` on `/ws/notifications` → 403 | Done; `verify` checks it |
| Token theft via XSS / URL logs | Medium | Token in `localStorage` or `?token=` | httpOnly cookie for browsers, `SameSite=Lax`; no token in URLs | Done |
| Bad admin input | Medium | `{ "wins": -1 }`, `{ "captian": "X" }`, `"10"` as a string | zod strict schema: integers 0–1000, strings 2–60, unknown keys rejected, `short` not editable | Done; unit tests + `verify` |
| No-op admin save causes noise | Low | Saving an unchanged form | Endpoint writes only fields that differ; if none, no write and no notification | Done |
| Password guessing / user enumeration | Medium | Brute force on login | bcrypt; same message and timing for unknown users (dummy hash); 10 attempts / 5 min per username | Done (in-memory; Redis for multi-instance) |
| Duplicate sign-up race | Low | Two sign-ups for the same name at once | Unique index → 409 | Done |
| Follow double click / two tabs | Low | Two follow requests at once | `$push` guarded by `subscriptions.team: { $ne }` (atomic) | Done |
| Slow query for notifications | Medium | Thousands of notifications per user | Indexes `{user, createdAt}` and `{user, read}`; panel loads 50, then pages | Done |
| Slow / dead clients | Medium | Sleeping laptop, slow network | Ping every 30 s, terminate non-responders; drop sockets with > 1 MB buffered | Done |
| WebSocket message size | Low | Large fan-out payloads | Notification ≈ 300 B, score ≈ 1 KB; incoming client frames capped at 4 KB | Done |
| MongoDB disconnect | Medium | Network loss | Driver auto-reconnects; API returns a clean 500 meanwhile; watchers retry | Done |
| Replace from mongosh | Low | `replaceOne` instead of `$set` | Pre-images enabled by seed; diffed with `fullDocumentBeforeChange` | Done; unit-tested |
| Fan-out on a single instance | Low (for this scope) | Many server instances | Leader election + Redis pub/sub | Documented in SCALING.md |

## Bugs found and fixed during testing

| Found by | Problem | Fix |
|---|---|---|
| First real run | Mongoose is CommonJS; Node's ESM loader exposes `Schema` and `model` but not `models`, so `import { models } from 'mongoose'` crashed | Use `mongoose.models` from the default import |
| Browser QA at 390 px | Team cards overflowed by 7 px on mobile: long values (e.g. "M. Chinnaswamy Stadium") could not shrink inside flex/grid items | `grid-cols-1` / `min-w-0` + truncation with a tooltip |
| Browser QA | Missing favicon gave a 404 in the console | Added `src/app/icon.svg` |
| `verify` log review | Restoring RCB at the end of `verify` could create notifications for the test users after they were deleted | Delete test users first, then restore, then delete their notifications |
