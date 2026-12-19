/**
 * One saved notification for one user: a single team update, possibly touching several
 * fields (requirement 8), filtered to the fields that user follows (requirement 10).
 * Team name and the new values are copied in, so the history stays accurate even after
 * the team changes again.
 */
import mongoose, { Schema, model, type Model, type Types } from 'mongoose';
import { TRACKED_FIELDS } from '@/lib/fields';
import type { FieldChange, NotificationDTO } from '@/lib/types';

export interface NotificationDoc {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  team: Types.ObjectId;
  teamShort: string;
  teamName: string;
  /** Change-stream event id. With `user` it is unique, so a replayed event cannot create a duplicate. */
  eventId: string;
  changes: FieldChange[];
  read: boolean;
  createdAt: Date;
}

const changeSchema = new Schema(
  {
    field: { type: String, enum: TRACKED_FIELDS, required: true },
    value: { type: Schema.Types.Mixed },
  },
  { _id: false },
);

const notificationSchema = new Schema<NotificationDoc>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    team: { type: Schema.Types.ObjectId, ref: 'Team', required: true },
    teamShort: { type: String, required: true },
    teamName: { type: String, required: true },
    eventId: { type: String, required: true },
    changes: { type: [changeSchema], required: true },
    read: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

// Idempotency: at most one notification per user per change event.
notificationSchema.index({ user: 1, eventId: 1 }, { unique: true });
// "My latest notifications" (the panel) — newest first.
notificationSchema.index({ user: 1, createdAt: -1 });
// Unread count and "mark all read".
notificationSchema.index({ user: 1, read: 1 });

export const Notification: Model<NotificationDoc> =
  (mongoose.models.Notification as Model<NotificationDoc>) || model<NotificationDoc>('Notification', notificationSchema);

export function toNotificationDTO(n: NotificationDoc): NotificationDTO {
  return {
    id: String(n._id),
    teamId: String(n.team),
    teamShort: n.teamShort,
    teamName: n.teamName,
    changes: n.changes.map((c) => ({ field: c.field, value: c.value ?? null })),
    read: n.read,
    createdAt: new Date(n.createdAt).toISOString(),
  };
}
