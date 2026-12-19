/**
 * Live score feed (requirement 9). The simulator writes the match to MongoDB one ball at
 * a time; this change stream turns each write into a `score` message on /ws/score.
 * The score is live state, not history, so there is no resume token: a new or
 * reconnecting client simply receives the current score when it connects.
 */
import { LIVE_MATCH_ID, Match, toScoreDTO, type MatchDoc } from '@/models/Match';
import type { ScoreSocketMessage } from '@/lib/types';
import type { Hub } from './hub';
import { watchForever } from './watch';

export async function currentScore(): Promise<ScoreSocketMessage> {
  const match = await Match.findById(LIVE_MATCH_ID).lean<MatchDoc>();
  return match ? { type: 'score', score: toScoreDTO(match) } : { type: 'score.none' };
}

export function startMatchWatcher(hub: Hub) {
  hub.setScoreSnapshot(currentScore);
  return watchForever<MatchDoc>({
    name: 'match',
    open: () =>
      Match.collection.watch<MatchDoc>(
        [
          {
            $match: {
              'documentKey._id': LIVE_MATCH_ID,
              operationType: { $in: ['insert', 'update', 'replace', 'delete'] },
            },
          },
        ],
        { fullDocument: 'updateLookup', maxAwaitTimeMS: 1_000 },
      ),
    onEvent: async (event) => {
      if (event.operationType === 'delete') {
        hub.broadcastScore({ type: 'score.none' });
        return;
      }
      if ('fullDocument' in event && event.fullDocument) {
        hub.broadcastScore({ type: 'score', score: toScoreDTO(event.fullDocument) });
      }
    },
  });
}
