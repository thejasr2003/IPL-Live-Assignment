/**
 * Small key/value store for server bookkeeping. Holds the teams change-stream resume
 * token, so notifications for changes made while the server was down are still delivered.
 */
import mongoose, { Schema, model, type Model } from 'mongoose';

export interface MetaDoc {
  _id: string;
  value: unknown;
  updatedAt: Date;
}

const metaSchema = new Schema<MetaDoc>(
  {
    _id: { type: String, required: true },
    value: { type: Schema.Types.Mixed },
    updatedAt: { type: Date, default: Date.now },
  },
  { versionKey: false, collection: 'meta' },
);

export const Meta: Model<MetaDoc> = (mongoose.models.Meta as Model<MetaDoc>) || model<MetaDoc>('Meta', metaSchema);

export const TEAMS_RESUME_TOKEN_KEY = 'teams.resumeToken';
