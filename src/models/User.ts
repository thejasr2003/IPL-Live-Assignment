/**
 * A registered user. Subscriptions are embedded: a user follows at most 10 teams, they
 * are always read together with the user, and the change-stream fan-out finds
 * subscribers with one indexed query on `subscriptions.team`.
 */
import mongoose, { Schema, model, type Model, type Types } from 'mongoose';
import { FOLLOWABLE_FIELDS, type FollowableField } from '@/lib/fields';
import type { UserDTO } from '@/lib/types';

export interface SubscriptionDoc {
  team: Types.ObjectId;
  /** Empty array = "Everything". */
  fields: FollowableField[];
}

export interface UserDoc {
  _id: Types.ObjectId;
  username: string;
  passwordHash: string;
  role: 'user' | 'admin';
  subscriptions: SubscriptionDoc[];
  createdAt: Date;
  updatedAt: Date;
}

const subscriptionSchema = new Schema<SubscriptionDoc>(
  {
    team: { type: Schema.Types.ObjectId, ref: 'Team', required: true },
    fields: { type: [{ type: String, enum: FOLLOWABLE_FIELDS }], default: [] },
  },
  { _id: false },
);

const userSchema = new Schema<UserDoc>(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    subscriptions: { type: [subscriptionSchema], default: [] },
  },
  { timestamps: true, versionKey: false },
);

// Fan-out query: "who follows this team?" runs on every team change.
userSchema.index({ 'subscriptions.team': 1 });

export const User: Model<UserDoc> = (mongoose.models.User as Model<UserDoc>) || model<UserDoc>('User', userSchema);

export function toUserDTO(u: Pick<UserDoc, '_id' | 'username' | 'role' | 'subscriptions'>): UserDTO {
  return {
    id: String(u._id),
    username: u.username,
    role: u.role,
    subscriptions: (u.subscriptions ?? []).map((s) => ({ teamId: String(s.team), fields: [...(s.fields ?? [])] })),
  };
}
