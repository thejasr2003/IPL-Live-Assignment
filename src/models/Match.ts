/**
 * The live match document written ball by ball by scripts/simulate-match.ts.
 * It stores the full scoring state (src/lib/cricket.ts InningsState) so the simulator can
 * resume; toScoreDTO() derives the compact message pushed on /ws/score.
 */
import mongoose, { Schema, model, type Model } from 'mongoose';
import { oversString, runRate, type InningsState } from '@/lib/cricket';
import type { ScoreDTO, TeamRef } from '@/lib/types';

export interface MatchDoc {
  _id: string;
  status: ScoreDTO['status'];
  battingTeam: TeamRef;
  bowlingTeam: TeamRef;
  innings: InningsState;
  updatedAt: Date;
}

const matchSchema = new Schema<MatchDoc>(
  {
    _id: { type: String, required: true },
    status: { type: String, enum: ['live', 'innings_break', 'completed'], required: true },
    battingTeam: { short: String, name: String },
    bowlingTeam: { short: String, name: String },
    innings: { type: Schema.Types.Mixed, required: true },
    updatedAt: { type: Date, default: Date.now },
  },
  { versionKey: false, minimize: false },
);

export const Match: Model<MatchDoc> = (mongoose.models.Match as Model<MatchDoc>) || model<MatchDoc>('Match', matchSchema);

/** The id of the one match the simulator drives and the scorecard shows. */
export const LIVE_MATCH_ID = 'live';

export function toScoreDTO(m: MatchDoc): ScoreDTO {
  const s = m.innings;
  const bowler = s.bowlerStats[s.bowler];
  return {
    matchId: m._id,
    status: m.status,
    battingTeam: m.battingTeam,
    bowlingTeam: m.bowlingTeam,
    runs: s.runs,
    wickets: s.wickets,
    overs: oversString(s.balls),
    totalOvers: s.totalOvers,
    runRate: runRate(s.runs, s.balls),
    batters: [s.striker, s.nonStriker]
      .filter((name) => name && s.batters[name])
      .map((name) => ({
        name,
        runs: s.batters[name].runs,
        balls: s.batters[name].balls,
        onStrike: name === s.striker,
      })),
    bowler: {
      name: bowler.name,
      overs: oversString(bowler.balls),
      runs: bowler.runs,
      wickets: bowler.wickets,
    },
    thisOver: s.thisOver,
    lastBall: s.lastBall,
    updatedAt: new Date(m.updatedAt).toISOString(),
  };
}

