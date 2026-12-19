# Data model

Database: `MONGODB_DB` (default `ipl_live`). Five collections, all created with their indexes by `npm run seed`.

## `teams`
| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | |
| `name` | string | e.g. "Royal Challengers Bengaluru" |
| `short` | string | e.g. "RCB". Uppercase, **unique**, not editable through the API |
| `captain`, `headCoach`, `homeGround` | string | |
| `titles`, `wins`, `losses`, `points` | number | integers ≥ 0 |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps. Ignored by the change-stream diff |

**Indexes:** `short` unique (lookup by code, prevents duplicate teams).
**Pre-images:** the seed enables `changeStreamPreAndPostImages` so whole-document `replaceOne`
edits can be diffed too. Ordinary `$set` updates don't need it.

```json
{ "_id": "675f…", "name": "Royal Challengers Bengaluru", "short": "RCB", "captain": "Rajat Patidar",
  "headCoach": "Andy Flower", "homeGround": "M. Chinnaswamy Stadium", "titles": 1, "wins": 9, "losses": 4, "points": 19 }
```

## `users`
| Field | Type | Notes |
|---|---|---|
| `username` | string | lowercase, **unique** |
| `passwordHash` | string | bcrypt, cost 10. Never returned by the API |
| `role` | `"user"` \| `"admin"` | |
| `subscriptions` | `[{ team: ObjectId, fields: string[] }]` | `fields: []` = Everything |
| `createdAt`, `updatedAt` | Date | |

**Indexes:**
- `username` unique: login lookup, and duplicate sign-ups (including two racing at once) fail with 409.
- `subscriptions.team`: the fan-out query "who follows this team?", run on every team change.

**Why embedded subscriptions:** a user follows at most 10 teams, subscriptions are always read
with the user, and follow/unfollow are single atomic updates (`$push` guarded by `$ne`, `$pull`,
positional `$set`). A separate collection would add a join and nothing else.

```json
{ "_id": "6760…", "username": "priya", "role": "user",
  "subscriptions": [{ "team": "675f…(RCB)", "fields": ["captain"] }] }
```

## `notifications`
| Field | Type | Notes |
|---|---|---|
| `user` | ObjectId | recipient |
| `team` | ObjectId | |
| `teamShort`, `teamName` | string | copied in, so old notifications stay correct after a rename |
| `eventId` | string | the change-stream event id (`_id._data`) |
| `changes` | `[{ field, value }]` | only the fields this user follows, with their **new** values |
| `read` | boolean | default `false` |
| `createdAt` | Date | when the change happened (`wallTime` of the event), not when it was processed, so changes made during downtime show their real time |

**Indexes:**
- `{ user: 1, eventId: 1 }` **unique**: makes processing idempotent. A replayed event can't create a second notification.
- `{ user: 1, createdAt: -1 }`: the notifications panel ("my newest 50", and paging with `before`).
- `{ user: 1, read: 1 }`: unread count and "mark all read".

```json
{ "_id": "6761…", "user": "6760…", "team": "675f…", "teamShort": "RCB", "teamName": "Royal Challengers Bengaluru",
  "eventId": "8267…", "changes": [{ "field": "wins", "value": 10 }, { "field": "losses", "value": 5 }, { "field": "points", "value": 20 }],
  "read": false, "createdAt": "2026-12-19T10:15:02.120Z" }
```

## `matches`
One document, `_id: "live"`, written by the simulator each ball.

| Field | Type | Notes |
|---|---|---|
| `_id` | string | `"live"` |
| `status` | `live` \| `innings_break` \| `completed` | |
| `battingTeam`, `bowlingTeam` | `{ short, name }` | |
| `innings` | object | full scoring state (`InningsState` in [src/lib/cricket.ts](../src/lib/cricket.ts)): runs, wickets, legal balls, batting order, every batter's runs and balls, striker and non-striker, bowler figures, current bowler, this over's balls |
| `updatedAt` | Date | |

The full state is stored, not just the display values, so the simulator can resume a match.
`toScoreDTO()` derives the compact WebSocket message.

## `meta`
| `_id` | `value` |
|---|---|
| `"teams.resumeToken"` | the teams change stream's last resume token |
