# How real-time notifications work

## 1. One source of notifications: the change stream

[src/realtime/teamWatcher.ts](../src/realtime/teamWatcher.ts) opens a change stream on `teams`:

```ts
Team.collection.watch([{ $match: { operationType: { $in: ['update', 'replace'] } } }], {
  fullDocument: 'updateLookup',            // the team as it is now (name, short for the notification)
  fullDocumentBeforeChange: 'whenAvailable', // lets replaceOne edits be diffed
  maxAwaitTimeMS: 1000,
  resumeAfter: savedToken,                  // continue where we left off
});
```

The admin endpoint never creates notifications. It does one `$set` and returns. That's why
an edit in mongosh, a script or [scripts/direct-update.ts](../scripts/direct-update.ts) notifies
subscribers in exactly the same way (requirement 7).

## 2. From one event to one grouped notification per user

For each event ([src/lib/notify.ts](../src/lib/notify.ts), unit-tested):

1. **`extractChanges(event)`** reads `updateDescription.updatedFields` (and `removedFields`) and
   keeps only the tracked fields (`name, short, captain, headCoach, homeGround, titles, wins, losses, points`),
   with their new values, in a fixed order. `updatedAt` and other fields are ignored.
2. **Find subscribers:** `users.find({ 'subscriptions.team': teamId })`, which uses the `subscriptions.team` index.
3. **`changesForSubscriber(changes, sub.fields)`**: `[]` means everything; otherwise only followed fields.
   If nothing is left, that user gets **no** notification (requirement 10).
4. **Save:** one `bulkWrite` of upserts keyed on `(user, eventId)` with `$setOnInsert`.
5. **Push:** only the notifications that were actually inserted (`upsertedIds`) are sent to the
   user's sockets, across every open tab.
6. **Save the resume token** to `meta`.

Because a multi-field `$set` is **one** event, it becomes **one** notification per user, listing
every field (requirement 8).

## 3. Worked example

Subscribers of RCB:

| User | Follows RCB fields |
|---|---|
| rahul | Everything (`[]`) |
| priya | `["captain"]` |
| sam | `["points", "captain"]` |

**Admin saves wins = 10, losses = 5, points = 20 in one go.**
The API runs `$set { wins: 10, losses: 5, points: 20 }`, giving one change event with three updated fields.

| User | Receives |
|---|---|
| rahul | ONE notification: **3 fields updated**: Wins 10, Losses 5, Points 20 |
| priya | nothing (she follows only the captain) |
| sam | ONE notification: **Points updated**: 20 |

**Then, in mongosh:** `db.teams.updateOne({short:'RCB'}, {$set:{captain:'Virat Kohli'}})`

| User | Receives |
|---|---|
| rahul | **Captain updated**: Virat Kohli |
| priya | **Captain updated**: Virat Kohli |
| sam | **Captain updated**: Virat Kohli |

If priya is logged out at that moment, her notification is saved anyway (step 4 happens before
step 5), and she sees it, unread, the next time she logs in (requirement 5).

## 4. Delivery guarantees

- **Order:** events are processed one at a time, in oplog order, so notifications appear in the order the changes happened.
- **At least once, without duplicates:** the token is saved *after* an event is fully processed.
  If the server dies in between, the event is replayed on restart. The upsert on the unique
  `(user, eventId)` index then finds the notifications already exist, inserts nothing and pushes nothing.
- **Downtime:** the token is also saved every few seconds while idle (the driver's post-batch token),
  so even the very first start has a position to resume from. Changes made while the server is
  down are processed when it comes back, as proven by `npm run test:restart`.
- **Lost history:** if the oplog no longer contains the saved position, the watcher logs a warning,
  clears the token and starts from now. Production would alert on this. See [SCALING.md](SCALING.md).

## 5. The live team cards

Alongside each notification the watcher broadcasts `team.updated` with the full team to every
signed-in socket. Cards, the titles chart and the season record update even for teams you don't
follow, and changed values flash briefly.

## 6. The live score

[scripts/simulate-match.ts](../scripts/simulate-match.ts) applies one ball with the pure rules in
[src/lib/cricket.ts](../src/lib/cricket.ts): odd runs rotate strike, a wicket brings the next batter
in on strike, wides and no-balls are not legal balls, and at the end of an over strike swaps and a
different bowler comes on (a bowler never bowls two overs in a row; max 4 overs each). It writes
the match with `replaceOne`. [src/realtime/matchWatcher.ts](../src/realtime/matchWatcher.ts) turns
each write into a `score` message on `/ws/score`. A new client is sent the current score as soon
as it connects, so the score needs no resume token.
