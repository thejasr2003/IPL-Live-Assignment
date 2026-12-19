# IPL Live: real-time team updates

Follow IPL teams and get every change the moment it happens, even changes made directly in
MongoDB and changes made while you were logged out. Includes a ball-by-ball live scorecard.

**Stack:** Next.js 16 (App Router) + TypeScript, a small custom Node server for WebSockets,
MongoDB change streams, Mongoose, `ws`, JWT (`jose`), bcryptjs, zod and Tailwind CSS v4.

| Login | Dashboard |
|---|---|
| ![Login](docs/screenshots/login.png) | ![Dashboard](docs/screenshots/dashboard.png) |

More screenshots: [register](docs/screenshots/register.png), [full dashboard](docs/screenshots/dashboard-full.png),
[admin panel](docs/screenshots/admin.png), [mobile](docs/screenshots/mobile.png).

---

## Quick start (about 3 minutes)

**You need** Node.js 20 or later, and a MongoDB **replica set**, because change streams require one.
A free MongoDB Atlas cluster works. Under Atlas → Security → Network Access, allow your IP address.

```bash
npm install
cp .env.example .env          # then set MONGODB_URI (and JWT_SECRET) in .env
npm run seed                  # 10 teams + admin user (admin / admin123) + indexes
npm run build
npm start                     # http://localhost:4000
```

In a second terminal:

```bash
npm run simulate              # live match: one ball every 2.5 s
npm run verify                # end-to-end check of all 10 requirements (57 checks)
```

Open http://localhost:4000, register a user, follow a team, then change that team from the
**Admin panel** (log in as `admin` / `admin123` in another window) or straight from the
database:

```bash
npm run direct -- RCB captain "Virat Kohli"              # raw driver update, no API
npm run direct -- RCB wins 10 losses 5 points 20         # one update, three fields
mongosh "<MONGODB_URI without ?query>/ipl_live" scripts/demo.mongosh.js
```

### All scripts

| Script | What it does |
|---|---|
| `npm run dev` | Development server with hot reload (port 4000) |
| `npm run build` / `npm start` | Production build / production server |
| `npm run seed` | Creates the teams, admin user and indexes. Safe to re-run: never overwrites existing data |
| `npm run reset` | Drops all app collections, then seeds. Use it to get clean demo data |
| `npm run simulate` | Live match simulator. Options: `--batting MI --bowling GT`, `--fresh`, `--interval 1000`, `--dry` (no database) |
| `npm run direct -- <TEAM> <field> <value> …` | Changes a team directly in MongoDB, bypassing the API |
| `npm test` | Unit tests (Vitest): notification rules, cricket scoring, validation |
| `npm run verify` | End-to-end PASS/FAIL against a running server and the real database |
| `npm run test:restart` | Proves no notification is lost or duplicated across server restarts |
| `npm run check:db` | Checks database connectivity, writes and change-stream support |
| `npm run typecheck` | TypeScript check |

---

## How each requirement is met

| # | Requirement | Implementation |
|---|---|---|
| 1 | Register / log in, token auth | `POST /api/auth/register`, `/login` ([src/app/api/auth](src/app/api/auth)). bcrypt hashes; HS256 JWT in an httpOnly cookie **and** in the response body for `Authorization: Bearer` clients ([src/lib/auth.ts](src/lib/auth.ts)) |
| 2 | 10 teams with all fields | [src/models/Team.ts](src/models/Team.ts), seeded by [scripts/seed.ts](scripts/seed.ts) |
| 3 | Follow / unfollow, persisted | `PUT` / `DELETE /api/subscriptions/:teamId`; subscriptions embedded in the user document ([src/models/User.ts](src/models/User.ts)) |
| 4 | Real-time push | `/ws/notifications` WebSocket ([src/realtime/hub.ts](src/realtime/hub.ts)); every open tab of the user receives it |
| 5 | Saved, delivered at next login | The watcher **saves before it pushes**; `GET /api/notifications` returns everything, including what arrived while you were away |
| 6 | Unread by default, mark all read | `read: false` default; `POST /api/notifications/read-all` |
| 7 | Protected admin endpoint, direct DB changes notify too | `PATCH /api/admin/teams/:teamId` (admin role, zod-validated) does one `$set`. A **change stream** on `teams` ([src/realtime/teamWatcher.ts](src/realtime/teamWatcher.ts)) is the *only* place notifications are created, so mongosh edits behave exactly like API edits |
| 8 | One update, several fields → ONE notification | One change event → one notification per subscriber, listing every changed field with its new value ([src/lib/notify.ts](src/lib/notify.ts)) |
| 9 | Live score WebSocket | Simulator writes to `matches`; a change stream pushes each ball on `/ws/score` with teams, runs/wickets, overs `"15.3"`/20, batters (on strike), bowler, and this over's balls ([src/realtime/matchWatcher.ts](src/realtime/matchWatcher.ts)) |
| 10 | Field-level subscriptions (bonus) | Each subscription stores `fields` (`[]` = Everything). The watcher filters changes per subscriber; users whose fields did not change get nothing. "Notify me about" chips in the UI |

Also covered: changes made while the server is down are delivered on restart (resume token),
replays never duplicate (unique `(user, eventId)` index), sockets reconnect automatically,
sockets close when the login expires, and cross-site WebSocket requests are rejected (Origin check).

## Documentation

| Document | For |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System overview, component and sequence diagrams, restarts and reconnects |
| [docs/API.md](docs/API.md) | Every REST endpoint and both WebSocket channels, with examples |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | Collections, fields, indexes and why each index exists |
| [docs/REALTIME.md](docs/REALTIME.md) | Change streams, resume tokens, de-duplication, field-level fan-out, worked examples |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Key design decisions, alternatives and trade-offs |
| [docs/REVIEW.md](docs/REVIEW.md) | Architecture review: risks, severity and how each is handled |
| [docs/TESTING.md](docs/TESTING.md) | Unit tests, `verify`, the restart test and the manual browser checklist, with results |
| [docs/SCALING.md](docs/SCALING.md) | What would change for production |

## Project layout

```
server.ts                 One process: Next.js + WebSockets + change streams
src/app/                  Pages (/, /login, /admin) and REST route handlers (src/app/api)
src/components/           Dashboard, Scorecard, TeamCard, FieldChips, NotificationsPanel, …
src/realtime/             hub.ts (sockets), teamWatcher.ts, matchWatcher.ts, watch.ts (stream runner)
src/lib/                  auth, db, validation, notify (pure rules), cricket (pure scoring), …
src/models/               Team, User, Notification, Match, Meta
scripts/                  seed, simulate-match, verify, restart-test, direct-update, demo.mongosh.js
tests/                    Vitest unit tests
```
