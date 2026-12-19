/** GET /api/me — the signed-in user and their subscriptions. */
import { json, requireUser, route } from '@/lib/http';
import { toUserDTO } from '@/models/User';

export const GET = route(async (req) => {
  const user = await requireUser(req);
  return json({ user: toUserDTO(user) });
});
