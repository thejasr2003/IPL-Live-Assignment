/** POST /api/notifications/read-all — mark all of the user's notifications as read (requirement 6). */
import { json, requireUser, route } from '@/lib/http';
import { Notification } from '@/models/Notification';

export const POST = route(async (req) => {
  const user = await requireUser(req);
  const result = await Notification.updateMany({ user: user._id, read: false }, { $set: { read: true } });
  return json({ updated: result.modifiedCount, unreadCount: 0 });
});
