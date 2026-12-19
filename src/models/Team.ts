/**
 * An IPL franchise. Every field here is "tracked": a change to any of them is picked up
 * by the change stream in src/realtime/teamWatcher.ts and turned into notifications.
 */
import mongoose, { Schema, model, type InferSchemaType, type Model, type Types } from 'mongoose';
import type { TeamDTO } from '@/lib/types';

const teamSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    short: { type: String, required: true, trim: true, uppercase: true, unique: true },
    captain: { type: String, required: true, trim: true },
    headCoach: { type: String, required: true, trim: true },
    homeGround: { type: String, required: true, trim: true },
    titles: { type: Number, required: true, min: 0 },
    wins: { type: Number, required: true, min: 0 },
    losses: { type: Number, required: true, min: 0 },
    points: { type: Number, required: true, min: 0 },
  },
  { timestamps: true, versionKey: false },
);

export type TeamDoc = InferSchemaType<typeof teamSchema> & { _id: Types.ObjectId };

export const Team: Model<TeamDoc> = (mongoose.models.Team as Model<TeamDoc>) || model<TeamDoc>('Team', teamSchema);

export function toTeamDTO(t: TeamDoc | Record<string, unknown>): TeamDTO {
  const d = t as TeamDoc;
  return {
    id: String(d._id),
    name: d.name,
    short: d.short,
    captain: d.captain,
    headCoach: d.headCoach,
    homeGround: d.homeGround,
    titles: d.titles,
    wins: d.wins,
    losses: d.losses,
    points: d.points,
  };
}
