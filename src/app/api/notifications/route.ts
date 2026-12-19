/**
 * GET /api/notifications?limit=50&before=<ISO date> — the user's notifications, newest
 * first, plus the total unread count. Includes everything saved while they were away.
 */
import { json, requireUser, route } from '@/lib/http';
import { Notification, toNotificationDTO, type NotificationDoc } from '@/models/Notification';

export const GET = route(async (req) => {
  const user = await requireUser(req);
  const params = new URL(req.url).searchParams;
  const limit = Math.min(Math.max(Number(params.get('limit')) || 50, 1), 100);
  const before = params.get('before') ? new Date(params.get('before')!) : null;

  const filter: Record<string, unknown> = { user: user._id };
  if (before && !Number.isNaN(before.getTime())) filter.createdAt = { $lt: before };

  const [items, unreadCount, total] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit).lean<NotificationDoc[]>(),
    Notification.countDocuments({ user: user._id, read: false }),
    Notification.countDocuments({ user: user._id }),
  ]);
  return json({ notifications: items.map(toNotificationDTO), unreadCount, total });
});
