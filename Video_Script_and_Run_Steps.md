# Demo video: run steps and script (about 5 minutes)

## Before recording (about 5 minutes of setup)

```bash
npm run reset          # clean data: 10 teams + admin
npm run build
npm start              # terminal A: leave it visible, the logs are part of the demo
npm run simulate       # terminal B
```

Create the two demo users (or register them on camera, see step 1):
- **rahul / rahul123**: follows **RCB** and **GT**, Everything
- **priya / priya123**: follows **RCB**, **Captain** chip only

### Window layout (1920 × 1080 screen)
```
┌──────────────────────────────┬──────────────────────────────┐
│  Chrome window 1: rahul      │  Chrome window 2 (incognito) │
│  http://localhost:4000       │  priya                       │
├──────────────────────────────┼──────────────────────────────┤
│  Chrome window 3 (another    │  VS Code terminal:           │
│  profile): admin → /admin    │  A = server logs, B = commands│
└──────────────────────────────┴──────────────────────────────┘
```
Use three separate browser profiles or incognito windows. The login is a cookie, so two tabs in
the same profile would be the same user.

## Script

**0:00 Intro (20 s).** "This is IPL Live: register, follow IPL teams, and get every change in
real time, including changes made directly in MongoDB and ones you missed while logged out.
Next.js and TypeScript, MongoDB change streams, WebSockets."

**0:20 Auth (40 s).** On the login screen, click **Register**, submit empty (validation errors
appear), then register **rahul**. Show that refreshing keeps you logged in.

**1:00 Dashboard and live score (40 s).** Point at the scorecard: score, overs "x.y / 20", run rate,
the striker `*`, the bowler, the balls of this over. Wait for an over to end: the bowler changes and
the balls reset. "A simulator writes each ball to MongoDB; a change stream pushes it over `/ws/score`."

**1:40 Follow and field filters (40 s).** rahul follows RCB and GT from **Discover teams**. Point out
"2 of 10 subscribed", the titles chart turning blue and the season record bars. In priya's window,
she follows RCB and clicks the **Captain** chip ("Captain only").

**2:20 Admin change: one field (30 s).** In the admin window, choose RCB, change **Captain**, and
click **Save change**. rahul and priya both get "Captain updated" instantly, with no refresh, and
the RCB card flashes. Point at the server log line: `RCB: captain changed → 2 notification(s) saved`.

**2:50 Multi-field update and field filter (40 s).** Admin changes **Wins, Losses and Points**
together and clicks **Save 3 changes**. rahul gets **one** "3 fields updated" card listing all three
new values. priya gets **nothing**, because she only follows the captain.

**3:30 Direct MongoDB change (30 s).** In terminal B:
`npm run direct -- RCB headCoach "Dinesh Karthik"` (or the mongosh script). rahul gets
"Head coach updated". "No API was called; the change stream saw the write."

**4:00 Offline user and read state (40 s).** priya clicks **Log out**. Admin changes the RCB captain
again. priya logs back in: the notification is waiting, unread (blue dot). Click **Mark all read**,
refresh: it stays read.

**4:40 Resilience (optional, 20 s).** Stop the server (Ctrl+C in terminal A): the header shows
"Reconnecting…". Start it again: it goes back to "Stream live" and "Feed live" by itself.

**5:00 Close (20 s).** Show `npm run verify` output (57 checks pass) and the `docs/` folder:
"Architecture, API, data model, design decisions and test results are all documented."

## Reset between takes
```bash
npm run reset      # then register rahul and priya again
```
