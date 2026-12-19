# Architecture

## Overview

One Node.js process, started by [server.ts](../server.ts), serves everything on port 4000:

- **Next.js**: the pages (`/login`, `/`, `/admin`) and the REST API (`/api/*` route handlers).
- **WebSocket hub** ([src/realtime/hub.ts](../src/realtime/hub.ts)): `/ws/notifications` (signed-in users) and `/ws/score` (public).
- **Two change-stream watchers**: `teams` → notifications, and `matches` → live score.

MongoDB is the single source of truth. Nothing is pushed to a browser unless it came out of a
change stream, so a write from the admin API, a script or mongosh all take the same path.

```mermaid
flowchart LR
  subgraph Browser
    UI[React dashboard]
  end
  subgraph Node["Node process (server.ts)"]
    NX[Next.js pages + /api route handlers]
    HUB[WebSocket hub<br/>/ws/notifications · /ws/score]
    TW[teamWatcher<br/>change stream on teams]
    MW[matchWatcher<br/>change stream on matches]
  end
  subgraph DB[(MongoDB replica set)]
    T[teams]
    U[users + subscriptions]
    N[notifications]
    M[matches]
    META[meta: resume token]
  end
  ADMIN[Admin panel] -->|PATCH /api/admin/teams/:id| NX
  SH[mongosh / scripts] -->|updateOne| T
  SIM[simulate-match.ts] -->|replaceOne per ball| M
  UI <-->|REST| NX
  UI <-->|WebSocket| HUB
  NX --> T & U & N
  T -. change events .-> TW
  M -. change events .-> MW
  TW --> U
  TW -->|save first| N
  TW -->|then push| HUB
  TW --> META
  MW --> HUB
```

## A team update, end to end

```mermaid
sequenceDiagram
  autonumber
  actor Admin
  participant API as PATCH /api/admin/teams/:id
  participant DB as MongoDB (teams)
  participant CS as teamWatcher (change stream)
  participant Users as users
  participant Notifs as notifications
  participant Hub as WebSocket hub
  participant Rahul as Rahul's tabs
  Admin->>API: { wins: 10, losses: 5, points: 20 }
  API->>API: auth (admin) + zod validation + drop unchanged fields
  API->>DB: ONE $set { wins, losses, points }
  API-->>Admin: 200 { team, changed: [wins, losses, points] }
  DB-->>CS: one update event (updatedFields: wins, losses, points)
  CS->>CS: extractChanges → [wins 10, losses 5, points 20]
  CS->>Hub: team.updated (everyone's cards refresh)
  CS->>Users: find users following this team
  CS->>CS: per user: keep only followed fields (priya: captain only → skip)
  CS->>Notifs: bulk upsert on (user, eventId), only new ones are created
  CS->>Hub: push each newly created notification
  Hub-->>Rahul: { type: "notification", changes: [3 fields] }
  CS->>DB: save resume token in meta
```

A change made in mongosh starts at step 5. Everything after that is identical.

## Live score flow

```mermaid
sequenceDiagram
  participant SIM as simulate-match.ts
  participant DB as MongoDB (matches)
  participant MW as matchWatcher
  participant Hub as /ws/score
  participant UI as Scorecard
  UI->>Hub: connect
  Hub-->>UI: current score (snapshot)
  loop every ball
    SIM->>SIM: applyBall (pure rules in src/lib/cricket.ts)
    SIM->>DB: replaceOne({ _id: "live" }, match)
    DB-->>MW: replace event (fullDocument)
    MW->>Hub: toScoreDTO(match)
    Hub-->>UI: { type: "score", score }
  end
```

## Restarts and reconnects

| Situation | What happens |
|---|---|
| **Server restarts (or crashes)** | The teams stream's resume token is saved in `meta` after every event, and every few seconds while idle. On start, the stream resumes from it, so changes made while the server was down are processed then. |
| **An event is processed twice** (crash after saving notifications but before saving the token) | Notifications are upserted on the unique `(user, eventId)` key, so the replay creates nothing new and pushes nothing. |
| **Saved token is too old** (oplog rolled over) | The stream reports `ChangeStreamHistoryLost`; the watcher logs it, clears the token and starts from now. |
| **Stream breaks** (network blip, Atlas failover) | [src/realtime/watch.ts](../src/realtime/watch.ts) reopens it with exponential backoff (1 s → 30 s), resuming from the last token. |
| **MongoDB disconnects** | The driver reconnects automatically; the watchers retry as above; API requests fail with a clean 500 until it is back. |
| **Browser loses its connection** | [useSocket](../src/hooks/useSocket.ts) reconnects with backoff and jitter, and retries immediately when the browser comes back online. The header shows "Reconnecting…". On every (re)connect the dashboard refetches notifications, so nothing is missed. |
| **Dead sockets** (laptop asleep) | The hub pings every 30 s and terminates sockets that did not answer the previous ping. |
| **Login expires while a socket is open** | The hub closes the socket at the token's expiry (code 4001, `session.expired`); the client goes to the login page. |
| **Live score after a reconnect** | No history is needed: a new connection receives the current score immediately. |
