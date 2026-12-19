/**
 * The only place notifications are created (requirements 4, 5, 7, 8, 10).
 *
 * A change stream on `teams` sees every change, whether it came from the admin API or
 * straight from mongosh. For each change it:
 *   1. lists the tracked fields that changed, with their new values;
 *   2. finds the users who follow the team;
 *   3. saves ONE notification per user, holding only the fields that user follows;
 *   4. pushes each new notification to that user's open sockets.
 * Saving happens before pushing, so an offline user finds it at next login. The stream's
 * resume token is stored in `meta`, so changes made while the server was down are
 * processed on restart; the unique (user, eventId) index makes any replay harmless.
 */
import { Types } from 'mongoose';
import type { ChangeStreamDocument, ResumeToken } from 'mongodb';
import { changesForSubscriber, extractChanges, type TeamChangeEvent } from '@/lib/notify';
import { Meta, TEAMS_RESUME_TOKEN_KEY } from '@/models/Meta';
import { Notification, toNotificationDTO, type NotificationDoc } from '@/models/Notification';
import { Team, toTeamDTO, type TeamDoc } from '@/models/Team';
import { User, type UserDoc } from '@/models/User';
import type { Hub } from './hub';
import { watchForever } from './watch';

export function startTeamWatcher(hub: Hub) {
  return watchForever<TeamDoc>({
    name: 'teams',
    open: (resumeAfter) =>
      Team.collection.watch<TeamDoc>([{ $match: { operationType: { $in: ['update', 'replace'] } } }], {
        fullDocument: 'updateLookup',
        // Lets us diff `replace` events (e.g. replaceOne from mongosh) when the collection
        // has pre-images enabled (scripts/seed.ts turns them on); otherwise null.
        fullDocumentBeforeChange: 'whenAvailable',
        maxAwaitTimeMS: 1_000,
        ...(resumeAfter ? { resumeAfter } : {}),
      }),
    loadToken: async () => {
      const saved = await Meta.findById(TEAMS_RESUME_TOKEN_KEY).lean();
      return (saved?.value as ResumeToken | undefined) ?? undefined;
    },
    onToken: async (token) => {
      await Meta.updateOne(
        { _id: TEAMS_RESUME_TOKEN_KEY },
        { $set: { value: token, updatedAt: new Date() } },
        { upsert: true },
      );
    },
    onTokenLost: async () => {
      await Meta.deleteOne({ _id: TEAMS_RESUME_TOKEN_KEY });
    },
    onEvent: (event) => handleTeamChange(event, hub),
  });
}

export async function handleTeamChange(event: ChangeStreamDocument<TeamDoc>, hub: Hub): Promise<void> {
  if (event.operationType !== 'update' && event.operationType !== 'replace') return;

  const changes = extractChanges(event as unknown as TeamChangeEvent);
  if (changes.length === 0) return; // e.g. only `updatedAt` changed

  const teamId = event.documentKey._id as Types.ObjectId;
  const team = event.fullDocument ?? (await Team.findById(teamId).lean<TeamDoc>());
  if (!team) return; // deleted right after the update; nothing meaningful to report

  // Everyone's team cards and charts refresh, followers or not.
  hub.broadcastToUsers({ type: 'team.updated', team: toTeamDTO(team) });

  const eventId = (event._id as { _data: string })._data;
  const createdAt = event.wallTime ?? new Date();
  const subscribers = await User.find({ 'subscriptions.team': teamId }, { subscriptions: 1 }).lean<
    Pick<UserDoc, '_id' | 'subscriptions'>[]
  >();

  const docs: NotificationDoc[] = [];
  for (const user of subscribers) {
    const sub = user.subscriptions.find((s) => s.team.equals(teamId));
    const relevant = changesForSubscriber(changes, sub?.fields ?? []);
    if (!sub || relevant.length === 0) continue; // follows other fields only (requirement 10)
    docs.push({
      _id: new Types.ObjectId(),
      user: user._id,
      team: teamId,
      teamShort: team.short,
      teamName: team.name,
      eventId,
      changes: relevant,
      read: false,
      createdAt,
    });
  }

  const fieldList = changes.map((c) => c.field).join(', ');
  if (docs.length === 0) {
    console.log(`[teams] ${team.short}: ${fieldList} changed; no subscriber follows these fields`);
    return;
  }

  // Upsert on (user, eventId): if this event is replayed after a crash, existing
  // notifications are left alone and only genuinely new ones are reported as upserted.
  const result = await Notification.bulkWrite(
    docs.map((doc) => ({
      updateOne: {
        filter: { user: doc.user, eventId: doc.eventId },
        update: { $setOnInsert: doc },
        upsert: true,
      },
    })),
    { ordered: false },
  );

  let pushed = 0;
  const created = Object.keys(result.upsertedIds ?? {}).map(Number);
  for (const index of created) {
    const doc = docs[index];
    pushed += hub.sendToUser(String(doc.user), { type: 'notification', notification: toNotificationDTO(doc) });
  }
  console.log(
    `[teams] ${team.short}: ${fieldList} changed → ${created.length} notification(s) saved, ${pushed} socket push(es)`,
  );
}
