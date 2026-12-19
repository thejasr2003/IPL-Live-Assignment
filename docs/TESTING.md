# Testing

Four layers, from fastest to most realistic. All of them pass on the submitted code.

| Layer | Command | Needs | Result |
|---|---|---|---|
| Unit tests | `npm test` | nothing | **28 / 28 pass** |
| Type check | `npm run typecheck` | nothing | **clean** |
| End-to-end API + WebSocket + DB | `npm run verify` | running server, seeded DB | **57 / 57 pass** |
| Restart / resume token | `npm run test:restart` | production build, **no** server running | **pass** |
| Browser QA (real Chrome) | `npm run qa:browser` | running server, fresh DB (`npm run reset`), simulator | **32 / 32 pass** |

## 1. Unit tests (`tests/`)
- **notify.test.ts:** changed-field extraction for `update`, removed fields, `replace` with and
  without a pre-image, inserts/deletes ignored; "Everything" vs field filters; grouped titles.
- **cricket.test.ts:** overs notation (`"12.5"`), run rate, strike rotation on odd runs, wicket
  brings the next batter in on strike, wides are not legal balls, end of over (strike swaps, new
  bowler, ball list resets), no bowler bowls two overs in a row, innings ends at 20 overs or 10 wickets.
- **validation.test.ts:** username normalisation, password rules, unknown keys rejected
  (e.g. `role: "admin"` on register), admin update rules, the token from a header or a cookie.

## 2. `npm run verify`: every requirement, end to end
Runs against the live server and the real database. It creates two throwaway users (A: RCB + GT,
Everything; B: RCB, captain only), then restores RCB and deletes the test users.

```
── 1. Users                register 201, duplicate 409, bad input 400 + field errors, wrong password 401,
                           login, no token 401, forged token 401, /api/me, admin login
── 2. Teams                10 teams, every required field with the right type
── 3. Subscriptions        follow, captain-only follow, no duplicates, unfollow, persisted in MongoDB,
                           unknown team 404, unknown field 400
── 7a. Admin endpoint      no token 401, regular user 403, negative 400, unknown field 400, empty 400
── 4. Real-time            socket without token refused (401), foreign Origin refused (403),
                           captain change pushed to A and B (~80 ms), unread, team.updated broadcast
── 8+10. Grouping          wins+losses+points → ONE notification with 3 fields and values for A;
                           nothing for B (captain only)
── 7b. Direct DB change    raw driver update → A (both tabs) notified; B not (head coach)
── 5. Offline              B offline → change → after login it is there, unread; exactly 2 total
── 6. Read state           unread 2 → mark all read → 0
── Duplicates              no event produced two notifications; unique (user, eventId) index exists
── 9. Live score           snapshot on connect; live push on write; teams, runs/wickets, "x.y"/20,
                           2 batters with exactly one on strike, bowler figures, this-over balls
✔ ALL CHECKS PASSED: 57 passed, 0 failed
```

Timing can be tuned with `VERIFY_TIMEOUT_MS` (default 8000 ms to wait for a push) and
`VERIFY_QUIET_MS` (default 3500 ms to wait before concluding "nothing arrived").

## 3. `npm run test:restart`
Starts its own server, subscribes a user to CSK, **kills** the server, changes CSK's captain
directly in MongoDB while it is down, starts it again, and checks:

```
PASS  the change made while the server was down was delivered after restart  — found 1
PASS  still exactly one notification for that change after another restart  — found 1
✔ RESTART TEST PASSED
```

## 4. Browser checklist (`npm run qa:browser`, plus manual checks)
Users: **rahul** (RCB + GT, Everything), **priya** (RCB, Captain only), **admin / admin123**.

| Scenario | Result |
|---|---|
| Logged-out visit to `/` goes to `/login` | ✅ |
| Register: empty form and rule errors shown under the fields | ✅ |
| Register: duplicate username rejected | ✅ |
| Register / log in lands on the dashboard; refresh keeps you logged in; Log out works | ✅ |
| Follow from Discover; "2 of 10 subscribed"; unfollow from My teams | ✅ |
| Chips: Everything → Captain = captain only; deselect last = Everything; persists after refresh | ✅ |
| Admin changes captain → rahul and priya get it instantly; the card updates and flashes | ✅ |
| Admin changes wins + losses + points → rahul gets ONE "3 fields updated"; priya nothing | ✅ |
| Direct MongoDB change (`npm run direct`, `demo.mongosh.js`) arrives live | ✅ |
| priya logs out → captain changes → she logs in → notification there, unread | ✅ |
| Mark all read empties Unread and stays that way after refresh | ✅ |
| Scorecard: every ball, striker `*` moves, bowler changes each over, this-over resets, progress bar, run rate | ✅ |
| Stop the server: header and scorecard show "Reconnecting"; start it: both return to live by themselves | ✅ |
| Admin panel only for admins; non-admins redirected | ✅ |
| No horizontal overflow at 1440, 1280 and 390 px; no console errors | ✅ |

## Notes
- Results above were produced on Windows 11 with Node 22.16, twice: against **MongoDB Atlas**
  (the submission database) and against a local MongoDB 7.0 single-node replica set. Both runs pass everything.
- Push latency (admin PATCH → notification in the browser socket): about 350 ms against Atlas over
  the internet, about 80 ms against a local database.
- `verify` restores RCB at the end with one write. Real users who follow RCB receive one
  notification for that restore, so run `npm run reset` before a demo.
