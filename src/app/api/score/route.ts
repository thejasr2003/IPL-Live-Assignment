/** GET /api/score — the current live score (the same payload /ws/score pushes). */
import { json, route } from '@/lib/http';
import { currentScore } from '@/realtime/matchWatcher';

export const GET = route(async () => json(await currentScore()));
